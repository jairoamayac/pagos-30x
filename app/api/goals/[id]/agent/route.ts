import { handlers } from "@/src/server/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handlers.goalAgent(req, await ctx.params);
}
