import { json, currentUser, validOrigin } from "../auth/_shared.js";

async function requireAdmin(request, env) {
  const user = await currentUser(request, env);
  if (!user) return { error: json({ error: "ابتدا وارد حساب مدیر شو." }, 401) };
  const admin = await env.DB.prepare("SELECT is_admin FROM users WHERE id=? AND is_active=1").bind(user.id).first();
  if (!admin || admin.is_admin !== 1) return { error: json({ error: "دسترسی مدیر لازم است." }, 403) };
  return { user };
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  const auth = await requireAdmin(request, env);
  if (auth.error) return auth.error;
  const { results } = await env.DB.prepare(
    `SELECT r.id,r.target_type,r.target_id,r.reason,r.details,r.status,r.created_at,
      u.username AS reporter_username
     FROM reports r JOIN users u ON u.id=r.reporter_id
     WHERE r.status IN ('pending','reviewing')
     ORDER BY r.created_at ASC LIMIT 100`
  ).all();
  return json({ reports: results || [] });
}

export async function onRequestPut({ request, env }) {
  if (!env.DB) return json({ error: "سرویس پایگاه داده هنوز راه‌اندازی نشده است." }, 503);
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);
  const auth = await requireAdmin(request, env);
  if (auth.error) return auth.error;
  let data;
  try { data = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
  const reportId = String(data.reportId || "");
  const status = String(data.status || "");
  if (!reportId || !["reviewing","actioned","dismissed"].includes(status)) {
    return json({ error: "وضعیت یا شناسه گزارش معتبر نیست." }, 400);
  }
  const report = await env.DB.prepare(
    "SELECT id,target_type,target_id FROM reports WHERE id=? AND status IN ('pending','reviewing')"
  ).bind(reportId).first();
  if (!report) return json({ error: "گزارش پیدا نشد یا قبلاً رسیدگی شده است." }, 404);

  if (status === "actioned") {
    const table = report.target_type === "post" ? "posts" : report.target_type === "comment" ? "comments" : report.target_type === "story" ? "stories" : "users";
    const column = report.target_type === "user" ? "is_active" : "status";
    const value = report.target_type === "user" ? 0 : "hidden";
    await env.DB.prepare(`UPDATE ${table} SET ${column}=? WHERE id=?`).bind(value,report.target_id).run();
    await env.DB.prepare(
      "INSERT INTO moderation_events (id,target_type,target_id,action,reason,moderator_id) VALUES (?,?,?,'hidden','رسیدگی به گزارش کاربر',?)"
    ).bind(crypto.randomUUID(),report.target_type,report.target_id,auth.user.id).run();
  }
  await env.DB.prepare(
    "UPDATE reports SET status=?,reviewed_by=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?"
  ).bind(status,auth.user.id,reportId).run();
  return json({ ok: true, status });
}
