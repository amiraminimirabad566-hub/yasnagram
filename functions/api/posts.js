import { json, currentUser, validOrigin } from "./auth/_shared.js";

const MAX_BODY = 1200;
const REVIEW_TERMS = [
  "porn", "xxx", "نود", "پورن", "سکس", "برهنگی", "برهنه",
  "محتوای جنسی صریح", "فیلم جنسی"
];

function needsReview(value) {
  const normalized = value.toLocaleLowerCase("fa");
  return REVIEW_TERMS.some(term => normalized.includes(term));
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  try {
    const { results } = await env.DB.prepare(
      `SELECT p.id,p.body,p.created_at,u.username,
        COALESCE(pr.display_name,u.username) AS display_name,
        (SELECT COUNT(*) FROM likes l WHERE l.post_id=p.id) AS likes_count,
        (SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id AND c.status='published') AS comments_count,
        CASE WHEN EXISTS (SELECT 1 FROM likes mine WHERE mine.post_id=p.id AND mine.user_id=?) THEN 1 ELSE 0 END AS liked
       FROM posts p
       JOIN users u ON u.id=p.user_id
       LEFT JOIN profiles pr ON pr.user_id=u.id
       WHERE p.status='published' AND p.visibility='public' AND u.is_active=1
       ORDER BY p.created_at DESC LIMIT 50`
    ).bind((await currentUser(request, env))?.id || "").all();
    return json({ posts: results || [] });
  } catch {
    return json({ error: "دریافت پست‌ها ممکن نشد." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);
  const user = await currentUser(request, env);
  if (!user) return json({ error: "برای انتشار پست ابتدا وارد حساب شو." }, 401);

  let data;
  try { data = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
  const body = String(data.body || "").trim();
  if (!body || body.length > MAX_BODY) {
    return json({ error: "متن پست باید بین ۱ تا ۱۲۰۰ نویسه باشد." }, 400);
  }

  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS total FROM posts WHERE user_id=? AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes')"
  ).bind(user.id).first();
  if ((recent?.total || 0) >= 5) {
    return json({ error: "برای جلوگیری از هرزنامه، کمی بعد دوباره پست منتشر کن." }, 429);
  }

  const flagged = needsReview(body);
  const id = crypto.randomUUID();
  const status = flagged ? "pending" : "published";
  try {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO posts (id,user_id,body,visibility,status) VALUES (?,?,?,'public',?)"
      ).bind(id, user.id, body, status),
      ...(flagged ? [env.DB.prepare(
        "INSERT INTO moderation_events (id,target_type,target_id,action,reason) VALUES (?,'post',?,'flagged','واژه یا عبارت نیازمند بازبینی خودکار')"
      ).bind(crypto.randomUUID(), id)] : []),
    ]);
    if (flagged) return json({ ok: true, status: "pending", message: "پست برای بررسی ایمنی نگه داشته شد و فعلاً عمومی نیست." }, 202);
    const post = await env.DB.prepare(
      `SELECT p.id,p.body,p.created_at,u.username,COALESCE(pr.display_name,u.username) AS display_name
       FROM posts p JOIN users u ON u.id=p.user_id
       LEFT JOIN profiles pr ON pr.user_id=u.id WHERE p.id=?`
    ).bind(id).first();
    return json({ ok: true, status: "published", post }, 201);
  } catch {
    return json({ error: "انتشار پست انجام نشد. دوباره تلاش کن." }, 500);
  }
}
