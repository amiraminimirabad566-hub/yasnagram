import crypto from "node:crypto";

const id = () => crypto.randomUUID();
const fail = (res, status, error) => res.status(status).json({ error });
const clean = (value, max = 4000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const validOrigin = req => !!req.get("origin") && req.get("origin") === `${req.protocol}://${req.get("host")}`;

export async function installSocialFeatures(app, pool, requireUser) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS saved_posts(
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      collection_name TEXT NOT NULL DEFAULT 'عمومی',
      PRIMARY KEY(user_id, post_id)
    );
    ALTER TABLE saved_posts ADD COLUMN IF NOT EXISTS collection_name TEXT NOT NULL DEFAULT 'عمومی';
    CREATE TABLE IF NOT EXISTS blocks(
      blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(blocker_id, blocked_id),
      CHECK(blocker_id <> blocked_id)
    );
    CREATE INDEX IF NOT EXISTS messages_conversation_created_idx ON messages(conversation_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON notifications(user_id, created_at DESC);
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS title VARCHAR(80);
    CREATE TABLE IF NOT EXISTS message_reads(
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(message_id,user_id)
    );
    CREATE INDEX IF NOT EXISTS message_reads_user_idx ON message_reads(user_id,read_at DESC);
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_id TEXT REFERENCES messages(id) ON DELETE SET NULL;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
    CREATE TABLE IF NOT EXISTS message_reactions(message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,reaction VARCHAR(16) NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(message_id,user_id));
    CREATE INDEX IF NOT EXISTS message_reactions_message_idx ON message_reactions(message_id);
  `);


  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT false;
    CREATE TABLE IF NOT EXISTS hashtags(tag VARCHAR(40) PRIMARY KEY,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS post_hashtags(post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,tag VARCHAR(40) NOT NULL REFERENCES hashtags(tag) ON DELETE CASCADE,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(post_id,tag));
    CREATE INDEX IF NOT EXISTS post_hashtags_tag_idx ON post_hashtags(tag,created_at DESC);
    CREATE TABLE IF NOT EXISTS post_views(post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(post_id,user_id));
    CREATE INDEX IF NOT EXISTS post_views_user_idx ON post_views(user_id,viewed_at DESC);
    CREATE OR REPLACE FUNCTION yasna_notify_story_mentions() RETURNS trigger AS $yasna_story_mentions$
    DECLARE mention_username TEXT; mentioned_id TEXT;
    BEGIN
      FOR mention_username IN
        SELECT DISTINCT lower((match)[1])
        FROM regexp_matches(COALESCE(NEW.text,''), '@([a-zA-Z0-9_]{3,24})', 'g') AS matches(match)
      LOOP
        SELECT id INTO mentioned_id FROM users WHERE username=mention_username AND is_active=true;
        IF mentioned_id IS NOT NULL AND mentioned_id<>NEW.user_id THEN
          INSERT INTO notifications(id,user_id,actor_id,kind,target_id)
          VALUES(gen_random_uuid()::text,mentioned_id,NEW.user_id,'mention_story',NEW.id);
        END IF;
        mentioned_id := NULL;
      END LOOP;
      RETURN NEW;
    END;
    $yasna_story_mentions$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS yasna_stories_mentions_notify ON stories;
    CREATE TRIGGER yasna_stories_mentions_notify AFTER INSERT ON stories FOR EACH ROW EXECUTE FUNCTION yasna_notify_story_mentions();

    CREATE OR REPLACE FUNCTION yasna_sync_post_hashtags() RETURNS trigger AS $$
    BEGIN
      DELETE FROM post_hashtags WHERE post_id=NEW.id;
      INSERT INTO hashtags(tag)
      SELECT DISTINCT lower((match)[1]) FROM regexp_matches(COALESCE(NEW.body,''), '#([[:alnum:]_آ-ی]{2,40})', 'g') AS matches(match)
      ON CONFLICT(tag) DO NOTHING;
      INSERT INTO post_hashtags(post_id,tag)
      SELECT NEW.id,lower((match)[1]) FROM regexp_matches(COALESCE(NEW.body,''), '#([[:alnum:]_آ-ی]{2,40})', 'g') AS matches(match)
      ON CONFLICT(post_id,tag) DO NOTHING;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS yasna_posts_hashtags_sync ON posts;
    CREATE TRIGGER yasna_posts_hashtags_sync AFTER INSERT OR UPDATE OF body ON posts FOR EACH ROW EXECUTE FUNCTION yasna_sync_post_hashtags();
    CREATE OR REPLACE FUNCTION yasna_notify_mentions() RETURNS trigger AS $$
    DECLARE mention_username TEXT; mentioned_id TEXT; notification_kind TEXT;
    BEGIN
      IF NEW.status IS DISTINCT FROM 'published' THEN RETURN NEW; END IF;
      notification_kind := CASE WHEN TG_TABLE_NAME='posts' THEN 'mention_post' ELSE 'mention_comment' END;
      FOR mention_username IN
        SELECT DISTINCT lower((match)[1]) FROM regexp_matches(COALESCE(NEW.body,''), '@([a-zA-Z0-9_]{3,24})', 'g') AS matches(match)
      LOOP
        SELECT id INTO mentioned_id FROM users WHERE username=mention_username AND is_active=true;
        IF mentioned_id IS NOT NULL AND mentioned_id<>NEW.user_id THEN
          INSERT INTO notifications(id,user_id,actor_id,kind,target_id) VALUES(gen_random_uuid()::text,mentioned_id,NEW.user_id,notification_kind,NEW.id);
        END IF;
        mentioned_id := NULL;
      END LOOP;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS yasna_posts_mentions_notify ON posts;
    CREATE TRIGGER yasna_posts_mentions_notify AFTER INSERT OR UPDATE OF body,status ON posts FOR EACH ROW EXECUTE FUNCTION yasna_notify_mentions();
    DROP TRIGGER IF EXISTS yasna_comments_mentions_notify ON comments;
    CREATE TRIGGER yasna_comments_mentions_notify AFTER INSERT ON comments FOR EACH ROW EXECUTE FUNCTION yasna_notify_mentions();
    INSERT INTO hashtags(tag)
    SELECT DISTINCT lower((match)[1]) FROM posts p,regexp_matches(COALESCE(p.body,''), '#([[:alnum:]_آ-ی]{2,40})', 'g') AS matches(match)
    WHERE p.status='published' ON CONFLICT(tag) DO NOTHING;
    INSERT INTO post_hashtags(post_id,tag)
    SELECT DISTINCT p.id,lower((match)[1]) FROM posts p,regexp_matches(COALESCE(p.body,''), '#([[:alnum:]_آ-ی]{2,40})', 'g') AS matches(match)
    WHERE p.status='published' ON CONFLICT(post_id,tag) DO NOTHING;
  `);


  app.put("/api/admin/users/:id/verification", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      if(!req.user.is_admin) return fail(res,403,"فقط مدیر می‌تواند نشان تأیید را تغییر دهد.");
      if(typeof req.body?.verified!=="boolean") return fail(res,400,"وضعیت تأیید معتبر نیست.");
      const {rows}=await pool.query("UPDATE users SET is_verified=$1 WHERE id=$2 AND is_active=true RETURNING id,username,is_verified",[req.body.verified,req.params.id]);
      if(!rows.length) return fail(res,404,"کاربر پیدا نشد.");
      res.json({ok:true,user:rows[0]});
    } catch(e) { next(e); }
  });

  app.get("/api/users/:id", async (req, res, next) => {
    try {
      const me = await pool.query("SELECT id FROM users WHERE id=$1 AND is_active=true", [req.params.id]);
      if (!me.rowCount) return fail(res, 404, "کاربر پیدا نشد.");
      const viewer = req.headers.cookie ? await (async () => {
        const token = req.headers.cookie.split(";").map(x => x.trim()).find(x => x.startsWith("yasnagram_session="))?.slice(18);
        if (!token) return null;
        const { rows } = await pool.query("SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>now()", [crypto.createHash("sha256").update(decodeURIComponent(token)).digest("hex")]);
        return rows[0]?.user_id || null;
      })() : null;
      const { rows } = await pool.query(`
        SELECT u.id,u.username,u.is_verified,p.display_name,p.bio,p.avatar_url,p.website,p.is_private,
          (SELECT count(*)::int FROM posts WHERE user_id=u.id AND status='published') posts_count,
          (SELECT count(*)::int FROM follows WHERE followed_id=u.id AND status='accepted') followers_count,
          (SELECT count(*)::int FROM follows WHERE follower_id=u.id AND status='accepted') following_count,
          (SELECT status FROM follows WHERE follower_id=$2 AND followed_id=u.id) follow_status,
          EXISTS(SELECT 1 FROM blocks WHERE blocker_id=u.id AND blocked_id=$2) blocked_viewer,
          EXISTS(SELECT 1 FROM blocks WHERE blocker_id=$2 AND blocked_id=u.id) blocked_by_viewer
        FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=$1 AND u.is_active=true
      `, [req.params.id, viewer]);
      const user = rows[0];
      if (!user) return fail(res,404,"کاربر پیدا نشد.");
      if (user.blocked_viewer || user.blocked_by_viewer) return fail(res,403,"این نمایه در دسترس نیست.");
      if (user.is_private && user.id !== viewer && user.follow_status !== "accepted") {
        return res.json({ user: { ...user, bio: "", avatar_url: null }, private: true, posts: [] });
      }
      const posts = await pool.query(`
        SELECT p.id,p.body,p.created_at,p.pinned_at,
          (SELECT count(*)::int FROM likes l WHERE l.post_id=p.id) likes_count,
          EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=$2) liked
        FROM posts p WHERE p.user_id=$1 AND p.status='published'
        ORDER BY p.pinned_at DESC NULLS LAST,p.created_at DESC LIMIT 30
      `, [req.params.id, viewer]);
      res.json({ user, private: false, posts: posts.rows });
    } catch (e) { next(e); }
  });

  app.get("/api/users/:id/follow-status", requireUser, async (req,res,next) => {
    try {
      const { rows } = await pool.query("SELECT status FROM follows WHERE follower_id=$1 AND followed_id=$2", [req.user.id, req.params.id]);
      res.json({ status: rows[0]?.status || "none" });
    } catch(e) { next(e); }
  });

  const readViewer = async req => {
    const token = req.headers.cookie?.split(";").map(x => x.trim()).find(x => x.startsWith("yasnagram_session="))?.slice(18);
    if (!token) return null;
    try {
      const { rows } = await pool.query("SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>now()", [crypto.createHash("sha256").update(decodeURIComponent(token)).digest("hex")]);
      return rows[0]?.user_id || null;
    } catch { return null; }
  };

  const listFollowUsers = async (req,res,next,kind) => {
    try {
      const viewer = await readViewer(req);
      const target = await pool.query("SELECT u.id,p.is_private FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=$1 AND u.is_active=true", [req.params.id]);
      if (!target.rowCount) return fail(res,404,"کاربر پیدا نشد.");
      if (viewer && viewer !== req.params.id) {
        const blocked = await pool.query("SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)", [viewer,req.params.id]);
        if (blocked.rowCount) return fail(res,403,"این فهرست در دسترس نیست.");
      }
      if (target.rows[0].is_private && viewer !== req.params.id) {
        if (!viewer) return fail(res,401,"برای دیدن این فهرست وارد حساب شو.");
        const accepted = await pool.query("SELECT 1 FROM follows WHERE follower_id=$1 AND followed_id=$2 AND status='accepted'", [viewer,req.params.id]);
        if (!accepted.rowCount) return fail(res,403,"برای دیدن این فهرست باید این حساب را دنبال کنی.");
      }
      const column = kind === "followers" ? "f.followed_id" : "f.follower_id";
      const other = kind === "followers" ? "f.follower_id" : "f.followed_id";
      const sql = "SELECT u.id,u.username,p.display_name,f.created_at FROM follows f JOIN users u ON u.id="+other+" JOIN profiles p ON p.user_id=u.id WHERE "+column+"=$1 AND f.status='accepted' AND u.is_active=true AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$2)) ORDER BY f.created_at DESC LIMIT 100";
      const { rows } = await pool.query(sql, [req.params.id,viewer]);
      res.json({ users: rows });
    } catch(e) { next(e); }
  };

  app.get("/api/users/:id/followers", (req,res,next) => listFollowUsers(req,res,next,"followers"));
  app.get("/api/users/:id/following", (req,res,next) => listFollowUsers(req,res,next,"following"));

  app.delete("/api/users/:id/follow", requireUser, async (req,res,next) => {
    try {
      if (!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      await pool.query("DELETE FROM follows WHERE follower_id=$1 AND followed_id=$2", [req.user.id, req.params.id]);
      res.json({ ok:true, status:"none" });
    } catch(e) { next(e); }
  });

  app.get("/api/follow-requests", requireUser, async (req,res,next) => {
    try {
      const { rows } = await pool.query(`
        SELECT f.follower_id id,u.username,p.display_name,f.created_at
        FROM follows f JOIN users u ON u.id=f.follower_id JOIN profiles p ON p.user_id=u.id
        WHERE f.followed_id=$1 AND f.status='pending' ORDER BY f.created_at DESC LIMIT 50
      `, [req.user.id]);
      res.json({ requests: rows });
    } catch(e) { next(e); }
  });

  app.post("/api/follow-requests/:id/accept", requireUser, async (req,res,next) => {
    try {
      if (!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const result = await pool.query("UPDATE follows SET status='accepted' WHERE follower_id=$1 AND followed_id=$2 AND status='pending' RETURNING follower_id", [req.params.id, req.user.id]);
      if (!result.rowCount) return fail(res,404,"درخواست دنبال‌کردن پیدا نشد.");
      await pool.query("INSERT INTO notifications(id,user_id,actor_id,kind,target_id) VALUES($1,$2,$3,'follow_accepted',$4)", [id(), req.params.id, req.user.id, req.user.id]);
      res.json({ ok:true });
    } catch(e) { next(e); }
  });

  app.post("/api/posts/:id/save", requireUser, async (req,res,next) => {
    try {
      if (!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const exists = await pool.query("SELECT id FROM posts WHERE id=$1 AND status='published'", [req.params.id]);
      if (!exists.rowCount) return fail(res,404,"پست پیدا نشد.");
      const collection = clean(req.body?.collectionName || "عمومی", 40) || "عمومی";
      await pool.query("INSERT INTO saved_posts(user_id,post_id,collection_name) VALUES($1,$2,$3) ON CONFLICT(user_id,post_id) DO UPDATE SET collection_name=EXCLUDED.collection_name", [req.user.id, req.params.id, collection]);
      res.json({ ok:true, saved:true, collectionName:collection });
    } catch(e) { next(e); }
  });

  app.delete("/api/posts/:id/save", requireUser, async (req,res,next) => {
    try {
      if (!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      await pool.query("DELETE FROM saved_posts WHERE user_id=$1 AND post_id=$2", [req.user.id, req.params.id]);
      res.json({ ok:true, saved:false });
    } catch(e) { next(e); }
  });

  app.get("/api/saved/collections", requireUser, async (req,res,next) => {
    try {
      const { rows } = await pool.query("SELECT collection_name,count(*)::int post_count FROM saved_posts s JOIN posts p ON p.id=s.post_id WHERE s.user_id=$1 AND p.status='published' GROUP BY collection_name ORDER BY collection_name", [req.user.id]);
      res.json({ collections: rows });
    } catch(e) { next(e); }
  });

  app.get("/api/saved", requireUser, async (req,res,next) => {
    try {
      const { rows } = await pool.query(`
        SELECT p.id,p.body,p.created_at,s.collection_name,u.username,pr.display_name,
          (SELECT count(*)::int FROM likes l WHERE l.post_id=p.id) likes_count,
          EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=$1) liked
        FROM saved_posts s JOIN posts p ON p.id=s.post_id
        JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
        WHERE s.user_id=$1 AND p.status='published' ORDER BY s.created_at DESC LIMIT 100
      `, [req.user.id]);
      res.json({ posts: rows });
    } catch(e) { next(e); }
  });

  app.post("/api/users/:id/block", requireUser, async (req,res,next) => {
    try {
      if (!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      if (req.params.id === req.user.id) return fail(res,400,"نمی‌توانی خودت را مسدود کنی.");
      const exists = await pool.query("SELECT id FROM users WHERE id=$1 AND is_active=true", [req.params.id]);
      if (!exists.rowCount) return fail(res,404,"کاربر پیدا نشد.");
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("INSERT INTO blocks(blocker_id,blocked_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [req.user.id,req.params.id]);
        await client.query("DELETE FROM follows WHERE (follower_id=$1 AND followed_id=$2) OR (follower_id=$2 AND followed_id=$1)", [req.user.id,req.params.id]);
        await client.query("COMMIT");
      } catch(e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
      res.json({ ok:true, blocked:true });
    } catch(e) { next(e); }
  });

  app.delete("/api/users/:id/block", requireUser, async (req,res,next) => {
    try {
      if (!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      await pool.query("DELETE FROM blocks WHERE blocker_id=$1 AND blocked_id=$2", [req.user.id,req.params.id]);
      res.json({ ok:true, blocked:false });
    } catch(e) { next(e); }
  });

  app.get("/api/blocks", requireUser, async (req,res,next) => {
    try {
      const { rows } = await pool.query(`
        SELECT u.id,u.username,p.display_name FROM blocks b
        JOIN users u ON u.id=b.blocked_id JOIN profiles p ON p.user_id=u.id
        WHERE b.blocker_id=$1 ORDER BY b.created_at DESC
      `, [req.user.id]);
      res.json({ users: rows });
    } catch(e) { next(e); }
  });


  // One-to-one WebRTC voice/video calls. Signaling is authenticated and scoped
  // to the two members of an existing private conversation.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS voice_calls(
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      caller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      callee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      call_type VARCHAR(8) NOT NULL CHECK(call_type IN ('audio','video')),
      status VARCHAR(16) NOT NULL DEFAULT 'ringing' CHECK(status IN ('ringing','active','declined','ended','missed')),
      offer JSONB NOT NULL,
      answer JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ended_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS voice_calls_callee_status_idx ON voice_calls(callee_id,status,created_at DESC);
    CREATE INDEX IF NOT EXISTS voice_calls_conversation_created_idx ON voice_calls(conversation_id,created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS voice_calls_one_live_per_conversation
      ON voice_calls(conversation_id) WHERE status IN ('ringing','active');
    CREATE TABLE IF NOT EXISTS voice_call_candidates(
      id TEXT PRIMARY KEY,
      call_id TEXT NOT NULL REFERENCES voice_calls(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      candidate JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS voice_call_candidates_call_idx ON voice_call_candidates(call_id,created_at);
  `);

  const validCallDescription = value =>
    value && typeof value === "object" &&
    ["offer","answer"].includes(value.type) &&
    typeof value.sdp === "string" && value.sdp.length > 0 && value.sdp.length <= 24000
      ? { type:value.type, sdp:value.sdp } : null;

  app.get("/api/calls/incoming", requireUser, async (req,res,next) => {
    try {
      await pool.query("UPDATE voice_calls SET status='missed',ended_at=now(),updated_at=now() WHERE callee_id=$1 AND status='ringing' AND created_at<now()-interval '45 seconds'",[req.user.id]);
      const { rows } = await pool.query(`
        SELECT c.id,c.conversation_id,c.call_type,c.created_at,
          u.username,p.display_name caller_name
        FROM voice_calls c
        JOIN users u ON u.id=c.caller_id
        JOIN profiles p ON p.user_id=u.id
        WHERE c.callee_id=$1 AND c.status='ringing'
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=c.caller_id) OR (b.blocker_id=c.caller_id AND b.blocked_id=$1))
        ORDER BY c.created_at DESC LIMIT 1
      `,[req.user.id]);
      res.json({ call:rows[0]||null });
    } catch(e) { next(e); }
  });

  app.post("/api/conversations/:id/calls", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const callType=req.body?.callType==="video"?"video":req.body?.callType==="audio"?"audio":"";
      const offer=validCallDescription(req.body?.offer);
      if(!callType||!offer||offer.type!=="offer") return fail(res,400,"اطلاعات شروع تماس معتبر نیست.");
      const members=await pool.query(`
        SELECT cm.user_id FROM conversation_members cm
        WHERE cm.conversation_id=$1 ORDER BY cm.user_id
      `,[req.params.id]);
      if(members.rowCount!==2||!members.rows.some(m=>m.user_id===req.user.id)) return fail(res,403,"تماس فقط در گفت‌وگوی خصوصی دونفره امکان‌پذیر است.");
      const calleeId=members.rows.find(m=>m.user_id!==req.user.id)?.user_id;
      const blocked=await pool.query("SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)",[req.user.id,calleeId]);
      if(blocked.rowCount) return fail(res,403,"به‌دلیل تنظیمات مسدودسازی امکان تماس وجود ندارد.");
      await pool.query("UPDATE voice_calls SET status='missed',ended_at=now(),updated_at=now() WHERE conversation_id=$1 AND status='ringing' AND created_at<now()-interval '45 seconds'",[req.params.id]);
      const active=await pool.query("SELECT id FROM voice_calls WHERE conversation_id=$1 AND status IN ('ringing','active') LIMIT 1",[req.params.id]);
      if(active.rowCount) return fail(res,409,"در این گفت‌وگو تماس دیگری در جریان است.");
      const callId=id();
      await pool.query("INSERT INTO voice_calls(id,conversation_id,caller_id,callee_id,call_type,offer) VALUES($1,$2,$3,$4,$5,$6::jsonb)",[callId,req.params.id,req.user.id,calleeId,callType,JSON.stringify(offer)]);
      res.status(201).json({ok:true,callId,status:"ringing"});
    } catch(e) { if(e.code==="23505") return fail(res,409,"در این گفت‌وگو تماس دیگری در جریان است."); next(e); }
  });

  app.get("/api/calls/:id", requireUser, async (req,res,next) => {
    try {
      const result=await pool.query(`
        SELECT id,conversation_id,caller_id,callee_id,call_type,status,offer,answer,created_at
        FROM voice_calls WHERE id=$1 AND (caller_id=$2 OR callee_id=$2)
      `,[req.params.id,req.user.id]);
      if(!result.rowCount) return fail(res,404,"تماس پیدا نشد.");
      const call=result.rows[0];
      if(call.status==="ringing"&&new Date(call.created_at).getTime()<Date.now()-45000){
        await pool.query("UPDATE voice_calls SET status='missed',ended_at=now(),updated_at=now() WHERE id=$1 AND status='ringing'",[call.id]);
        call.status="missed";
      }
      const candidates=await pool.query("SELECT id,candidate FROM voice_call_candidates WHERE call_id=$1 AND sender_id<>$2 ORDER BY created_at ASC LIMIT 256",[call.id,req.user.id]);
      res.json({call,candidates:candidates.rows});
    } catch(e) { next(e); }
  });

  app.post("/api/calls/:id/answer", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const answer=validCallDescription(req.body?.answer);
      if(!answer||answer.type!=="answer") return fail(res,400,"پاسخ تماس معتبر نیست.");
      const result=await pool.query("UPDATE voice_calls SET answer=$1::jsonb,status='active',updated_at=now() WHERE id=$2 AND callee_id=$3 AND status='ringing' AND created_at>now()-interval '45 seconds' RETURNING id",[JSON.stringify(answer),req.params.id,req.user.id]);
      if(!result.rowCount) return fail(res,409,"این تماس دیگر در دسترس نیست.");
      res.json({ok:true,status:"active"});
    } catch(e) { next(e); }
  });

  app.post("/api/calls/:id/candidates", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const c=req.body?.candidate;
      if(!c||typeof c!=="object"||typeof c.candidate!=="string"||!c.candidate.length||c.candidate.length>4096||
         (c.sdpMid!==null&&c.sdpMid!==undefined&&typeof c.sdpMid!=="string")||
         (c.sdpMLineIndex!==null&&c.sdpMLineIndex!==undefined&&!Number.isInteger(c.sdpMLineIndex))) return fail(res,400,"داده اتصال تماس معتبر نیست.");
      const member=await pool.query("SELECT id FROM voice_calls WHERE id=$1 AND (caller_id=$2 OR callee_id=$2) AND status IN ('ringing','active')",[req.params.id,req.user.id]);
      if(!member.rowCount) return fail(res,404,"تماس فعال پیدا نشد.");
      const count=await pool.query("SELECT count(*)::int total FROM voice_call_candidates WHERE call_id=$1",[req.params.id]);
      if(count.rows[0].total>=256) return fail(res,429,"تعداد داده‌های اتصال این تماس بیش از حد مجاز است.");
      await pool.query("INSERT INTO voice_call_candidates(id,call_id,sender_id,candidate) VALUES($1,$2,$3,$4::jsonb)",[id(),req.params.id,req.user.id,JSON.stringify({candidate:c.candidate,sdpMid:c.sdpMid??null,sdpMLineIndex:c.sdpMLineIndex??null,usernameFragment:c.usernameFragment??null})]);
      res.status(201).json({ok:true});
    } catch(e) { next(e); }
  });

  app.post("/api/calls/:id/decline", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const result=await pool.query("UPDATE voice_calls SET status='declined',ended_at=now(),updated_at=now() WHERE id=$1 AND callee_id=$2 AND status='ringing' RETURNING id",[req.params.id,req.user.id]);
      if(!result.rowCount) return fail(res,404,"تماس ورودی پیدا نشد.");
      res.json({ok:true});
    } catch(e) { next(e); }
  });

  app.post("/api/calls/:id/end", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const result=await pool.query("UPDATE voice_calls SET status='ended',ended_at=now(),updated_at=now() WHERE id=$1 AND (caller_id=$2 OR callee_id=$2) AND status IN ('ringing','active') RETURNING id",[req.params.id,req.user.id]);
      if(!result.rowCount) return fail(res,404,"تماس فعالی پیدا نشد.");
      res.json({ok:true});
    } catch(e) { next(e); }
  });

  app.get("/api/conversations", requireUser, async (req,res,next) => {
    try {
      const { rows } = await pool.query(`
        SELECT c.id,c.title,c.created_at,
          COALESCE(c.title, string_agg(DISTINCT p.display_name, '، ' ORDER BY p.display_name)) conversation_name,
          count(DISTINCT cm.user_id)::int member_count,
          (SELECT m.body FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC LIMIT 1) last_message,
          (SELECT m.created_at FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC LIMIT 1) last_message_at,
          (SELECT count(*)::int FROM messages m
            WHERE m.conversation_id=c.id AND m.sender_id<>$1
              AND NOT EXISTS(SELECT 1 FROM message_reads mr WHERE mr.message_id=m.id AND mr.user_id=$1)) unread_count
        FROM conversations c
        JOIN conversation_members mine ON mine.conversation_id=c.id AND mine.user_id=$1
        JOIN conversation_members cm ON cm.conversation_id=c.id
        JOIN users u ON u.id=cm.user_id
        JOIN profiles p ON p.user_id=u.id
        WHERE NOT EXISTS(
          SELECT 1 FROM conversation_members other
          JOIN blocks b ON (b.blocker_id=$1 AND b.blocked_id=other.user_id) OR (b.blocker_id=other.user_id AND b.blocked_id=$1)
          WHERE other.conversation_id=c.id AND other.user_id<>$1
        )
        GROUP BY c.id
        ORDER BY COALESCE((SELECT max(created_at) FROM messages WHERE conversation_id=c.id),c.created_at) DESC
        LIMIT 50
      `, [req.user.id]);
      res.json({ conversations: rows });
    } catch(e) { next(e); }
  });

  app.post("/api/conversations", requireUser, async (req,res,next) => {
    try {
      if (!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const usernames = Array.isArray(req.body.usernames)
        ? [...new Set(req.body.usernames.map(x => clean(x,24).toLowerCase()).filter(Boolean))]
        : [clean(req.body.username,24).toLowerCase()].filter(Boolean);
      if (!usernames.length || usernames.length > 20) return fail(res,400,"برای گفت‌وگو یک تا ۲۰ کاربر انتخاب کن.");
      const { rows: people } = await pool.query(
        "SELECT id,username FROM users WHERE username=ANY($1::text[]) AND is_active=true",
        [usernames]
      );
      if (people.length !== usernames.length) return fail(res,404,"یک یا چند کاربر پیدا نشدند.");
      const ids = [...new Set([req.user.id,...people.map(x=>x.id)])];
      if (ids.length < 2) return fail(res,400,"برای ساخت گفت‌وگو حداقل یک عضو دیگر لازم است.");
      const blocked = await pool.query(
        "SELECT 1 FROM blocks WHERE (blocker_id=ANY($1::text[]) AND blocked_id=ANY($1::text[]))",
        [ids]
      );
      if (blocked.rowCount) return fail(res,403,"بین اعضای انتخاب‌شده محدودیت مسدودسازی وجود دارد.");
      const isGroup = ids.length > 2;
      const title = isGroup ? clean(req.body.title,80) || "گروه جدید" : null;
      const client = await pool.connect();
      let conversationId;
      try {
        await client.query("BEGIN");
        if (!isGroup) {
          const existing = await client.query(`
            SELECT c.id FROM conversations c
            JOIN conversation_members a ON a.conversation_id=c.id AND a.user_id=$1
            JOIN conversation_members b ON b.conversation_id=c.id AND b.user_id=$2
            WHERE (SELECT count(*) FROM conversation_members WHERE conversation_id=c.id)=2
            LIMIT 1
          `, [ids[0],ids[1]]);
          conversationId = existing.rows[0]?.id;
        }
        if (!conversationId) {
          conversationId = id();
          await client.query("INSERT INTO conversations(id,title) VALUES($1,$2)", [conversationId,title]);
          for (const memberId of ids) {
            await client.query("INSERT INTO conversation_members(conversation_id,user_id) VALUES($1,$2)", [conversationId,memberId]);
          }
        }
        await client.query("COMMIT");
      } catch(e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
      res.status(201).json({ ok:true, conversationId, group:isGroup, title });
    } catch(e) { next(e); }
  });

  app.get("/api/conversations/:id/messages", requireUser, async (req,res,next) => {
    try {
      const member = await pool.query("SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2", [req.params.id,req.user.id]);
      if (!member.rowCount) return fail(res,404,"گفت‌وگو پیدا نشد.");
      await pool.query(`
        INSERT INTO message_reads(message_id,user_id)
        SELECT id,$2 FROM messages WHERE conversation_id=$1 AND sender_id<>$2 AND deleted_at IS NULL
        ON CONFLICT(message_id,user_id) DO NOTHING
      `, [req.params.id,req.user.id]);
      const { rows } = await pool.query(`
        SELECT m.id,m.body,m.created_at,m.edited_at,m.deleted_at,m.sender_id,m.media_type,m.reply_to_id,
          u.username,p.display_name,parent.body reply_body,
          EXISTS(SELECT 1 FROM message_reads mr WHERE mr.message_id=m.id AND mr.user_id=$2) read_by_me,
          EXISTS(SELECT 1 FROM message_reads mr WHERE mr.message_id=m.id AND mr.user_id<>m.sender_id) read_by_other,
          COALESCE((SELECT json_agg(json_build_object('reaction',r.reaction,'count',r.total,'mine',r.mine)) FROM (
            SELECT reaction,count(*)::int total,bool_or(user_id=$2) mine FROM message_reactions WHERE message_id=m.id GROUP BY reaction
          ) r),'[]'::json) reactions
        FROM messages m JOIN users u ON u.id=m.sender_id JOIN profiles p ON p.user_id=u.id
        LEFT JOIN messages parent ON parent.id=m.reply_to_id
        WHERE m.conversation_id=$1 ORDER BY m.created_at ASC LIMIT 200
      `, [req.params.id,req.user.id]);
      res.json({ messages: rows });
    } catch(e) { next(e); }
  });

  app.get("/api/conversations/:id/messages/:messageId/media", requireUser, async (req,res,next) => {
    try {
      const { rows } = await pool.query(`
        SELECT m.media_type,m.media_data FROM messages m
        JOIN conversation_members cm ON cm.conversation_id=m.conversation_id
        WHERE m.id=$1 AND m.conversation_id=$2 AND cm.user_id=$3 AND m.media_data IS NOT NULL
      `, [req.params.messageId,req.params.id,req.user.id]);
      if (!rows.length) return res.status(404).end();
      res.set("Content-Type",rows[0].media_type);
      res.set("Cache-Control","private, no-store");
      res.set("X-Content-Type-Options","nosniff");
      res.send(rows[0].media_data);
    } catch(e) { next(e); }
  });

  app.post("/api/conversations/:id/messages", requireUser, async (req,res,next) => {
    try {
      if (!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const body = clean(req.body?.body,4000);
      const mediaType = clean(req.body?.mediaType,40);
      const encoded = clean(req.body?.mediaBase64,7*1024*1024);
      const imageTypes=["image/jpeg","image/png","image/webp"],audioTypes=["audio/webm","audio/ogg","audio/mp4","audio/mpeg","audio/wav"];
      if (!body && !encoded) return fail(res,400,"متن یا فایل پیام را وارد کن.");
      if (encoded && (![...imageTypes,...audioTypes].includes(mediaType) || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))) return fail(res,400,"فرمت فایل پیام معتبر نیست.");
      const media = encoded ? Buffer.from(encoded,"base64") : null;
      if (media && (!media.length || media.length > 5*1024*1024)) return fail(res,413,"حجم فایل پیام باید حداکثر ۵ مگابایت باشد.");
      const member = await pool.query(`
        SELECT 1 FROM conversation_members mine
        JOIN conversation_members other ON other.conversation_id=mine.conversation_id AND other.user_id<>mine.user_id
        WHERE mine.conversation_id=$1 AND mine.user_id=$2
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=mine.user_id AND b.blocked_id=other.user_id) OR (b.blocker_id=other.user_id AND b.blocked_id=mine.user_id))
      `, [req.params.id,req.user.id]);
      if (!member.rowCount) return fail(res,404,"گفت‌وگو در دسترس نیست.");
      const replyToId=clean(req.body?.replyToId,80)||null;
      if(replyToId){
        const parent=await pool.query("SELECT id FROM messages WHERE id=$1 AND conversation_id=$2 AND deleted_at IS NULL",[replyToId,req.params.id]);
        if(!parent.rowCount) return fail(res,404,"پیام موردنظر برای پاسخ پیدا نشد.");
      }
      const { rows } = await pool.query("INSERT INTO messages(id,conversation_id,sender_id,body,media_type,media_data,reply_to_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,body,created_at,media_type,reply_to_id", [id(),req.params.id,req.user.id,body,media?mediaType:null,media,replyToId]);
      const recipients = await pool.query("SELECT user_id FROM conversation_members WHERE conversation_id=$1 AND user_id<>$2", [req.params.id,req.user.id]);
      for (const recipient of recipients.rows) {
        await pool.query("INSERT INTO notifications(id,user_id,actor_id,kind,target_id) VALUES($1,$2,$3,'message',$4)", [id(),recipient.user_id,req.user.id,req.params.id]);
      }
      res.status(201).json({ message: rows[0] });
    } catch(e) { next(e); }
  });

  app.patch("/api/conversations/:id/messages/:messageId", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const body=clean(req.body?.body,4000);if(!body)return fail(res,400,"متن پیام نمی‌تواند خالی باشد.");
      const result=await pool.query("UPDATE messages SET body=$1,edited_at=now() WHERE id=$2 AND conversation_id=$3 AND sender_id=$4 AND deleted_at IS NULL RETURNING id,body,edited_at",[body,req.params.messageId,req.params.id,req.user.id]);
      if(!result.rowCount)return fail(res,404,"پیام قابل ویرایش پیدا نشد.");
      res.json({ok:true,message:result.rows[0]});
    } catch(e) { next(e); }
  });

  app.delete("/api/conversations/:id/messages/:messageId", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const result=await pool.query("UPDATE messages SET body='',media_type=NULL,media_data=NULL,deleted_at=now(),edited_at=NULL WHERE id=$1 AND conversation_id=$2 AND sender_id=$3 AND deleted_at IS NULL RETURNING id",[req.params.messageId,req.params.id,req.user.id]);
      if(!result.rowCount)return fail(res,404,"پیام قابل حذف پیدا نشد.");
      await pool.query("DELETE FROM message_reactions WHERE message_id=$1",[req.params.messageId]);
      res.json({ok:true});
    } catch(e) { next(e); }
  });

  app.post("/api/conversations/:id/messages/:messageId/reactions", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const reaction=clean(req.body?.reaction,16);
      if(!["👍","❤️","😂","😮","😢","👏"].includes(reaction))return fail(res,400,"واکنش معتبر نیست.");
      const member=await pool.query("SELECT 1 FROM messages m JOIN conversation_members cm ON cm.conversation_id=m.conversation_id WHERE m.id=$1 AND m.conversation_id=$2 AND cm.user_id=$3 AND m.deleted_at IS NULL",[req.params.messageId,req.params.id,req.user.id]);
      if(!member.rowCount)return fail(res,404,"پیام پیدا نشد.");
      const existing=await pool.query("SELECT reaction FROM message_reactions WHERE message_id=$1 AND user_id=$2",[req.params.messageId,req.user.id]);
      if(existing.rows[0]?.reaction===reaction)await pool.query("DELETE FROM message_reactions WHERE message_id=$1 AND user_id=$2",[req.params.messageId,req.user.id]);
      else await pool.query("INSERT INTO message_reactions(message_id,user_id,reaction) VALUES($1,$2,$3) ON CONFLICT(message_id,user_id) DO UPDATE SET reaction=EXCLUDED.reaction,created_at=now()",[req.params.messageId,req.user.id,reaction]);
      res.json({ok:true});
    } catch(e) { next(e); }
  });

  app.put("/api/notifications/:id/read", requireUser, async (req,res,next) => {
    try {
      if (!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const result = await pool.query("UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND user_id=$2 RETURNING id,read_at", [req.params.id,req.user.id]);
      if (!result.rowCount) return fail(res,404,"اعلان پیدا نشد.");
      res.json({ ok:true, notification:result.rows[0] });
    } catch(e) { next(e); }
  });

  app.put("/api/notifications/read", requireUser, async (req,res,next) => {
    try {
      if (!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const result = await pool.query("UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL", [req.user.id]);
      res.json({ ok:true, updated:result.rowCount });
    } catch(e) { next(e); }
  });

  app.get("/api/explore", async (req,res,next) => {
    try {
      const me = req.headers.cookie ? await (async () => {
        const token = req.headers.cookie.split(";").map(x=>x.trim()).find(x=>x.startsWith("yasnagram_session="))?.slice(18);
        if (!token) return null;
        const { rows } = await pool.query("SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>now()", [crypto.createHash("sha256").update(decodeURIComponent(token)).digest("hex")]);
        return rows[0]?.user_id || null;
      })() : null;
      const { rows } = await pool.query(`
        SELECT p.id,p.body,p.created_at,u.username,pr.display_name,
          (SELECT count(*)::int FROM likes l WHERE l.post_id=p.id) likes_count
        FROM posts p JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
        WHERE p.status='published' AND p.visibility='public' AND u.is_active=true AND pr.is_private=false
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE b.blocker_id=$1 AND b.blocked_id=u.id)
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE b.blocker_id=u.id AND b.blocked_id=$1)
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE b.blocker_id=u.id AND b.blocked_id=$1)
        ORDER BY likes_count DESC,p.created_at DESC LIMIT 60
      `, [me]);
      res.json({ posts:rows });
    } catch(e) { next(e); }
  });

  app.get("/api/hashtags/trending", async (req,res,next) => {
    try {
      const viewer=await readViewer(req);
      const {rows}=await pool.query(`
        SELECT h.tag,count(DISTINCT ph.post_id)::int posts_count,max(p.created_at) latest_post_at
        FROM hashtags h JOIN post_hashtags ph ON ph.tag=h.tag
        JOIN posts p ON p.id=ph.post_id JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
        WHERE p.status='published' AND p.visibility='public' AND pr.is_private=false AND u.is_active=true
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE $1::text IS NOT NULL AND ((b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1)))
        GROUP BY h.tag ORDER BY posts_count DESC,latest_post_at DESC LIMIT 20
      `,[viewer]);
      res.json({hashtags:rows});
    } catch(e) { next(e); }
  });

  app.get("/api/hashtags/:tag", async (req,res,next) => {
    try {
      const tag=clean(req.params.tag,40).replace(/^#/,"").toLocaleLowerCase();
      if(!/^[\p{L}\p{N}_]{2,40}$/u.test(tag)) return fail(res,400,"هشتگ معتبر نیست.");
      const viewer=await readViewer(req);
      const {rows}=await pool.query(`
        SELECT p.id,p.user_id,p.body,p.created_at,u.username,pr.display_name,
          (SELECT count(*)::int FROM likes l WHERE l.post_id=p.id) likes_count,
          (SELECT count(*)::int FROM comments c WHERE c.post_id=p.id AND c.status='published') comments_count
        FROM post_hashtags ph JOIN posts p ON p.id=ph.post_id
        JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
        WHERE ph.tag=$1 AND p.status='published' AND p.visibility='public' AND pr.is_private=false AND u.is_active=true
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE $2::text IS NOT NULL AND ((b.blocker_id=$2 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$2)))
        ORDER BY p.created_at DESC LIMIT 50
      `,[tag,viewer]);
      res.json({hashtag:tag,posts:rows,posts_count:rows.length});
    } catch(e) { next(e); }
  });


  app.post("/api/posts/:id/views", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req)) return fail(res,403,"درخواست نامعتبر است.");
      const {rows}=await pool.query(`
        SELECT p.user_id FROM posts p
        JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
        WHERE p.id=$1 AND p.status='published' AND u.is_active=true
          AND (p.user_id=$2 OR (p.visibility='public' AND pr.is_private=false)
            OR (p.visibility IN ('public','followers') AND EXISTS(
              SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.followed_id=p.user_id AND f.status='accepted'
            )))
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2))
      `,[req.params.id,req.user.id]);
      if(!rows.length) return fail(res,404,"پست پیدا نشد.");
      let counted=false;
      if(rows[0].user_id!==req.user.id){
        const inserted=await pool.query("INSERT INTO post_views(post_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING post_id",[req.params.id,req.user.id]);
        counted=inserted.rowCount>0;
      }
      const total=await pool.query("SELECT count(*)::int total FROM post_views WHERE post_id=$1",[req.params.id]);
      res.json({ok:true,counted,views:total.rows[0].total});
    } catch(e) { next(e); }
  });


  app.get("/api/recommendations", async (req,res,next) => {
    try {
      const viewer=await readViewer(req);
      const {rows}=await pool.query(`
        SELECT p.id,p.user_id,p.body,p.media_type,p.created_at,u.username,u.is_verified,pr.display_name,
          (SELECT count(*)::int FROM likes l WHERE l.post_id=p.id) likes_count,
          (SELECT count(*)::int FROM comments c WHERE c.post_id=p.id AND c.status='published') comments_count,
          EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=$1) liked,
          EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followed_id=u.id AND f.status='accepted') followed_author,
          (SELECT count(*)::int FROM post_hashtags candidate
            WHERE candidate.post_id=p.id AND candidate.tag IN (
              SELECT ph.tag FROM likes l JOIN post_hashtags ph ON ph.post_id=l.post_id WHERE l.user_id=$1
              UNION
              SELECT ph.tag FROM saved_posts sp JOIN post_hashtags ph ON ph.post_id=sp.post_id WHERE sp.user_id=$1
              UNION
              SELECT ph.tag FROM comments c JOIN post_hashtags ph ON ph.post_id=c.post_id WHERE c.user_id=$1 AND c.status='published'
            )
          ) interest_score
        FROM posts p JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
        WHERE p.status='published' AND p.visibility IN ('public','followers') AND u.is_active=true
          AND (p.user_id=$1 OR (p.visibility='public' AND pr.is_private=false)
            OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followed_id=u.id AND f.status='accepted'))
          AND ($1::text IS NULL OR p.user_id<>$1)
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE $1::text IS NOT NULL AND ((b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1)))
          AND ($1::text IS NULL OR NOT EXISTS(SELECT 1 FROM post_views v WHERE v.post_id=p.id AND v.user_id=$1))
          AND ($1::text IS NULL OR NOT EXISTS(SELECT 1 FROM yasna_hidden_posts hp WHERE hp.user_id=$1 AND hp.post_id=p.id))
          AND ($1::text IS NULL OR COALESCE((SELECT yp.recommendations_enabled FROM yasna_preferences yp WHERE yp.user_id=$1),true)=true)
          AND ($1::text IS NULL OR NOT EXISTS(SELECT 1 FROM post_hashtags ph JOIN yasna_preferences yp ON yp.user_id=$1 WHERE ph.post_id=p.id AND ph.tag=ANY(yp.muted_topics)))
        ORDER BY followed_author DESC,interest_score DESC,likes_count DESC,p.created_at DESC
        LIMIT 30
      `,[viewer]);
      res.json({posts:rows,personalized:!!viewer});
    } catch(e) { next(e); }
  });

}
