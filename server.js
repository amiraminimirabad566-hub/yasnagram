import express from "express";
import pg from "pg";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installSocialFeatures } from "./social-routes.js";
import { installReelFeatures } from "./reel-routes.js";
import { installCreatorTools, verifyTotp } from "./creator-tools.js";

const { Pool } = pg;
const app = express();
const PORT = Number(process.env.PORT || 10000);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : undefined, max: 10 });
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "12mb" }));
// Allow the official Capacitor app origins to call the same API with secure cookies.
app.use((req,res,next)=>{
  const origin=req.get("origin");
  const trustedMobileOrigin=origin==="https://localhost" || origin==="capacitor://localhost";
  if(req.path.startsWith("/api/") && trustedMobileOrigin){
    res.setHeader("Access-Control-Allow-Origin",origin);
    res.setHeader("Access-Control-Allow-Credentials","true");
    res.setHeader("Access-Control-Allow-Methods","GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers","Content-Type, X-YasnaGram-App, X-Reel-Mime, X-Reel-Caption");
    res.setHeader("Cross-Origin-Resource-Policy","cross-origin");
    res.setHeader("Vary","Origin");
    if(req.method==="OPTIONS") return res.status(204).end();
  }
  next();
});
app.use((req,res,next)=>{
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options","DENY");
  res.setHeader("Permissions-Policy","camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Resource-Policy","same-origin");
  res.setHeader("X-Permitted-Cross-Domain-Policies","none");
  if(req.secure) res.setHeader("Strict-Transport-Security","max-age=31536000; includeSubDomains");
  next();
});
// Apply one CSRF/origin policy to every state-changing API request, including
// endpoints added later. Browser same-origin fetch requests include Origin.
app.use((req,res,next)=>{
  if(req.path.startsWith("/api/") && !["GET","HEAD","OPTIONS"].includes(req.method)){
    const origin=req.get("origin");
    const expected=`${req.protocol}://${req.get("host")}`;
    if(!origin || origin!==expected) return res.status(403).json({error:"درخواست نامعتبر است."});
  }
  next();
});
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
const random = () => crypto.randomBytes(32).toString("base64url");
const cookieOptions = { httpOnly:true, secure:true, sameSite:"none", path:"/", maxAge:7*24*60*60*1000 };
const jsonError = (res,status,error) => res.status(status).json({error});
const blockedTerms = ["porn","xxx","پورن","نود","سکس","برهنگی","برهنه","محتوای جنسی صریح","فیلم جنسی"];
const needsReview = text => blockedTerms.some(term => text.toLocaleLowerCase("fa").includes(term));
const validText = (v,max) => typeof v==="string" && v.trim().length>0 && v.trim().length<=max;
const publicUser = u => ({id:u.id,username:u.username,email:u.email,displayName:u.display_name||u.username,bio:u.bio||"",website:u.website||"",avatarUrl:u.avatar_url||null,isAdmin:!!u.is_admin,isVerified:!!u.is_verified,emailVerified:!!u.email_verified_at});
function readCookie(req,name){
 const item=(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));
 if(!item)return "";
 try{return decodeURIComponent(item.slice(name.length+1))}catch{return ""}
}
function accountSlot(req){const value=readCookie(req,"yasnagram_active_slot");return /^[0-4]$/.test(value)?Number(value):null}
async function accountTokenForSlot(req,slot){
 const token=readCookie(req,"yasnagram_session_"+slot);if(!token)return "";
 const result=await pool.query("SELECT 1 FROM sessions WHERE token_hash=$1 AND expires_at>now()",[hash(token)]);
 return result.rowCount?token:"";
}
async function findAccountSlot(req,userId){
 let free=null;
 for(let slot=0;slot<5;slot++){
  const token=readCookie(req,"yasnagram_session_"+slot);
  if(!token){if(free===null)free=slot;continue}
  const result=await pool.query("SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>now()",[hash(token)]);
  if(result.rows[0]?.user_id===userId)return slot;
  if(!result.rows.length&&free===null)free=slot;
 }
 return free;
}
async function saveAccountSession(req,res,userId,token){
 const slot=await findAccountSlot(req,userId);if(slot===null)return null;
 res.cookie("yasnagram_session_"+slot,token,cookieOptions);
 res.cookie("yasnagram_active_slot",String(slot),cookieOptions);
 res.clearCookie("yasnagram_session",{...cookieOptions,maxAge:0});
 return slot;
}
async function currentUser(req) {
 const slot=accountSlot(req);
 const token=slot===null?readCookie(req,"yasnagram_session"):await accountTokenForSlot(req,slot);
 if(!token)return null;
 const result=await pool.query("SELECT u.id,u.username,u.email,u.is_admin,u.is_verified,u.email_verified_at,p.display_name,p.bio,p.avatar_url,p.website FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN profiles p ON p.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true",[hash(token)]);
 return result.rows[0]||null;
}
function originOk(req){const origin=req.get("origin");return (!!origin && origin===`${req.protocol}://${req.get("host")}`) || req.get("x-yasnagram-app")==="capacitor-v1";}
async function requireUser(req,res,next){try{req.user=await currentUser(req);if(!req.user)return jsonError(res,401,"برای ادامه ابتدا وارد حساب شو.");next()}catch(e){next(e)}}
// YasnaGram is members-only: keep registration/login endpoints public,
// but require a valid session for every other API (including social/Reels APIs).
app.use(async(req,res,next)=>{
 if(!req.path.startsWith("/api/"))return next();
 if(req.path==="/api/health"||req.path.startsWith("/api/auth/"))return next();
 try{
  req.user=await currentUser(req);
  if(!req.user)return jsonError(res,401,"برای استفاده از یسناگرام ابتدا وارد حساب شو یا ثبت‌نام کن.");
  next();
 }catch(error){next(error)}
});
async function canViewPost(postId, viewerId = null) {
  const { rowCount } = await pool.query(`
    SELECT p.id
    FROM posts p
    JOIN users u ON u.id = p.user_id
    JOIN profiles pr ON pr.user_id = u.id
    WHERE p.id = $1
      AND p.status = 'published'
      AND u.is_active = true
      AND (
        p.user_id = $2
        OR (p.visibility = 'public' AND pr.is_private = false)
        OR (
          p.visibility IN ('public', 'followers')
          AND EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = $2
              AND f.followed_id = p.user_id
              AND f.status = 'accepted'
          )
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM blocks b
        WHERE (b.blocker_id = $2 AND b.blocked_id = p.user_id)
           OR (b.blocker_id = p.user_id AND b.blocked_id = $2)
      )
  `, [postId, viewerId]);
  return rowCount > 0;
}
async function initDb(){
 await pool.query(`
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,username VARCHAR(24) UNIQUE NOT NULL,email VARCHAR(254) UNIQUE,phone VARCHAR(16) UNIQUE,password_hash TEXT,is_admin BOOLEAN NOT NULL DEFAULT false,is_active BOOLEAN NOT NULL DEFAULT true,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
  ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(16);
  CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique ON users(phone) WHERE phone IS NOT NULL;
  ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;
  CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_unique ON users(google_sub) WHERE google_sub IS NOT NULL;
 CREATE TABLE IF NOT EXISTS profiles(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,display_name VARCHAR(32) NOT NULL,bio VARCHAR(120) NOT NULL DEFAULT '',avatar_url TEXT,website TEXT,is_private BOOLEAN NOT NULL DEFAULT false,updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT UNIQUE NOT NULL,expires_at TIMESTAMPTZ NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS sessions_token_idx ON sessions(token_hash);
 CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body VARCHAR(1200) NOT NULL,visibility VARCHAR(16) NOT NULL DEFAULT 'public',status VARCHAR(16) NOT NULL DEFAULT 'published',created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS post_media(post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,position SMALLINT NOT NULL CHECK(position BETWEEN 0 AND 3),media_type VARCHAR(40) NOT NULL,media_data BYTEA NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(post_id,position));
 ALTER TABLE posts ADD COLUMN IF NOT EXISTS media_type VARCHAR(40);
 ALTER TABLE posts ADD COLUMN IF NOT EXISTS media_data BYTEA;
  ALTER TABLE posts ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;
 INSERT INTO post_media(post_id,position,media_type,media_data) SELECT id,0,media_type,media_data FROM posts WHERE media_data IS NOT NULL AND media_type IS NOT NULL ON CONFLICT(post_id,position) DO NOTHING;
  CREATE INDEX IF NOT EXISTS posts_pinned_profile_idx ON posts(user_id,pinned_at DESC) WHERE pinned_at IS NOT NULL;
 CREATE INDEX IF NOT EXISTS posts_feed_idx ON posts(status,visibility,created_at DESC);
 CREATE TABLE IF NOT EXISTS likes(post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(post_id,user_id));
 CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY,post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body VARCHAR(500) NOT NULL,status VARCHAR(16) NOT NULL DEFAULT 'published',created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 ALTER TABLE comments ADD COLUMN IF NOT EXISTS parent_comment_id TEXT REFERENCES comments(id) ON DELETE CASCADE;
 CREATE TABLE IF NOT EXISTS comment_likes(comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(comment_id,user_id));
 CREATE INDEX IF NOT EXISTS comments_post_idx ON comments(post_id,created_at);
 CREATE TABLE IF NOT EXISTS follows(follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,followed_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,status VARCHAR(16) NOT NULL DEFAULT 'accepted',created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(follower_id,followed_id),CHECK(follower_id<>followed_id));
 CREATE TABLE IF NOT EXISTS stories(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,text VARCHAR(160) NOT NULL,expires_at TIMESTAMPTZ NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 ALTER TABLE stories ADD COLUMN IF NOT EXISTS media_type VARCHAR(40);
 ALTER TABLE stories ADD COLUMN IF NOT EXISTS media_data BYTEA;
 ALTER TABLE stories ADD COLUMN IF NOT EXISTS audience VARCHAR(16) NOT NULL DEFAULT 'public';
 ALTER TABLE stories ADD COLUMN IF NOT EXISTS music_type VARCHAR(40);
 ALTER TABLE stories ADD COLUMN IF NOT EXISTS music_data BYTEA;
 CREATE TABLE IF NOT EXISTS close_friends(owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,friend_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(owner_id,friend_id),CHECK(owner_id<>friend_id));
  CREATE TABLE IF NOT EXISTS story_views(story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(story_id,user_id));
 CREATE TABLE IF NOT EXISTS story_reactions(story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,reaction VARCHAR(16) NOT NULL DEFAULT 'like',created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(story_id,user_id));
 CREATE TABLE IF NOT EXISTS story_highlights(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,title VARCHAR(32) NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS story_highlight_items(highlight_id TEXT NOT NULL REFERENCES story_highlights(id) ON DELETE CASCADE,story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,position INTEGER NOT NULL DEFAULT 0,added_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(highlight_id,story_id));
 CREATE INDEX IF NOT EXISTS story_highlights_user_idx ON story_highlights(user_id,created_at);

 CREATE INDEX IF NOT EXISTS stories_expiry_idx ON stories(expires_at);
 CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,target_type VARCHAR(16) NOT NULL,target_id TEXT NOT NULL,reason VARCHAR(32) NOT NULL,details VARCHAR(1000) NOT NULL DEFAULT '',status VARCHAR(16) NOT NULL DEFAULT 'pending',created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,kind VARCHAR(32) NOT NULL,target_id TEXT,read_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS conversation_members(conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,PRIMARY KEY(conversation_id,user_id));
 CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body VARCHAR(4000) NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_type VARCHAR(40);
 ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_data BYTEA;
 CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages(conversation_id,created_at);
 ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_data BYTEA;
 ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_type VARCHAR(40);
 ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cover_data BYTEA;
 ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cover_type VARCHAR(40);
 ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
 CREATE TABLE IF NOT EXISTS account_tokens(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT UNIQUE NOT NULL,kind VARCHAR(20) NOT NULL,expires_at TIMESTAMPTZ NOT NULL,used_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS account_tokens_lookup_idx ON account_tokens(token_hash,kind,expires_at);
 CREATE TABLE IF NOT EXISTS auth_attempts(id TEXT PRIMARY KEY,ip_hash TEXT NOT NULL,login_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 `);
}
app.get("/api/health",async(req,res)=>{try{await pool.query("SELECT 1");res.json({ok:true,service:"yasnagram",database:"connected"})}catch(e){res.status(503).json({ok:false,database:"unavailable"})}});
app.get("/api/auth/config",(_req,res)=>res.json({googleClientId:process.env.GOOGLE_CLIENT_ID||null}));
app.post("/api/auth/register",async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const username=String(req.body.username||"").trim().toLowerCase(),email=String(req.body.email||"").trim().toLowerCase(),phone=String(req.body.phone||"").trim().replace(/[\s()-]/g,""),password=String(req.body.password||"");
 if(!/^[a-z0-9_]{3,24}$/.test(username))return jsonError(res,400,"نام کاربری باید ۳ تا ۲۴ نویسه انگلیسی، عدد یا _ باشد.");
 if(email && (email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return jsonError(res,400,"ایمیل معتبر نیست.");
 if(!email)return jsonError(res,400,"ایمیل را وارد کن.");
 if(!/^\+[1-9]\d{7,14}$/.test(phone))return jsonError(res,400,"شماره موبایل را با کد کشور وارد کن؛ مثل +989121234567.");
 if(password.length<10||password.length>128)return jsonError(res,400,"رمز عبور باید حداقل ۱۰ نویسه باشد.");
 if(await findAccountSlot(req,null)===null)return jsonError(res,409,"حداکثر ۵ حساب می‌توانی هم‌زمان وارد نگه داری.");
 const id=crypto.randomUUID(),salt=crypto.randomBytes(16),derived=crypto.pbkdf2Sync(password,salt,310000,32,"sha256").toString("hex"),passwordHash=`pbkdf2-sha256$${salt.toString("hex")}$${derived}`;
 const client=await pool.connect();try{await client.query("BEGIN");await client.query("INSERT INTO users(id,username,email,phone,password_hash) VALUES($1,$2,$3,$4,$5)",[id,username,email,phone,passwordHash]);await client.query("INSERT INTO profiles(user_id,display_name) VALUES($1,$2)",[id,username]);await client.query("COMMIT")}catch(e){await client.query("ROLLBACK");if(e.code==="23505")return jsonError(res,409,"نام کاربری، ایمیل یا شماره موبایل قبلاً ثبت شده است.");throw e}finally{client.release()}
 const token=random();await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",[crypto.randomUUID(),id,hash(token)]);await saveAccountSession(req,res,id,token);const {rows}=await pool.query("SELECT u.*,p.display_name,p.bio,p.avatar_url,p.website FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=$1",[id]);res.status(201).json({ok:true,user:publicUser(rows[0])});
 }catch(e){next(e)}});
app.post("/api/auth/login",async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const login=String(req.body.login||"").trim().toLowerCase().replace(/[\s()-]/g,""),password=String(req.body.password||"");if(!login||!password||login.length>254||password.length>128)return jsonError(res,400,"نام کاربری و رمز عبور را بررسی کن.");
 const ipHash=hash(req.ip||"unknown"),loginHash=hash(login);const {rows:attempts}=await pool.query("SELECT count(*)::int AS total FROM auth_attempts WHERE (ip_hash=$1 OR login_hash=$2) AND created_at>now()-interval '15 minutes'",[ipHash,loginHash]);if(attempts[0].total>=12)return jsonError(res,429,"تلاش‌های ورود بیش از حد مجاز است. بعداً دوباره تلاش کن.");
 await pool.query("INSERT INTO auth_attempts(id,ip_hash,login_hash) VALUES($1,$2,$3)",[crypto.randomUUID(),ipHash,loginHash]);
 const {rows}=await pool.query("SELECT u.*,p.display_name,p.bio,p.avatar_url,p.website FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE (lower(u.username)= $1 OR lower(coalesce(u.email,''))=$1 OR u.phone=$1) AND u.is_active=true LIMIT 1",[login]);const u=rows[0];let ok=false;
 if(u&&u.password_hash){const parts=u.password_hash.split("$");if(parts.length===3&&parts[0]==="pbkdf2-sha256"){const actual=crypto.pbkdf2Sync(password,Buffer.from(parts[1],"hex"),310000,32,"sha256").toString("hex");ok=crypto.timingSafeEqual(Buffer.from(actual,"hex"),Buffer.from(parts[2],"hex"))}}
 if(!ok)return jsonError(res,401,"نام کاربری یا رمز عبور اشتباه است.");
 const factor=await pool.query("SELECT secret FROM user_totp WHERE user_id=$1 AND enabled=true",[u.id]);
 if(factor.rowCount){
  const challenge=random();await pool.query("INSERT INTO auth_login_challenges(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '5 minutes')",[hash(challenge),u.id]);
  return res.json({ok:true,twoFactorRequired:true,challengeToken:challenge});
 }
 await pool.query("DELETE FROM auth_attempts WHERE login_hash=$1",[loginHash]);if(await findAccountSlot(req,u.id)===null)return jsonError(res,409,"حداکثر ۵ حساب می‌توانی هم‌زمان وارد نگه داری.");const token=random();await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",[crypto.randomUUID(),u.id,hash(token)]);await saveAccountSession(req,res,u.id,token);res.json({ok:true,user:publicUser(u)});
 }catch(e){next(e)}});
app.post("/api/auth/verify-2fa",async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const token=String(req.body.challengeToken||""),code=String(req.body.code||"");
 if(!token||token.length>200)return jsonError(res,400,"درخواست تأیید معتبر نیست.");
 const challenge=await pool.query("SELECT c.user_id,c.attempts,t.secret FROM auth_login_challenges c JOIN user_totp t ON t.user_id=c.user_id AND t.enabled=true JOIN users u ON u.id=c.user_id AND u.is_active=true WHERE c.token_hash=$1 AND c.expires_at>now()",[hash(token)]);
 if(!challenge.rowCount)return jsonError(res,401,"درخواست تأیید پیدا نشد یا مهلت آن تمام شده است.");
 if(challenge.rows[0].attempts>=8){await pool.query("DELETE FROM auth_login_challenges WHERE token_hash=$1",[hash(token)]);return jsonError(res,429,"تعداد تلاش‌های کد دومرحله‌ای بیش از حد مجاز است؛ دوباره وارد شو.");}
 if(!verifyTotp(challenge.rows[0].secret,code)){await pool.query("UPDATE auth_login_challenges SET attempts=attempts+1 WHERE token_hash=$1",[hash(token)]);return jsonError(res,401,"کد دومرحله‌ای اشتباه است.");}
 const userId=challenge.rows[0].user_id;await pool.query("DELETE FROM auth_login_challenges WHERE token_hash=$1",[hash(token)]);
 if(await findAccountSlot(req,userId)===null)return jsonError(res,409,"حداکثر ۵ حساب می‌توانی هم‌زمان وارد نگه داری.");
 const tokenValue=random();await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",[crypto.randomUUID(),userId,hash(tokenValue)]);await saveAccountSession(req,res,userId,tokenValue);
 const {rows}=await pool.query("SELECT u.*,p.display_name,p.bio,p.avatar_url,p.website FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=$1",[userId]);
 res.json({ok:true,user:publicUser(rows[0])});
}catch(e){next(e)}});
app.post("/api/auth/google",async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const clientId=process.env.GOOGLE_CLIENT_ID;if(!clientId)return jsonError(res,503,"ورود با گوگل هنوز در تنظیمات سرور فعال نشده است.");
 const credential=String(req.body.credential||"");if(!credential||credential.length>10000)return jsonError(res,400,"پاسخ گوگل معتبر نیست.");
 const verify=await fetch("https://oauth2.googleapis.com/tokeninfo?id_token="+encodeURIComponent(credential));
 if(!verify.ok)return jsonError(res,401,"تأیید هویت گوگل انجام نشد.");
 const claims=await verify.json();
 if(claims.aud!==clientId||claims.email_verified!=="true"||!claims.sub||!claims.email)return jsonError(res,401,"حساب گوگل تأییدشده نیست.");
 const email=String(claims.email).trim().toLowerCase();
 let result=await pool.query("SELECT u.*,p.display_name,p.bio,p.avatar_url,p.website FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE lower(u.email)=$1 AND u.is_active=true LIMIT 1",[email]);
 let user=result.rows[0];
 if(user){
  if(user.google_sub&&user.google_sub!==claims.sub)return jsonError(res,409,"این ایمیل به حساب گوگل دیگری متصل است.");
  await pool.query("UPDATE users SET google_sub=$1,email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$2",[claims.sub,user.id]);
 }else{
  const base=String(email.split("@")[0]).toLowerCase().replace(/[^a-z0-9_]/g,"").slice(0,18)||"yasna";let username=base,n=1;
  while((await pool.query("SELECT 1 FROM users WHERE lower(username)=$1",[username])).rowCount){username=(base.slice(0,18-String(n).length)+n++).slice(0,24);}
  const id=crypto.randomUUID();
  await pool.query("INSERT INTO users(id,username,email,password_hash,google_sub,email_verified_at) VALUES($1,$2,$3,NULL,$4,now())",[id,username,email,claims.sub]);
  await pool.query("INSERT INTO profiles(user_id,display_name) VALUES($1,$2)",[id,String(claims.name||username).slice(0,32)]);
  result=await pool.query("SELECT u.*,p.display_name,p.bio,p.avatar_url,p.website FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=$1",[id]);user=result.rows[0];
 }
 if(await findAccountSlot(req,user.id)===null)return jsonError(res,409,"حداکثر ۵ حساب می‌توانی هم‌زمان وارد نگه داری.");
 const factor=await pool.query("SELECT secret FROM user_totp WHERE user_id=$1 AND enabled=true",[user.id]);
 if(factor.rowCount){const challenge=random();await pool.query("INSERT INTO auth_login_challenges(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '5 minutes')",[hash(challenge),user.id]);return res.json({ok:true,twoFactorRequired:true,challengeToken:challenge});}
 const token=random();await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",[crypto.randomUUID(),user.id,hash(token)]);await saveAccountSession(req,res,user.id,token);
 const fresh=await pool.query("SELECT u.*,p.display_name,p.bio,p.avatar_url,p.website FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=$1",[user.id]);res.json({ok:true,user:publicUser(fresh.rows[0])});
}catch(e){next(e)}});
app.get("/api/auth/me",async(req,res,next)=>{try{
 const u=await currentUser(req);
 if(u&&accountSlot(req)===null){
  const legacy=readCookie(req,"yasnagram_session");
  if(legacy){res.cookie("yasnagram_session_0",legacy,cookieOptions);res.cookie("yasnagram_active_slot","0",cookieOptions);res.clearCookie("yasnagram_session",{...cookieOptions,maxAge:0});}
 }
 res.json(u?{authenticated:true,user:publicUser(u)}:{authenticated:false});
}catch(e){next(e)}});
app.get("/api/auth/accounts",async(req,res,next)=>{try{
 const active=accountSlot(req),accounts=[];
 for(let slot=0;slot<5;slot++){
  const token=await accountTokenForSlot(req,slot);if(!token)continue;
  const result=await pool.query("SELECT u.id,u.username,u.is_admin,u.is_verified,p.display_name,p.avatar_url FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN profiles p ON p.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true",[hash(token)]);
  if(result.rows[0])accounts.push({...result.rows[0],slot,is_current:slot===active});
 }
 res.json({accounts,active_slot:active,max_accounts:5});
}catch(e){next(e)}});
app.post("/api/auth/switch",async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const slot=Number(req.body.slot);if(!Number.isInteger(slot)||slot<0||slot>4)return jsonError(res,400,"حساب انتخاب‌شده معتبر نیست.");
 const token=await accountTokenForSlot(req,slot);if(!token)return jsonError(res,404,"نشست این حساب منقضی شده است؛ دوباره وارد شو.");
 res.cookie("yasnagram_active_slot",String(slot),cookieOptions).json({ok:true,slot});
}catch(e){next(e)}});
app.post("/api/auth/logout",async(req,res,next)=>{try{
 const slot=accountSlot(req),token=slot===null?readCookie(req,"yasnagram_session"):readCookie(req,"yasnagram_session_"+slot);
 if(token)await pool.query("DELETE FROM sessions WHERE token_hash=$1",[hash(token)]);
 if(slot!==null)res.clearCookie("yasnagram_session_"+slot,{...cookieOptions,maxAge:0});
 res.clearCookie("yasnagram_session",{...cookieOptions,maxAge:0});
 let nextSlot=null;for(let i=0;i<5;i++){if(i!==slot&&await accountTokenForSlot(req,i)){nextSlot=i;break}}
 if(nextSlot===null)res.clearCookie("yasnagram_active_slot",{...cookieOptions,maxAge:0});
 else res.cookie("yasnagram_active_slot",String(nextSlot),cookieOptions);
 res.json({ok:true,active_slot:nextSlot});
}catch(e){next(e)}});
app.delete("/api/auth/account",async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const user=await currentUser(req);if(!user)return jsonError(res,401,"ابتدا وارد حساب شو.");
 const confirmUsername=String(req.body.username||"").trim().toLowerCase();
 if(confirmUsername!==String(user.username).toLowerCase())return jsonError(res,400,"برای تأیید حذف، نام کاربری را دقیق وارد کن.");
 const found=await pool.query("SELECT password_hash FROM users WHERE id=$1 AND is_active=true",[user.id]);
 if(!found.rowCount)return jsonError(res,404,"حساب پیدا نشد.");
 const passwordHash=found.rows[0].password_hash;
 if(passwordHash){
  const password=String(req.body.password||"");if(!password||password.length>128)return jsonError(res,400,"رمز عبور فعلی را وارد کن.");
  const parts=passwordHash.split("$");if(parts.length!==3||parts[0]!=="pbkdf2-sha256")return jsonError(res,401,"تأیید رمز عبور این حساب ممکن نیست.");
  const actual=crypto.pbkdf2Sync(password,Buffer.from(parts[1],"hex"),310000,32,"sha256").toString("hex");
  if(!crypto.timingSafeEqual(Buffer.from(actual,"hex"),Buffer.from(parts[2],"hex")))return jsonError(res,401,"رمز عبور فعلی درست نیست.");
 }
 const slotsToClear=[];
 for(let slot=0;slot<5;slot++){
  const token=readCookie(req,"yasnagram_session_"+slot);if(!token)continue;
  const session=await pool.query("SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>now()",[hash(token)]);
  if(session.rows[0]?.user_id===user.id)slotsToClear.push(slot);
 }
 await pool.query("DELETE FROM users WHERE id=$1",[user.id]);
 for(const slot of slotsToClear)res.clearCookie("yasnagram_session_"+slot,{...cookieOptions,maxAge:0});
 let nextSlot=null;for(let slot=0;slot<5;slot++){if(!slotsToClear.includes(slot)&&await accountTokenForSlot(req,slot)){nextSlot=slot;break}}
 if(nextSlot===null)res.clearCookie("yasnagram_active_slot",{...cookieOptions,maxAge:0});
 else res.cookie("yasnagram_active_slot",String(nextSlot),cookieOptions);
 res.clearCookie("yasnagram_session",{...cookieOptions,maxAge:0});
 res.json({ok:true,active_slot:nextSlot});
}catch(e){next(e)}});
app.get("/api/profile",requireUser,async(req,res)=>res.json({user:publicUser(req.user)}));
app.get("/api/account/sessions",requireUser,async(req,res,next)=>{try{
 const slot=accountSlot(req),token=slot===null?readCookie(req,"yasnagram_session"):readCookie(req,"yasnagram_session_"+slot),currentHash=token?hash(token):"";
 const {rows}=await pool.query("SELECT id,created_at,expires_at,(token_hash=$2) is_current FROM sessions WHERE user_id=$1 AND expires_at>now() ORDER BY created_at DESC",[req.user.id,currentHash]);res.json({sessions:rows});
}catch(e){next(e)}});
app.delete("/api/account/sessions/:id",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const result=await pool.query("DELETE FROM sessions WHERE id=$1 AND user_id=$2 RETURNING id",[req.params.id,req.user.id]);if(!result.rowCount)return jsonError(res,404,"نشست پیدا نشد.");res.json({ok:true});
}catch(e){next(e)}});
app.post("/api/profile/media",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const kind=String(req.body.kind||""),mime=String(req.body.mediaType||""),encoded=String(req.body.mediaBase64||"");
 if(!["avatar","cover"].includes(kind)||!["image/jpeg","image/png","image/webp"].includes(mime)||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return jsonError(res,400,"تصویر یا نوع آن معتبر نیست.");
 const bytes=Buffer.from(encoded,"base64");if(!bytes.length||bytes.length>3*1024*1024)return jsonError(res,413,"تصویر باید حداکثر ۳ مگابایت باشد.");
 if(kind==="avatar")await pool.query("UPDATE profiles SET avatar_data=$1,avatar_type=$2,updated_at=now() WHERE user_id=$3",[bytes,mime,req.user.id]);
 else await pool.query("UPDATE profiles SET cover_data=$1,cover_type=$2,updated_at=now() WHERE user_id=$3",[bytes,mime,req.user.id]);
 res.json({ok:true,kind});
}catch(e){next(e)}});
app.get("/api/users/:id/avatar",async(req,res,next)=>{try{
 const {rows}=await pool.query("SELECT p.avatar_data,p.avatar_type,p.is_private FROM profiles p JOIN users u ON u.id=p.user_id WHERE p.user_id=$1 AND u.is_active=true",[req.params.id]);if(!rows.length||!rows[0].avatar_data)return res.status(404).end();
 const me=await currentUser(req);if(rows[0].is_private&&me?.id!==req.params.id){const f=await pool.query("SELECT 1 FROM follows WHERE follower_id=$1 AND followed_id=$2 AND status='accepted'",[me?.id||"",req.params.id]);if(!f.rowCount)return res.status(404).end();}
 res.set("Content-Type",rows[0].avatar_type||"image/jpeg");res.set("Cache-Control","private, max-age=300");res.send(rows[0].avatar_data);
}catch(e){next(e)}});
app.get("/api/users/:id/cover",async(req,res,next)=>{try{
 const {rows}=await pool.query("SELECT cover_data,cover_type,is_private FROM profiles WHERE user_id=$1",[req.params.id]);if(!rows.length||!rows[0].cover_data)return res.status(404).end();const me=await currentUser(req);if(rows[0].is_private&&me?.id!==req.params.id){const f=await pool.query("SELECT 1 FROM follows WHERE follower_id=$1 AND followed_id=$2 AND status=$3",[me?.id||"",req.params.id,"accepted"]);if(!f.rowCount)return res.status(404).end();}
 res.set("Content-Type",rows[0].cover_type||"image/jpeg");res.set("Cache-Control","private, max-age=300");res.send(rows[0].cover_data);
}catch(e){next(e)}});
async function sendAccountEmail(to,subject,html){
 if(!process.env.RESEND_API_KEY||!process.env.EMAIL_FROM)return false;
 const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+process.env.RESEND_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({from:process.env.EMAIL_FROM,to:[to],subject,html})});
 if(!response.ok)throw new Error("email_provider_error");return true;
}
app.post("/api/auth/password-reset",async(req,res,next)=>{try{
 const email=String(req.body.email||"").trim().toLowerCase();
 if(email.length<=254&&email.includes("@")&&email.lastIndexOf(".")>email.indexOf("@")+1){
  const {rows}=await pool.query("SELECT id,email FROM users WHERE lower(email)=$1 AND is_active=true",[email]);
  if(rows.length&&process.env.RESEND_API_KEY&&process.env.EMAIL_FROM&&process.env.APP_URL){
   const token=random();await pool.query("INSERT INTO account_tokens(id,user_id,token_hash,kind,expires_at) VALUES($1,$2,$3,'password_reset',now()+interval '30 minutes')",[crypto.randomUUID(),rows[0].id,hash(token)]);
 const base=process.env.APP_URL.endsWith("/")?process.env.APP_URL.slice(0,-1):process.env.APP_URL;const link=base+"/?reset="+encodeURIComponent(token);
   await sendAccountEmail(email,"بازیابی رمز عبور یسناگرام","<p>برای تنظیم رمز تازه، این پیوند را تا ۳۰ دقیقه باز کن:</p><p><a href=\""+link+"\">بازیابی رمز عبور</a></p>");
  }
 }
 res.json({ok:true,message:"اگر این ایمیل ثبت شده باشد و سرویس ایمیل فعال باشد، راهنمای بازیابی ارسال می‌شود."});
}catch(e){next(e)}});
app.post("/api/auth/password-reset/confirm",async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const token=String(req.body.token||""),password=String(req.body.password||"");if(token.length<30||password.length<10||password.length>128)return jsonError(res,400,"پیوند یا رمز عبور معتبر نیست.");
 const client=await pool.connect();try{await client.query("BEGIN");const found=await client.query("SELECT id,user_id FROM account_tokens WHERE token_hash=$1 AND kind='password_reset' AND used_at IS NULL AND expires_at>now() FOR UPDATE",[hash(token)]);
 if(!found.rowCount){await client.query("ROLLBACK");return jsonError(res,400,"پیوند بازیابی منقضی یا استفاده شده است.");}
 const salt=crypto.randomBytes(16),derived=crypto.pbkdf2Sync(password,salt,310000,32,"sha256").toString("hex"),passwordHash="pbkdf2-sha256$"+salt.toString("hex")+"$"+derived;
 await client.query("UPDATE users SET password_hash=$1 WHERE id=$2",[passwordHash,found.rows[0].user_id]);await client.query("UPDATE account_tokens SET used_at=now() WHERE id=$1",[found.rows[0].id]);await client.query("DELETE FROM sessions WHERE user_id=$1",[found.rows[0].user_id]);await client.query("COMMIT");
 }catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}
 res.json({ok:true,message:"رمز عبور تغییر کرد؛ دوباره وارد شو."});
}catch(e){next(e)}});
app.post("/api/auth/verify-email",requireUser,async(req,res,next)=>{try{
 const {rows}=await pool.query("SELECT email,email_verified_at FROM users WHERE id=$1",[req.user.id]);if(!rows[0]?.email)return jsonError(res,400,"ابتدا در پروفایل ایمیل ثبت کن.");if(rows[0].email_verified_at)return res.json({ok:true,verified:true});
 if(!process.env.RESEND_API_KEY||!process.env.EMAIL_FROM||!process.env.APP_URL)return jsonError(res,503,"تنظیمات سرویس ایمیل هنوز روی سرور ثبت نشده است.");
 const token=random();await pool.query("INSERT INTO account_tokens(id,user_id,token_hash,kind,expires_at) VALUES($1,$2,$3,'email_verify',now()+interval '24 hours')",[crypto.randomUUID(),req.user.id,hash(token)]);
 const base=process.env.APP_URL.endsWith("/")?process.env.APP_URL.slice(0,-1):process.env.APP_URL;const link=base+"/?verify="+encodeURIComponent(token);
 await sendAccountEmail(rows[0].email,"تأیید ایمیل یسناگرام","<p>برای تأیید ایمیل، پیوند زیر را باز کن:</p><p><a href=\""+link+"\">تأیید ایمیل</a></p>");
 res.json({ok:true,message:"پیوند تأیید ارسال شد."});
}catch(e){next(e)}});
app.post("/api/auth/verify-email/confirm",async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const token=String(req.body.token||"");if(token.length<30)return jsonError(res,400,"پیوند معتبر نیست.");
 const {rows}=await pool.query("UPDATE account_tokens SET used_at=now() WHERE token_hash=$1 AND kind='email_verify' AND used_at IS NULL AND expires_at>now() RETURNING user_id",[hash(token)]);if(!rows.length)return jsonError(res,400,"پیوند تأیید منقضی یا استفاده شده است.");
 await pool.query("UPDATE users SET email_verified_at=now() WHERE id=$1",[rows[0].user_id]);res.json({ok:true,message:"ایمیل تأیید شد."});
}catch(e){next(e)}});
app.get("/api/admin/data-export",requireUser,async(req,res,next)=>{try{
 if(!req.user.is_admin)return jsonError(res,403,"دسترسی مدیر لازم است.");
 const tables=["users","profiles","posts","comments","follows","stories","reports","notifications"],result={createdAt:new Date().toISOString(),warning:"این خروجی جایگزین پشتیبان‌گیری کامل پایگاه داده و فایل‌های رسانه‌ای نیست.",data:{}};
 for(const table of tables){const cols=table==="users"?"id,username,email,is_admin,is_active,created_at":(table==="posts"?"id,user_id,body,visibility,status,created_at,updated_at":table==="stories"?"id,user_id,text,expires_at,created_at":table==="profiles"?"user_id,display_name,bio,avatar_url,website,is_private,updated_at":"*");const order=table==="profiles"?"updated_at":"created_at";const {rows}=await pool.query("SELECT "+cols+" FROM "+table+" ORDER BY "+order+" DESC LIMIT 10000");result.data[table]=rows.map(row=>{if(table==="profiles"){const {avatar_data,cover_data,...safe}=row;return safe;}return row;});}
 res.set("Content-Disposition","attachment; filename=yasnagram-data-export.json");res.json(result);
}catch(e){next(e)}});

app.put("/api/profile/privacy",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 if(typeof req.body.isPrivate!=="boolean")return jsonError(res,400,"وضعیت حریم خصوصی معتبر نیست.");
 const {rows}=await pool.query("UPDATE profiles SET is_private=$1,updated_at=now() WHERE user_id=$2 RETURNING is_private",[req.body.isPrivate,req.user.id]);
 res.json({ok:true,isPrivate:rows[0].is_private});
}catch(e){next(e)}});
app.get("/api/profile/privacy",requireUser,async(req,res,next)=>{try{
 const {rows}=await pool.query("SELECT is_private FROM profiles WHERE user_id=$1",[req.user.id]);
 res.json({isPrivate:!!rows[0]?.is_private});
}catch(e){next(e)}});
app.put("/api/profile",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const displayName=String(req.body.displayName||"").trim(),bio=String(req.body.bio||"").trim(),website=String(req.body.website||"").trim();if(!validText(displayName,32)||bio.length>120||website.length>200)return jsonError(res,400,"نام نمایشی، معرفی یا پیوند معتبر نیست.");if(website){try{const parsed=new URL(website);if(!["http:","https:"].includes(parsed.protocol))throw new Error("invalid");}catch{return jsonError(res,400,"پیوند باید یک نشانی معتبر با https:// یا http:// باشد.");}}const {rows}=await pool.query("UPDATE profiles SET display_name=$1,bio=$2,website=$3,updated_at=now() WHERE user_id=$4 RETURNING *",[displayName,bio,website||null,req.user.id]);res.json({ok:true,user:{...publicUser({...req.user,...rows[0],display_name:rows[0].display_name}),bio,website:rows[0].website||""}})}catch(e){next(e)}});
app.get("/api/posts",async(req,res,next)=>{try{
 const me=await currentUser(req),limit=30;
 const cursorAt=String(req.query.cursorAt||""),cursorId=String(req.query.cursorId||"");
 const hasCursor=!!cursorAt&&!!cursorId&&Number.isFinite(Date.parse(cursorAt));
 const params=[me?.id||null];
 let cursorClause="";
 if(hasCursor){params.push(cursorAt,cursorId);cursorClause=" AND (p.created_at,p.id)<($2::timestamptz,$3::text)";}
 params.push(limit+1);
 const {rows}=await pool.query(`SELECT p.id,p.user_id,p.body,p.media_type,p.created_at,p.pinned_at,u.username,u.is_verified,pr.display_name,
 (SELECT count(*)::int FROM likes l WHERE l.post_id=p.id) likes_count,
 (SELECT count(*)::int FROM comments c WHERE c.post_id=p.id AND c.status='published') comments_count,
 (SELECT count(*)::int FROM post_media pm WHERE pm.post_id=p.id) media_count,
 EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=$1) liked
 FROM posts p JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
 WHERE p.status='published' AND p.visibility IN ('public','followers') AND u.is_active=true
 AND (p.user_id=$1 OR (p.visibility='public' AND pr.is_private=false)
 OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followed_id=u.id AND f.status='accepted'))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1))
 AND NOT EXISTS(SELECT 1 FROM recommendation_preferences rp,unnest(rp.muted_topics) topic WHERE rp.user_id=$1 AND topic<>'' AND p.body ILIKE '%'||topic||'%')
 ${cursorClause}
 ORDER BY p.created_at DESC,p.id DESC LIMIT $${params.length}`,params);
 const hasMore=rows.length>limit,posts=hasMore?rows.slice(0,limit):rows,last=posts[posts.length-1];
 res.json({posts,hasMore,nextCursor:last?{created_at:last.created_at,id:last.id}:null});
 }catch(e){next(e)}});app.post("/api/posts",requireUser,async(req,res,next)=>{const client=await pool.connect();try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const body=String(req.body.body||"").trim(),incoming=Array.isArray(req.body.mediaItems)?req.body.mediaItems:(req.body.mediaBase64?[{mediaType:req.body.mediaType,mediaBase64:req.body.mediaBase64}]:[]);
 if(body.length>1200||(!body&&!incoming.length))return jsonError(res,400,"متن یا تصویر پست را وارد کن.");
 if(incoming.length>4)return jsonError(res,400,"در هر پست حداکثر ۴ عکس می‌توانی قرار بدهی.");
 const allowed=["image/jpeg","image/png","image/webp"],mediaItems=[];let totalBytes=0;
 for(const item of incoming){const type=String(item?.mediaType||""),encoded=String(item?.mediaBase64||"");if(!allowed.includes(type)||!encoded||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return jsonError(res,400,"فرمت یکی از عکس‌ها معتبر نیست.");const data=Buffer.from(encoded,"base64");totalBytes+=data.length;if(!data.length||data.length>2*1024*1024)return jsonError(res,413,"حجم هر عکس باید حداکثر ۲ مگابایت باشد.");mediaItems.push({type,data});}
 if(totalBytes>8*1024*1024)return jsonError(res,413,"مجموع حجم عکس‌ها نباید بیشتر از ۸ مگابایت باشد.");
 const {rows}=await pool.query("SELECT count(*)::int total FROM posts WHERE user_id=$1 AND created_at>now()-interval '10 minutes'",[req.user.id]);if(rows[0].total>=5)return jsonError(res,429,"برای جلوگیری از هرزنامه کمی بعد دوباره تلاش کن.");
 const flagged=needsReview(body),id=crypto.randomUUID(),first=mediaItems[0]||null;await client.query("BEGIN");
 const {rows:post}=await client.query("INSERT INTO posts(id,user_id,body,status,media_type,media_data) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,body,media_type,created_at",[id,req.user.id,body,flagged?"pending":"published",first?.type||null,first?.data||null]);
 for(let i=0;i<mediaItems.length;i++)await client.query("INSERT INTO post_media(post_id,position,media_type,media_data) VALUES($1,$2,$3,$4)",[id,i,mediaItems[i].type,mediaItems[i].data]);
 await client.query("COMMIT");if(flagged)return res.status(202).json({ok:true,status:"pending",message:"پست برای بررسی ایمنی نگه داشته شد و فعلاً عمومی نیست."});
 res.status(201).json({ok:true,status:"published",post:{...post[0],media_count:mediaItems.length,username:req.user.username,display_name:req.user.display_name}});
 }catch(e){await client.query("ROLLBACK").catch(()=>{});next(e)}finally{client.release()}});
app.get("/api/posts/:id/media/:position?",async(req,res,next)=>{try{const viewer=await currentUser(req);if(!await canViewPost(req.params.id,viewer?.id||null))return res.status(404).end();const position=Math.max(0,Math.min(3,Number.parseInt(req.params.position||"0",10)||0));const {rows}=await pool.query("SELECT media_type,media_data FROM post_media WHERE post_id=$1 AND position=$2",[req.params.id,position]);if(!rows.length)return res.status(404).end();res.set("Content-Type",rows[0].media_type);res.set("Cache-Control","private, no-store");res.send(rows[0].media_data)}catch(e){next(e)}});
app.post("/api/posts/:id/likes",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");if(!await canViewPost(req.params.id,req.user.id))return jsonError(res,404,"پست پیدا نشد.");const exists=await pool.query("SELECT user_id FROM posts WHERE id=$1 AND status='published'",[req.params.id]);if(!exists.rowCount)return jsonError(res,404,"پست پیدا نشد.");const inserted=await pool.query("INSERT INTO likes(post_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING post_id",[req.params.id,req.user.id]);if(inserted.rowCount&&exists.rows[0].user_id!==req.user.id)await pool.query("INSERT INTO notifications(id,user_id,actor_id,kind,target_id) VALUES($1,$2,$3,'like',$4)",[crypto.randomUUID(),exists.rows[0].user_id,req.user.id,req.params.id]);const {rows}=await pool.query("SELECT count(*)::int total FROM likes WHERE post_id=$1",[req.params.id]);res.json({ok:true,liked:true,likes:rows[0].total})}catch(e){next(e)}});
app.delete("/api/posts/:id/likes",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");if(!await canViewPost(req.params.id,req.user.id))return jsonError(res,404,"پست پیدا نشد.");await pool.query("DELETE FROM likes WHERE post_id=$1 AND user_id=$2",[req.params.id,req.user.id]);const {rows}=await pool.query("SELECT count(*)::int total FROM likes WHERE post_id=$1",[req.params.id]);res.json({ok:true,liked:false,likes:rows[0].total})}catch(e){next(e)}});
app.put("/api/posts/:id/pin",requireUser,async(req,res,next)=>{const client=await pool.connect();try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 if(typeof req.body.pinned!=="boolean")return jsonError(res,400,"وضعیت سنجاق معتبر نیست.");
 await client.query("BEGIN");
 const post=await client.query("SELECT id,user_id,status FROM posts WHERE id=$1 FOR UPDATE",[req.params.id]);
 if(!post.rowCount||post.rows[0].status!=="published"){await client.query("ROLLBACK");return jsonError(res,404,"پست پیدا نشد.");}
 if(post.rows[0].user_id!==req.user.id){await client.query("ROLLBACK");return jsonError(res,403,"فقط صاحب پست می‌تواند آن را سنجاق کند.");}
 await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[req.user.id]);
 if(req.body.pinned){
  const count=await client.query("SELECT count(*)::int total FROM posts WHERE user_id=$1 AND pinned_at IS NOT NULL AND status='published'",[req.user.id]);
  if(count.rows[0].total>=3){await client.query("ROLLBACK");return jsonError(res,409,"حداکثر ۳ پست را می‌توانی در پروفایل سنجاق کنی.");}
  await client.query("UPDATE posts SET pinned_at=now(),updated_at=now() WHERE id=$1",[req.params.id]);
 }else await client.query("UPDATE posts SET pinned_at=NULL,updated_at=now() WHERE id=$1",[req.params.id]);
 await client.query("COMMIT");res.json({ok:true,pinned:req.body.pinned});
}catch(e){await client.query("ROLLBACK").catch(()=>{});next(e)}finally{client.release()}});
app.patch("/api/posts/:id",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const body=String(req.body.body||"").trim();if(!validText(body,1200))return jsonError(res,400,"متن پست باید بین ۱ تا ۱۲۰۰ نویسه باشد.");
 const {rows}=await pool.query("UPDATE posts SET body=$1,status=$2,updated_at=now() WHERE id=$3 AND user_id=$4 AND status IN ('published','pending') RETURNING id,body,status,created_at",[body,needsReview(body)?"pending":"published",req.params.id,req.user.id]);
 if(!rows.length)return jsonError(res,404,"پست پیدا نشد یا اجازه ویرایش آن را نداری.");
 res.json({ok:true,post:rows[0]});
}catch(e){next(e)}});
app.delete("/api/posts/:id",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const result=await pool.query("DELETE FROM posts WHERE id=$1 AND (user_id=$2 OR $3=true) RETURNING id",[req.params.id,req.user.id,!!req.user.is_admin]);
 if(!result.rowCount)return jsonError(res,404,"پست پیدا نشد یا اجازه حذف آن را نداری.");
 res.json({ok:true});
}catch(e){next(e)}});
app.get("/api/posts/:id/comments",async(req,res,next)=>{try{
 const viewer=await currentUser(req);
 if(!await canViewPost(req.params.id,viewer?.id||null))return jsonError(res,404,"پست پیدا نشد.");
 const {rows}=await pool.query(`
  SELECT c.id,c.user_id,c.parent_comment_id,c.body,c.created_at,u.username,p.display_name,p.avatar_url,
   (SELECT count(*)::int FROM comment_likes l WHERE l.comment_id=c.id) likes_count,
   EXISTS(SELECT 1 FROM comment_likes l WHERE l.comment_id=c.id AND l.user_id=$2) liked
  FROM comments c JOIN users u ON u.id=c.user_id JOIN profiles p ON p.user_id=u.id
  WHERE c.post_id=$1 AND c.status='published' ORDER BY c.created_at ASC LIMIT 150
 `,[req.params.id,viewer?.id||null]);
 res.json({comments:rows});
}catch(e){next(e)}});
app.post("/api/posts/:id/comments",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 if(!await canViewPost(req.params.id,req.user.id))return jsonError(res,404,"پست پیدا نشد.");
 const body=String(req.body.body||"").trim();
 if(!validText(body,500))return jsonError(res,400,"دیدگاه باید بین ۱ تا ۵۰۰ نویسه باشد.");
 const {rows:rate}=await pool.query("SELECT count(*)::int total FROM comments WHERE user_id=$1 AND created_at>now()-interval '1 minute'",[req.user.id]);
 if(rate[0].total>=10)return jsonError(res,429,"تعداد دیدگاه‌ها بیش از حد مجاز است.");
 const parentCommentId=String(req.body?.parentCommentId||"").trim()||null;
 if(parentCommentId){const parent=await pool.query("SELECT id FROM comments WHERE id=$1 AND post_id=$2 AND status='published'",[parentCommentId,req.params.id]);if(!parent.rowCount)return jsonError(res,400,"دیدگاه موردنظر برای پاسخ پیدا نشد.");}
 const id=crypto.randomUUID(),status=needsReview(body)?"pending":"published";
 const post=await pool.query("SELECT user_id FROM posts WHERE id=$1 AND status='published'",[req.params.id]);
 if(!post.rowCount)return jsonError(res,404,"پست پیدا نشد.");
 await pool.query("INSERT INTO comments(id,post_id,user_id,parent_comment_id,body,status) VALUES($1,$2,$3,$4,$5,$6)",[id,req.params.id,req.user.id,parentCommentId,body,status]);
 if(status==="pending")return res.status(202).json({ok:true,status,message:"دیدگاه برای بررسی نگه داشته شد."});
 if(post.rows[0].user_id!==req.user.id)await pool.query("INSERT INTO notifications(id,user_id,actor_id,kind,target_id) VALUES($1,$2,$3,'comment',$4)",[crypto.randomUUID(),post.rows[0].user_id,req.user.id,req.params.id]);
 res.status(201).json({ok:true,status,comment:{id,body,display_name:req.user.display_name}});
}catch(e){next(e)}});
app.post("/api/posts/:id/comments/:commentId/like",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 if(!await canViewPost(req.params.id,req.user.id))return jsonError(res,404,"پست پیدا نشد.");
 const found=await pool.query("SELECT id FROM comments WHERE id=$1 AND post_id=$2 AND status='published'",[req.params.commentId,req.params.id]);
 if(!found.rowCount)return jsonError(res,404,"دیدگاه پیدا نشد.");
 const existing=await pool.query("SELECT 1 FROM comment_likes WHERE comment_id=$1 AND user_id=$2",[req.params.commentId,req.user.id]);
 let liked;
 if(existing.rowCount){await pool.query("DELETE FROM comment_likes WHERE comment_id=$1 AND user_id=$2",[req.params.commentId,req.user.id]);liked=false;}
 else{await pool.query("INSERT INTO comment_likes(comment_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.params.commentId,req.user.id]);liked=true;}
 const count=await pool.query("SELECT count(*)::int likes FROM comment_likes WHERE comment_id=$1",[req.params.commentId]);
 res.json({liked,likes:count.rows[0].likes});
}catch(e){next(e)}});
app.patch("/api/comments/:id",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const body=String(req.body?.body||"").trim();
 if(!validText(body,500))return jsonError(res,400,"دیدگاه باید بین ۱ تا ۵۰۰ نویسه باشد.");
 const {rows}=await pool.query("SELECT user_id FROM comments WHERE id=$1 AND status='published'",[req.params.id]);
 if(!rows.length)return jsonError(res,404,"دیدگاه پیدا نشد.");
 if(rows[0].user_id!==req.user.id)return jsonError(res,403,"فقط نویسنده می‌تواند دیدگاه را ویرایش کند.");
 const status=needsReview(body)?"pending":"published";
 await pool.query("UPDATE comments SET body=$1,status=$2 WHERE id=$3",[body,status,req.params.id]);
 res.json({ok:true,status,message:status==="pending"?"دیدگاه ویرایش‌شده برای بررسی نگه داشته شد.":"دیدگاه ویرایش شد."});
}catch(e){next(e)}});
app.delete("/api/comments/:id",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const {rows}=await pool.query("SELECT user_id FROM comments WHERE id=$1 AND status='published'",[req.params.id]);
 if(!rows.length)return jsonError(res,404,"دیدگاه پیدا نشد.");
 if(rows[0].user_id!==req.user.id&&!req.user.is_admin)return jsonError(res,403,"اجازه حذف این دیدگاه را نداری.");
 await pool.query("UPDATE comments SET status='removed' WHERE id=$1",[req.params.id]);
 res.json({ok:true});
}catch(e){next(e)}});
app.get("/api/highlights/:userId",async(req,res,next)=>{try{
 const me=await currentUser(req),ownerId=req.params.userId;
 const owner=await pool.query("SELECT p.is_private,u.is_active FROM profiles p JOIN users u ON u.id=p.user_id WHERE p.user_id=$1",[ownerId]);
 if(!owner.rowCount||!owner.rows[0].is_active)return jsonError(res,404,"پروفایل پیدا نشد.");
 if(owner.rows[0].is_private&&me?.id!==ownerId){const f=await pool.query("SELECT 1 FROM follows WHERE follower_id=$1 AND followed_id=$2 AND status='accepted'",[me?.id||"",ownerId]);if(!f.rowCount)return jsonError(res,404,"پروفایل پیدا نشد.");}
 if(me?.id&&me.id!==ownerId){const blocked=await pool.query("SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)",[me.id,ownerId]);if(blocked.rowCount)return jsonError(res,404,"پروفایل پیدا نشد.");}
 const {rows}=await pool.query(`SELECT h.id,h.title,h.created_at,h.updated_at,
 COALESCE(json_agg(json_build_object('id',s.id,'text',s.text,'media_type',s.media_type,'created_at',s.created_at) ORDER BY hi.position,hi.added_at) FILTER(WHERE s.id IS NOT NULL),'[]'::json) stories
 FROM story_highlights h LEFT JOIN story_highlight_items hi ON hi.highlight_id=h.id LEFT JOIN stories s ON s.id=hi.story_id
 WHERE h.user_id=$1 GROUP BY h.id ORDER BY h.created_at DESC LIMIT 20`,[ownerId]);
 res.json({highlights:rows});
}catch(e){next(e)}});
app.post("/api/highlights",requireUser,async(req,res,next)=>{const client=await pool.connect();try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const title=String(req.body.title||"").trim(),ids=Array.isArray(req.body.storyIds)?[...new Set(req.body.storyIds.map(String))]:[];
 if(!validText(title,32)||!ids.length||ids.length>50)return jsonError(res,400,"عنوان و حداقل یک استوری را انتخاب کن (حداکثر ۵۰ مورد).");
 await client.query("BEGIN");
 const owned=await client.query("SELECT id FROM stories WHERE user_id=$1 AND id=ANY($2::text[])",[req.user.id,ids]);
 if(owned.rowCount!==ids.length){await client.query("ROLLBACK");return jsonError(res,400,"یکی از استوری‌های انتخاب‌شده در آرشیو تو نیست.");}
 const id=crypto.randomUUID();
 await client.query("INSERT INTO story_highlights(id,user_id,title) VALUES($1,$2,$3)",[id,req.user.id,title]);
 for(let i=0;i<ids.length;i++)await client.query("INSERT INTO story_highlight_items(highlight_id,story_id,position) VALUES($1,$2,$3)",[id,ids[i],i]);
 await client.query("COMMIT");res.status(201).json({ok:true,id,title});
}catch(e){await client.query("ROLLBACK").catch(()=>{});next(e)}finally{client.release()}});
app.patch("/api/highlights/:id",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const title=String(req.body.title||"").trim();if(!validText(title,32))return jsonError(res,400,"عنوان باید حداکثر ۳۲ نویسه باشد.");
 const {rows}=await pool.query("UPDATE story_highlights SET title=$1,updated_at=now() WHERE id=$2 AND user_id=$3 RETURNING id,title",[title,req.params.id,req.user.id]);
 if(!rows.length)return jsonError(res,404,"هایلایت پیدا نشد.");res.json({ok:true,highlight:rows[0]});
}catch(e){next(e)}});
app.delete("/api/highlights/:id",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const result=await pool.query("DELETE FROM story_highlights WHERE id=$1 AND user_id=$2 RETURNING id",[req.params.id,req.user.id]);
 if(!result.rowCount)return jsonError(res,404,"هایلایت پیدا نشد.");res.json({ok:true});
}catch(e){next(e)}});
app.delete("/api/highlights/:id/stories/:storyId",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const result=await pool.query("DELETE FROM story_highlight_items hi USING story_highlights h WHERE hi.highlight_id=h.id AND h.id=$1 AND h.user_id=$2 AND hi.story_id=$3 RETURNING hi.story_id",[req.params.id,req.user.id,req.params.storyId]);
 if(!result.rowCount)return jsonError(res,404,"استوری در این هایلایت نیست.");res.json({ok:true});
}catch(e){next(e)}});
app.get("/api/stories/archive",requireUser,async(req,res,next)=>{try{
 const {rows}=await pool.query("SELECT id,text,media_type,created_at,expires_at,(media_data IS NOT NULL) has_media FROM stories WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100",[req.user.id]);
 res.json({stories:rows});
}catch(e){next(e)}});
app.get("/api/close-friends",requireUser,async(req,res,next)=>{try{const {rows}=await pool.query("SELECT u.id,u.username,p.display_name FROM close_friends cf JOIN users u ON u.id=cf.friend_id JOIN profiles p ON p.user_id=u.id WHERE cf.owner_id=$1 ORDER BY cf.created_at DESC",[req.user.id]);res.json({friends:rows})}catch(e){next(e)}});
app.post("/api/close-friends",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const username=String(req.body.username||"").trim().toLowerCase();if(!/^[a-z0-9_]{3,24}$/.test(username))return jsonError(res,400,"نام کاربری معتبر نیست.");const found=await pool.query("SELECT id FROM users WHERE lower(username)=$1 AND is_active=true",[username]);if(!found.rowCount)return jsonError(res,404,"این کاربر پیدا نشد.");if(found.rows[0].id===req.user.id)return jsonError(res,400,"نمی‌توانی خودت را اضافه کنی.");await pool.query("INSERT INTO close_friends(owner_id,friend_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.user.id,found.rows[0].id]);res.json({ok:true})}catch(e){next(e)}});
app.delete("/api/close-friends/:username",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");await pool.query("DELETE FROM close_friends cf USING users u WHERE cf.friend_id=u.id AND cf.owner_id=$1 AND lower(u.username)=lower($2)",[req.user.id,req.params.username]);res.json({ok:true})}catch(e){next(e)}});
app.get("/api/stories",async(req,res,next)=>{try{const me=await currentUser(req);const {rows}=await pool.query("SELECT s.id,s.user_id,s.text,s.media_type,s.music_type,s.audience,s.created_at,s.expires_at,u.username,p.display_name FROM stories s JOIN users u ON u.id=s.user_id JOIN profiles p ON p.user_id=u.id WHERE s.expires_at>now() AND u.is_active=true AND (s.user_id=$1 OR (s.audience='public' AND (p.is_private=false OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followed_id=u.id AND f.status='accepted'))) OR (s.audience='close_friends' AND EXISTS(SELECT 1 FROM close_friends cf WHERE cf.owner_id=s.user_id AND cf.friend_id=$1))) AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1)) ORDER BY s.created_at DESC LIMIT 100",[me?.id||null]);res.json({stories:rows})}catch(e){next(e)}});
app.post("/api/stories",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const text=String(req.body.text||"").trim(),mediaType=String(req.body.mediaType||""),encoded=String(req.body.mediaBase64||""),audience=req.body.audience==="close_friends"?"close_friends":"public",musicType=String(req.body.musicType||""),musicEncoded=String(req.body.musicBase64||"");
 if(text.length>160||(!text&&!encoded))return jsonError(res,400,"متن یا تصویر استوری را وارد کن.");
 if(encoded&&(!["image/jpeg","image/png","image/webp","video/mp4","video/webm"].includes(mediaType)||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)))return jsonError(res,400,"فرمت رسانه استوری معتبر نیست.");
 const media=encoded?Buffer.from(encoded,"base64"):null;
 if(media&&(!media.length||media.length>5*1024*1024))return jsonError(res,413,"رسانه استوری باید حداکثر ۵ مگابایت باشد.");
 if(musicEncoded&&(!["audio/mpeg","audio/mp4","audio/ogg","audio/wav"].includes(musicType)||!/^[A-Za-z0-9+/]+={0,2}$/.test(musicEncoded)))return jsonError(res,400,"فرمت موسیقی معتبر نیست.");
 const music=musicEncoded?Buffer.from(musicEncoded,"base64"):null;
 if(music&&(!music.length||music.length>2*1024*1024))return jsonError(res,413,"فایل موسیقی باید حداکثر ۲ مگابایت باشد.");
 if(audience==="close_friends"){const friends=await pool.query("SELECT 1 FROM close_friends WHERE owner_id=$1 LIMIT 1",[req.user.id]);if(!friends.rowCount)return jsonError(res,400,"ابتدا دست‌کم یک دوست نزدیک اضافه کن.");}
 if(needsReview(text))return res.status(202).json({ok:true,status:"pending",message:"این متن برای بررسی نگه داشته شد."});
 const storyId=crypto.randomUUID();
 const {rows}=await pool.query("INSERT INTO stories(id,user_id,text,expires_at,media_type,media_data,audience,music_type,music_data) VALUES($1,$2,$3,now()+interval '24 hours',$4,$5,$6,$7,$8) RETURNING id,text,media_type,music_type,audience,created_at,expires_at",[storyId,req.user.id,text,media?mediaType:null,media,audience,music?musicType:null,music]);
 res.status(201).json({ok:true,story:{...rows[0],username:req.user.username,display_name:req.user.display_name}});
 }catch(e){next(e)}});
app.delete("/api/stories/:id",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const result=await pool.query("DELETE FROM stories WHERE id=$1 AND user_id=$2 AND expires_at>now() RETURNING id",[req.params.id,req.user.id]);
 if(!result.rowCount)return jsonError(res,404,"استوری پیدا نشد یا اجازه حذف آن را نداری.");
 res.json({ok:true});
}catch(e){next(e)}});
app.post("/api/stories/:id/view",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const {rows}=await pool.query("SELECT s.user_id,p.is_private FROM stories s JOIN profiles p ON p.user_id=s.user_id WHERE s.id=$1 AND s.expires_at>now()",[req.params.id]);if(!rows.length)return jsonError(res,404,"استوری پیدا نشد.");
 if(rows[0].is_private&&rows[0].user_id!==req.user.id){const f=await pool.query("SELECT 1 FROM follows WHERE follower_id=$1 AND followed_id=$2 AND status='accepted'",[req.user.id,rows[0].user_id]);if(!f.rowCount)return jsonError(res,403,"این استوری خصوصی است.");}
 await pool.query("INSERT INTO story_views(story_id,user_id) VALUES($1,$2) ON CONFLICT(story_id,user_id) DO UPDATE SET viewed_at=now()",[req.params.id,req.user.id]);
 const {rows:count}=await pool.query("SELECT count(*)::int total FROM story_views WHERE story_id=$1",[req.params.id]);res.json({ok:true,views:count[0].total});
}catch(e){next(e)}});
app.get("/api/stories/:id/viewers",requireUser,async(req,res,next)=>{try{
 const {rows:story}=await pool.query("SELECT user_id FROM stories WHERE id=$1 AND expires_at>now()",[req.params.id]);
 if(!story.length)return jsonError(res,404,"استوری پیدا نشد یا منقضی شده است.");
 if(story[0].user_id!==req.user.id)return jsonError(res,403,"فهرست بینندگان فقط برای صاحب استوری قابل مشاهده است.");
 const {rows}=await pool.query(`
  SELECT u.id,u.username,p.display_name,v.viewed_at,r.reaction
  FROM story_views v JOIN users u ON u.id=v.user_id
  LEFT JOIN profiles p ON p.user_id=u.id
  LEFT JOIN story_reactions r ON r.story_id=v.story_id AND r.user_id=v.user_id
  WHERE v.story_id=$1 AND v.user_id<>$2
  ORDER BY v.viewed_at DESC LIMIT 500
 `,[req.params.id,req.user.id]);
 res.json({ok:true,viewers:rows});
}catch(e){next(e)}});
app.post("/api/stories/:id/reaction",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const reaction=String(req.body.reaction||"like");if(!["like","love","wow"].includes(reaction))return jsonError(res,400,"واکنش معتبر نیست.");
 const story=await pool.query("SELECT user_id FROM stories WHERE id=$1 AND expires_at>now()",[req.params.id]);if(!story.rowCount)return jsonError(res,404,"استوری پیدا نشد.");
 await pool.query("INSERT INTO story_reactions(story_id,user_id,reaction) VALUES($1,$2,$3) ON CONFLICT(story_id,user_id) DO UPDATE SET reaction=EXCLUDED.reaction,created_at=now()",[req.params.id,req.user.id,reaction]);if(story.rows[0].user_id!==req.user.id)await pool.query("INSERT INTO notifications(id,user_id,actor_id,kind,target_id) VALUES($1,$2,$3,'story_reaction',$4)",[crypto.randomUUID(),story.rows[0].user_id,req.user.id,req.params.id]);
 res.json({ok:true,reaction});
}catch(e){next(e)}});
app.get("/api/stories/:id/media",async(req,res,next)=>{try{
 const me=await currentUser(req);
 const {rows}=await pool.query(`SELECT s.media_type,s.media_data FROM stories s JOIN profiles p ON p.user_id=s.user_id
 WHERE s.id=$1 AND s.media_data IS NOT NULL
 AND (s.user_id=$2 OR ((s.expires_at>now() OR EXISTS(SELECT 1 FROM story_highlight_items hi JOIN story_highlights h ON h.id=hi.highlight_id WHERE hi.story_id=s.id)) AND ((s.audience='public' AND (p.is_private=false OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.followed_id=s.user_id AND f.status='accepted'))) OR (s.audience='close_friends' AND EXISTS(SELECT 1 FROM close_friends cf WHERE cf.owner_id=s.user_id AND cf.friend_id=$2)))))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=$2))`,[req.params.id,me?.id||null]);
 if(!rows.length)return res.status(404).end();
 res.set("Content-Type",rows[0].media_type);res.set("Cache-Control","private, max-age=300");res.send(rows[0].media_data);
 }catch(e){next(e)}});
app.get("/api/stories/:id/audio",async(req,res,next)=>{try{
 const me=await currentUser(req);
 const {rows}=await pool.query(`SELECT s.music_type,s.music_data FROM stories s JOIN profiles p ON p.user_id=s.user_id
 WHERE s.id=$1 AND s.music_data IS NOT NULL AND (s.user_id=$2 OR ((s.expires_at>now() OR EXISTS(SELECT 1 FROM story_highlight_items hi JOIN story_highlights h ON h.id=hi.highlight_id WHERE hi.story_id=s.id)) AND ((s.audience='public' AND (p.is_private=false OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.followed_id=s.user_id AND f.status='accepted'))) OR (s.audience='close_friends' AND EXISTS(SELECT 1 FROM close_friends cf WHERE cf.owner_id=s.user_id AND cf.friend_id=$2)))))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=$2))`,[req.params.id,me?.id||null]);
 if(!rows.length)return res.status(404).end();
 res.set("Content-Type",rows[0].music_type);res.set("Cache-Control","private, max-age=300");res.send(rows[0].music_data);
 }catch(e){next(e)}});
app.post("/api/users/:id/follow",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");if(req.params.id===req.user.id)return jsonError(res,400,"نمی‌توانی خودت را دنبال کنی.");const {rows}=await pool.query("SELECT is_private FROM profiles WHERE user_id=$1",[req.params.id]);if(!rows.length)return jsonError(res,404,"کاربر پیدا نشد.");const status=rows[0].is_private?"pending":"accepted";const inserted=await pool.query("INSERT INTO follows(follower_id,followed_id,status) VALUES($1,$2,$3) ON CONFLICT(follower_id,followed_id) DO NOTHING RETURNING follower_id",[req.user.id,req.params.id,status]);if(inserted.rowCount)await pool.query("INSERT INTO notifications(id,user_id,actor_id,kind,target_id) VALUES($1,$2,$3,$4,$5)",[crypto.randomUUID(),req.params.id,req.user.id,status==="pending"?"follow_request":"follow",req.user.id]);res.json({ok:true,status})}catch(e){next(e)}});
app.get("/api/suggestions",async(req,res,next)=>{try{
 const me=await currentUser(req);
 const {rows}=await pool.query(`
 SELECT u.id,u.username,p.display_name,p.bio,
 (SELECT count(*)::int FROM follows followers WHERE followers.followed_id=u.id AND followers.status='accepted') followers_count,
 (SELECT count(*)::int FROM follows common WHERE common.followed_id=u.id AND common.status='accepted'
   AND common.follower_id IN (SELECT mine.followed_id FROM follows mine WHERE mine.follower_id=$1 AND mine.status='accepted')) mutual_followers_count,
 EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followed_id=u.id) following
 FROM users u JOIN profiles p ON p.user_id=u.id
 WHERE u.is_active=true AND p.is_private=false AND ($1::text IS NULL OR u.id<>$1)
 AND NOT EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followed_id=u.id)
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1))
 ORDER BY
   (SELECT count(*) FROM follows common WHERE common.followed_id=u.id AND common.status='accepted'
     AND common.follower_id IN (SELECT mine.followed_id FROM follows mine WHERE mine.follower_id=$1 AND mine.status='accepted')) DESC,
   (SELECT count(*) FROM follows popular WHERE popular.followed_id=u.id AND popular.status='accepted') DESC,
   u.created_at DESC
 LIMIT 8
 `,[me?.id||null]);
 res.json({users:rows});
 }catch(e){next(e)}});
 app.get("/api/search",async(req,res,next)=>{try{
 const q=String(req.query.q||"").trim().slice(0,60);if(!q)return res.json({users:[],posts:[]});
 const me=await currentUser(req);
 const pattern="%"+q.replace(/[%_]/g,"\\$&")+"%";
 const {rows:users}=await pool.query(`
  SELECT u.id,u.username,p.display_name,p.bio,p.avatar_url,
   (SELECT count(*)::int FROM follows f WHERE f.followed_id=u.id AND f.status='accepted') followers_count
  FROM users u JOIN profiles p ON p.user_id=u.id
  WHERE u.is_active=true AND (u.username ILIKE $1 OR p.display_name ILIKE $1)
   AND ($2::text IS NULL OR u.id<>$2)
   AND NOT EXISTS(SELECT 1 FROM blocks b WHERE $2::text IS NOT NULL AND ((b.blocker_id=$2 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$2)))
  ORDER BY followers_count DESC,u.username LIMIT 20
 `,[pattern,me?.id||null]);
 const {rows:posts}=await pool.query(`
  SELECT p.id,p.user_id,p.body,p.created_at,u.username,pr.display_name,
   (SELECT count(*)::int FROM likes l WHERE l.post_id=p.id) likes_count
  FROM posts p JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
  WHERE p.status='published' AND p.visibility='public' AND pr.is_private=false
   AND p.body ILIKE $1 AND u.is_active=true
   AND NOT EXISTS(SELECT 1 FROM blocks b WHERE $2::text IS NOT NULL AND ((b.blocker_id=$2 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$2)))
  ORDER BY p.created_at DESC LIMIT 20
 `,[pattern,me?.id||null]);
 res.json({users,posts});
 }catch(e){next(e)}});
 app.get("/api/explore",async(req,res,next)=>{try{
 const me=await currentUser(req),sort=String(req.query.sort||"popular")==="recent"?"recent":"popular";
 const order=sort==="recent"?"p.created_at DESC":"likes_count DESC,p.created_at DESC";
 const {rows}=await pool.query(`
  SELECT p.id,p.user_id,p.body,p.created_at,u.username,pr.display_name,
   (SELECT count(*)::int FROM likes l WHERE l.post_id=p.id) likes_count
  FROM posts p JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
  WHERE p.status='published' AND p.visibility='public' AND pr.is_private=false AND u.is_active=true
   AND NOT EXISTS(SELECT 1 FROM blocks b WHERE $1::text IS NOT NULL AND ((b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1)))
  ORDER BY ${order} LIMIT 30
 `,[me?.id||null]);
 res.json({posts:rows,sort});
}catch(e){next(e)}});
app.get("/api/notifications",requireUser,async(req,res,next)=>{try{const unreadOnly=req.query.unread==="1";const {rows}=await pool.query("SELECT n.id,n.actor_id,n.kind,n.target_id,n.read_at,n.created_at,u.username,p.display_name FROM notifications n LEFT JOIN users u ON u.id=n.actor_id LEFT JOIN profiles p ON p.user_id=u.id WHERE n.user_id=$1 AND ($2::boolean=false OR n.read_at IS NULL) ORDER BY n.created_at DESC LIMIT 100",[req.user.id,unreadOnly]);res.json({notifications:rows,unreadOnly})}catch(e){next(e)}});
app.delete("/api/notifications/read",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const result=await pool.query("DELETE FROM notifications WHERE user_id=$1 AND read_at IS NOT NULL",[req.user.id]);res.json({ok:true,deleted:result.rowCount})}catch(e){next(e)}});
app.delete("/api/notifications/:id",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const result=await pool.query("DELETE FROM notifications WHERE id=$1 AND user_id=$2 RETURNING id",[req.params.id,req.user.id]);if(!result.rowCount)return jsonError(res,404,"اعلان پیدا نشد.");res.json({ok:true})}catch(e){next(e)}});
app.post("/api/reports",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const {targetType,targetId,reason="other"}=req.body||{};if(!["post","comment","story","user"].includes(targetType)||!targetId)return jsonError(res,400,"گزارش معتبر نیست.");const id=crypto.randomUUID();await pool.query("INSERT INTO reports(id,reporter_id,target_type,target_id,reason) VALUES($1,$2,$3,$4,$5)",[id,req.user.id,targetType,String(targetId).slice(0,100),String(reason).slice(0,32)]);res.status(201).json({ok:true,message:"گزارش ثبت شد."})}catch(e){next(e)}});
app.get("/api/admin/reports",requireUser,async(req,res,next)=>{try{if(!req.user.is_admin)return jsonError(res,403,"دسترسی مدیر لازم است.");const {rows}=await pool.query("SELECT r.*,u.username reporter_username FROM reports r JOIN users u ON u.id=r.reporter_id WHERE r.status IN ('pending','reviewing') ORDER BY r.created_at ASC LIMIT 100");res.json({reports:rows})}catch(e){next(e)}});
app.put("/api/admin/reports",requireUser,async(req,res,next)=>{try{if(!req.user.is_admin)return jsonError(res,403,"دسترسی مدیر لازم است.");if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const {reportId,status}=req.body||{};if(!["reviewing","actioned","dismissed"].includes(status))return jsonError(res,400,"وضعیت معتبر نیست.");const {rows}=await pool.query("SELECT target_type,target_id FROM reports WHERE id=$1",[reportId]);if(!rows.length)return jsonError(res,404,"گزارش پیدا نشد.");if(status==="actioned"){const report=rows[0];if(report.target_type==="post")await pool.query("UPDATE posts SET status='removed',updated_at=now() WHERE id=$1",[report.target_id]);else if(report.target_type==="comment")await pool.query("UPDATE comments SET status='removed' WHERE id=$1",[report.target_id]);else if(report.target_type==="story")await pool.query("DELETE FROM stories WHERE id=$1",[report.target_id]);}await pool.query("UPDATE reports SET status=$1 WHERE id=$2",[status,reportId]);res.json({ok:true,contentActioned:status==="actioned"})}catch(e){next(e)}});
app.use(express.static(path.join(ROOT,"dist"),{index:false,fallthrough:true,setHeaders(res,filePath){if(/\.(?:html|css|js)$/.test(filePath))res.setHeader("Cache-Control","no-cache, must-revalidate");}}));
await initDb();
const adminUsername=String(process.env.ADMIN_USERNAME||"").trim().toLowerCase();
if(adminUsername){const promoted=await pool.query("UPDATE users SET is_admin=true WHERE lower(username)=$1 RETURNING username",[adminUsername]);console.log(promoted.rowCount?`Admin account enabled: ${adminUsername}`:`Admin account not found yet: ${adminUsername}`)}
await installSocialFeatures(app, pool, requireUser);
await installReelFeatures(app, pool, requireUser);
await installCreatorTools(app, pool, requireUser);
app.get("*",(req,res)=>res.sendFile(path.join(ROOT,"dist","index.html")));
app.use((err,req,res,next)=>{console.error("request_error",err?.message||"unknown");if(res.headersSent)return next(err);res.status(500).json({error:"خطای داخلی سرور رخ داد. کمی بعد دوباره تلاش کن."})});
app.listen(PORT,"0.0.0.0",()=>console.log(`YasnaGram listening on ${PORT}`));
