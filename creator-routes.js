import crypto from "node:crypto";

const id=()=>crypto.randomUUID();
const fail=(res,status,error)=>res.status(status).json({error});
const clean=(value,max=1200)=>typeof value==="string"?value.trim().slice(0,max):"";
const validOrigin=req=>!!req.get("origin")&&req.get("origin")===`${req.protocol}://${req.get("host")}`;

export async function installCreatorFeatures(app,pool,requireUser){
 await pool.query(`
  CREATE TABLE IF NOT EXISTS creator_scheduled_posts(
   id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   body VARCHAR(1200) NOT NULL,publish_at TIMESTAMPTZ NOT NULL,
   status VARCHAR(16) NOT NULL DEFAULT 'scheduled',published_post_id TEXT REFERENCES posts(id) ON DELETE SET NULL,
   created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS creator_scheduled_due_idx ON creator_scheduled_posts(publish_at) WHERE status='scheduled';
  CREATE TABLE IF NOT EXISTS broadcast_channels(
   id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   title VARCHAR(60) NOT NULL,description VARCHAR(240) NOT NULL DEFAULT '',
   created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS broadcast_channel_members(
   channel_id TEXT NOT NULL REFERENCES broadcast_channels(id) ON DELETE CASCADE,
   user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   role VARCHAR(12) NOT NULL DEFAULT 'subscriber',created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
   PRIMARY KEY(channel_id,user_id)
  );
  CREATE TABLE IF NOT EXISTS broadcast_channel_posts(
   id TEXT PRIMARY KEY,channel_id TEXT NOT NULL REFERENCES broadcast_channels(id) ON DELETE CASCADE,
   author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   body VARCHAR(2000) NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS broadcast_posts_channel_idx ON broadcast_channel_posts(channel_id,created_at DESC);
  CREATE TABLE IF NOT EXISTS recommendation_preferences(
   user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
   personalized BOOLEAN NOT NULL DEFAULT true,hide_recommendations BOOLEAN NOT NULL DEFAULT false,
   muted_keywords TEXT[] NOT NULL DEFAULT '{}',updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS story_polls(
   id TEXT PRIMARY KEY,story_id TEXT UNIQUE NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
   owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   question VARCHAR(120) NOT NULL,options JSONB NOT NULL,
   created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS story_poll_votes(
   poll_id TEXT NOT NULL REFERENCES story_polls(id) ON DELETE CASCADE,
   user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   option_index SMALLINT NOT NULL CHECK(option_index BETWEEN 0 AND 3),
   created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(poll_id,user_id)
  );
 `);

 async function canViewStory(storyId,viewerId){
  const found=await pool.query("SELECT s.user_id,s.audience,p.is_private FROM stories s JOIN profiles p ON p.user_id=s.user_id WHERE s.id=$1 AND s.expires_at>now()",[storyId]);
  if(!found.rowCount)return false;const story=found.rows[0];if(story.user_id===viewerId)return true;
  const blocked=await pool.query("SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)",[viewerId,story.user_id]);if(blocked.rowCount)return false;
  if(story.audience==="close_friends"){const friend=await pool.query("SELECT 1 FROM close_friends WHERE owner_id=$1 AND friend_id=$2",[story.user_id,viewerId]);return !!friend.rowCount;}
  if(story.is_private){const follow=await pool.query("SELECT 1 FROM follows WHERE follower_id=$1 AND followed_id=$2 AND status='accepted'",[viewerId,story.user_id]);return !!follow.rowCount;}
  return story.audience==="public";
 }
 async function publishDue(){
  const client=await pool.connect();
  try{
   await client.query("BEGIN");
   const due=await client.query("SELECT id,user_id,body FROM creator_scheduled_posts WHERE status='scheduled' AND publish_at<=now() ORDER BY publish_at LIMIT 10 FOR UPDATE SKIP LOCKED");
   for(const item of due.rows){
    const postId=id();
    await client.query("INSERT INTO posts(id,user_id,body,visibility,status) VALUES($1,$2,$3,'public','published')",[postId,item.user_id,item.body]);
    await client.query("UPDATE creator_scheduled_posts SET status='published',published_post_id=$1 WHERE id=$2",[postId,item.id]);
   }
   await client.query("COMMIT");
  }catch(e){await client.query("ROLLBACK").catch(()=>{});console.error("scheduled_publish_error",e?.message||"unknown")}
  finally{client.release()}
 }
 const scheduler=setInterval(publishDue,30000);scheduler.unref?.();publishDue();

 app.get("/api/creator/scheduled-posts",requireUser,async(req,res,next)=>{try{
  const {rows}=await pool.query("SELECT id,body,publish_at,status,published_post_id,created_at FROM creator_scheduled_posts WHERE user_id=$1 ORDER BY publish_at DESC LIMIT 50",[req.user.id]);
  res.json({posts:rows});
 }catch(e){next(e)}});
 app.post("/api/creator/scheduled-posts",requireUser,async(req,res,next)=>{try{
  if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
  const body=clean(req.body?.body),when=Date.parse(req.body?.publishAt||"");
  if(!body)return fail(res,400,"متن پست را وارد کن.");
  if(body.length>1200)return fail(res,400,"متن پست حداکثر ۱۲۰۰ نویسه است.");
  if(!Number.isFinite(when)||when<Date.now()+60000||when>Date.now()+30*86400000)return fail(res,400,"زمان انتشار باید دست‌کم یک دقیقه و حداکثر ۳۰ روز بعد باشد.");
  if(/porn|xxx|پورن|برهنه|محتوای جنسی صریح/i.test(body))return fail(res,400,"این متن برای زمان‌بندی قابل قبول نیست.");
  const postId=id();const {rows}=await pool.query("INSERT INTO creator_scheduled_posts(id,user_id,body,publish_at) VALUES($1,$2,$3,to_timestamp($4/1000.0)) RETURNING id,body,publish_at,status",[postId,req.user.id,body,when]);
  res.status(201).json({ok:true,post:rows[0]});
 }catch(e){next(e)}});
 app.delete("/api/creator/scheduled-posts/:id",requireUser,async(req,res,next)=>{try{
  if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
  const {rowCount}=await pool.query("DELETE FROM creator_scheduled_posts WHERE id=$1 AND user_id=$2 AND status='scheduled'",[req.params.id,req.user.id]);
  if(!rowCount)return fail(res,404,"پست زمان‌بندی‌شده پیدا نشد یا قبلاً منتشر شده است.");
  res.json({ok:true});
 }catch(e){next(e)}});

 app.get("/api/channels",requireUser,async(req,res,next)=>{try{
  const {rows}=await pool.query(`
   SELECT c.id,c.title,c.description,c.owner_id,u.username owner_username,
    (SELECT count(*)::int FROM broadcast_channel_members m WHERE m.channel_id=c.id) member_count,
    EXISTS(SELECT 1 FROM broadcast_channel_members mine WHERE mine.channel_id=c.id AND mine.user_id=$1) subscribed
   FROM broadcast_channels c JOIN users u ON u.id=c.owner_id
   ORDER BY c.created_at DESC LIMIT 100
  `,[req.user.id]);res.json({channels:rows});
 }catch(e){next(e)}});
 app.post("/api/channels",requireUser,async(req,res,next)=>{try{
  if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
  const title=clean(req.body?.title,60),description=clean(req.body?.description,240);
  if(!title)return fail(res,400,"نام کانال را وارد کن.");
  const channelId=id();await pool.query("INSERT INTO broadcast_channels(id,owner_id,title,description) VALUES($1,$2,$3,$4)",[channelId,req.user.id,title,description]);
  await pool.query("INSERT INTO broadcast_channel_members(channel_id,user_id,role) VALUES($1,$2,'owner')",[channelId,req.user.id]);
  res.status(201).json({ok:true,channel:{id:channelId,title,description,owner_id:req.user.id,subscribed:true,member_count:1}});
 }catch(e){next(e)}});
 app.post("/api/channels/:id/subscribe",requireUser,async(req,res,next)=>{try{
  if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
  const found=await pool.query("SELECT id,owner_id FROM broadcast_channels WHERE id=$1",[req.params.id]);if(!found.rowCount)return fail(res,404,"کانال پیدا نشد.");
  await pool.query("INSERT INTO broadcast_channel_members(channel_id,user_id,role) VALUES($1,$2,'subscriber') ON CONFLICT DO NOTHING",[req.params.id,req.user.id]);
  res.json({ok:true,subscribed:true});
 }catch(e){next(e)}});
 app.delete("/api/channels/:id/subscribe",requireUser,async(req,res,next)=>{try{
  if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
  await pool.query("DELETE FROM broadcast_channel_members WHERE channel_id=$1 AND user_id=$2 AND role='subscriber'",[req.params.id,req.user.id]);res.json({ok:true,subscribed:false});
 }catch(e){next(e)}});
 app.get("/api/channels/:id/posts",requireUser,async(req,res,next)=>{try{
  const access=await pool.query("SELECT 1 FROM broadcast_channel_members WHERE channel_id=$1 AND user_id=$2",[req.params.id,req.user.id]);if(!access.rowCount)return fail(res,403,"برای دیدن پیام‌های کانال باید عضو آن باشی.");
  const {rows}=await pool.query("SELECT p.id,p.body,p.created_at,u.username FROM broadcast_channel_posts p JOIN users u ON u.id=p.author_id WHERE p.channel_id=$1 ORDER BY p.created_at DESC LIMIT 100",[req.params.id]);res.json({posts:rows});
 }catch(e){next(e)}});
 app.post("/api/channels/:id/posts",requireUser,async(req,res,next)=>{try{
  if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
  const body=clean(req.body?.body,2000);if(!body)return fail(res,400,"متن پیام کانال را وارد کن.");
  const owner=await pool.query("SELECT 1 FROM broadcast_channels WHERE id=$1 AND owner_id=$2",[req.params.id,req.user.id]);if(!owner.rowCount)return fail(res,403,"فقط سازنده کانال می‌تواند پیام منتشر کند.");
  const postId=id();const {rows}=await pool.query("INSERT INTO broadcast_channel_posts(id,channel_id,author_id,body) VALUES($1,$2,$3,$4) RETURNING id,body,created_at",[postId,req.params.id,req.user.id,body]);
  res.status(201).json({ok:true,post:rows[0]});
 }catch(e){next(e)}});

 app.get("/api/recommendation-settings",requireUser,async(req,res,next)=>{try{
  const {rows}=await pool.query("SELECT personalized,hide_recommendations,muted_keywords FROM recommendation_preferences WHERE user_id=$1",[req.user.id]);
  res.json({settings:rows[0]||{personalized:true,hide_recommendations:false,muted_keywords:[]}});
 }catch(e){next(e)}});
 app.put("/api/recommendation-settings",requireUser,async(req,res,next)=>{try{
  if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
  const personalized=req.body?.personalized!==false,hide=!!req.body?.hide_recommendations;
  const keywords=Array.isArray(req.body?.muted_keywords)?[...new Set(req.body.muted_keywords.map(x=>clean(x,32).toLocaleLowerCase()).filter(Boolean))].slice(0,30):[];
  const {rows}=await pool.query("INSERT INTO recommendation_preferences(user_id,personalized,hide_recommendations,muted_keywords,updated_at) VALUES($1,$2,$3,$4,now()) ON CONFLICT(user_id) DO UPDATE SET personalized=EXCLUDED.personalized,hide_recommendations=EXCLUDED.hide_recommendations,muted_keywords=EXCLUDED.muted_keywords,updated_at=now() RETURNING personalized,hide_recommendations,muted_keywords",[req.user.id,personalized,hide,keywords]);
  res.json({ok:true,settings:rows[0]});
 }catch(e){next(e)}});

 app.post("/api/stories/:id/poll",requireUser,async(req,res,next)=>{try{
  if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
  const question=clean(req.body?.question,120),options=Array.isArray(req.body?.options)?req.body.options.map(x=>clean(x,48)).filter(Boolean):[];
  if(!question||options.length<2||options.length>4||new Set(options).size!==options.length)return fail(res,400,"نظرسنجی به یک سؤال و ۲ تا ۴ گزینه متفاوت نیاز دارد.");
  const story=await pool.query("SELECT id FROM stories WHERE id=$1 AND user_id=$2 AND expires_at>now()",[req.params.id,req.user.id]);if(!story.rowCount)return fail(res,404,"استوری پیدا نشد یا منقضی شده است.");
  const pollId=id();const {rows}=await pool.query("INSERT INTO story_polls(id,story_id,owner_id,question,options) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(story_id) DO UPDATE SET question=EXCLUDED.question,options=EXCLUDED.options RETURNING id,question,options",[pollId,req.params.id,req.user.id,question,JSON.stringify(options)]);
  res.status(201).json({ok:true,poll:rows[0]});
 }catch(e){next(e)}});
 app.get("/api/stories/:id/poll",requireUser,async(req,res,next)=>{try{
  if(!await canViewStory(req.params.id,req.user.id))return fail(res,404,"استوری پیدا نشد.");
  const {rows}=await pool.query(`
   SELECT p.id,p.question,p.options,p.owner_id,
    COALESCE((SELECT json_agg(json_build_object('option_index',v.option_index,'total',v.total) ORDER BY v.option_index) FROM (SELECT option_index,count(*)::int total FROM story_poll_votes WHERE poll_id=p.id GROUP BY option_index) v),'[]'::json) results,
    (SELECT option_index FROM story_poll_votes WHERE poll_id=p.id AND user_id=$2) my_vote
   FROM story_polls p JOIN stories s ON s.id=p.story_id
   WHERE p.story_id=$1 AND s.expires_at>now()
  `,[req.params.id,req.user.id]);if(!rows.length)return fail(res,404,"نظرسنجی فعالی برای این استوری نیست.");
  const owner=rows[0].owner_id===req.user.id;
  res.json({poll:{...rows[0],results:(owner||rows[0].my_vote!==null)?rows[0].results:undefined}});
 }catch(e){next(e)}});
 app.post("/api/stories/:id/poll/vote",requireUser,async(req,res,next)=>{try{
  if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
  if(!await canViewStory(req.params.id,req.user.id))return fail(res,404,"استوری پیدا نشد.");
  const index=Number(req.body?.optionIndex);if(!Number.isInteger(index)||index<0||index>3)return fail(res,400,"گزینه انتخاب‌شده معتبر نیست.");
  const poll=await pool.query("SELECT p.id,p.options,s.user_id FROM story_polls p JOIN stories s ON s.id=p.story_id WHERE p.story_id=$1 AND s.expires_at>now()",[req.params.id]);if(!poll.rowCount)return fail(res,404,"نظرسنجی پیدا نشد.");
  if(index>=poll.rows[0].options.length)return fail(res,400,"این گزینه وجود ندارد.");
  await pool.query("INSERT INTO story_poll_votes(poll_id,user_id,option_index) VALUES($1,$2,$3) ON CONFLICT(poll_id,user_id) DO UPDATE SET option_index=EXCLUDED.option_index,created_at=now()",[poll.rows[0].id,req.user.id,index]);
  res.json({ok:true,voted:true});
 }catch(e){next(e)}});

 app.get("/api/creator/analytics",requireUser,async(req,res,next)=>{try{
  const [posts,reels,followers]=await Promise.all([
   pool.query("SELECT count(*)::int posts,COALESCE(sum((SELECT count(*) FROM post_views v WHERE v.post_id=p.id)),0)::int post_views,COALESCE(sum((SELECT count(*) FROM likes l WHERE l.post_id=p.id)),0)::int likes FROM posts p WHERE p.user_id=$1 AND p.status='published'",[req.user.id]),
   pool.query("SELECT count(*)::int reels,COALESCE(sum((SELECT count(*) FROM reel_views v WHERE v.reel_id=r.id)),0)::int reel_views FROM reels r WHERE r.user_id=$1 AND r.status='published'",[req.user.id]),
   pool.query("SELECT count(*)::int followers FROM follows WHERE followed_id=$1 AND status='accepted'",[req.user.id])
  ]);
  res.json({posts:posts.rows[0],reels:reels.rows[0],followers:followers.rows[0].followers});
 }catch(e){next(e)}});
}
