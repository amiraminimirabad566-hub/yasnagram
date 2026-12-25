import crypto from "node:crypto";

const fail = (res, status, error) => res.status(status).json({ error });
const validDescription = value =>
  value && typeof value === "object" && !Array.isArray(value) &&
  value.type === "offer" && typeof value.sdp === "string" &&
  Buffer.byteLength(JSON.stringify(value), "utf8") <= 30000;
const validAnswer = value =>
  value && typeof value === "object" && !Array.isArray(value) &&
  value.type === "answer" && typeof value.sdp === "string" &&
  Buffer.byteLength(JSON.stringify(value), "utf8") <= 30000;

function iceServersFor(userId) {
  const iceServers = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" }
  ];
  const urls = String(process.env.WEBRTC_TURN_URLS || "")
    .split(",").map(value => value.trim()).filter(Boolean);
  const secret = String(process.env.WEBRTC_TURN_SECRET || "");
  if (urls.length && secret) {
    const expiry = Math.floor(Date.now() / 1000) + 3600;
    const username = expiry + ":" + userId;
    const credential = crypto.createHmac("sha1", secret).update(username).digest("base64");
    iceServers.push({ urls, username, credential });
  }
  return iceServers;
}

export async function installCallFeatures(app, pool, requireUser) {
  await pool.query(
    "CREATE TABLE IF NOT EXISTS calls (" +
    "id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, " +
    "caller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, " +
    "callee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, " +
    "call_type VARCHAR(8) NOT NULL CHECK (call_type IN ('audio','video')), " +
    "status VARCHAR(12) NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing','accepted','declined','ended','missed')), " +
    "offer JSONB NOT NULL, answer JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), " +
    "accepted_at TIMESTAMPTZ, ended_at TIMESTAMPTZ, CHECK (caller_id <> callee_id))"
  );
  await pool.query(
    "CREATE INDEX IF NOT EXISTS calls_caller_status_idx ON calls(caller_id,status,created_at DESC)"
  );
  await pool.query(
    "CREATE INDEX IF NOT EXISTS calls_callee_status_idx ON calls(callee_id,status,created_at DESC)"
  );
  await pool.query(
    "CREATE TABLE IF NOT EXISTS call_candidates (" +
    "id BIGSERIAL PRIMARY KEY, call_id TEXT NOT NULL REFERENCES calls(id) ON DELETE CASCADE, " +
    "sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, " +
    "recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, " +
    "candidate JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())"
  );
  await pool.query(
    "CREATE INDEX IF NOT EXISTS call_candidates_recipient_idx ON call_candidates(call_id,recipient_id,id)"
  );

  app.get("/api/calls/config", requireUser, (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json({ rtcConfig: { iceServers: iceServersFor(req.user.id) } });
  });

  app.post("/api/conversations/:id/calls", requireUser, async (req, res, next) => {
    const client = await pool.connect();
    try {
      const callType = req.body?.callType;
      const offer = req.body?.offer;
      if (!["audio", "video"].includes(callType)) return fail(res, 400, "نوع تماس معتبر نیست.");
      if (!validDescription(offer)) return fail(res, 400, "اطلاعات آغاز تماس معتبر نیست.");

      const members = await pool.query(
        "SELECT user_id FROM conversation_members WHERE conversation_id=$1 ORDER BY user_id",
        [req.params.id]
      );
      if (members.rowCount !== 2 || !members.rows.some(row => row.user_id === req.user.id)) {
        return fail(res, 403, "تماس فقط در گفت‌وگوی خصوصی دونفره امکان‌پذیر است.");
      }
      const calleeId = members.rows.find(row => row.user_id !== req.user.id)?.user_id;
      if (!calleeId) return fail(res, 400, "مخاطب تماس پیدا نشد.");

      const blocked = await pool.query(
        "SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1) LIMIT 1",
        [req.user.id, calleeId]
      );
      if (blocked.rowCount) return fail(res, 403, "به‌دلیل تنظیمات مسدودسازی، تماس با این حساب امکان‌پذیر نیست.");

      await client.query("BEGIN");
      const lockIds = [req.user.id, calleeId].sort();
      for (const userId of lockIds) {
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [userId]);
      }
      const activeCall = await client.query(
        "SELECT id FROM calls WHERE status IN ('ringing','accepted') AND " +
        "(caller_id=ANY($1::text[]) OR callee_id=ANY($1::text[])) LIMIT 1",
        [lockIds]
      );
      if (activeCall.rowCount) {
        await client.query("ROLLBACK");
        return fail(res, 409, "یکی از دو نفر در تماس دیگری است.");
      }
      const recent = await client.query(
        "SELECT count(*)::int AS total FROM calls WHERE caller_id=$1 AND created_at>now()-interval '1 minute'",
        [req.user.id]
      );
      if (recent.rows[0].total >= 8) {
        await client.query("ROLLBACK");
        return fail(res, 429, "تعداد تماس‌های جدید در این دقیقه بیش از حد مجاز است.");
      }

      const callId = crypto.randomUUID();
      await client.query(
        "INSERT INTO calls(id,conversation_id,caller_id,callee_id,call_type,offer) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
        [callId, req.params.id, req.user.id, calleeId, callType, JSON.stringify(offer)]
      );
      await client.query("COMMIT");
      res.status(201).json({ ok: true, callId });
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      next(error);
    } finally {
      client.release();
    }
  });

  app.get("/api/calls/incoming", requireUser, async (req, res, next) => {
    try {
      await pool.query(
        "UPDATE calls SET status='missed',ended_at=now() WHERE status='ringing' AND created_at<now()-interval '45 seconds'"
      );
      await pool.query(
        "DELETE FROM calls WHERE status IN ('declined','ended','missed') AND ended_at<now()-interval '30 days'"
      );
      const { rows } = await pool.query(
        "SELECT c.id,c.conversation_id,c.call_type,c.created_at,u.username,p.display_name AS caller_name " +
        "FROM calls c JOIN users u ON u.id=c.caller_id JOIN profiles p ON p.user_id=u.id " +
        "WHERE c.callee_id=$1 AND c.status='ringing' AND c.created_at>now()-interval '45 seconds' " +
        "AND NOT EXISTS (SELECT 1 FROM calls busy WHERE busy.id<>c.id AND busy.status IN ('ringing','accepted') " +
        "AND (busy.caller_id=$1 OR busy.callee_id=$1)) ORDER BY c.created_at DESC LIMIT 1",
        [req.user.id]
      );
      res.set("Cache-Control", "private, no-store");
      res.json({ call: rows[0] || null });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/calls/:id", requireUser, async (req, res, next) => {
    try {
      await pool.query(
        "UPDATE calls SET status='missed',ended_at=now() WHERE id=$1 AND status='ringing' AND created_at<now()-interval '45 seconds'",
        [req.params.id]
      );
      const { rows } = await pool.query(
        "SELECT id,conversation_id,caller_id,callee_id,call_type,status,offer,answer,created_at,accepted_at,ended_at " +
        "FROM calls WHERE id=$1 AND (caller_id=$2 OR callee_id=$2)",
        [req.params.id, req.user.id]
      );
      if (!rows.length) return fail(res, 404, "تماس پیدا نشد.");
      const { rows: candidates } = await pool.query(
        "SELECT id,candidate FROM call_candidates WHERE call_id=$1 AND recipient_id=$2 ORDER BY id ASC LIMIT 150",
        [req.params.id, req.user.id]
      );
      res.set("Cache-Control", "private, no-store");
      res.json({ call: rows[0], candidates });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/calls/:id/answer", requireUser, async (req, res, next) => {
    try {
      const answer = req.body?.answer;
      if (!validAnswer(answer)) return fail(res, 400, "اطلاعات پاسخ تماس معتبر نیست.");
      const { rows } = await pool.query(
        "UPDATE calls SET answer=$1::jsonb,status='accepted',accepted_at=COALESCE(accepted_at,now()) " +
        "WHERE id=$2 AND callee_id=$3 AND status='ringing' AND created_at>now()-interval '45 seconds' " +
        "RETURNING id,status",
        [JSON.stringify(answer), req.params.id, req.user.id]
      );
      if (!rows.length) return fail(res, 409, "این تماس دیگر در دسترس نیست.");
      res.json({ ok: true, call: rows[0] });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/calls/:id/candidates", requireUser, async (req, res, next) => {
    try {
      const candidate = req.body?.candidate;
      if (!candidate || typeof candidate !== "object" || Array.isArray(candidate) ||
          Buffer.byteLength(JSON.stringify(candidate), "utf8") > 12000) {
        return fail(res, 400, "اطلاعات شبکه تماس معتبر نیست.");
      }
      const { rows } = await pool.query(
        "SELECT caller_id,callee_id,status FROM calls WHERE id=$1 AND (caller_id=$2 OR callee_id=$2)",
        [req.params.id, req.user.id]
      );
      if (!rows.length) return fail(res, 404, "تماس پیدا نشد.");
      if (!["ringing", "accepted"].includes(rows[0].status)) return fail(res, 409, "تماس فعال نیست.");
      const recipientId = rows[0].caller_id === req.user.id ? rows[0].callee_id : rows[0].caller_id;
      const inserted = await pool.query(
        "INSERT INTO call_candidates(call_id,sender_id,recipient_id,candidate) VALUES($1,$2,$3,$4::jsonb) RETURNING id",
        [req.params.id, req.user.id, recipientId, JSON.stringify(candidate)]
      );
      res.status(201).json({ ok: true, id: inserted.rows[0].id });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/calls/:id/decline", requireUser, async (req, res, next) => {
    try {
      const { rowCount } = await pool.query(
        "UPDATE calls SET status='declined',ended_at=now() WHERE id=$1 AND callee_id=$2 AND status='ringing' RETURNING id",
        [req.params.id, req.user.id]
      );
      if (!rowCount) return fail(res, 404, "تماس ورودی پیدا نشد.");
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/calls/:id/end", requireUser, async (req, res, next) => {
    try {
      const { rowCount } = await pool.query(
        "UPDATE calls SET status='ended',ended_at=now() WHERE id=$1 AND (caller_id=$2 OR callee_id=$2) AND status IN ('ringing','accepted') RETURNING id",
        [req.params.id, req.user.id]
      );
      if (!rowCount) return fail(res, 404, "تماس فعال پیدا نشد.");
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });
}
