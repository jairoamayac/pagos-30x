import { handlers } from "@/src/server/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handlers.currentProfile(req);
}

export async function POST(req: Request) {
  return handlers.profile(req);
}
