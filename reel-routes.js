import crypto from "node:crypto";

const reviewTerms = ["porn", "xxx", "پورن", "نود", "سکس", "برهنگی", "برهنه", "محتوای جنسی صریح", "فیلم جنسی"];
const needsReview = value => reviewTerms.some(term => String(value || "").toLocaleLowerCase("fa").includes(term));

export async function installReelFeatures(app, pool, requireUser) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS reels (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      caption VARCHAR(180) NOT NULL DEFAULT '',
      mime_type VARCHAR(40) NOT NULL,
      video_data BYTEA NOT NULL,
      byte_size INTEGER NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'pending',
      source_reel_id TEXT REFERENCES reels(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE reels ADD COLUMN IF NOT EXISTS source_reel_id TEXT REFERENCES reels(id) ON DELETE SET NULL;
    CREATE INDEX IF NOT EXISTS reels_feed_idx ON reels(status, created_at DESC);
    CREATE TABLE IF NOT EXISTS reel_saves (
      reel_id TEXT NOT NULL REFERENCES reels(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(reel_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS reel_reposts (
      reel_id TEXT NOT NULL REFERENCES reels(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(reel_id,user_id)
    );
    CREATE INDEX IF NOT EXISTS reel_reposts_user_idx ON reel_reposts(user_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS reel_views (
      reel_id TEXT NOT NULL REFERENCES reels(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(reel_id,user_id)
    );
    CREATE INDEX IF NOT EXISTS reel_views_user_idx ON reel_views(user_id,viewed_at DESC);
    CREATE TABLE IF NOT EXISTS reel_likes (
      reel_id TEXT NOT NULL REFERENCES reels(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(reel_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS reel_comments (
      id TEXT PRIMARY KEY,
      reel_id TEXT NOT NULL REFERENCES reels(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_comment_id TEXT REFERENCES reel_comments(id) ON DELETE CASCADE,
      body VARCHAR(500) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'published',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE reel_comments ADD COLUMN IF NOT EXISTS parent_comment_id TEXT REFERENCES reel_comments(id) ON DELETE CASCADE;
    CREATE TABLE IF NOT EXISTS reel_comment_likes (
      comment_id TEXT NOT NULL REFERENCES reel_comments(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(comment_id,user_id)
    );
  `);

  async function canViewReel(req, reelId) {
    const viewer = await getViewer(req, pool);
    const { rows } = await pool.query(`
      SELECT r.id
      FROM reels r
      JOIN users u ON u.id=r.user_id
      JOIN profiles p ON p.user_id=u.id
      WHERE r.id=$1 AND r.status='published' AND u.is_active=true
        AND (p.is_private=false OR r.user_id=$2 OR EXISTS(
          SELECT 1 FROM follows f
          WHERE f.follower_id=$2 AND f.followed_id=r.user_id AND f.status='accepted'
        ))
        AND NOT EXISTS(
          SELECT 1 FROM blocks b
          WHERE $2::text IS NOT NULL AND (
            (b.blocker_id=$2 AND b.blocked_id=r.user_id) OR
            (b.blocker_id=r.user_id AND b.blocked_id=$2)
          )
        )
      LIMIT 1
    `, [reelId, viewer?.id || null]);
    return rows.length > 0;
  }

  app.post("/api/reels", requireUser, expressRawVideo(), async (req,res,next) => {
    try {
      if (!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      const mime = req.get("x-reel-mime") || "";
      let caption = "";
      try { caption = decodeURIComponent(String(req.get("x-reel-caption") || "")).trim().slice(0,180); }
      catch { return res.status(400).json({error:"متن توضیحات ریلز معتبر نیست."}); }
      if (!["video/mp4","video/webm"].includes(mime)) return res.status(400).json({error:"فقط ویدئوی MP4 یا WebM پذیرفته می‌شود."});
      if (!Buffer.isBuffer(req.body) || req.body.length < 1024) return res.status(400).json({error:"فایل ویدئو معتبر نیست."});
      
      const sourceReelId=String(req.get("x-reel-remix-source")||"").trim()||null;
      if(sourceReelId && !await canViewReel(req,sourceReelId)) return res.status(404).json({error:"ریلز اصلی پیدا نشد یا اجازهٔ استفاده از آن را نداری."});
      const id=crypto.randomUUID();
      await pool.query("INSERT INTO reels(id,user_id,caption,mime_type,video_data,byte_size,status,source_reel_id) VALUES($1,$2,$3,$4,$5,$6,'pending',$7)",[id,req.user.id,caption,mime,req.body,req.body.length,sourceReelId]);
      res.status(202).json({ok:true,status:"pending",source_reel_id:sourceReelId,message:sourceReelId?"ریمیکس دریافت شد و پس از بررسی منتشر می‌شود.":"ریلز دریافت شد و تا بررسی مدیر منتشر نمی‌شود."});
    } catch(e) { next(e); }
  });

  app.post("/api/users/:id/follow", requireUser, async (req,res,next) => {
    try {
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      const targetId=String(req.params.id||"");
      if(targetId===req.user.id) return res.status(400).json({error:"نمی‌توانی خودت را دنبال کنی."});
      const target=await pool.query("SELECT u.id,p.is_private FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=$1 AND u.is_active=true",[targetId]);
      if(!target.rowCount) return res.status(404).json({error:"کاربر پیدا نشد."});
      const blocked=await pool.query("SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)",[req.user.id,targetId]);
      if(blocked.rowCount) return res.status(403).json({error:"امکان دنبال‌کردن این کاربر وجود ندارد."});
      const status=target.rows[0].is_private?"pending":"accepted";
      await pool.query("INSERT INTO follows(follower_id,followed_id,status) VALUES($1,$2,$3) ON CONFLICT(follower_id,followed_id) DO NOTHING",[req.user.id,targetId,status]);
      const current=await pool.query("SELECT status FROM follows WHERE follower_id=$1 AND followed_id=$2",[req.user.id,targetId]);
      if(current.rows[0]?.status==="accepted") {
        await pool.query("INSERT INTO notifications(id,user_id,actor_id,kind,target_id) VALUES($1,$2,$3,'follow',$4) ON CONFLICT DO NOTHING",[crypto.randomUUID(),targetId,req.user.id,targetId]);
      }
      res.json({ok:true,status:current.rows[0]?.status||status});
    } catch(e) { next(e); }
  });

  app.get("/api/reels", async (req,res,next) => {
    try {
      const me=await getViewer(req,pool);
      const {rows}=await pool.query(`
        WITH feed_items AS (
          SELECT r.id AS reel_id, NULL::text AS reposted_by, r.created_at AS item_created_at
          FROM reels r
          UNION ALL
          SELECT rr.reel_id, rr.user_id AS reposted_by, rr.created_at AS item_created_at
          FROM reel_reposts rr
          JOIN users repost_user ON repost_user.id=rr.user_id AND repost_user.is_active=true
          WHERE $1::text IS NOT NULL AND (
            rr.user_id=$1 OR EXISTS(
              SELECT 1 FROM follows rf WHERE rf.follower_id=$1 AND rf.followed_id=rr.user_id AND rf.status='accepted'
            )
          )
        )
        SELECT r.id,r.user_id,r.caption,r.mime_type,r.created_at,r.source_reel_id,source_u.username AS source_username,
          source_r.caption AS source_caption,u.username,p.display_name,p.avatar_url,
          fi.reposted_by,repost_user.username AS reposted_by_username,fi.item_created_at,
          (SELECT count(*)::int FROM reel_views v WHERE v.reel_id=r.id) views_count,
          (SELECT count(*)::int FROM reel_likes l WHERE l.reel_id=r.id) likes_count,
          (SELECT count(*)::int FROM reel_comments c WHERE c.reel_id=r.id AND c.status='published') comments_count,
          (SELECT count(*)::int FROM reel_reposts x WHERE x.reel_id=r.id) reposts_count,
          EXISTS(SELECT 1 FROM reel_likes l WHERE l.reel_id=r.id AND l.user_id=$1) liked,
          EXISTS(SELECT 1 FROM reel_saves s WHERE s.reel_id=r.id AND s.user_id=$1) saved,
          EXISTS(SELECT 1 FROM reel_reposts x WHERE x.reel_id=r.id AND x.user_id=$1) reposted,
          COALESCE((SELECT f.status FROM follows f WHERE f.follower_id=$1 AND f.followed_id=r.user_id),'none') follow_status
        FROM feed_items fi
        JOIN reels r ON r.id=fi.reel_id
        JOIN users u ON u.id=r.user_id
        JOIN profiles p ON p.user_id=u.id
        LEFT JOIN users repost_user ON repost_user.id=fi.reposted_by
        LEFT JOIN reels source_r ON source_r.id=r.source_reel_id
        LEFT JOIN users source_u ON source_u.id=source_r.user_id
        WHERE r.status='published' AND u.is_active=true
          AND (p.is_private=false OR r.user_id=$1 OR EXISTS(
            SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followed_id=r.user_id AND f.status='accepted'
          ))
          AND NOT EXISTS(
            SELECT 1 FROM blocks b WHERE $1::text IS NOT NULL AND (
              (b.blocker_id=$1 AND b.blocked_id=r.user_id) OR
              (b.blocker_id=r.user_id AND b.blocked_id=$1) OR
              (fi.reposted_by IS NOT NULL AND ((b.blocker_id=$1 AND b.blocked_id=fi.reposted_by) OR (b.blocker_id=fi.reposted_by AND b.blocked_id=$1)))
            )
          )
          AND ($2::boolean=false OR EXISTS(SELECT 1 FROM follows ff WHERE ff.follower_id=$1 AND ff.followed_id=r.user_id AND ff.status='accepted') OR (fi.reposted_by IS NOT NULL AND EXISTS(SELECT 1 FROM follows fr WHERE fr.follower_id=$1 AND fr.followed_id=fi.reposted_by AND fr.status='accepted')))
        ORDER BY fi.item_created_at DESC LIMIT 50
      `,[me?.id||null,req.query.following==="1"]);
      res.json({reels:rows});
    } catch(e) { next(e); }
  });

  app.post("/api/reels/:id/reposts", requireUser, async(req,res,next) => {
    try {
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      if(!await canViewReel(req,req.params.id)) return res.status(404).json({error:"ریلز پیدا نشد."});
      const result=await pool.query("INSERT INTO reel_reposts(reel_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING reel_id",[req.params.id,req.user.id]);
      const count=await pool.query("SELECT count(*)::int total FROM reel_reposts WHERE reel_id=$1",[req.params.id]);
      res.json({ok:true,reposted:true,created:result.rowCount>0,reposts:count.rows[0].total});
    } catch(e) { next(e); }
  });
  app.delete("/api/reels/:id/reposts", requireUser, async(req,res,next) => {
    try {
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      if(!await canViewReel(req,req.params.id)) return res.status(404).json({error:"ریلز پیدا نشد."});
      await pool.query("DELETE FROM reel_reposts WHERE reel_id=$1 AND user_id=$2",[req.params.id,req.user.id]);
      const count=await pool.query("SELECT count(*)::int total FROM reel_reposts WHERE reel_id=$1",[req.params.id]);
      res.json({ok:true,reposted:false,reposts:count.rows[0].total});
    } catch(e) { next(e); }
  });

  app.post("/api/reels/:id/views", requireUser, async (req,res,next) => {
    try {
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      if(!await canViewReel(req,req.params.id)) return res.status(404).json({error:"ریلز پیدا نشد."});
      const owner=await pool.query("SELECT user_id FROM reels WHERE id=$1 AND status='published'",[req.params.id]);
      if(!owner.rowCount) return res.status(404).json({error:"ریلز پیدا نشد."});
      let counted=false;
      if(owner.rows[0].user_id!==req.user.id){
        const inserted=await pool.query("INSERT INTO reel_views(reel_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING reel_id",[req.params.id,req.user.id]);
        counted=inserted.rowCount>0;
      }
      const {rows}=await pool.query("SELECT count(*)::int total FROM reel_views WHERE reel_id=$1",[req.params.id]);
      res.json({ok:true,counted,views:rows[0].total});
    } catch(e) { next(e); }
  });

  app.get("/api/creator/analytics", requireUser, async (req,res,next) => {
    try {
      const {rows}=await pool.query(`
        SELECT
          (SELECT count(*)::int FROM posts WHERE user_id=$1 AND status='published') posts_count,
          (SELECT count(*)::int FROM post_views v JOIN posts p ON p.id=v.post_id WHERE p.user_id=$1 AND p.status='published') post_views_count,
          (SELECT count(*)::int FROM likes l JOIN posts p ON p.id=l.post_id WHERE p.user_id=$1 AND p.status='published') post_likes_count,
          (SELECT count(*)::int FROM comments c JOIN posts p ON p.id=c.post_id WHERE p.user_id=$1 AND p.status='published' AND c.status='published') post_comments_count,
          (SELECT count(*)::int FROM reels WHERE user_id=$1 AND status='published') reels_count,
          (SELECT count(*)::int FROM reel_views v JOIN reels r ON r.id=v.reel_id WHERE r.user_id=$1 AND r.status='published') reel_views_count,
          (SELECT count(*)::int FROM reel_likes l JOIN reels r ON r.id=l.reel_id WHERE r.user_id=$1 AND r.status='published') reel_likes_count,
          (SELECT count(*)::int FROM reel_comments c JOIN reels r ON r.id=c.reel_id WHERE r.user_id=$1 AND r.status='published' AND c.status='published') reel_comments_count,
          (SELECT count(*)::int FROM stories WHERE user_id=$1 AND expires_at>now()) active_stories_count,
          (SELECT count(*)::int FROM story_views v JOIN stories s ON s.id=v.story_id WHERE s.user_id=$1) story_views_count,
          (SELECT count(*)::int FROM story_reactions v JOIN stories s ON s.id=v.story_id WHERE s.user_id=$1) story_reactions_count,
          (SELECT count(*)::int FROM follows WHERE followed_id=$1 AND status='accepted') followers_count,
          (SELECT count(*)::int FROM follows WHERE follower_id=$1 AND status='accepted') following_count
      `,[req.user.id]);
      const {rows:daily}=await pool.query(`
        SELECT day,sum(views)::int views FROM (
          SELECT to_char(date_trunc('day',v.viewed_at),'YYYY-MM-DD') day,count(*)::int views
          FROM post_views v JOIN posts p ON p.id=v.post_id
          WHERE p.user_id=$1 AND p.status='published' AND v.viewed_at>=now()-interval '30 days'
          GROUP BY date_trunc('day',v.viewed_at)
          UNION ALL
          SELECT to_char(date_trunc('day',v.viewed_at),'YYYY-MM-DD') day,count(*)::int views
          FROM reel_views v JOIN reels r ON r.id=v.reel_id
          WHERE r.user_id=$1 AND r.status='published' AND v.viewed_at>=now()-interval '30 days'
          GROUP BY date_trunc('day',v.viewed_at)
          UNION ALL
          SELECT to_char(date_trunc('day',v.viewed_at),'YYYY-MM-DD') day,count(*)::int views
          FROM story_views v JOIN stories s ON s.id=v.story_id
          WHERE s.user_id=$1 AND v.viewed_at>=now()-interval '30 days'
          GROUP BY date_trunc('day',v.viewed_at)
        ) combined GROUP BY day ORDER BY day
      `,[req.user.id]);
      const summary=rows[0]||{};
      summary.views_count=(summary.post_views_count||0)+(summary.reel_views_count||0)+(summary.story_views_count||0);
      summary.likes_count=(summary.post_likes_count||0)+(summary.reel_likes_count||0);
      summary.comments_count=(summary.post_comments_count||0)+(summary.reel_comments_count||0);
      summary.interactions_count=summary.likes_count+summary.comments_count+(summary.story_reactions_count||0);
      res.json({ok:true,period_days:30,summary,daily_views:daily});
    } catch(e) { next(e); }
  });

  app.get("/api/reels/:id/video", async (req,res,next) => {
    try {
      if (!await canViewReel(req, req.params.id)) return res.status(404).end();
      const {rows}=await pool.query("SELECT mime_type,video_data,byte_size FROM reels WHERE id=$1 AND status='published'",[req.params.id]);
      if(!rows.length) return res.status(404).end();
      sendVideo(req,res,rows[0], "private, max-age=300");
    } catch(e) { next(e); }
  });

  app.post("/api/reels/:id/likes", requireUser, async(req,res,next) => {
    try {
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      if (!await canViewReel(req, req.params.id)) return res.status(404).json({error:"ریلز پیدا نشد."});
      await pool.query("INSERT INTO reel_likes(reel_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.params.id,req.user.id]);
      const {rows}=await pool.query("SELECT count(*)::int total FROM reel_likes WHERE reel_id=$1",[req.params.id]);
      res.json({liked:true,likes:rows[0].total});
    } catch(e) { next(e); }
  });
  app.delete("/api/reels/:id/likes", requireUser, async(req,res,next) => {
    try {
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      if (!await canViewReel(req, req.params.id)) return res.status(404).json({error:"ریلز پیدا نشد."});
      await pool.query("DELETE FROM reel_likes WHERE reel_id=$1 AND user_id=$2",[req.params.id,req.user.id]);
      const {rows}=await pool.query("SELECT count(*)::int total FROM reel_likes WHERE reel_id=$1",[req.params.id]);
      res.json({liked:false,likes:rows[0].total});
    } catch(e) { next(e); }
  });
  app.post("/api/reels/:id/saves", requireUser, async(req,res,next) => {
    try {
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      if (!await canViewReel(req, req.params.id)) return res.status(404).json({error:"ریلز پیدا نشد."});
      await pool.query("INSERT INTO reel_saves(reel_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.params.id,req.user.id]);
      res.json({saved:true});
    } catch(e) { next(e); }
  });
  app.delete("/api/reels/:id/saves", requireUser, async(req,res,next) => {
    try {
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      if (!await canViewReel(req, req.params.id)) return res.status(404).json({error:"ریلز پیدا نشد."});
      await pool.query("DELETE FROM reel_saves WHERE reel_id=$1 AND user_id=$2",[req.params.id,req.user.id]);
      res.json({saved:false});
    } catch(e) { next(e); }
  });
  app.get("/api/reels/:id/comments", async(req,res,next) => {
    try {
      if (!await canViewReel(req, req.params.id)) return res.status(404).json({error:"ریلز پیدا نشد."});
      const viewer=await getViewer(req,pool);
      const {rows}=await pool.query(`
        SELECT c.id,c.parent_comment_id,c.body,c.created_at,u.username,p.display_name,p.avatar_url,
          (SELECT count(*)::int FROM reel_comment_likes l WHERE l.comment_id=c.id) likes_count,
          EXISTS(SELECT 1 FROM reel_comment_likes l WHERE l.comment_id=c.id AND l.user_id=$2) liked
        FROM reel_comments c JOIN users u ON u.id=c.user_id JOIN profiles p ON p.user_id=u.id
        WHERE c.reel_id=$1 AND c.status='published'
        ORDER BY c.created_at ASC LIMIT 150
      `,[req.params.id,viewer?.id||null]);
      res.json({comments:rows});
    } catch(e) { next(e); }
  });
  app.post("/api/reels/:id/comments", requireUser, async(req,res,next) => {
    try {
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      if (!await canViewReel(req, req.params.id)) return res.status(404).json({error:"ریلز پیدا نشد."});
      const body=String(req.body?.body||"").trim();
      if(!body || body.length>500) return res.status(400).json({error:"دیدگاه باید حداکثر ۵۰۰ نویسه باشد."});
      const exists=await pool.query("SELECT id FROM reels WHERE id=$1 AND status='published'",[req.params.id]);
      if(!exists.rowCount) return res.status(404).json({error:"ریلز پیدا نشد."});
      const parentCommentId=String(req.body?.parentCommentId||"").trim()||null;
      if(parentCommentId){
        const parent=await pool.query("SELECT id FROM reel_comments WHERE id=$1 AND reel_id=$2 AND status='published'",[parentCommentId,req.params.id]);
        if(!parent.rowCount) return res.status(400).json({error:"دیدگاه موردنظر برای پاسخ پیدا نشد."});
      }
      const id=crypto.randomUUID();
      const status = needsReview(body) ? "pending" : "published";
      await pool.query("INSERT INTO reel_comments(id,reel_id,user_id,parent_comment_id,body,status) VALUES($1,$2,$3,$4,$5,$6)",[id,req.params.id,req.user.id,parentCommentId,body,status]);
      res.status(201).json(status === "pending"
        ? {ok:true,status,message:"دیدگاه برای بررسی نگه داشته شد و فعلاً نمایش داده نمی‌شود."}
        : {ok:true,status});
    } catch(e) { next(e); }
  });

  app.post("/api/reels/:id/comments/:commentId/like", requireUser, async(req,res,next) => {
    try {
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      if(!await canViewReel(req,req.params.id)) return res.status(404).json({error:"ریلز پیدا نشد."});
      const found=await pool.query("SELECT id FROM reel_comments WHERE id=$1 AND reel_id=$2 AND status='published'",[req.params.commentId,req.params.id]);
      if(!found.rowCount) return res.status(404).json({error:"دیدگاه پیدا نشد."});
      const existing=await pool.query("SELECT 1 FROM reel_comment_likes WHERE comment_id=$1 AND user_id=$2",[req.params.commentId,req.user.id]);
      let liked;
      if(existing.rowCount){await pool.query("DELETE FROM reel_comment_likes WHERE comment_id=$1 AND user_id=$2",[req.params.commentId,req.user.id]);liked=false;}
      else {await pool.query("INSERT INTO reel_comment_likes(comment_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.params.commentId,req.user.id]);liked=true;}
      const count=await pool.query("SELECT count(*)::int likes FROM reel_comment_likes WHERE comment_id=$1",[req.params.commentId]);
      res.json({liked,likes:count.rows[0].likes});
    } catch(e) { next(e); }
  });

  app.get("/api/admin/reels", requireUser, async(req,res,next) => {
    try {
      if(!req.user.is_admin) return res.status(403).json({error:"دسترسی مدیر لازم است."});
      const {rows}=await pool.query("SELECT r.id,r.caption,r.mime_type,r.byte_size,r.created_at,u.username FROM reels r JOIN users u ON u.id=r.user_id WHERE r.status='pending' ORDER BY r.created_at ASC LIMIT 30");
      res.json({reels:rows});
    } catch(e) { next(e); }
  });
  app.get("/api/admin/reels/:id/video", requireUser, async(req,res,next) => {
    try {
      if(!req.user.is_admin) return res.status(403).end();
      const {rows}=await pool.query("SELECT mime_type,video_data,byte_size FROM reels WHERE id=$1 AND status='pending'",[req.params.id]);
      if(!rows.length) return res.status(404).end();
      sendVideo(req,res,rows[0], "no-store");
    } catch(e) { next(e); }
  });
  app.put("/api/admin/reels/:id", requireUser, async(req,res,next) => {
    try {
      if(!req.user.is_admin) return res.status(403).json({error:"دسترسی مدیر لازم است."});
      if(!sameOrigin(req)) return res.status(403).json({error:"درخواست نامعتبر است."});
      const status=req.body?.status;
      if(!["published","rejected"].includes(status)) return res.status(400).json({error:"وضعیت نامعتبر است."});
      const result=await pool.query("UPDATE reels SET status=$1 WHERE id=$2 AND status='pending'",[status,req.params.id]);
      if(!result.rowCount) return res.status(404).json({error:"ریلز در انتظار بررسی پیدا نشد."});
      res.json({ok:true});
    } catch(e) { next(e); }
  });
}

export function parseByteRange(range,size) {
  if (!range) return null;
  const match = /^bytes=([0-9]*)-([0-9]*)$/.exec(String(range).trim());
  if (!match || (!match[1] && !match[2])) return { invalid:true };

  let start = match[1] ? Number(match[1]) : null;
  let end = match[2] ? Number(match[2]) : null;

  if (start === null) {
    const suffixLength = end;
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return { invalid:true };
    start = Math.max(0, size - suffixLength);
    end = size - 1;
  } else if (end === null || end >= size) {
    end = size - 1;
  }

  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < 0 || start >= size || end < start) {
    return { invalid:true };
  }
  return { start, end };
}

function sendVideo(req,res,row,cacheControl) {
  const data=row.video_data;
  const size=Number(row.byte_size)||data.length;
  const range=parseByteRange(req.headers.range,size);
  res.set("Content-Type",row.mime_type);
  res.set("Accept-Ranges","bytes");
  res.set("Cache-Control",cacheControl);
  if (!req.headers.range) {
    res.set("Content-Length",String(size));
    return res.status(200).send(data);
  }
  if (!range || range.invalid) {
    res.set("Content-Range",`bytes */${size}`);
    return res.status(416).end();
  }
  const chunk=data.subarray(range.start,range.end+1);
  res.status(206);
  res.set("Content-Range",`bytes ${range.start}-${range.end}/${size}`);
  res.set("Content-Length",String(chunk.length));
  return res.send(chunk);
}

function expressRawVideo() {
  return (req,res,next) => {
    const chunks=[];
    let size=0, tooLarge=false;
    req.on("data",chunk=>{
      if(tooLarge) return;
      size+=chunk.length;
      if(size>100*1024*1024) {
        tooLarge=true;
        chunks.length=0;
        res.status(413).json({error:"حجم هر ریلز حداکثر ۱۰۰ مگابایت است."});
        req.resume();
      } else chunks.push(chunk);
    });
    req.on("end",()=>{
      if(res.headersSent) return;
      req.body=Buffer.concat(chunks);
      next();
    });
    req.on("error",next);
  };
}
function sameOrigin(req) {
  const origin=req.get("origin");
  return !!origin && origin===`${req.protocol}://${req.get("host")}`;
}
async function getViewer(req,pool) {
  const token=req.headers.cookie?.split(";").map(x=>x.trim()).find(x=>x.startsWith("yasnagram_session="))?.slice(18);
  if(!token) return null;
  try {
    const raw=decodeURIComponent(token);
    const hash=crypto.createHash("sha256").update(raw).digest("hex");
    const {rows}=await pool.query("SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true",[hash]);
    return rows[0]||null;
  } catch { return null; }
}
