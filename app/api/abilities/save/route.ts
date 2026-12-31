import { save } from "@/lib/abilities/save";
import { IS_HOSTED_READ_ONLY, HOSTED_LIMIT } from "@/lib/runtime";

export const maxDuration = 300;
/* What a press under a piece writes (lib/abilities/save.ts). The public copy
   never reaches this: proxy.ts refuses it, and so does this. */
export async function POST(req: Request) {
  if (IS_HOSTED_READ_ONLY) return Response.json({ error: HOSTED_LIMIT }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { op?: unknown; data?: unknown } | null;
  if (typeof b?.op !== "string" || !b.data || typeof b.data !== "object") return Response.json({ error: "nothing to save" }, { status: 400 });
  try { return Response.json(await save(b.op, b.data as Record<string, unknown>)); }
  catch (e) { return Response.json({ error: e instanceof Error ? e.message : "it could not be saved" }, { status: 400 }); }
}
