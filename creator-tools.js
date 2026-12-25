import crypto from "node:crypto";

const id = () => crypto.randomUUID();
const BASE32="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Encode(buffer){
 let bits=0,value=0,out="";
 for(const byte of buffer){value=(value<<8)|byte;bits+=8;while(bits>=5){out+=BASE32[(value>>>(bits-5))&31];bits-=5}}
 if(bits)out+=BASE32[(value<<(5-bits))&31];
 return out;
}
function base32Decode(text){
 let bits=0,value=0,out=[];
 for(const char of String(text).replace(/=+$/,"").toUpperCase()){
  const index=BASE32.indexOf(char);if(index<0)throw new Error("Invalid authenticator secret");
  value=(value<<5)|index;bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8}
 }
 return Buffer.from(out);
}
function totp(secret,time=Date.now()){
 const counter=BigInt(Math.floor(time/30000)),buffer=Buffer.alloc(8);buffer.writeBigUInt64BE(counter);
 const digest=crypto.createHmac("sha1",base32Decode(secret)).update(buffer).digest(),offset=digest[digest.length-1]&15;
 const binary=((digest[offset]&127)<<24)|((digest[offset+1]&255)<<16)|((digest[offset+2]&255)<<8)|(digest[offset+3]&255);
 return String(binary%1000000).padStart(6,"0");
}
export function verifyTotp(secret,code){
 const value=String(code||"").replace(/\s/g,"");if(!/^\d{6}$/.test(value))return false;
 const now=Date.now();return [-30000,0,30000].some(delta=>crypto.timingSafeEqual(Buffer.from(totp(secret,now+delta)),Buffer.from(value)));
}

const clean = (value, max = 4000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const fail = (res, status, error) => res.status(status).json({ error });
const validOrigin = req => !!req.get("origin") && req.get("origin") === `${req.protocol}://${req.get("host")}`;

export async function installCreatorTools(app, pool, requireUser) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_totp(
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      secret TEXT NOT NULL,
      pending_secret TEXT,
      enabled BOOLEAN NOT NULL DEFAULT false,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS auth_login_challenges(
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      attempts SMALLINT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE auth_login_challenges ADD COLUMN IF NOT EXISTS attempts SMALLINT NOT NULL DEFAULT 0;
    CREATE INDEX IF NOT EXISTS auth_login_challenges_expiry_idx ON auth_login_challenges(expires_at);
    CREATE TABLE IF NOT EXISTS recommendation_preferences(
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      personalized BOOLEAN NOT NULL DEFAULT true,
      muted_topics TEXT[] NOT NULL DEFAULT '{}',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS scheduled_posts(
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body VARCHAR(1200) NOT NULL,
      scheduled_at TIMESTAMPTZ NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'scheduled',
      published_post_id TEXT REFERENCES posts(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS scheduled_posts_due_idx ON scheduled_posts(scheduled_at) WHERE status='scheduled';
    ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS media_type VARCHAR(40);
    ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS media_data BYTEA;
    CREATE TABLE IF NOT EXISTS broadcast_channels(
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(80) NOT NULL,
      description VARCHAR(240) NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS broadcast_members(
      channel_id TEXT NOT NULL REFERENCES broadcast_channels(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role VARCHAR(16) NOT NULL DEFAULT 'member',
      joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(channel_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS broadcast_messages(
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL REFERENCES broadcast_channels(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body VARCHAR(2000) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS broadcast_messages_feed_idx ON broadcast_messages(channel_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS story_interactive_stickers(
      story_id TEXT PRIMARY KEY REFERENCES stories(id) ON DELETE CASCADE,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sticker_type VARCHAR(16) NOT NULL CHECK(sticker_type IN ('poll','quiz')),
      question VARCHAR(180) NOT NULL,
      options JSONB NOT NULL,
      correct_option SMALLINT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS story_sticker_votes(
      story_id TEXT NOT NULL REFERENCES story_interactive_stickers(story_id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      option_index SMALLINT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(story_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS yasna_calls(
      id TEXT PRIMARY KEY,
      caller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      callee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      call_type VARCHAR(8) NOT NULL CHECK(call_type IN ('voice','video')),
      status VARCHAR(16) NOT NULL DEFAULT 'ringing',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ended_at TIMESTAMPTZ,
      CHECK(caller_id<>callee_id)
    );
    CREATE INDEX IF NOT EXISTS yasna_calls_incoming_idx ON yasna_calls(callee_id,status,created_at DESC);
    CREATE TABLE IF NOT EXISTS yasna_call_signals(
      id BIGSERIAL PRIMARY KEY,
      call_id TEXT NOT NULL REFERENCES yasna_calls(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      payload JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS yasna_call_signals_idx ON yasna_call_signals(call_id,id);
    CREATE TABLE IF NOT EXISTS yasna_live_rooms(
      id TEXT PRIMARY KEY,
      host_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(100) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'live',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ended_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS yasna_live_members(
      room_id TEXT NOT NULL REFERENCES yasna_live_rooms(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY(room_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS yasna_live_chat(
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES yasna_live_rooms(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body VARCHAR(500) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS yasna_live_signals(
      id BIGSERIAL PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES yasna_live_rooms(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      payload JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS friend_city_shares(
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      city VARCHAR(80) NOT NULL DEFAULT '',
      enabled BOOLEAN NOT NULL DEFAULT false,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS creator_music(
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(80) NOT NULL,
      mime_type VARCHAR(40) NOT NULL,
      audio_data BYTEA NOT NULL,
      byte_size INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS sponsorship_requests(
      id TEXT PRIMARY KEY,
      creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(100) NOT NULL,
      description VARCHAR(500) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  app.get("/api/security/2fa", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query("SELECT enabled FROM user_totp WHERE user_id=$1",[req.user.id]);res.json({enabled:!!rows[0]?.enabled})}catch(e){next(e)}
  });
  app.post("/api/security/2fa/setup", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const secret=base32Encode(crypto.randomBytes(20));await pool.query("INSERT INTO user_totp(user_id,secret,pending_secret,enabled) VALUES($1,'',$2,false) ON CONFLICT(user_id) DO UPDATE SET pending_secret=EXCLUDED.pending_secret,updated_at=now()",[req.user.id,secret]);const label=encodeURIComponent("YasnaGram:"+req.user.username);const issuer=encodeURIComponent("YasnaGram");res.json({secret,otpauthUrl:"otpauth://totp/"+label+"?secret="+secret+"&issuer="+issuer+"&algorithm=SHA1&digits=6&period=30"})}catch(e){next(e)}
  });
  app.post("/api/security/2fa/enable", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const {rows}=await pool.query("SELECT pending_secret FROM user_totp WHERE user_id=$1",[req.user.id]);if(!rows[0]?.pending_secret)return fail(res,400,"ابتدا راه‌اندازی تأیید دومرحله‌ای را شروع کن.");if(!verifyTotp(rows[0].pending_secret,req.body?.code))return fail(res,400,"کد برنامه احراز هویت درست نیست.");await pool.query("UPDATE user_totp SET secret=pending_secret,pending_secret=NULL,enabled=true,updated_at=now() WHERE user_id=$1",[req.user.id]);res.json({ok:true,enabled:true})}catch(e){next(e)}
  });
  app.delete("/api/security/2fa", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const {rows}=await pool.query("SELECT secret,enabled FROM user_totp WHERE user_id=$1",[req.user.id]);if(!rows[0]?.enabled)return fail(res,400,"تأیید دومرحله‌ای فعال نیست.");if(!verifyTotp(rows[0].secret,req.body?.code))return fail(res,400,"کد برنامه احراز هویت درست نیست.");await pool.query("DELETE FROM user_totp WHERE user_id=$1",[req.user.id]);res.json({ok:true,enabled:false})}catch(e){next(e)}
  });

  app.get("/api/creator/preferences", requireUser, async (req,res,next) => {
    try {
      const {rows}=await pool.query("SELECT personalized,muted_topics FROM recommendation_preferences WHERE user_id=$1",[req.user.id]);
      res.json({preferences:rows[0]||{personalized:true,muted_topics:[]}});
    } catch(e){next(e)}
  });
  app.put("/api/creator/preferences", requireUser, async (req,res,next) => {
    try {
      if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
      const personalized=req.body?.personalized!==false;
      const topics=Array.isArray(req.body?.mutedTopics)?[...new Set(req.body.mutedTopics.map(x=>clean(x,32).toLocaleLowerCase()).filter(x=>/^[\p{L}\p{N}_ -]{2,32}$/u.test(x)))].slice(0,30):[];
      const {rows}=await pool.query("INSERT INTO recommendation_preferences(user_id,personalized,muted_topics) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET personalized=EXCLUDED.personalized,muted_topics=EXCLUDED.muted_topics,updated_at=now() RETURNING personalized,muted_topics",[req.user.id,personalized,topics]);
      res.json({ok:true,preferences:rows[0]});
    } catch(e){next(e)}
  });

  app.get("/api/creator/scheduled-posts", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query("SELECT id,body,scheduled_at,status,created_at FROM scheduled_posts WHERE user_id=$1 ORDER BY scheduled_at DESC LIMIT 50",[req.user.id]);res.json({posts:rows})}catch(e){next(e)}
  });
  app.post("/api/creator/scheduled-posts", requireUser, async(req,res,next)=>{
    try{
      if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
      const body=clean(req.body?.body,1200),date=new Date(req.body?.scheduledAt),mediaType=clean(req.body?.mediaType,40),encoded=clean(req.body?.mediaBase64,3*1024*1024);
      if(!body&&!encoded)return fail(res,400,"متن یا تصویر پست را وارد کن.");
      if(Number.isNaN(date.getTime())||date.getTime()<Date.now()+60000||date.getTime()>Date.now()+90*24*60*60*1000)return fail(res,400,"زمان انتشار باید حداقل یک دقیقه و حداکثر ۹۰ روز بعد باشد.");
      let media=null;if(encoded){if(!["image/jpeg","image/png","image/webp"].includes(mediaType)||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return fail(res,400,"فرمت تصویر معتبر نیست.");media=Buffer.from(encoded,"base64");if(!media.length||media.length>2*1024*1024)return fail(res,413,"حجم تصویر باید حداکثر ۲ مگابایت باشد.");}
      const {rows}=await pool.query("INSERT INTO scheduled_posts(id,user_id,body,scheduled_at,media_type,media_data) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,body,scheduled_at,status",[id(),req.user.id,body,date,media?mediaType:null,media]);
      res.status(201).json({ok:true,post:rows[0]});
    }catch(e){next(e)}
  });
  app.delete("/api/creator/scheduled-posts/:id", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const r=await pool.query("DELETE FROM scheduled_posts WHERE id=$1 AND user_id=$2 AND status='scheduled' RETURNING id",[req.params.id,req.user.id]);if(!r.rowCount)return fail(res,404,"پست زمان‌بندی‌شده پیدا نشد.");res.json({ok:true})}catch(e){next(e)}
  });

  app.get("/api/channels", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query(`
      SELECT c.id,c.title,c.description,c.owner_id,u.username,
        EXISTS(SELECT 1 FROM broadcast_members m WHERE m.channel_id=c.id AND m.user_id=$1) joined,
        (SELECT count(*)::int FROM broadcast_members m WHERE m.channel_id=c.id) members_count
      FROM broadcast_channels c JOIN users u ON u.id=c.owner_id
      WHERE c.owner_id=$1 OR EXISTS(SELECT 1 FROM broadcast_members m WHERE m.channel_id=c.id AND m.user_id=$1)
      ORDER BY c.created_at DESC LIMIT 50
    `,[req.user.id]);res.json({channels:rows})}catch(e){next(e)}
  });
  app.get("/api/channels/discover", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query(`
      SELECT c.id,c.title,c.description,u.username,(SELECT count(*)::int FROM broadcast_members m WHERE m.channel_id=c.id) members_count
      FROM broadcast_channels c JOIN users u ON u.id=c.owner_id
      WHERE c.owner_id<>$1 AND NOT EXISTS(SELECT 1 FROM broadcast_members mine WHERE mine.channel_id=c.id AND mine.user_id=$1)
      ORDER BY c.created_at DESC LIMIT 50
    `,[req.user.id]);res.json({channels:rows})}catch(e){next(e)}
  });
  app.post("/api/channels", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const title=clean(req.body?.title,80),description=clean(req.body?.description,240);if(title.length<3)return fail(res,400,"نام کانال باید حداقل ۳ نویسه باشد.");const idValue=id();await pool.query("INSERT INTO broadcast_channels(id,owner_id,title,description) VALUES($1,$2,$3,$4)",[idValue,req.user.id,title,description]);await pool.query("INSERT INTO broadcast_members(channel_id,user_id,role) VALUES($1,$2,'owner')",[idValue,req.user.id]);res.status(201).json({ok:true,id:idValue})}catch(e){next(e)}
  });
  app.post("/api/channels/:id/join", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const exists=await pool.query("SELECT id FROM broadcast_channels WHERE id=$1",[req.params.id]);if(!exists.rowCount)return fail(res,404,"کانال پیدا نشد.");await pool.query("INSERT INTO broadcast_members(channel_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.params.id,req.user.id]);res.json({ok:true})}catch(e){next(e)}
  });
  app.get("/api/channels/:id/messages", requireUser, async(req,res,next)=>{
    try{const member=await pool.query("SELECT role FROM broadcast_members WHERE channel_id=$1 AND user_id=$2",[req.params.id,req.user.id]);if(!member.rowCount)return fail(res,403,"ابتدا عضو کانال شو.");const {rows}=await pool.query("SELECT m.id,m.body,m.created_at,u.username,p.display_name FROM broadcast_messages m JOIN users u ON u.id=m.author_id JOIN profiles p ON p.user_id=u.id WHERE m.channel_id=$1 ORDER BY m.created_at DESC LIMIT 100",[req.params.id]);res.json({messages:rows.reverse(),role:member.rows[0].role})}catch(e){next(e)}
  });
  app.post("/api/channels/:id/messages", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const member=await pool.query("SELECT role FROM broadcast_members WHERE channel_id=$1 AND user_id=$2",[req.params.id,req.user.id]);if(!member.rowCount)return fail(res,403,"ابتدا عضو کانال شو.");if(!["owner","admin"].includes(member.rows[0].role))return fail(res,403,"فقط مدیر کانال می‌تواند پیام منتشر کند.");const body=clean(req.body?.body,2000);if(!body)return fail(res,400,"متن پیام را وارد کن.");const {rows}=await pool.query("INSERT INTO broadcast_messages(id,channel_id,author_id,body) VALUES($1,$2,$3,$4) RETURNING id,body,created_at",[id(),req.params.id,req.user.id,body]);res.status(201).json({message:rows[0]})}catch(e){next(e)}
  });

  app.get("/api/creator/stories", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query("SELECT id,text,created_at,expires_at FROM stories WHERE user_id=$1 AND expires_at>now() ORDER BY created_at DESC LIMIT 20",[req.user.id]);res.json({stories:rows})}catch(e){next(e)}
  });
  app.post("/api/stories/:id/sticker", requireUser, async(req,res,next)=>{
    try{
      if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
      const story=await pool.query("SELECT id FROM stories WHERE id=$1 AND user_id=$2 AND expires_at>now()",[req.params.id,req.user.id]);if(!story.rowCount)return fail(res,404,"استوری فعال خودت پیدا نشد.");
      const type=req.body?.type==="quiz"?"quiz":"poll",question=clean(req.body?.question,180),options=Array.isArray(req.body?.options)?req.body.options.map(x=>clean(x,60)).filter(Boolean).slice(0,4):[];
      if(!question||options.length<2)return fail(res,400,"سؤال و دست‌کم دو گزینه لازم است.");
      const correct=type==="quiz"&&Number.isInteger(req.body?.correctOption)&&req.body.correctOption>=0&&req.body.correctOption<options.length?req.body.correctOption:null;
      const {rows}=await pool.query("INSERT INTO story_interactive_stickers(story_id,owner_id,sticker_type,question,options,correct_option) VALUES($1,$2,$3,$4,$5::jsonb,$6) ON CONFLICT(story_id) DO UPDATE SET sticker_type=EXCLUDED.sticker_type,question=EXCLUDED.question,options=EXCLUDED.options,correct_option=EXCLUDED.correct_option RETURNING story_id,sticker_type,question,options",[req.params.id,req.user.id,type,question,JSON.stringify(options),correct]);
      res.json({ok:true,sticker:rows[0]});
    }catch(e){next(e)}
  });
  app.get("/api/stories/:id/sticker", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query("SELECT s.story_id,s.sticker_type,s.question,s.options,EXISTS(SELECT 1 FROM story_sticker_votes v WHERE v.story_id=s.story_id AND v.user_id=$2) voted,(SELECT option_index FROM story_sticker_votes v WHERE v.story_id=s.story_id AND v.user_id=$2) my_vote,(SELECT COALESCE(json_agg(json_build_object('option_index',counts.option_index,'votes',counts.votes)),'[]'::json) FROM (SELECT option_index,count(*)::int votes FROM story_sticker_votes WHERE story_id=s.story_id GROUP BY option_index) counts) counts FROM story_interactive_stickers s JOIN stories st ON st.id=s.story_id WHERE s.story_id=$1 AND st.expires_at>now() AND (st.user_id=$2 OR st.audience='public' OR (st.audience='close_friends' AND EXISTS(SELECT 1 FROM close_friends cf WHERE cf.owner_id=st.user_id AND cf.friend_id=$2)))",[req.params.id,req.user.id]);if(!rows.length)return fail(res,404,"نظرسنجی فعالی وجود ندارد.");res.json({sticker:rows[0]})}catch(e){next(e)}
  });
  app.post("/api/stories/:id/sticker/vote", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const index=Number(req.body?.optionIndex);const {rows}=await pool.query("SELECT s.options,s.correct_option,st.user_id,st.expires_at FROM story_interactive_stickers s JOIN stories st ON st.id=s.story_id WHERE s.story_id=$1 AND st.expires_at>now() AND (st.user_id=$2 OR st.audience='public' OR (st.audience='close_friends' AND EXISTS(SELECT 1 FROM close_friends cf WHERE cf.owner_id=st.user_id AND cf.friend_id=$2)))",[req.params.id,req.user.id]);if(!rows.length)return fail(res,404,"نظرسنجی در دسترس نیست.");const options=rows[0].options;if(!Number.isInteger(index)||index<0||index>=options.length)return fail(res,400,"گزینه معتبر نیست.");if(rows[0].user_id===req.user.id)return fail(res,400,"نمی‌توانی در نظرسنجی استوری خودت شرکت کنی.");await pool.query("INSERT INTO story_sticker_votes(story_id,user_id,option_index) VALUES($1,$2,$3) ON CONFLICT(story_id,user_id) DO UPDATE SET option_index=EXCLUDED.option_index,created_at=now()",[req.params.id,req.user.id,index]);const counts=await pool.query("SELECT option_index,count(*)::int votes FROM story_sticker_votes WHERE story_id=$1 GROUP BY option_index",[req.params.id]);res.json({ok:true,counts:counts.rows,correct:rows[0].correct_option===null?null:rows[0].correct_option===index})}catch(e){next(e)}
  });

  app.post("/api/calls", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const username=clean(req.body?.username,24).toLowerCase(),type=req.body?.type==="video"?"video":"voice";const target=await pool.query("SELECT id FROM users WHERE lower(username)=$1 AND is_active=true",[username]);if(!target.rowCount)return fail(res,404,"کاربر پیدا نشد.");const callee=target.rows[0].id;if(callee===req.user.id)return fail(res,400,"نمی‌توانی با خودت تماس بگیری.");const blocked=await pool.query("SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)",[req.user.id,callee]);if(blocked.rowCount)return fail(res,403,"تماس با این حساب در دسترس نیست.");const {rows}=await pool.query("INSERT INTO yasna_calls(id,caller_id,callee_id,call_type) VALUES($1,$2,$3,$4) RETURNING id,status,call_type",[id(),req.user.id,callee,type]);res.status(201).json({call:rows[0]})}catch(e){next(e)}
  });
  app.get("/api/calls/incoming", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query("SELECT c.id,c.call_type,c.created_at,u.username,p.display_name FROM yasna_calls c JOIN users u ON u.id=c.caller_id JOIN profiles p ON p.user_id=u.id WHERE c.callee_id=$1 AND c.status='ringing' AND c.created_at>now()-interval '2 minutes' ORDER BY c.created_at DESC LIMIT 10",[req.user.id]);res.json({calls:rows})}catch(e){next(e)}
  });
  app.get("/api/calls/:id", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query("SELECT id,caller_id,callee_id,call_type,status,created_at,ended_at FROM yasna_calls WHERE id=$1 AND (caller_id=$2 OR callee_id=$2)",[req.params.id,req.user.id]);if(!rows.length)return fail(res,404,"تماس پیدا نشد.");res.json({call:rows[0]})}catch(e){next(e)}
  });
  app.get("/api/calls/:id/signals", requireUser, async(req,res,next)=>{
    try{const c=await pool.query("SELECT caller_id,callee_id FROM yasna_calls WHERE id=$1 AND status IN ('ringing','active')",[req.params.id]);if(!c.rowCount||![c.rows[0].caller_id,c.rows[0].callee_id].includes(req.user.id))return fail(res,404,"تماس پیدا نشد.");const after=Number(req.query.after)||0;const {rows}=await pool.query("SELECT id,sender_id,payload,created_at FROM yasna_call_signals WHERE call_id=$1 AND id>$2 AND sender_id<>$3 ORDER BY id ASC LIMIT 100",[req.params.id,after,req.user.id]);res.json({signals:rows})}catch(e){next(e)}
  });
  app.post("/api/calls/:id/signals", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const c=await pool.query("SELECT caller_id,callee_id,status FROM yasna_calls WHERE id=$1",[req.params.id]);if(!c.rowCount||![c.rows[0].caller_id,c.rows[0].callee_id].includes(req.user.id)||!["ringing","active"].includes(c.rows[0].status))return fail(res,404,"تماس پیدا نشد.");const payload=req.body?.payload;if(!payload||typeof payload!=="object"||JSON.stringify(payload).length>12000)return fail(res,400,"داده ارتباطی معتبر نیست.");const {rows}=await pool.query("INSERT INTO yasna_call_signals(call_id,sender_id,payload) VALUES($1,$2,$3::jsonb) RETURNING id",[req.params.id,req.user.id,JSON.stringify(payload)]);res.status(201).json({ok:true,id:rows[0].id})}catch(e){next(e)}
  });
  app.patch("/api/calls/:id", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const status=["active","declined","ended"].includes(req.body?.status)?req.body.status:null;if(!status)return fail(res,400,"وضعیت تماس معتبر نیست.");const {rows}=await pool.query("UPDATE yasna_calls SET status=$1,ended_at=CASE WHEN $1 IN ('declined','ended') THEN now() ELSE ended_at END WHERE id=$2 AND (caller_id=$3 OR callee_id=$3) AND status IN ('ringing','active') RETURNING id,status",[status,req.params.id,req.user.id]);if(!rows.length)return fail(res,404,"تماس پیدا نشد.");res.json({ok:true,call:rows[0]})}catch(e){next(e)}
  });

  app.get("/api/live", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query("SELECT r.id,r.title,r.host_id,u.username,p.display_name,(SELECT count(*)::int FROM yasna_live_members m WHERE m.room_id=r.id) viewers FROM yasna_live_rooms r JOIN users u ON u.id=r.host_id JOIN profiles p ON p.user_id=u.id WHERE r.status='live' ORDER BY r.created_at DESC LIMIT 30");res.json({rooms:rows})}catch(e){next(e)}
  });
  app.post("/api/live", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const title=clean(req.body?.title,100);if(title.length<3)return fail(res,400,"عنوان پخش زنده را وارد کن.");const idValue=id();await pool.query("INSERT INTO yasna_live_rooms(id,host_id,title) VALUES($1,$2,$3)",[idValue,req.user.id,title]);await pool.query("INSERT INTO yasna_live_members(room_id,user_id) VALUES($1,$2)",[idValue,req.user.id]);res.status(201).json({ok:true,id:idValue})}catch(e){next(e)}
  });
  app.post("/api/live/:id/join", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const room=await pool.query("SELECT host_id FROM yasna_live_rooms WHERE id=$1 AND status='live'",[req.params.id]);if(!room.rowCount)return fail(res,404,"پخش زنده پایان یافته است.");if(room.rows[0].host_id!==req.user.id){const blocked=await pool.query("SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)",[req.user.id,room.rows[0].host_id]);if(blocked.rowCount)return fail(res,403,"این پخش در دسترس نیست.");}await pool.query("INSERT INTO yasna_live_members(room_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.params.id,req.user.id]);res.json({ok:true})}catch(e){next(e)}
  });
  app.get("/api/live/:id/members", requireUser, async(req,res,next)=>{
    try{
      const room=await pool.query("SELECT host_id,title FROM yasna_live_rooms WHERE id=$1 AND status='live'",[req.params.id]);
      if(!room.rowCount)return fail(res,404,"پخش زنده پایان یافته است.");
      const mine=await pool.query("SELECT 1 FROM yasna_live_members WHERE room_id=$1 AND user_id=$2",[req.params.id,req.user.id]);
      if(!mine.rowCount)return fail(res,403,"ابتدا وارد پخش شو.");
      const {rows}=await pool.query("SELECT u.id,u.username,p.display_name FROM yasna_live_members m JOIN users u ON u.id=m.user_id JOIN profiles p ON p.user_id=u.id WHERE m.room_id=$1 AND u.is_active=true AND m.user_id<>$2",[req.params.id,req.user.id]);
      res.json({host_id:room.rows[0].host_id,title:room.rows[0].title,members:rows});
    }catch(e){next(e)}
  });
  app.delete("/api/live/:id/leave", requireUser, async(req,res,next)=>{
    try{
      if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");
      const room=await pool.query("SELECT host_id FROM yasna_live_rooms WHERE id=$1 AND status='live'",[req.params.id]);
      if(!room.rowCount)return res.json({ok:true});
      if(room.rows[0].host_id===req.user.id)await pool.query("UPDATE yasna_live_rooms SET status='ended',ended_at=now() WHERE id=$1",[req.params.id]);
      else await pool.query("DELETE FROM yasna_live_members WHERE room_id=$1 AND user_id=$2",[req.params.id,req.user.id]);
      res.json({ok:true});
    }catch(e){next(e)}
  });

  app.get("/api/live/:id/chat", requireUser, async(req,res,next)=>{
    try{const m=await pool.query("SELECT 1 FROM yasna_live_members WHERE room_id=$1 AND user_id=$2",[req.params.id,req.user.id]);if(!m.rowCount)return fail(res,403,"ابتدا وارد پخش شو.");const {rows}=await pool.query("SELECT c.id,c.body,c.created_at,u.username FROM yasna_live_chat c JOIN users u ON u.id=c.user_id WHERE c.room_id=$1 ORDER BY c.created_at DESC LIMIT 100",[req.params.id]);res.json({messages:rows.reverse()})}catch(e){next(e)}
  });
  app.post("/api/live/:id/chat", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const m=await pool.query("SELECT 1 FROM yasna_live_members WHERE room_id=$1 AND user_id=$2",[req.params.id,req.user.id]);if(!m.rowCount)return fail(res,403,"ابتدا وارد پخش شو.");const body=clean(req.body?.body,500);if(!body)return fail(res,400,"پیام را وارد کن.");const {rows}=await pool.query("INSERT INTO yasna_live_chat(id,room_id,user_id,body) VALUES($1,$2,$3,$4) RETURNING id,body,created_at",[id(),req.params.id,req.user.id,body]);res.status(201).json({message:rows[0]})}catch(e){next(e)}
  });
  app.post("/api/live/:id/signals", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const m=await pool.query("SELECT 1 FROM yasna_live_members WHERE room_id=$1 AND user_id=$2",[req.params.id,req.user.id]);if(!m.rowCount)return fail(res,403,"ابتدا وارد پخش شو.");const payload=req.body?.payload;if(!payload||typeof payload!=="object"||JSON.stringify(payload).length>12000)return fail(res,400,"داده ارتباطی معتبر نیست.");const recipient=req.body?.recipientId?clean(req.body.recipientId,80):null;if(recipient){const target=await pool.query("SELECT 1 FROM yasna_live_members WHERE room_id=$1 AND user_id=$2",[req.params.id,recipient]);if(!target.rowCount)return fail(res,404,"بیننده پیدا نشد.");}await pool.query("INSERT INTO yasna_live_signals(room_id,sender_id,recipient_id,payload) VALUES($1,$2,$3,$4::jsonb)",[req.params.id,req.user.id,recipient,JSON.stringify(payload)]);res.json({ok:true})}catch(e){next(e)}
  });
  app.get("/api/live/:id/signals", requireUser, async(req,res,next)=>{
    try{const m=await pool.query("SELECT 1 FROM yasna_live_members WHERE room_id=$1 AND user_id=$2",[req.params.id,req.user.id]);if(!m.rowCount)return fail(res,403,"ابتدا وارد پخش شو.");const after=Number(req.query.after)||0;const {rows}=await pool.query("SELECT id,sender_id,payload FROM yasna_live_signals WHERE room_id=$1 AND id>$2 AND sender_id<>$3 AND (recipient_id IS NULL OR recipient_id=$3) ORDER BY id LIMIT 100",[req.params.id,after,req.user.id]);res.json({signals:rows})}catch(e){next(e)}
  });
  app.delete("/api/live/:id", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const r=await pool.query("UPDATE yasna_live_rooms SET status='ended',ended_at=now() WHERE id=$1 AND host_id=$2 AND status='live' RETURNING id",[req.params.id,req.user.id]);if(!r.rowCount)return fail(res,404,"پخش زنده پیدا نشد.");res.json({ok:true})}catch(e){next(e)}
  });

  app.get("/api/creator/map", requireUser, async(req,res,next)=>{
    try{
      const mine=await pool.query("SELECT city,enabled FROM friend_city_shares WHERE user_id=$1",[req.user.id]);
      const {rows}=await pool.query(`
        SELECT u.id,u.username,p.display_name,s.city
        FROM friend_city_shares s JOIN users u ON u.id=s.user_id JOIN profiles p ON p.user_id=u.id
        WHERE s.enabled=true AND s.city<>'' AND EXISTS(SELECT 1 FROM follows a JOIN follows b ON b.follower_id=s.user_id AND b.followed_id=$1 AND b.status='accepted' WHERE a.follower_id=$1 AND a.followed_id=s.user_id AND a.status='accepted')
          AND NOT EXISTS(SELECT 1 FROM blocks x WHERE (x.blocker_id=$1 AND x.blocked_id=s.user_id) OR (x.blocker_id=s.user_id AND x.blocked_id=$1))
        ORDER BY s.city,u.username LIMIT 100
      `,[req.user.id]);
      res.json({mine:mine.rows[0]||{city:"",enabled:false},friends:rows,precision:"city"});
    }catch(e){next(e)}
  });
  app.put("/api/creator/map", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const city=clean(req.body?.city,80),enabled=req.body?.enabled===true;if(enabled&&city.length<2)return fail(res,400,"برای اشتراک‌گذاری اختیاری، نام شهر را وارد کن.");const {rows}=await pool.query("INSERT INTO friend_city_shares(user_id,city,enabled) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET city=EXCLUDED.city,enabled=EXCLUDED.enabled,updated_at=now() RETURNING city,enabled",[req.user.id,city,enabled]);res.json({ok:true,share:rows[0],precision:"city"})}catch(e){next(e)}
  });

  app.post("/api/creator/music", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const title=clean(req.body?.title,80),mime=clean(req.body?.mimeType,40),encoded=clean(req.body?.audioBase64,12*1024*1024);if(!title||!["audio/mpeg","audio/mp4","audio/ogg","audio/wav","audio/webm"].includes(mime)||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return fail(res,400,"عنوان یا فایل صوتی معتبر نیست.");const data=Buffer.from(encoded,"base64");if(!data.length||data.length>8*1024*1024)return fail(res,413,"حجم هر قطعه صوتی حداکثر ۸ مگابایت است.");const {rows}=await pool.query("INSERT INTO creator_music(id,owner_id,title,mime_type,audio_data,byte_size) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,title,mime_type,byte_size,created_at",[id(),req.user.id,title,mime,data,data.length]);res.status(201).json({track:rows[0]})}catch(e){next(e)}
  });
  app.get("/api/creator/music", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query("SELECT id,title,mime_type,byte_size,created_at FROM creator_music WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 30",[req.user.id]);res.json({tracks:rows})}catch(e){next(e)}
  });
  app.get("/api/creator/music/:id/audio", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query("SELECT mime_type,audio_data FROM creator_music WHERE id=$1 AND owner_id=$2",[req.params.id,req.user.id]);if(!rows.length)return res.status(404).end();res.set("Content-Type",rows[0].mime_type).set("Cache-Control","private, no-store").send(rows[0].audio_data)}catch(e){next(e)}
  });

  app.post("/api/creator/sponsorship", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");const title=clean(req.body?.title,100),description=clean(req.body?.description,500);if(title.length<3||description.length<10)return fail(res,400,"عنوان و توضیح همکاری را کامل کن.");const {rows}=await pool.query("INSERT INTO sponsorship_requests(id,creator_id,title,description) VALUES($1,$2,$3,$4) RETURNING id,title,status,created_at",[id(),req.user.id,title,description]);res.status(201).json({request:rows[0],message:"درخواست همکاری ثبت شد و پس از بررسی مدیر پاسخ داده می‌شود. پرداخت یا درآمدی در این مرحله پردازش نمی‌شود."})}catch(e){next(e)}
  });
  app.get("/api/creator/sponsorship", requireUser, async(req,res,next)=>{
    try{const {rows}=await pool.query("SELECT id,title,description,status,created_at FROM sponsorship_requests WHERE creator_id=$1 ORDER BY created_at DESC LIMIT 30",[req.user.id]);res.json({requests:rows})}catch(e){next(e)}
  });
  app.get("/api/admin/sponsorship", requireUser, async(req,res,next)=>{
    try{if(!req.user.is_admin)return fail(res,403,"دسترسی مدیر لازم است.");const {rows}=await pool.query("SELECT s.id,s.title,s.description,s.status,s.created_at,u.username FROM sponsorship_requests s JOIN users u ON u.id=s.creator_id WHERE s.status='pending' ORDER BY s.created_at ASC LIMIT 100");res.json({requests:rows})}catch(e){next(e)}
  });
  app.patch("/api/admin/sponsorship/:id", requireUser, async(req,res,next)=>{
    try{if(!validOrigin(req))return fail(res,403,"درخواست نامعتبر است.");if(!req.user.is_admin)return fail(res,403,"دسترسی مدیر لازم است.");const status=["approved","rejected"].includes(req.body?.status)?req.body.status:null;if(!status)return fail(res,400,"وضعیت معتبر نیست.");const r=await pool.query("UPDATE sponsorship_requests SET status=$1 WHERE id=$2 AND status='pending' RETURNING id,status",[status,req.params.id]);if(!r.rowCount)return fail(res,404,"درخواست همکاری پیدا نشد.");res.json({ok:true,request:r.rows[0]})}catch(e){next(e)}
  });

  const publishDue = async () => {
    const client=await pool.connect();
    try{
      await client.query("BEGIN");
      const due=await client.query("SELECT id,user_id,body,media_type,media_data FROM scheduled_posts WHERE status='scheduled' AND scheduled_at<=now() ORDER BY scheduled_at ASC FOR UPDATE SKIP LOCKED LIMIT 10");
      for(const item of due.rows){
        const postId=id();
        await client.query("INSERT INTO posts(id,user_id,body,status,visibility,media_type,media_data) VALUES($1,$2,$3,'published','public',$4,$5)",[postId,item.user_id,item.body,item.media_type,item.media_data]);
        if(item.media_data&&item.media_type)await client.query("INSERT INTO post_media(post_id,position,media_type,media_data) VALUES($1,0,$2,$3)",[postId,item.media_type,item.media_data]);
        await client.query("UPDATE scheduled_posts SET status='published',published_post_id=$1 WHERE id=$2",[postId,item.id]);
      }
      await client.query("COMMIT");
    }catch(e){await client.query("ROLLBACK");console.error("scheduled_post_publish_error",e?.message||"unknown")}
    finally{client.release()}
  };
  const timer=setInterval(publishDue,30000);
  timer.unref?.();
  await publishDue();
}
