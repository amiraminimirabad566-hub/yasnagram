import { json, currentUser, validOrigin } from "../auth/_shared.js";

const REVIEW_TERMS = ["porn","xxx","پورن","سکس","برهنگی","برهنه","محتوای جنسی صریح"];

function needsReview(value) {
  const normalized = value.toLocaleLowerCase("fa");
  return REVIEW_TERMS.some(term => normalized.includes(term));
}

export async function onRequestGet({ env, params }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  const postId = String(params.id || "");
  const post = await env.DB.prepare("SELECT id FROM posts WHERE id=? AND status='published' AND visibility='public'").bind(postId).first();
  if (!post) return json({ error: "این پست در دسترس نیست." }, 404);
  const { results } = await env.DB.prepare(
    `SELECT c.id,c.body,c.created_at,u.username,COALESCE(p.display_name,u.username) AS display_name
     FROM comments c JOIN users u ON u.id=c.user_id
     LEFT JOIN profiles p ON p.user_id=u.id
     WHERE c.post_id=? AND c.status='published' AND u.is_active=1
     ORDER BY c.created_at ASC LIMIT 100`
  ).bind(postId).all();
  return json({ comments: results || [] });
}

export async function onRequestPost({ request, env, params }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);
  const user = await currentUser(request, env);
  if (!user) return json({ error: "برای نوشتن دیدگاه وارد حساب شو." }, 401);
  const postId = String(params.id || "");
  const post = await env.DB.prepare("SELECT id FROM posts WHERE id=? AND status='published' AND visibility='public'").bind(postId).first();
  if (!post) return json({ error: "این پست در دسترس نیست." }, 404);
  let data;
  try { data = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
  const body = String(data.body || "").trim();
  if (!body || body.length > 500) return json({ error: "دیدگاه باید بین ۱ تا ۵۰۰ نویسه باشد." }, 400);
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS total FROM comments WHERE user_id=? AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute')"
  ).bind(user.id).first();
  if ((recent?.total || 0) >= 10) return json({ error: "تعداد دیدگاه‌ها در زمان کوتاه بیش از حد مجاز است." }, 429);
  const flagged = needsReview(body);
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO comments (id,post_id,user_id,body,status) VALUES (?,?,?,?,?)")
    .bind(id,postId,user.id,body,flagged?"pending":"published").run();
  if (flagged) return json({ ok: true, status: "pending", message: "دیدگاه برای بررسی نگه داشته شد." }, 202);
  return json({ ok: true, comment: { id, body, display_name: user.display_name || user.username } }, 201);
}
