import { handlers } from "@/src/server/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handlers.revokeStatement(req, await ctx.params);
}
