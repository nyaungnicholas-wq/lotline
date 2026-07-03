"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sparkles,
  X,
  SendHorizonal,
  ScanSearch,
  TrendingUp,
  Hammer,
  Landmark,
  Loader2,
  Settings2,
  Trash2,
  Brain,
  Home,
  Handshake,
  Wallet,
  Mic,
  MicOff,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { currency, percent, specLine } from "@/lib/format";
import { Segmented } from "@/components/ui/Field";
import { getPrefs, setPrefs, useWorkspace, type ConciergePrefs } from "@/lib/workspace";
import type { SpecialistReport } from "@/lib/ai/specialists";

/**
 * The Concierge dock (LOTLINE_AI_VISION.md, Phase 1): a floating chat panel —
 * the hybrid front door. You talk to it; it fans work out to the specialist
 * team and drops result cards that deep-link into the rich dashboards.
 * Pro/Guide is the one-brain-two-personas toggle.
 */

type Mode = "pro" | "guide";

interface Turn {
  role: "user" | "assistant";
  content: string;
  toolResults?: SpecialistReport[];
  demo?: boolean;
  /** Transient: an assistant turn currently typing in from the SSE stream. Not persisted meaningfully. */
  streaming?: boolean;
}

/** Persist the chat thread on this device so a reload keeps the conversation. */
const THREAD_KEY = "lotline:concierge-thread";
const MAX_PERSIST_TURNS = 40;

function loadThread(): Turn[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(THREAD_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is Turn => !!t && typeof t === "object" && typeof (t as Turn).content === "string")
      .slice(-MAX_PERSIST_TURNS);
  } catch {
    return [];
  }
}

function saveThread(turns: Turn[]): void {
  if (typeof window === "undefined") return;
  try {
    // Drop the transient in-progress streaming turn (and its flag) so a reload
    // mid-stream never restores a half-typed or empty assistant bubble.
    const persistable = turns
      .filter((t) => !(t.streaming && !t.content.trim()))
      .map((t) => {
        const { streaming, ...rest } = t;
        void streaming;
        return rest;
      });
    window.localStorage.setItem(THREAD_KEY, JSON.stringify(persistable.slice(-MAX_PERSIST_TURNS)));
  } catch {
    // storage full/blocked — best-effort
  }
}

/**
 * Long-term Concierge memory — durable facts about this user ("prefers ≥6% cap",
 * "avoids flood zones"), stored on-device only. The server never persists them:
 * we send the list up each turn and append any new facts it asks to remember.
 */
const MEMORY_KEY = "lotline:concierge-memory";
const MAX_MEMORY = 30;
const MAX_FACT_LEN = 160;

function loadMemory(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MEMORY_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return dedupeFacts(parsed.map((x) => String(x)));
  } catch {
    return [];
  }
}

function saveMemory(facts: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MEMORY_KEY, JSON.stringify(facts.slice(-MAX_MEMORY)));
  } catch {
    // storage full/blocked — best-effort
  }
}

/** Clean + de-dupe (case-insensitive) + cap a list of facts to the stored shape. */
function dedupeFacts(list: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const fact = raw.replace(/\s+/g, " ").trim().slice(0, MAX_FACT_LEN).trim();
    const key = fact.toLowerCase();
    if (fact && !seen.has(key)) {
      seen.add(key);
      out.push(fact);
    }
    if (out.length >= MAX_MEMORY) break;
  }
  return out;
}

type Focus = NonNullable<ConciergePrefs["focus"]>;

const FOCUS_LABEL: Record<Focus, string> = {
  homebuyer: "Homebuyer",
  investor: "Investor",
  flipper: "Flipper",
};

/** Focus-tuned quick chips (used on a property page when the profile says investor/flipper). */
const FOCUS_CHIPS: Record<"investor" | "flipper", string[]> = {
  investor: [
    "Run the numbers as a rental",
    "What's the cap rate and cash flow?",
    "Is it priced right vs. the comps?",
    "What condition is it in?",
  ],
  flipper: [
    "What's the flip margin after the remodel?",
    "What would the remodel cost, and the ARV?",
    "Is it priced right vs. the comps?",
    "Who owns it and what's the tax bill?",
  ],
};

/** True when the saved profile has anything worth sending/showing. */
function hasAnyPrefs(p: ConciergePrefs | null): p is ConciergePrefs {
  return !!p && !!(p.market || p.budgetMax || p.focus || p.notes);
}

const CHIPS: Record<Mode, { withProperty: string[]; without: string[] }> = {
  pro: {
    withProperty: [
      "Tell me everything about this property",
      "Is it priced right vs. the comps?",
      "Run the investment numbers",
      "What condition is it in?",
      "Who owns it and what's the tax bill?",
    ],
    without: ["What can you do?", "How do I open a property workup?"],
  },
  guide: {
    withProperty: [
      "What's this home really worth?",
      "What would it cost me per month?",
      "Is this a good deal?",
      "What shape is it in?",
    ],
    without: ["What can you help me with?", "Walk me through buying a home"],
  },
};

function usePropertyId(): string | null {
  const pathname = usePathname();
  const m = pathname?.match(/^\/property\/([^/]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

function ReportCard({ report, propertyId }: { report: SpecialistReport; propertyId: string | null }) {
  const base = propertyId ? `/property/${encodeURIComponent(propertyId)}` : "";
  const card = "rounded-xl border border-white/10 bg-white/[0.03] p-3";
  const head = "flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-teal-300";
  const row = "mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted";
  const big = "font-semibold tnum text-paper";
  switch (report.kind) {
    case "appraiser":
      return (
        <Link href={`${base}#comps`} className={cn(card, "block transition-colors hover:border-teal-500/40")}>
          <div className={head}><ScanSearch className="h-3.5 w-3.5" aria-hidden />Appraiser</div>
          <div className={row}>
            <span>Reconciled <span className={big}>{currency(report.reconciledValue)}</span></span>
            <span>{report.compCount} comps</span>
            <span>{currency(report.medianPricePerSqft)}/sqft median</span>
          </div>
        </Link>
      );
    case "analyst":
      return (
        <Link href={`${base}#investment`} className={cn(card, "block transition-colors hover:border-teal-500/40")}>
          <div className={head}><TrendingUp className="h-3.5 w-3.5" aria-hidden />Analyst</div>
          <div className={row}>
            <span>Cap <span className={big}>{percent(report.capRate, 1)}</span></span>
            <span>CF <span className={big}>{currency(report.monthlyCashFlow)}/mo</span></span>
            <span>{report.grade.label}</span>
          </div>
        </Link>
      );
    case "inspector":
      return (
        <Link href={`${base}#remodel`} className={cn(card, "block transition-colors hover:border-teal-500/40")}>
          <div className={head}><Hammer className="h-3.5 w-3.5" aria-hidden />Inspector</div>
          <div className={row}>
            <span>Condition <span className={big}>{report.conditionScore}/100</span></span>
            <span>{report.recommendedScopes.length} scopes</span>
            <span>≈ <span className={big}>{currency(report.remodel.mid)}</span></span>
            <span>ARV <span className={big}>{currency(report.remodel.arv)}</span></span>
          </div>
        </Link>
      );
    case "records":
      return (
        <Link href={`${base}#taxes`} className={cn(card, "block transition-colors hover:border-teal-500/40")}>
          <div className={head}><Landmark className="h-3.5 w-3.5" aria-hidden />Records</div>
          <div className={row}>
            {report.owner ? <span>{report.owner.name}</span> : <span>Owner not on file</span>}
            {report.apn && <span>APN {report.apn}</span>}
            {report.latestTax && <span>Tax {currency(report.latestTax.taxAmount)}</span>}
          </div>
        </Link>
      );
    case "closer":
      return (
        <div className={card}>
          <div className={head}><Handshake className="h-3.5 w-3.5" aria-hidden />Closer</div>
          {report.suggestedOffer != null && (
            <div className={row}>
              <span>Suggested offer <span className={big}>{currency(report.suggestedOffer)}</span></span>
              {report.listVsValue && (
                <span>
                  vs. list {currency(report.listVsValue.listPrice)}
                  {Math.abs(report.listVsValue.deltaPct) >= 0.02 &&
                    ` (${percent(Math.abs(report.listVsValue.deltaPct), 1)} ${report.listVsValue.deltaPct > 0 ? "over" : "under"} value)`}
                </span>
              )}
            </div>
          )}
          {report.talkingPoints.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {report.talkingPoints.map((p, i) => (
                <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-muted">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-400/80" aria-hidden />
                  <span className="flex-1">{p}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    case "lender":
      return (
        <div className={card}>
          <div className={head}><Wallet className="h-3.5 w-3.5" aria-hidden />Lender</div>
          {report.maxHomePrice > 0 ? (
            <>
              <div className={row}>
                <span>Max home price <span className={big}>{currency(report.maxHomePrice)}</span></span>
                <span>Housing budget <span className={big}>{currency(report.monthlyBudget)}/mo</span></span>
              </div>
              <div className="mt-1.5 text-[11px] leading-relaxed text-faint">{report.assumptions}</div>
            </>
          ) : (
            <div className="mt-1.5 text-xs text-muted">{report.assumptions}</div>
          )}
        </div>
      );
    case "search":
      return (
        <div className={card}>
          <div className={head}>
            <Home className="h-3.5 w-3.5" aria-hidden />
            Scout — {report.count} {report.count === 1 ? "home" : "homes"} in {report.query}
          </div>
          {report.results.length === 0 ? (
            <div className="mt-1.5 text-xs text-muted">
              No matching homes found — try a different city or loosen the filters.
            </div>
          ) : (
            <div className="mt-2 space-y-1.5">
              {report.results.map((r) => (
                <Link
                  key={r.id}
                  href={`/property/${encodeURIComponent(r.id)}`}
                  prefetch={false}
                  className="block rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 transition-colors hover:border-teal-500/40"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-medium text-paper">{r.line1}</span>
                    <span className="shrink-0 text-xs font-semibold tnum text-teal-300">{currency(r.price)}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-muted">
                    <span>{r.city}, {r.state}</span>
                    <span aria-hidden>·</span>
                    <span className="tnum">{specLine(r.beds, r.baths, r.sqft)}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      );
  }
}

export function ConciergeDock() {
  const [open, setOpen] = useState(false);
  // Lazy init from localStorage is hydration-safe here: mode-dependent DOM only
  // renders after the panel is opened by interaction.
  const [mode, setMode] = useState<Mode>(() => {
    if (typeof window === "undefined") return "pro";
    return window.localStorage.getItem("lotline-concierge-mode") === "guide" ? "guide" : "pro";
  });
  // Lazy-init from localStorage so a reload keeps the thread. Hydration-safe:
  // the thread only renders inside the panel, which opens on interaction.
  const [turns, setTurnsRaw] = useState<Turn[]>(loadThread);
  // Memoized so it's stable across renders (callbacks below list it as a dep).
  const setTurns = useCallback<typeof setTurnsRaw>(
    (update) =>
      setTurnsRaw((prev) => {
        const next = typeof update === "function" ? (update as (p: Turn[]) => Turn[])(prev) : update;
        saveThread(next);
        return next;
      }),
    [],
  );
  const clearThread = () => {
    setTurnsRaw([]);
    saveThread([]);
  };
  // Long-term memory: lazy-init from localStorage (hydration-safe — the memory
  // panel only renders inside the dock, which opens on interaction).
  const [memory, setMemory] = useState<string[]>(loadMemory);
  const [memoryOpen, setMemoryOpen] = useState(false);
  /** Merge newly-remembered facts into on-device memory (de-duped + capped). */
  const rememberFacts = useCallback((facts: string[]) => {
    if (!facts.length) return;
    setMemory((prev) => {
      const next = dedupeFacts([...prev, ...facts]);
      // Only persist/re-render when something actually changed.
      if (next.length === prev.length && next.every((f, i) => f === prev[i])) return prev;
      saveMemory(next);
      return next;
    });
  }, []);
  const forgetAllMemory = () => {
    setMemory([]);
    saveMemory([]);
    setMemoryOpen(false);
  };
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  // Reactive, hydration-safe view of the saved profile (prefs-dependent DOM
  // only renders inside the panel, which opens by interaction).
  const { prefs } = useWorkspace();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [draft, setDraft] = useState({ city: "", state: "", budget: "", focus: "" as "" | Focus, notes: "" });
  const propertyId = usePropertyId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  /* ── Voice input: browser Web Speech API (no API key, no external service) ── */
  // Feature-detected via a lazy initializer. Hydration-safe like `mode`/`turns`
  // above: the mic only renders inside the composer, which lives in the panel
  // that opens on interaction (after hydration), so a server/client mismatch on
  // this flag can never surface a hydration warning.
  const [voiceSupported] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const w = window as any;
      return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
    } catch {
      return false;
    }
  });
  const [listening, setListening] = useState(false);
  // Live recognition instance while a session is active. Typed loosely because
  // the Web Speech API isn't in the standard DOM lib types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  // Stop any active recognition when the panel closes (mic shouldn't outlive the UI).
  useEffect(() => {
    if (open) return;
    try {
      recognitionRef.current?.stop?.();
    } catch {
      // best-effort
    }
  }, [open]);

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop?.();
    } catch {
      // best-effort
    }
    setListening(false);
  }, []);

  const startListening = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const w = window as any;
      const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (!SR) return;
      // Reuse isn't reliable across browsers — build a fresh instance each start.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rec: any = new SR();
      rec.lang = "en-US";
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rec.onresult = (event: any) => {
        try {
          let transcript = "";
          for (let i = 0; i < event.results.length; i++) {
            transcript += event.results[i][0]?.transcript ?? "";
          }
          // Set the input; the user still reviews and presses send.
          if (transcript.trim()) setInput(transcript.trim().slice(0, 2000));
        } catch {
          // malformed result — ignore
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
      inputRef.current?.focus();
    } catch {
      // getUserMedia blocked / not-allowed / already running — fail quietly
      setListening(false);
    }
  }, []);

  const toggleListening = useCallback(() => {
    if (listening) stopListening();
    else startListening();
  }, [listening, startListening, stopListening]);

  const changeMode = (m: Mode) => {
    setMode(m);
    window.localStorage.setItem("lotline-concierge-mode", m);
  };

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const togglePrefsEditor = () => {
    if (!prefsOpen) {
      const p = getPrefs();
      setDraft({
        city: p?.market?.city ?? "",
        state: p?.market?.state ?? "",
        budget: p?.budgetMax ? String(p.budgetMax) : "",
        focus: p?.focus ?? "",
        notes: p?.notes ?? "",
      });
    }
    setPrefsOpen((v) => !v);
  };

  const savePrefsDraft = () => {
    const city = draft.city.trim().slice(0, 40);
    const state = draft.state.trim().toUpperCase();
    const budget = Number(draft.budget);
    const next: ConciergePrefs = {
      market: city && /^[A-Z]{2}$/.test(state) ? { city, state } : undefined,
      budgetMax: Number.isFinite(budget) && budget > 0 ? Math.round(budget) : undefined,
      focus: draft.focus || undefined,
      notes: draft.notes.trim().slice(0, 200) || undefined,
    };
    setPrefs(next); // useWorkspace re-renders with the saved value
    setPrefsOpen(false);
  };

  /** Shape of the concierge turn payload — shared by the stream `done` event and the plain fallback. */
  type ConciergeReply = {
    reply?: string;
    toolResults?: SpecialistReport[];
    demo?: boolean;
    error?: string;
    remembered?: string[];
  };

  /** Apply a finished turn: remember facts, then attach reply text + cards + demo flag. */
  const applyReply = useCallback(
    (data: ConciergeReply) => {
      if (Array.isArray(data.remembered) && data.remembered.length) {
        rememberFacts(data.remembered);
      }
      const content =
        data.reply ??
        (data.error === "rate_limited"
          ? "Easy — give me a few seconds between questions."
          : "Something went wrong. Try again.");
      setTurns((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        // Fold into the streamed in-progress assistant turn if it's still open;
        // otherwise (fallback path) append a fresh assistant turn.
        if (last && last.role === "assistant" && last.streaming) {
          next[next.length - 1] = {
            role: "assistant",
            content,
            toolResults: data.toolResults,
            demo: data.demo,
          };
        } else {
          next.push({ role: "assistant", content, toolResults: data.toolResults, demo: data.demo });
        }
        return next;
      });
    },
    [rememberFacts, setTurns],
  );

  /** Plain (non-streaming) turn — the fallback when SSE isn't available or errors. */
  const sendPlain = useCallback(
    async (payload: object) => {
      const res = await fetch("/api/concierge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as ConciergeReply;
      applyReply(data);
    },
    [applyReply],
  );

  const send = useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || busy) return;
      setInput("");
      setBusy(true);
      const nextTurns: Turn[] = [...turns, { role: "user" as const, content: q }];
      setTurns(nextTurns);
      const payload = {
        messages: nextTurns.map((t) => ({ role: t.role, content: t.content })).slice(-12),
        propertyId,
        mode,
        ...(hasAnyPrefs(prefs) ? { prefs } : {}),
        ...(memory.length ? { memory } : {}),
      };
      // Open an empty, streaming assistant turn that the SSE chunks type into.
      setTurns((prev) => [...prev, { role: "assistant", content: "", streaming: true }]);
      try {
        const res = await fetch("/api/concierge/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const reader = res.body?.getReader();
        if (!res.ok || !reader) throw new Error("no stream");

        const decoder = new TextDecoder();
        let buffer = "";
        let done = false;
        // Read the SSE stream: parse `data:` frames, append chunk text to the
        // open assistant turn (typing effect), and finalize on the done event.
        // The done frame's result.reply is the source of truth for the text.
        for (;;) {
          const { value, done: streamDone } = await reader.read();
          if (streamDone) break;
          buffer += decoder.decode(value, { stream: true });
          // Frames are separated by a blank line ("\n\n").
          let sep: number;
          while ((sep = buffer.indexOf("\n\n")) !== -1) {
            const frame = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            const line = frame.split("\n").find((l) => l.startsWith("data:"));
            if (!line) continue;
            let evt: { type?: string; text?: string; result?: ConciergeReply; error?: string };
            try {
              evt = JSON.parse(line.slice(5).trim());
            } catch {
              continue;
            }
            if (evt.type === "chunk" && typeof evt.text === "string") {
              const piece = evt.text;
              setTurns((prev) => {
                const nxt = [...prev];
                const last = nxt[nxt.length - 1];
                if (last && last.role === "assistant" && last.streaming) {
                  nxt[nxt.length - 1] = { ...last, content: last.content + piece };
                }
                return nxt;
              });
            } else if (evt.type === "done" && evt.result) {
              applyReply(evt.result);
              done = true;
            } else if (evt.type === "error") {
              throw new Error(evt.error || "stream_error");
            }
          }
        }
        if (!done) throw new Error("stream_incomplete");
      } catch {
        // Streaming failed — drop any partial streamed turn and fall back to the
        // plain /api/concierge call so the user still gets a full answer.
        setTurns((prev) => {
          const last = prev[prev.length - 1];
          return last && last.role === "assistant" && last.streaming ? prev.slice(0, -1) : prev;
        });
        try {
          await sendPlain(payload);
        } catch {
          setTurns((prev) => [
            ...prev,
            { role: "assistant", content: "I couldn't reach the server — try again." },
          ]);
        }
      } finally {
        setBusy(false);
      }
    },
    [busy, turns, propertyId, mode, prefs, memory, applyReply, sendPlain, setTurns],
  );

  const focus = prefs?.focus;
  const chips =
    propertyId && (focus === "investor" || focus === "flipper")
      ? FOCUS_CHIPS[focus]
      : propertyId
        ? CHIPS[mode].withProperty
        : CHIPS[mode].without;

  const personalizedHint = hasAnyPrefs(prefs)
    ? [prefs.market ? `${prefs.market.city}, ${prefs.market.state}` : null, focus ? FOCUS_LABEL[focus] : null]
        .filter(Boolean)
        .join(" · ")
    : "";

  const fieldCls =
    "h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-paper placeholder:text-faint focus:border-teal-500/50 focus:outline-none";

  return (
    <>
      {/* launcher */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? "Close the Concierge" : "Open the Concierge"}
        aria-expanded={open}
        className={cn(
          "no-print fixed bottom-5 right-5 z-[60] grid h-14 w-14 place-items-center rounded-full",
          "bg-gradient-to-r from-teal-500 to-azure-500 text-ink-950 shadow-[0_14px_48px_-10px_rgba(20,184,166,0.75)]",
          "transition-transform hover:scale-105 cursor-pointer",
        )}
      >
        {open ? <X className="h-6 w-6" aria-hidden /> : <Sparkles className="h-6 w-6" aria-hidden />}
      </button>

      {/* panel */}
      {open && (
        <div
          role="dialog"
          aria-label="Lotline Concierge"
          className="no-print fixed bottom-24 right-5 z-[60] flex h-[min(640px,calc(100dvh-8rem))] w-[min(420px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl glass-strong shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)]"
        >
          {/* header */}
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-teal-500/15 text-teal-300">
                <Sparkles className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <div className="text-sm font-semibold text-paper">Concierge</div>
                <div className="text-[11px] text-faint">
                  {propertyId ? "Working this property" : "Your AI property team"}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Segmented<Mode>
                ariaLabel="Concierge mode"
                options={[
                  { value: "pro", label: "Pro" },
                  { value: "guide", label: "Guide" },
                ]}
                value={mode}
                onChange={changeMode}
              />
              <button
                type="button"
                onClick={togglePrefsEditor}
                aria-label="Concierge preferences"
                aria-expanded={prefsOpen}
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition-colors cursor-pointer",
                  prefsOpen
                    ? "border-teal-500/40 bg-teal-500/12 text-teal-300"
                    : "border-white/10 bg-white/[0.03] text-muted hover:border-teal-500/40 hover:text-paper",
                )}
              >
                <Settings2 className="h-4 w-4" aria-hidden />
              </button>
              {memory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMemoryOpen((v) => !v)}
                  aria-label={`Memory — ${memory.length} remembered ${memory.length === 1 ? "fact" : "facts"}`}
                  aria-expanded={memoryOpen}
                  title="What the Concierge remembers about you"
                  className={cn(
                    "flex h-9 shrink-0 items-center gap-1 rounded-xl border px-2 text-[11px] font-medium transition-colors cursor-pointer",
                    memoryOpen
                      ? "border-teal-500/40 bg-teal-500/12 text-teal-300"
                      : "border-white/10 bg-white/[0.03] text-muted hover:border-teal-500/40 hover:text-paper",
                  )}
                >
                  <Brain className="h-4 w-4" aria-hidden />
                  <span className="tnum">{memory.length}</span>
                </button>
              )}
              {turns.length > 0 && (
                <button
                  type="button"
                  onClick={clearThread}
                  aria-label="Clear conversation"
                  title="Clear conversation"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.03] text-muted transition-colors hover:border-risk/40 hover:text-risk cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          </div>

          {/* personalization hint */}
          {personalizedHint && !prefsOpen && !memoryOpen && (
            <div className="border-b border-white/10 px-4 py-1.5 text-[11px] text-faint">
              Personalized: <span className="text-teal-300/90">{personalizedHint}</span>
            </div>
          )}

          {/* memory viewer — durable facts the Concierge remembers (on-device only) */}
          {memoryOpen && (
            <div className="space-y-2 border-b border-white/10 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint">
                  <Brain className="h-3.5 w-3.5 text-teal-300" aria-hidden />
                  Long-term memory — saved on this device
                </div>
                {memory.length > 0 && (
                  <button
                    type="button"
                    onClick={forgetAllMemory}
                    className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-muted transition-colors hover:text-risk cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    Forget all
                  </button>
                )}
              </div>
              {memory.length === 0 ? (
                <div className="text-xs text-faint">
                  Nothing remembered yet. Tell me a standing rule — like a minimum cap rate or a market you&apos;re
                  buying in — and I&apos;ll keep it for next time.
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {memory.map((fact, i) => (
                    <li
                      key={`${i}-${fact}`}
                      className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs leading-relaxed text-muted"
                    >
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-400/80" aria-hidden />
                      <span className="flex-1">{fact}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* prefs editor */}
          {prefsOpen && (
            <div className="space-y-2 border-b border-white/10 px-4 py-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-faint">
                Your profile — saved on this device, personalizes every answer
              </div>
              <div className="flex gap-2">
                <input
                  value={draft.city}
                  onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value.slice(0, 40) }))}
                  placeholder="Market city"
                  aria-label="Market city"
                  className={cn(fieldCls, "flex-1")}
                />
                <input
                  value={draft.state}
                  onChange={(e) => setDraft((d) => ({ ...d, state: e.target.value.slice(0, 2) }))}
                  placeholder="ST"
                  aria-label="Market state (two letters)"
                  maxLength={2}
                  className={cn(fieldCls, "w-16 uppercase")}
                />
              </div>
              <div className="flex gap-2">
                <input
                  value={draft.budget}
                  onChange={(e) => setDraft((d) => ({ ...d, budget: e.target.value.replace(/[^0-9]/g, "") }))}
                  placeholder="Budget max ($)"
                  aria-label="Budget max in dollars"
                  inputMode="numeric"
                  className={cn(fieldCls, "flex-1 tnum")}
                />
                <select
                  value={draft.focus}
                  onChange={(e) => setDraft((d) => ({ ...d, focus: e.target.value as "" | Focus }))}
                  aria-label="Focus"
                  className={cn(fieldCls, "w-36 appearance-none [&>option]:bg-ink-950")}
                >
                  <option value="">No focus</option>
                  <option value="homebuyer">Homebuyer</option>
                  <option value="investor">Investor</option>
                  <option value="flipper">Flipper</option>
                </select>
              </div>
              <input
                value={draft.notes}
                onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value.slice(0, 200) }))}
                placeholder="Notes (e.g. needs ADU potential, good schools)"
                aria-label="Notes"
                maxLength={200}
                className={fieldCls}
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPrefsOpen(false)}
                  className="rounded-xl px-3 py-2 text-xs text-muted transition-colors hover:text-paper cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={savePrefsDraft}
                  className="rounded-xl bg-gradient-to-r from-teal-500 to-azure-500 px-3.5 py-2 text-xs font-semibold text-ink-950 transition-transform hover:scale-[1.02] cursor-pointer"
                >
                  Save profile
                </button>
              </div>
            </div>
          )}

          {/* thread */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {turns.length === 0 && (
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-sm leading-relaxed text-muted">
                {mode === "pro"
                  ? "One question, whole team: I dispatch the Appraiser, Analyst, Inspector, and Records specialists in parallel and hand you the merged answer."
                  : "Ask me anything about a home — what it's worth, what it costs monthly, what shape it's in. I'll explain it without the jargon."}
              </div>
            )}
            {turns.map((t, i) => {
              // Don't render an empty streaming turn — the "Dispatching…" line
              // covers the wait until the first chunk arrives.
              if (t.role === "assistant" && t.streaming && !t.content) return null;
              return (
              <div key={i} className={cn("flex flex-col gap-2", t.role === "user" && "items-end")}>
                <div
                  className={cn(
                    "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
                    t.role === "user"
                      ? "bg-gradient-to-r from-teal-500/20 to-azure-500/20 text-paper"
                      : "border border-white/10 bg-white/[0.03] text-muted",
                  )}
                >
                  {t.content}
                  {t.role === "assistant" && t.streaming && (
                    <span className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 animate-pulse bg-teal-300/80 align-middle" aria-hidden />
                  )}
                </div>
                {t.role === "assistant" && t.toolResults && t.toolResults.length > 0 && (
                  <div className="w-full space-y-2">
                    {t.toolResults.map((r, j) => (
                      <ReportCard key={j} report={r} propertyId={propertyId} />
                    ))}
                  </div>
                )}
                {t.role === "assistant" && t.demo && (
                  <span className="text-[10px] uppercase tracking-wider text-warn/80">
                    Demo concierge — scripted reasoning, real math. Add a Claude or NVIDIA key to go live.
                  </span>
                )}
              </div>
              );
            })}
            {/* Show the "dispatching" line only until the streamed reply starts typing. */}
            {busy && !turns.some((t) => t.role === "assistant" && t.streaming && t.content) && (
              <div className="flex items-center gap-2 text-xs text-faint">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                Dispatching specialists…
              </div>
            )}
          </div>

          {/* chips */}
          <div className="flex gap-2 overflow-x-auto border-t border-white/10 px-4 py-2.5">
            {chips.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => send(c)}
                disabled={busy}
                className="shrink-0 rounded-full border border-white/12 bg-white/[0.03] px-3 py-1.5 text-xs text-muted transition-colors hover:border-teal-500/40 hover:text-paper cursor-pointer disabled:opacity-50"
              >
                {c}
              </button>
            ))}
          </div>

          {/* composer */}
          <form
            className="flex items-center gap-2 border-t border-white/10 px-3 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              stopListening();
              send(input);
            }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                listening ? "Listening…" : propertyId ? "Ask about this property…" : "Ask your property team…"
              }
              aria-label="Message the Concierge"
              className="h-11 flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-sm text-paper placeholder:text-faint focus:border-teal-500/50 focus:outline-none"
            />
            {/* Voice input — only rendered when the browser supports the Web Speech API */}
            {voiceSupported && (
              <button
                type="button"
                onClick={toggleListening}
                disabled={busy}
                aria-label={listening ? "Stop voice input" : "Start voice input"}
                aria-pressed={listening}
                title={listening ? "Stop listening" : "Speak your message"}
                className={cn(
                  "relative grid h-11 w-11 shrink-0 place-items-center rounded-xl border transition-colors cursor-pointer disabled:opacity-40",
                  listening
                    ? "border-teal-500/50 bg-teal-500/15 text-teal-300"
                    : "border-white/10 bg-white/[0.04] text-muted hover:border-teal-500/40 hover:text-paper",
                )}
              >
                {listening ? <MicOff className="h-4.5 w-4.5" aria-hidden /> : <Mic className="h-4.5 w-4.5" aria-hidden />}
                {listening && (
                  <span
                    aria-hidden
                    className="absolute inset-0 rounded-xl ring-2 ring-teal-400/60 animate-pulse"
                  />
                )}
              </button>
            )}
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-r from-teal-500 to-azure-500 text-ink-950 transition-opacity disabled:opacity-40 cursor-pointer"
            >
              <SendHorizonal className="h-4.5 w-4.5" aria-hidden />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
