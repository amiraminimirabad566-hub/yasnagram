import { json, cookie, hashPassword, createSession, publicUser, validOrigin } from "./_shared.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);

  let data;
  try { data = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }

  const username = String(data.username || "").trim().toLowerCase();
  const email = String(data.email || "").trim().toLowerCase();
  const password = String(data.password || "");
  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    return json({ error: "نام کاربری باید ۳ تا ۲۴ نویسه و فقط شامل حروف انگلیسی، عدد یا _ باشد." }, 400);
  }
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return json({ error: "ایمیل معتبر نیست." }, 400);
  }
  if (password.length < 10 || password.length > 128) {
    return json({ error: "رمز عبور باید حداقل ۱۰ و حداکثر ۱۲۸ نویسه باشد." }, 400);
  }

  const existing = await env.DB.prepare(
    "SELECT id FROM users WHERE username = ? COLLATE NOCASE OR (? <> '' AND email = ? COLLATE NOCASE) LIMIT 1"
  ).bind(username, email, email).first();
  if (existing) return json({ error: "این نام کاربری یا ایمیل قبلاً ثبت شده است." }, 409);

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id,username,email,password_hash) VALUES (?,?,?,?)").bind(id, username, email || null, passwordHash),
      env.DB.prepare("INSERT INTO profiles (user_id,display_name,bio) VALUES (?,?,?)").bind(id, username, ""),
    ]);
    const user = await env.DB.prepare(
      "SELECT u.id,u.username,u.email,u.is_admin,p.display_name,p.bio,p.avatar_url FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=?"
    ).bind(id).first();
    const token = await createSession(id, env);
    return json({ ok: true, user: publicUser(user) }, 201, { "set-cookie": cookie("yasnagram_session", token, 604800) });
  } catch {
    return json({ error: "ثبت‌نام انجام نشد. دوباره تلاش کن." }, 500);
  }
}
