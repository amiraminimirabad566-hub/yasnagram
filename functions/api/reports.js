import { json, currentUser, validOrigin } from "./auth/_shared.js";

const TYPES = new Set(["post","comment","story","user"]);
const REASONS = new Set(["sexual","harassment","hate","spam","violence","other"]);

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);
  const user = await currentUser(request, env);
  if (!user) return json({ error: "برای گزارش محتوا ابتدا وارد حساب شو." }, 401);

  let data;
  try { data = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
  const targetType = String(data.targetType || "");
  const targetId = String(data.targetId || "");
  const reason = String(data.reason || "other");
  const details = String(data.details || "").trim().slice(0,1000);
  if (!TYPES.has(targetType) || !targetId || targetId.length > 100 || !REASONS.has(reason)) {
    return json({ error: "اطلاعات گزارش معتبر نیست." }, 400);
  }

  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS total FROM reports WHERE reporter_id=? AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')"
  ).bind(user.id).first();
  if ((recent?.total || 0) >= 5) return json({ error: "تعداد گزارش‌ها در یک ساعت بیش از حد مجاز است." }, 429);

  const table = targetType === "post" ? "posts" : targetType === "comment" ? "comments" : targetType === "story" ? "stories" : "users";
  const target = await env.DB.prepare(`SELECT id FROM ${table} WHERE id=?`).bind(targetId).first();
  if (!target) return json({ error: "محتوای موردنظر پیدا نشد." }, 404);

  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO reports (id,reporter_id,target_type,target_id,reason,details) VALUES (?,?,?,?,?,?)"
  ).bind(id,user.id,targetType,targetId,reason,details).run();
  return json({ ok: true, message: "گزارش برای بررسی تیم ایمنی ثبت شد." }, 201);
}
