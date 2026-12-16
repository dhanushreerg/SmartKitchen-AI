import { timingSafeEqual } from "crypto";

/**
 * Protection for image-generation admin endpoints.
 *
 * The app currently has no user login system (single demo chef), so admin
 * actions use a shared secret instead:
 * - browsers / scripts send `x-image-admin-token: <IMAGE_ADMIN_TOKEN>`
 * - Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` automatically
 *
 * When neither secret is configured, admin routes work in development/test
 * only and refuse to serve in production — never silently open.
 */
export type AdminAuthResult = { ok: true } | { ok: false; status: number; message: string };

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function checkImageAdminAuth(request: Request): AdminAuthResult {
  const adminToken = process.env.IMAGE_ADMIN_TOKEN;
  const cronSecret = process.env.CRON_SECRET;

  const headerToken = request.headers.get("x-image-admin-token") ?? "";
  if (adminToken && headerToken && safeEqual(headerToken, adminToken)) {
    return { ok: true };
  }

  const authorization = request.headers.get("authorization") ?? "";
  if (cronSecret && authorization.startsWith("Bearer ") && safeEqual(authorization.slice(7), cronSecret)) {
    return { ok: true };
  }

  if (!adminToken && !cronSecret && process.env.NODE_ENV !== "production") {
    return { ok: true };
  }

  if (process.env.NODE_ENV === "production" && !adminToken && !cronSecret) {
    return {
      ok: false,
      status: 503,
      message: "Image admin access is not configured (set IMAGE_ADMIN_TOKEN)",
    };
  }

  return { ok: false, status: 401, message: "Unauthorized: missing or invalid image admin token" };
}
