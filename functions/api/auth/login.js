import { json, cookie, verifyPassword, createSession, publicUser, validOrigin, sha256 } from "./_shared.js";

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

  const ipHash = await sha256(request.headers.get("CF-Connecting-IP") || "unknown");
  const loginHash = await sha256(login);
  const [ipAttempts, loginAttempts] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS total FROM auth_attempts WHERE ip_hash=? AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 minutes')").bind(ipHash).first(),
    env.DB.prepare("SELECT COUNT(*) AS total FROM auth_attempts WHERE login_hash=? AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 minutes')").bind(loginHash).first()
  ]);
  if ((ipAttempts?.total || 0) >= 20 || (loginAttempts?.total || 0) >= 8) {
    return json({ error: "تلاش‌های ورود بیش از حد مجاز است. ۱۵ دقیقه دیگر دوباره تلاش کن." }, 429);
  }
  await env.DB.prepare("INSERT INTO auth_attempts (id,ip_hash,login_hash) VALUES (?,?,?)")
    .bind(crypto.randomUUID(),ipHash,loginHash).run();

  const user = await env.DB.prepare(
    `SELECT u.id,u.username,u.email,u.is_admin,u.password_hash,p.display_name,p.bio,p.avatar_url
     FROM users u LEFT JOIN profiles p ON p.user_id=u.id
     WHERE (u.username=? COLLATE NOCASE OR u.email=? COLLATE NOCASE) AND u.is_active=1 LIMIT 1`
  ).bind(login, login).first();
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return json({ error: "نام کاربری یا رمز عبور اشتباه است." }, 401);
  }

  await env.DB.prepare("DELETE FROM auth_attempts WHERE login_hash=?").bind(loginHash).run();
  const token = await createSession(user.id, env);
  return json({ ok: true, user: publicUser(user) }, 200, { "set-cookie": cookie("yasnagram_session", token, 604800) });
}
