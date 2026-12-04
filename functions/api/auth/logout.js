import { json, cookie, readCookie, sha256, validOrigin } from "./_shared.js";

export async function onRequestPost({ request, env }) {
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);
  const token = readCookie(request, "yasnagram_session");
  if (token && env.DB) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha256(token)).run();
  }
  return json({ ok: true }, 200, { "set-cookie": cookie("yasnagram_session", "", 0) });
}
