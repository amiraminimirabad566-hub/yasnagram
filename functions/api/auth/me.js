import { json, currentUser, publicUser } from "./_shared.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false, error: "database_not_configured" }, 503);
  const user = await currentUser(request, env);
  if (!user) return json({ authenticated: false }, 200);
  return json({ authenticated: true, user: publicUser(user) });
}
