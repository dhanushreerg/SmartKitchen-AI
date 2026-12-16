import { checkImageAdminAuth } from "@/lib/admin-auth";
import { processRecipeImageJobs } from "@/lib/recipes/image-worker";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function limitFrom(request: Request, bodyLimit?: unknown): number {
  const fromQuery = new URL(request.url).searchParams.get("limit");
  const raw = bodyLimit ?? fromQuery;
  const parsed = typeof raw === "number" ? raw : Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(parsed)) return 2;
  return Math.max(1, Math.min(10, parsed));
}

async function handle(request: Request, bodyLimit?: unknown) {
  const auth = checkImageAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.message }, { status: auth.status });
  }
  try {
    const result = await processRecipeImageJobs({ limit: limitFrom(request, bodyLimit) });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Image job processing failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "Image job processing failed" }, { status: 500 });
  }
}

/** GET exists so scheduled cron jobs (which issue GET) can drain the queue. */
export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { limit?: unknown };
  return handle(request, body.limit);
}
