import "server-only";
import { claudeMessages, hasClaudeKey, ClaudeCapError } from "./claude-guard";

/**
 * Counsel — the Document Intelligence brain (LOTLINE_AI_VISION.md, "read the
 * paperwork for me"). Paste an inspection report, seller disclosure, or HOA
 * document and Counsel returns a plain-English summary, the key facts it could
 * verify from the text, and severity-ranked red flags.
 *
 * Honesty rules (hard):
 *  - When an LLM key is set it runs through the report_document tool and states
 *    ONLY what the document says (source "ai").
 *  - With no key, on any failure, or on a malformed tool response it degrades
 *    to a deterministic keyword scan (source "demo") — never a fabricated AI
 *    read. The demo note in the UI tells the user exactly what they're seeing.
 *  - It never throws: a Counsel report always comes back.
 */

export interface CounselReport {
  summary: string;
  redFlags: { item: string; severity: "low" | "medium" | "high" }[];
  keyFacts: string[];
  source: "ai" | "demo";
}

const MAX_INPUT_CHARS = 12_000;

type Severity = CounselReport["redFlags"][number]["severity"];
const VALID_SEVERITY: Severity[] = ["low", "medium", "high"];

/* ── AI path ── */

const REPORT_TOOL = {
  name: "report_document",
  description:
    "Report a plain-English analysis of a real-estate document (inspection report, disclosure, HOA doc, or similar).",
  input_schema: {
    type: "object",
    properties: {
      summary: {
        type: "string",
        description: "3-5 sentence plain-English summary of what this document is and what it says.",
      },
      keyFacts: {
        type: "array",
        description: "Concrete facts stated in the document (dates, amounts, systems, findings). Only what the text actually says.",
        items: { type: "string" },
      },
      redFlags: {
        type: "array",
        description:
          "Issues a buyer should worry about — structural, water, roof, electrical, plumbing, legal, HOA, liens, permits — with severity. Only flag what the text supports.",
        items: {
          type: "object",
          properties: {
            item: { type: "string", description: "The concern, in plain English." },
            severity: { type: "string", enum: VALID_SEVERITY },
          },
          required: ["item", "severity"],
        },
      },
    },
    required: ["summary", "keyFacts", "redFlags"],
  },
} as const;

interface ReportInput {
  summary?: unknown;
  keyFacts?: unknown;
  redFlags?: unknown;
}

function cleanStrings(v: unknown, cap: number): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter((s) => s.length > 0)
    .slice(0, cap);
}

function cleanFlags(v: unknown): CounselReport["redFlags"] {
  if (!Array.isArray(v)) return [];
  const out: CounselReport["redFlags"] = [];
  for (const raw of v) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as { item?: unknown; severity?: unknown };
    const item = typeof r.item === "string" ? r.item.trim() : "";
    if (!item) continue;
    const severity = VALID_SEVERITY.includes(r.severity as Severity)
      ? (r.severity as Severity)
      : "medium";
    out.push({ item, severity });
    if (out.length >= 20) break;
  }
  return out;
}

async function aiAnalysis(text: string): Promise<CounselReport | null> {
  const res = await claudeMessages({
    system:
      "You are Counsel, a real-estate document analyst. Summarize the document plainly, " +
      "extract key facts, and flag issues (structural, water, roof, electrical, legal, HOA, liens) " +
      "with severity. Only state what's in the text — never invent.",
    messages: [
      {
        role: "user",
        content:
          `Analyze the following real-estate document and report via the report_document tool.\n\n---\n${text}\n---`,
      },
    ],
    tools: [{ ...REPORT_TOOL, input_schema: { ...REPORT_TOOL.input_schema } }],
    tool_choice: { type: "tool", name: "report_document" },
    max_tokens: 1800,
  });

  const toolUse = res.content.find((b) => b.type === "tool_use");
  if (!toolUse || toolUse.type !== "tool_use") return null;
  const input = toolUse.input as ReportInput;

  const summary = typeof input.summary === "string" ? input.summary.trim() : "";
  const keyFacts = cleanStrings(input.keyFacts, 20);
  const redFlags = cleanFlags(input.redFlags);

  // A response with nothing usable is not a real read — fall back to the scan.
  if (!summary && keyFacts.length === 0 && redFlags.length === 0) return null;

  return {
    summary: summary || "Counsel reviewed the document; see the extracted facts and flags below.",
    keyFacts,
    redFlags,
    source: "ai",
  };
}

/* ── Demo path — deterministic keyword scan ── */

/**
 * Terms that, when present in the document, warrant a flag. Severity is a
 * conservative heuristic: structural/legal terms rank high, moisture/systems
 * medium, and process items (permits) low. This is honestly labelled in the UI
 * as a keyword scan, not an AI read.
 */
const RED_FLAG_TERMS: { term: RegExp; label: string; severity: Severity }[] = [
  { term: /\bfoundation\b/i, label: "Foundation mentioned — possible structural concern", severity: "high" },
  { term: /\bstructural\b/i, label: "Structural issue referenced", severity: "high" },
  { term: /\blien\b|\bliens\b/i, label: "Lien referenced — title/legal encumbrance", severity: "high" },
  { term: /\basbestos\b/i, label: "Asbestos referenced — hazardous material", severity: "high" },
  { term: /\bmold\b/i, label: "Mold referenced — moisture/health concern", severity: "high" },
  { term: /\broof\b|\broofing\b/i, label: "Roof mentioned — inspect condition and age", severity: "medium" },
  { term: /\bwater\b/i, label: "Water referenced — check for intrusion/damage", severity: "medium" },
  { term: /\bleak\b|\bleaks\b|\bleaking\b/i, label: "Leak referenced — active or past", severity: "medium" },
  { term: /\belectrical\b|\bwiring\b/i, label: "Electrical/wiring mentioned — verify to code", severity: "medium" },
  { term: /\bplumbing\b/i, label: "Plumbing mentioned — check condition", severity: "medium" },
  { term: /\bpermit\b|\bpermits\b|\bunpermitted\b/i, label: "Permit referenced — confirm work was permitted", severity: "low" },
];

function demoAnalysis(text: string): CounselReport {
  const redFlags: CounselReport["redFlags"] = [];
  const seen = new Set<string>();
  for (const { term, label, severity } of RED_FLAG_TERMS) {
    if (term.test(text) && !seen.has(label)) {
      seen.add(label);
      redFlags.push({ item: label, severity });
    }
  }
  // Rank high → medium → low for a sensible reading order.
  const order: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  redFlags.sort((a, b) => order[a.severity] - order[b.severity]);

  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const keyFacts: string[] = [
    `Document length: ~${words.toLocaleString()} word${words === 1 ? "" : "s"}.`,
    redFlags.length > 0
      ? `Keyword scan surfaced ${redFlags.length} term${redFlags.length === 1 ? "" : "s"} worth reviewing.`
      : "Keyword scan found none of the common red-flag terms.",
  ];

  const summary =
    "Basic keyword scan of the pasted document. This is not an AI reading — it flags common " +
    "real-estate concern terms (roof, foundation, mold, water, leak, asbestos, lien, permit, " +
    "electrical, plumbing) where they appear in the text. Add an AI key for a full plain-English " +
    "summary and severity-ranked analysis.";

  return { summary, keyFacts, redFlags, source: "demo" };
}

/* ── Entry point ── */

/**
 * Analyze a pasted document. Never throws: falls back to the honest keyword
 * scan when no key is configured or the AI path fails for any reason.
 */
export async function analyzeDocument(text: string): Promise<CounselReport> {
  const trimmed = text.slice(0, MAX_INPUT_CHARS);
  if (!hasClaudeKey()) return demoAnalysis(trimmed);
  try {
    const ai = await aiAnalysis(trimmed);
    return ai ?? demoAnalysis(trimmed);
  } catch (e) {
    // The cost-cap is a deliberate stop, not a degradation — let the route map
    // it to an honest 503 so the user knows the guard fired (rather than
    // silently getting the weaker keyword scan). Every other failure (network,
    // parse, provider hiccup) degrades gracefully to the honest keyword scan.
    if (e instanceof ClaudeCapError) throw e;
    console.error("[counsel] AI analysis failed — falling back to keyword scan:", e);
    return demoAnalysis(trimmed);
  }
}
