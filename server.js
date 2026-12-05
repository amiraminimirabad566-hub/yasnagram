import express from "express";
import pg from "pg";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installSocialFeatures } from "./social-routes.js";
import { installReelFeatures } from "./reel-routes.js";

const { Pool } = pg;
const app = express();
const PORT = Number(process.env.PORT || 10000);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : undefined, max: 10 });
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "8mb" }));
app.use((req,res,next)=>{
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options","DENY");
  res.setHeader("Permissions-Policy","camera=(), microphone=(), geolocation=()");
  next();
});
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
const random = () => crypto.randomBytes(32).toString("base64url");
const cookieOptions = { httpOnly:true, secure:true, sameSite:"lax", path:"/", maxAge:7*24*60*60*1000 };
const jsonError = (res,status,error) => res.status(status).json({error});
const blockedTerms = ["porn","xxx","پورن","نود","سکس","برهنگی","برهنه","محتوای جنسی صریح","فیلم جنسی"];
const needsReview = text => blockedTerms.some(term => text.toLocaleLowerCase("fa").includes(term));
const validText = (v,max) => typeof v==="string" && v.trim().length>0 && v.trim().length<=max;
const publicUser = u => ({id:u.id,username:u.username,email:u.email,displayName:u.display_name||u.username,bio:u.bio||"",avatarUrl:u.avatar_url||null,isAdmin:!!u.is_admin});
async function currentUser(req) {
  const token=req.cookies?.yasnagram_session || req.headers.cookie?.split(";").map(x=>x.trim()).find(x=>x.startsWith("yasnagram_session="))?.slice(18);
  if(!token) return null;
  const {rows}=await pool.query(`SELECT u.id,u.username,u.email,u.is_admin,p.display_name,p.bio,p.avatar_url
    FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN profiles p ON p.user_id=u.id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true`,[hash(decodeURIComponent(token))]);
  return rows[0]||null;
}
function originOk(req){const origin=req.get("origin");return !!origin && origin===`${req.protocol}://${req.get("host")}`;}
async function requireUser(req,res,next){try{req.user=await currentUser(req);if(!req.user)return jsonError(res,401,"برای ادامه ابتدا وارد حساب شو.");next()}catch(e){next(e)}}
async function initDb(){
 await pool.query(`
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,username VARCHAR(24) UNIQUE NOT NULL,email VARCHAR(254) UNIQUE,password_hash TEXT NOT NULL,is_admin BOOLEAN NOT NULL DEFAULT false,is_active BOOLEAN NOT NULL DEFAULT true,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS profiles(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,display_name VARCHAR(32) NOT NULL,bio VARCHAR(120) NOT NULL DEFAULT '',avatar_url TEXT,website TEXT,is_private BOOLEAN NOT NULL DEFAULT false,updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT UNIQUE NOT NULL,expires_at TIMESTAMPTZ NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS sessions_token_idx ON sessions(token_hash);
 CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body VARCHAR(1200) NOT NULL,visibility VARCHAR(16) NOT NULL DEFAULT 'public',status VARCHAR(16) NOT NULL DEFAULT 'published',created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
 ALTER TABLE posts ADD COLUMN IF NOT EXISTS media_type VARCHAR(40);
 ALTER TABLE posts ADD COLUMN IF NOT EXISTS media_data BYTEA;
 CREATE INDEX IF NOT EXISTS posts_feed_idx ON posts(status,visibility,created_at DESC);
 CREATE TABLE IF NOT EXISTS likes(post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(post_id,user_id));
 CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY,post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body VARCHAR(500) NOT NULL,status VARCHAR(16) NOT NULL DEFAULT 'published',created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS comments_post_idx ON comments(post_id,created_at);
 CREATE TABLE IF NOT EXISTS follows(follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,followed_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,status VARCHAR(16) NOT NULL DEFAULT 'accepted',created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(follower_id,followed_id),CHECK(follower_id<>followed_id));
 CREATE TABLE IF NOT EXISTS stories(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,text VARCHAR(160) NOT NULL,expires_at TIMESTAMPTZ NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS stories_expiry_idx ON stories(expires_at);
 CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,target_type VARCHAR(16) NOT NULL,target_id TEXT NOT NULL,reason VARCHAR(32) NOT NULL,details VARCHAR(1000) NOT NULL DEFAULT '',status VARCHAR(16) NOT NULL DEFAULT 'pending',created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,kind VARCHAR(32) NOT NULL,target_id TEXT,read_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS conversation_members(conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,PRIMARY KEY(conversation_id,user_id));
 CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body VARCHAR(4000) NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_type VARCHAR(40);
 ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_data BYTEA;
 CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages(conversation_id,created_at);
 CREATE TABLE IF NOT EXISTS auth_attempts(id TEXT PRIMARY KEY,ip_hash TEXT NOT NULL,login_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 `);
}
app.get("/api/health",async(req,res)=>{try{await pool.query("SELECT 1");res.json({ok:true,service:"yasnagram",database:"connected"})}catch(e){res.status(503).json({ok:false,database:"unavailable"})}});
app.post("/api/auth/register",async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const username=String(req.body.username||"").trim().toLowerCase(),email=String(req.body.email||"").trim().toLowerCase(),password=String(req.body.password||"");
 if(!/^[a-z0-9_]{3,24}$/.test(username))return jsonError(res,400,"نام کاربری باید ۳ تا ۲۴ نویسه انگلیسی، عدد یا _ باشد.");
 if(email && (email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return jsonError(res,400,"ایمیل معتبر نیست.");
 if(password.length<10||password.length>128)return jsonError(res,400,"رمز عبور باید حداقل ۱۰ نویسه باشد.");
 const id=crypto.randomUUID(),salt=crypto.randomBytes(16),derived=crypto.pbkdf2Sync(password,salt,310000,32,"sha256").toString("hex"),passwordHash=`pbkdf2-sha256$${salt.toString("hex")}$${derived}`;
 const client=await pool.connect();try{await client.query("BEGIN");await client.query("INSERT INTO users(id,username,email,password_hash) VALUES($1,$2,$3,$4)",[id,username,email||null,passwordHash]);await client.query("INSERT INTO profiles(user_id,display_name) VALUES($1,$2)",[id,username]);await client.query("COMMIT")}catch(e){await client.query("ROLLBACK");if(e.code==="23505")return jsonError(res,409,"این نام کاربری یا ایمیل قبلاً ثبت شده است.");throw e}finally{client.release()}
 const token=random();await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",[crypto.randomUUID(),id,hash(token)]);res.cookie("yasnagram_session",token,cookieOptions);const {rows}=await pool.query("SELECT u.*,p.display_name,p.bio,p.avatar_url FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=$1",[id]);res.status(201).json({ok:true,user:publicUser(rows[0])});
 }catch(e){next(e)}});
app.post("/api/auth/login",async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const login=String(req.body.login||"").trim().toLowerCase(),password=String(req.body.password||"");if(!login||!password||login.length>254||password.length>128)return jsonError(res,400,"نام کاربری و رمز عبور را بررسی کن.");
 const ipHash=hash(req.ip||"unknown"),loginHash=hash(login);const {rows:attempts}=await pool.query("SELECT count(*)::int AS total FROM auth_attempts WHERE (ip_hash=$1 OR login_hash=$2) AND created_at>now()-interval '15 minutes'",[ipHash,loginHash]);if(attempts[0].total>=12)return jsonError(res,429,"تلاش‌های ورود بیش از حد مجاز است. بعداً دوباره تلاش کن.");
 await pool.query("INSERT INTO auth_attempts(id,ip_hash,login_hash) VALUES($1,$2,$3)",[crypto.randomUUID(),ipHash,loginHash]);
 const {rows}=await pool.query("SELECT u.*,p.display_name,p.bio,p.avatar_url FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE (lower(u.username)= $1 OR lower(coalesce(u.email,''))=$1) AND u.is_active=true LIMIT 1",[login]);const u=rows[0];let ok=false;
 if(u){const parts=u.password_hash.split("$");if(parts.length===3&&parts[0]==="pbkdf2-sha256"){const actual=crypto.pbkdf2Sync(password,Buffer.from(parts[1],"hex"),310000,32,"sha256").toString("hex");ok=crypto.timingSafeEqual(Buffer.from(actual,"hex"),Buffer.from(parts[2],"hex"))}}
 if(!ok)return jsonError(res,401,"نام کاربری یا رمز عبور اشتباه است.");
 await pool.query("DELETE FROM auth_attempts WHERE login_hash=$1",[loginHash]);const token=random();await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",[crypto.randomUUID(),u.id,hash(token)]);res.cookie("yasnagram_session",token,cookieOptions).json({ok:true,user:publicUser(u)});
 }catch(e){next(e)}});
app.get("/api/auth/me",async(req,res,next)=>{try{const u=await currentUser(req);res.json(u?{authenticated:true,user:publicUser(u)}:{authenticated:false})}catch(e){next(e)}});
app.post("/api/auth/logout",async(req,res,next)=>{try{const token=req.headers.cookie?.split(";").map(x=>x.trim()).find(x=>x.startsWith("yasnagram_session="))?.slice(18);if(token)await pool.query("DELETE FROM sessions WHERE token_hash=$1",[hash(decodeURIComponent(token))]);res.clearCookie("yasnagram_session",{...cookieOptions,maxAge:0}).json({ok:true})}catch(e){next(e)}});
app.get("/api/profile",requireUser,async(req,res)=>res.json({user:publicUser(req.user)}));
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
app.put("/api/profile",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const displayName=String(req.body.displayName||"").trim(),bio=String(req.body.bio||"").trim();if(!validText(displayName,32)||bio.length>120)return jsonError(res,400,"نام نمایشی یا معرفی معتبر نیست.");const {rows}=await pool.query("UPDATE profiles SET display_name=$1,bio=$2,updated_at=now() WHERE user_id=$3 RETURNING *",[displayName,bio,req.user.id]);res.json({ok:true,user:{...publicUser({...req.user,...rows[0],display_name:rows[0].display_name}),bio}})}catch(e){next(e)}});
app.get("/api/posts",async(req,res,next)=>{try{const me=await currentUser(req);const {rows}=await pool.query(`SELECT p.id,p.user_id,p.body,p.media_type,p.created_at,u.username,pr.display_name,
 (SELECT count(*)::int FROM likes l WHERE l.post_id=p.id) likes_count,
 (SELECT count(*)::int FROM comments c WHERE c.post_id=p.id AND c.status='published') comments_count,
 EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=$1) liked
 FROM posts p JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
 WHERE p.status='published' AND p.visibility='public' AND u.is_active=true
 AND (pr.is_private=false OR p.user_id=$1 OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followed_id=u.id AND f.status='accepted'))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1))
 ORDER BY p.created_at DESC LIMIT 50`,[me?.id||null]);res.json({posts:rows})}catch(e){next(e)}});
app.post("/api/posts",requireUser,async(req,res,next)=>{try{
 if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");
 const body=String(req.body.body||"").trim(),mediaType=String(req.body.mediaType||""),encoded=String(req.body.mediaBase64||"");
 if(body.length>1200||(!body&&!encoded))return jsonError(res,400,"متن یا تصویر پست را وارد کن.");
 if(encoded&&(!["image/jpeg","image/png","image/webp"].includes(mediaType)||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)))return jsonError(res,400,"فرمت تصویر معتبر نیست.");
 const media=encoded?Buffer.from(encoded,"base64"):null;
 if(media&&(!media.length||media.length>5*1024*1024))return jsonError(res,413,"حجم تصویر باید حداکثر ۵ مگابایت باشد.");
 const {rows}=await pool.query("SELECT count(*)::int total FROM posts WHERE user_id=$1 AND created_at>now()-interval '10 minutes'",[req.user.id]);
 if(rows[0].total>=5)return jsonError(res,429,"برای جلوگیری از هرزنامه کمی بعد دوباره تلاش کن.");
 const flagged=needsReview(body),id=crypto.randomUUID();
 const {rows:post}=await pool.query("INSERT INTO posts(id,user_id,body,status,media_type,media_data) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,body,media_type,created_at",[id,req.user.id,body,flagged?"pending":"published",media?mediaType:null,media]);
 if(flagged)return res.status(202).json({ok:true,status:"pending",message:"پست برای بررسی ایمنی نگه داشته شد و فعلاً عمومی نیست."});
 res.status(201).json({ok:true,status:"published",post:{...post[0],username:req.user.username,display_name:req.user.display_name}});
 }catch(e){next(e)}});
app.get("/api/posts/:id/media",async(req,res,next)=>{try{
 const {rows}=await pool.query("SELECT media_type,media_data FROM posts WHERE id=$1 AND status='published' AND media_data IS NOT NULL",[req.params.id]);
 if(!rows.length)return res.status(404).end();
 res.set("Content-Type",rows[0].media_type);res.set("Cache-Control","public, max-age=3600");res.send(rows[0].media_data);
 }catch(e){next(e)}});
app.post("/api/posts/:id/likes",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const exists=await pool.query("SELECT id FROM posts WHERE id=$1 AND status='published'",[req.params.id]);if(!exists.rowCount)return jsonError(res,404,"پست پیدا نشد.");await pool.query("INSERT INTO likes(post_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.params.id,req.user.id]);const {rows}=await pool.query("SELECT count(*)::int total FROM likes WHERE post_id=$1",[req.params.id]);res.json({ok:true,liked:true,likes:rows[0].total})}catch(e){next(e)}});
app.delete("/api/posts/:id/likes",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");await pool.query("DELETE FROM likes WHERE post_id=$1 AND user_id=$2",[req.params.id,req.user.id]);const {rows}=await pool.query("SELECT count(*)::int total FROM likes WHERE post_id=$1",[req.params.id]);res.json({ok:true,liked:false,likes:rows[0].total})}catch(e){next(e)}});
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
app.get("/api/posts/:id/comments",async(req,res,next)=>{try{const {rows}=await pool.query("SELECT c.id,c.body,c.created_at,u.username,p.display_name FROM comments c JOIN users u ON u.id=c.user_id JOIN profiles p ON p.user_id=u.id WHERE c.post_id=$1 AND c.status='published' ORDER BY c.created_at ASC LIMIT 100",[req.params.id]);res.json({comments:rows})}catch(e){next(e)}});
app.post("/api/posts/:id/comments",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const body=String(req.body.body||"").trim();if(!validText(body,500))return jsonError(res,400,"دیدگاه باید بین ۱ تا ۵۰۰ نویسه باشد.");const {rows:rate}=await pool.query("SELECT count(*)::int total FROM comments WHERE user_id=$1 AND created_at>now()-interval '1 minute'",[req.user.id]);if(rate[0].total>=10)return jsonError(res,429,"تعداد دیدگاه‌ها بیش از حد مجاز است.");const id=crypto.randomUUID(),status=needsReview(body)?"pending":"published";await pool.query("INSERT INTO comments(id,post_id,user_id,body,status) VALUES($1,$2,$3,$4,$5)",[id,req.params.id,req.user.id,body,status]);if(status==="pending")return res.status(202).json({ok:true,status,message:"دیدگاه برای بررسی نگه داشته شد."});res.status(201).json({ok:true,comment:{id,body,display_name:req.user.display_name}})}catch(e){next(e)}});
app.get("/api/stories",async(req,res,next)=>{try{const me=await currentUser(req);const {rows}=await pool.query("SELECT s.id,s.text,s.created_at,s.expires_at,u.username,p.display_name FROM stories s JOIN users u ON u.id=s.user_id JOIN profiles p ON p.user_id=u.id WHERE s.expires_at>now() AND u.is_active=true AND (p.is_private=false OR s.user_id=$1 OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followed_id=u.id AND f.status='accepted')) AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1)) ORDER BY s.created_at DESC LIMIT 100",[me?.id||null]);res.json({stories:rows})}catch(e){next(e)}});
app.post("/api/stories",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const text=String(req.body.text||"").trim();if(!validText(text,160))return jsonError(res,400,"متن لحظه باید بین ۱ تا ۱۶۰ نویسه باشد.");if(needsReview(text))return res.status(202).json({ok:true,status:"pending",message:"این متن با قوانین ایمنی سازگار نیست."});const id=crypto.randomUUID();const {rows}=await pool.query("INSERT INTO stories(id,user_id,text,expires_at) VALUES($1,$2,$3,now()+interval '24 hours') RETURNING id,text,created_at,expires_at",[id,req.user.id,text]);res.status(201).json({ok:true,story:{...rows[0],username:req.user.username,display_name:req.user.display_name}})}catch(e){next(e)}});
app.post("/api/users/:id/follow",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");if(req.params.id===req.user.id)return jsonError(res,400,"نمی‌توانی خودت را دنبال کنی.");const {rows}=await pool.query("SELECT is_private FROM profiles WHERE user_id=$1",[req.params.id]);if(!rows.length)return jsonError(res,404,"کاربر پیدا نشد.");const status=rows[0].is_private?"pending":"accepted";await pool.query("INSERT INTO follows(follower_id,followed_id,status) VALUES($1,$2,$3) ON CONFLICT(follower_id,followed_id) DO NOTHING",[req.user.id,req.params.id,status]);res.json({ok:true,status})}catch(e){next(e)}});
app.get("/api/suggestions",async(req,res,next)=>{try{
 const me=await currentUser(req);
 const {rows}=await pool.query(`
 SELECT u.id,u.username,p.display_name,p.bio,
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
 app.get("/api/search",async(req,res,next)=>{try{const q=String(req.query.q||"").trim().slice(0,60);if(!q)return res.json({users:[]});const me=await currentUser(req);const {rows}=await pool.query(`
 SELECT u.id,u.username,p.display_name,p.bio,p.avatar_url,
 (SELECT count(*)::int FROM follows f WHERE f.followed_id=u.id AND f.status='accepted') followers_count
 FROM users u JOIN profiles p ON p.user_id=u.id
 WHERE u.is_active=true AND (u.username ILIKE $1 OR p.display_name ILIKE $1)
 AND ($2::text IS NULL OR u.id<>$2)
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE $2::text IS NOT NULL AND ((b.blocker_id=$2 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$2)))
 ORDER BY followers_count DESC,u.username LIMIT 20
`,[`%${q.replace(/[%_]/g,"\\app.get("/api/search",async(req,res,next)=>{try{const q=String(req.query.q||"").trim().slice(0,60);if(!q)return res.json({users:[]});const {rows}=await pool.query("SELECT u.id,u.username,p.display_name,p.bio,p.avatar_url FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.is_active=true AND (u.username ILIKE $1 OR p.display_name ILIKE $1) ORDER BY u.username LIMIT 20",[`%${q.replace(/[%_]/g,"\\$&")}%`]);res.json({users:rows})}catch(e){next(e)}});")}%`,me?.id||null]);res.json({users:rows})}catch(e){next(e)}});
app.get("/api/notifications",requireUser,async(req,res,next)=>{try{const {rows}=await pool.query("SELECT n.id,n.kind,n.target_id,n.read_at,n.created_at,u.username,p.display_name FROM notifications n LEFT JOIN users u ON u.id=n.actor_id LEFT JOIN profiles p ON p.user_id=u.id WHERE n.user_id=$1 ORDER BY n.created_at DESC LIMIT 50",[req.user.id]);res.json({notifications:rows})}catch(e){next(e)}});
app.post("/api/reports",requireUser,async(req,res,next)=>{try{if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const {targetType,targetId,reason="other"}=req.body||{};if(!["post","comment","story","user"].includes(targetType)||!targetId)return jsonError(res,400,"گزارش معتبر نیست.");const id=crypto.randomUUID();await pool.query("INSERT INTO reports(id,reporter_id,target_type,target_id,reason) VALUES($1,$2,$3,$4,$5)",[id,req.user.id,targetType,String(targetId).slice(0,100),String(reason).slice(0,32)]);res.status(201).json({ok:true,message:"گزارش ثبت شد."})}catch(e){next(e)}});
app.get("/api/admin/reports",requireUser,async(req,res,next)=>{try{if(!req.user.is_admin)return jsonError(res,403,"دسترسی مدیر لازم است.");const {rows}=await pool.query("SELECT r.*,u.username reporter_username FROM reports r JOIN users u ON u.id=r.reporter_id WHERE r.status IN ('pending','reviewing') ORDER BY r.created_at ASC LIMIT 100");res.json({reports:rows})}catch(e){next(e)}});
app.put("/api/admin/reports",requireUser,async(req,res,next)=>{try{if(!req.user.is_admin)return jsonError(res,403,"دسترسی مدیر لازم است.");if(!originOk(req))return jsonError(res,403,"درخواست نامعتبر است.");const {reportId,status}=req.body||{};if(!["reviewing","actioned","dismissed"].includes(status))return jsonError(res,400,"وضعیت معتبر نیست.");const {rows}=await pool.query("SELECT target_type,target_id FROM reports WHERE id=$1",[reportId]);if(!rows.length)return jsonError(res,404,"گزارش پیدا نشد.");if(status==="actioned"){const report=rows[0];if(report.target_type==="post")await pool.query("UPDATE posts SET status='removed',updated_at=now() WHERE id=$1",[report.target_id]);else if(report.target_type==="comment")await pool.query("UPDATE comments SET status='removed' WHERE id=$1",[report.target_id]);else if(report.target_type==="story")await pool.query("DELETE FROM stories WHERE id=$1",[report.target_id]);}await pool.query("UPDATE reports SET status=$1 WHERE id=$2",[status,reportId]);res.json({ok:true,contentActioned:status==="actioned"})}catch(e){next(e)}});
app.use(express.static(path.join(ROOT,"dist"),{index:false,fallthrough:true,setHeaders(res,filePath){if(/\.(?:html|css|js)$/.test(filePath))res.setHeader("Cache-Control","no-cache, must-revalidate");}}));
app.get("*",(req,res)=>res.sendFile(path.join(ROOT,"dist","index.html")));
app.use((err,req,res,next)=>{console.error("request_error",err?.message||"unknown");if(res.headersSent)return next(err);res.status(500).json({error:"خطای داخلی سرور رخ داد. کمی بعد دوباره تلاش کن."})});
await initDb();
await installSocialFeatures(app, pool, requireUser);
await installReelFeatures(app, pool, requireUser);
app.listen(PORT,"0.0.0.0",()=>console.log(`YasnaGram listening on ${PORT}`));
