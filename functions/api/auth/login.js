import { json, cookie, verifyPassword, createSession, publicUser, validOrigin } from "./_shared.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);

  let data;
  try { data = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
  const login = String(data.login || "").trim().toLowerCase();
  const password = String(data.password || "");
  if (!login || !password || login.length > 254 || password.length > 128) {
    return json({ error: "نام کاربری و رمز عبور را بررسی کن." }, 400);
  }

  const user = await env.DB.prepare(
    `SELECT u.id,u.username,u.email,u.is_admin,u.password_hash,p.display_name,p.bio,p.avatar_url
     FROM users u LEFT JOIN profiles p ON p.user_id=u.id
     WHERE (u.username=? COLLATE NOCASE OR u.email=? COLLATE NOCASE) AND u.is_active=1 LIMIT 1`
  ).bind(login, login).first();
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return json({ error: "نام کاربری یا رمز عبور اشتباه است." }, 401);
  }

  const token = await createSession(user.id, env);
  return json({ ok: true, user: publicUser(user) }, 200, { "set-cookie": cookie("yasnagram_session", token, 604800) });
}
