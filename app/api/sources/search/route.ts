import { listConnections, SOURCE_BY_ID, type SourceId } from "@/lib/connections";
import { searchConnected, MEDIUMS, type Medium } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

/**
 * GET /api/sources/search?q=…&limit=…&source=…
 *
 * Searches every CONNECTED source at once and returns normalised candidates.
 * The work happens in lib/sources.ts (searchConnected) — the same call the
 * agent's search_outside tool makes, so a search means one thing everywhere.
 *
 * Nothing here writes. Candidates are a pool to look at, and the archive is
 * only ever written through an accepted proposal.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const only = url.searchParams.get("source") as SourceId | null;
  const medium = (MEDIUMS as string[]).includes(url.searchParams.get("medium") ?? "")
    ? url.searchParams.get("medium") as Medium
    : null;
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 12));
  /* going on from before: ?at=arena:60,met:24 asks only those, each from its own mark */
  const at = Object.fromEntries((url.searchParams.get("at") ?? "").split(",").map((x) => x.split(":")).filter(([id, n]) => SOURCE_BY_ID.has(id as SourceId) && Number(n) >= 0 && Number(n) < 5000).map(([id, n]) => [id, Math.trunc(Number(n))])) as Partial<Record<SourceId, number>>, asked = Object.keys(at) as SourceId[];
  if (!q) return Response.json({ error: "a query is required" }, { status: 400 });

  if (only && !listConnections().some((c) => c.id === only && c.status !== "off")) {
    return Response.json({ error: "that source is not connected" }, { status: 400 });
  }
  if (!listConnections().some((c) => c.status !== "off")) {
    return Response.json({ error: "no sources are connected yet" }, { status: 400 });
  }

  /* a period of creation in years, either end open: ?from=1920&to=1959 */
  const yr = (k: string) => { const n = Math.trunc(Number(url.searchParams.get(k))); return Number.isFinite(n) && n > 0 ? n : null; };
  const years = yr("from") != null || yr("to") != null ? { from: yr("from"), to: yr("to") } : null;
  const { results, searched, failed, unfaceted, consumed, exhausted } = await searchConnected(q, { limit, only, medium, years, ...(asked.length ? { offsets: at, allow: asked } : {}) });

  return Response.json({
    query: q,
    ...(unfaceted.length ? { filters_not_applied_at: unfaceted } : {}),
    searched: searched.length,
    found: results.length,
    keepable: results.filter((r) => r.keepable).length,
    results: asked.length ? results.map(({ preview: _p, ...r }) => r) : results,
    ...(asked.length ? { consumed, exhausted } : {}),
    failed: failed.map((f) => ({ ...f, name: SOURCE_BY_ID.get(f.source)?.name ?? f.source })),
  });
}
