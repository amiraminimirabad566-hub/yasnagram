// Cloudflare Pages Function: GET /api/health
// This endpoint exposes service readiness only; it never returns secrets or user data.
export async function onRequestGet({ env }) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  };

  if (!env.DB) {
    return new Response(JSON.stringify({
      ok: false,
      service: "yasnagram-api",
      database: "not_configured",
      message: "D1 binding DB has not been configured yet.",
    }), { status: 503, headers });
  }

  try {
    await env.DB.prepare("SELECT 1 AS healthy").first();
    return new Response(JSON.stringify({
      ok: true,
      service: "yasnagram-api",
      database: "connected",
    }), { status: 200, headers });
  } catch {
    return new Response(JSON.stringify({
      ok: false,
      service: "yasnagram-api",
      database: "unavailable",
    }), { status: 503, headers });
  }
}
