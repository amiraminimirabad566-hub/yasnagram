import { json, currentUser, validOrigin } from "../auth/_shared.js";

export async function onRequestPost({ request, env, params }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);
  const user = await currentUser(request, env);
  if (!user) return json({ error: "برای پسندیدن پست وارد حساب شو." }, 401);
  const postId = String(params.id || "");
  const post = await env.DB.prepare("SELECT id FROM posts WHERE id=? AND status='published' AND visibility='public'").bind(postId).first();
  if (!post) return json({ error: "این پست در دسترس نیست." }, 404);
  await env.DB.prepare("INSERT OR IGNORE INTO likes (post_id,user_id) VALUES (?,?)").bind(postId,user.id).run();
  const total = await env.DB.prepare("SELECT COUNT(*) AS total FROM likes WHERE post_id=?").bind(postId).first();
  return json({ ok: true, liked: true, likes: total?.total || 0 });
}

export async function onRequestDelete({ request, env, params }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);
  const user = await currentUser(request, env);
  if (!user) return json({ error: "برای تغییر پسندیدن وارد حساب شو." }, 401);
  const postId = String(params.id || "");
  await env.DB.prepare("DELETE FROM likes WHERE post_id=? AND user_id=?").bind(postId,user.id).run();
  const total = await env.DB.prepare("SELECT COUNT(*) AS total FROM likes WHERE post_id=?").bind(postId).first();
  return json({ ok: true, liked: false, likes: total?.total || 0 });
}
