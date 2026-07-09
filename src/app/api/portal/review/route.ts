import { NextResponse } from "next/server";
import { setSubmissionStatus } from "@/lib/data/submissions";

/**
 * POST /api/portal/review — approve/reject an agent submission.
 * Body: { id, action: "approve" | "reject" }
 *
 * This is the operator/moderation surface for an INTERNAL/brokerage deployment
 * (DATA_STRATEGY.md §9b profile). It is gated by PORTAL_REVIEW_KEY, which MUST be
 * set — requests must carry it in the x-portal-key header. Fails closed: if the
 * key is not configured, the endpoint rejects everything (no anonymous approvals).
 */
export async function POST(request: Request) {
  const requiredKey = process.env.PORTAL_REVIEW_KEY;
  if (!requiredKey || request.headers.get("x-portal-key") !== requiredKey) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { id?: unknown; action?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const id = String(body.id ?? "").slice(0, 60);
  const action = body.action === "approve" ? "approved" : body.action === "reject" ? "rejected" : null;
  if (!id || !action) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const sub = await setSubmissionStatus(id, action);
  if (!sub) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true, id: sub.id, status: sub.status });
}
