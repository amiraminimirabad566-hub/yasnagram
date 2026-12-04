import { json, currentUser, validOrigin } from "./auth/_shared.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  const user = await currentUser(request, env);
  if (!user) return json({ error: "برای دیدن نمایه وارد حساب شو." }, 401);
  return json({ user: {
    id: user.id,
    username: user.username,
    displayName: user.display_name || user.username,
    bio: user.bio || "",
    avatarUrl: user.avatar_url || null,
    isAdmin: user.is_admin === 1
  }});
}

export async function onRequestPut({ request, env }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);
  const user = await currentUser(request, env);
  if (!user) return json({ error: "برای ویرایش نمایه وارد حساب شو." }, 401);
  let data;
  try { data = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
  const displayName = String(data.displayName || "").trim();
  const bio = String(data.bio || "").trim();
  if (!displayName || displayName.length > 32 || bio.length > 120) {
    return json({ error: "نام نمایشی باید ۱ تا ۳۲ و معرفی باید حداکثر ۱۲۰ نویسه باشد." }, 400);
  }
  await env.DB.prepare(
    "UPDATE profiles SET display_name=?,bio=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id=?"
  ).bind(displayName,bio,user.id).run();
  return json({ ok: true, user: { id:user.id,username:user.username,displayName,bio,avatarUrl:user.avatar_url||null,isAdmin:user.is_admin===1 } });
}
