(() => {
"use strict";
if(location.hostname==="yasnagram.onrender.com"){
  location.replace("https://yasnagram-app.onrender.com"+location.pathname+location.search+location.hash);
  return;
}
const $=s=>document.querySelector(s), KEY="yasnagram.v1";
const blocked=["porn","xxx","پورن","برهنه","هرزه","محتوای جنسی صریح"];
const state={posts:[],remotePosts:[],remoteRecommendedPosts:[],recommendationLoading:false,recommendationError:"",remoteSavedPosts:[],ads:[],savedCollection:"همه",serverReady:false,feedCursor:null,feedHasMore:false,feedLoading:false,feedError:"",stories:[],remoteStories:[],profile:{name:"کاربر مهمان",bio:"عضو تازه یسناگرام"},filter:"all",sort:"new",theme:"light",user:null,authAvailable:null,addingAccount:false,loginTwoFactorRequired:false};
const fa=n=>new Intl.NumberFormat("fa-IR").format(n);
const bad=s=>blocked.some(w=>s.toLowerCase().includes(w));
const toast=s=>{const n=$("#toast");if(!n)return;n.textContent=s;n.classList.add("show");clearTimeout(window.__yt);window.__yt=setTimeout(()=>n.classList.remove("show"),2500)};
function save(){try{localStorage.setItem(KEY,JSON.stringify({posts:state.posts,stories:state.stories,profile:state.profile,theme:state.theme}))}catch(e){toast("فضای ذخیره‌سازی مرورگر پر شده است.")}}
function node(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n}
function openContentToken(token){
 const query=token.startsWith("#")?token:token.slice(1);
 document.querySelector('[data-open-social="explore"]')?.click();
 const input=document.querySelector("#exploreDialog .social-search");
 if(input){input.value=query;input.dispatchEvent(new Event("input",{bubbles:true}));}
}
function appendLinkedText(target,value){
 const source=String(value||"");
 const pattern=/(#[\p{L}\p{N}_]{2,40}|@[a-zA-Z0-9_]{3,24})/gu;
 let cursor=0,match;
 while((match=pattern.exec(source))){
  if(match.index>cursor)target.append(document.createTextNode(source.slice(cursor,match.index)));
  const token=match[0],tag=token.startsWith("#");
  const link=node("button","content-token "+(tag?"content-hashtag":"content-mention"),token);
  link.type="button";link.addEventListener("click",()=>openContentToken(token));target.append(link);cursor=pattern.lastIndex;
 }
 if(cursor<source.length)target.append(document.createTextNode(source.slice(cursor)));
}
function icon(name){
 const paths={
  heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>',
  message:'<path d="M21 11.5a8.4 8.4 0 0 1-8.9 8.4 9.5 9.5 0 0 1-4-.9L3 21l1.6-4.5a8.1 8.1 0 0 1-1.5-4.9A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5Z"/>',
  share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4"/>',
  bookmark:'<path d="M6 4.8A1.8 1.8 0 0 1 7.8 3h8.4A1.8 1.8 0 0 1 18 4.8V21l-6-4-6 4Z"/>',
  more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  search:'<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/>',
  home:'<path d="m3 10.5 9-7.5 9 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5zM9 21v-7h6v7"/>',
  compass:'<circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2.5 5.1-5.1 2.5 2.5-5.1z"/>',
  reels:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4l3 5m4-5 3 5m-8 3 5 3-5 3z"/>',
  send:'<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 8v6m3-3h-6"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.5 2.6-1.7-.7a8 8 0 0 1-1.8 1l-.3 1.9h-3l-.3-1.9a8 8 0 0 1-1.8-1l-1.7.7-1.5-2.6 1.5-1.2a8 8 0 0 1 0-2l-1.5-1.2 1.5-2.6 1.7.7a8 8 0 0 1 1.8-1L12 7h3l.3 1.9a8 8 0 0 1 1.8 1l1.7-.7 1.5 2.6-1.5 1.2a8 8 0 0 1 0 2Z"/>',
  camera:'<path d="M14 4H9L7.5 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3.5L15 4z"/><circle cx="12" cy="13" r="3.5"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  trash:'<path d="M3 6h18M8 6V4h8v2m3 0-1 15H6L5 6m4 4v7m6-7v7"/>',
  phone:'<path d="M7 3H4a1 1 0 0 0-1 1 17 17 0 0 0 17 17 1 1 0 0 0 1-1v-3l-5-2-2 2a13 13 0 0 1-5-5l2-2Z"/>',
  video:'<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>',
  mic:'<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0m-7 7v5m-4 0h8"/>',
  lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  shield:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  filter:'<path d="M4 6h16M7 12h10m-7 6h4"/>',
  close:'<path d="m18 6-12 12M6 6l12 12"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
  moon:'<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>'
 };
 const s=document.createElementNS("http://www.w3.org/2000/svg","svg");
 s.setAttribute("viewBox","0 0 24 24");s.setAttribute("width","22");s.setAttribute("height","22");
 s.setAttribute("fill","none");s.setAttribute("stroke","currentColor");s.setAttribute("stroke-width","1.8");
 s.setAttribute("stroke-linecap","round");s.setAttribute("stroke-linejoin","round");s.setAttribute("aria-hidden","true");
 s.innerHTML=paths[name]||"";return s
}
function load(){try{const x=JSON.parse(localStorage.getItem(KEY)||"{}");state.posts=Array.isArray(x.posts)?x.posts:[];state.stories=Array.isArray(x.stories)?x.stories.filter(s=>s.expiresAt>Date.now()):[];state.profile={...state.profile,...(x.profile||{})};state.theme=x.theme==="dark"?"dark":"light"}catch(e){}}
function profile(){const name=state.profile.name||"کاربر مهمان";["#headerName","#composerName","#profileCardName"].forEach(s=>{if($(s))$(s).textContent=name});["#headerAvatar","#composerAvatar","#profileAvatar"].forEach(s=>{if($(s))$(s).textContent=name[0]||"ی"});if($("#profileBio"))$("#profileBio").textContent=state.profile.bio||"عضو تازه یسناگرام";if($("#nameInput"))$("#nameInput").value=name==="کاربر مهمان"?"":name;if($("#bioInput"))$("#bioInput").value=state.profile.bio||"";if($("#websiteInput"))$("#websiteInput").value=state.user?.website||"";stats()}
function stats(){if($("#myPostCount"))$("#myPostCount").textContent=fa(state.posts.filter(p=>p.author===state.profile.name).length)}
function openPostComments(post,countNode){
 if(!post?.remote)return;
 document.querySelector(".post-comment-backdrop")?.remove();
 const backdrop=node("div","post-comment-backdrop"),panel=node("section","post-comment-panel"),handle=node("div","post-comment-handle"),head=node("header","post-comment-head"),title=node("strong","","دیدگاه‌ها"),close=node("button","post-comment-close","×");
 close.type="button";close.setAttribute("aria-label","بستن دیدگاه‌ها");close.onclick=()=>backdrop.remove();head.append(title,close);
 const list=node("div","post-comment-list","در حال بارگذاری..."),quick=node("div","post-comment-quick-reactions");
 let replyTo=null;
 const banner=node("div","post-comment-reply-banner"),bannerText=node("span","","در حال پاسخ"),cancel=node("button","","لغو");cancel.type="button";banner.append(bannerText,cancel);banner.hidden=true;
 const form=node("form","post-comment-form"),avatar=node("span","post-comment-own-avatar",(state.profile.name||"ی").slice(0,1)),input=node("input","post-comment-input"),send=node("button","post-comment-send","➤");
 input.placeholder="یک دیدگاه اضافه کن...";input.maxLength=500;input.setAttribute("aria-label","متن دیدگاه");send.type="submit";send.setAttribute("aria-label","ارسال دیدگاه");form.append(avatar,input,send);
 function setReply(comment){replyTo=comment;bannerText.textContent="پاسخ به @"+(comment.username||"کاربر");banner.hidden=false;input.placeholder="پاسخت را بنویس...";input.focus();}
 function clearReply(){replyTo=null;banner.hidden=true;input.placeholder="یک دیدگاه اضافه کن...";}
 cancel.onclick=clearReply;
 ["❤️","🙌","🔥","👏","😢","😍","😮","😂"].forEach(emoji=>{const b=node("button","",emoji);b.type="button";b.onclick=()=>{input.value+=emoji;input.focus();};quick.append(b);});
 function makeComment(comment){
  const row=node("article","post-comment-item"),content=node("div","post-comment-content"),meta=node("div","post-comment-meta"),pic=node("span","post-comment-avatar",String((comment.display_name||comment.username||"ی").trim().slice(0,1)).toUpperCase());
  if(comment.avatar_url){const img=node("img");img.src=comment.avatar_url;img.alt="";img.loading="lazy";pic.replaceChildren(img);}
  meta.append(node("strong","","@"+(comment.username||"کاربر")),node("small","",new Date(comment.created_at).toLocaleDateString("fa-IR")));
  const body=node("p","post-comment-body");appendLinkedText(body,comment.body);content.append(meta,body);
  const tools=node("div","post-comment-tools"),reply=node("button","","پاسخ"),heart=node("button","post-comment-heart",(comment.liked?"♥ ":"♡ ")+String(comment.likes_count||0));reply.type=heart.type="button";reply.onclick=()=>setReply(comment);heart.classList.toggle("liked",!!comment.liked);
  heart.onclick=async()=>{if(!state.user){toast("برای پسندیدن دیدگاه وارد حساب شو.");return;}heart.disabled=true;try{const response=await fetch("/api/posts/"+encodeURIComponent(post.id)+"/comments/"+encodeURIComponent(comment.id)+"/like",{method:"POST",credentials:"same-origin"}),data=await response.json();if(!response.ok)throw new Error(data.error||"ثبت پسند انجام نشد.");comment.liked=data.liked;comment.likes_count=data.likes;heart.textContent=(comment.liked?"♥ ":"♡ ")+String(comment.likes_count);heart.classList.toggle("liked",comment.liked);}catch(e){toast(e.message);}finally{heart.disabled=false;}};
  tools.append(reply,heart);content.append(tools);row.append(pic,content);return row;
 }
 async function loadComments(){
  try{
   const response=await fetch("/api/posts/"+encodeURIComponent(post.id)+"/comments",{credentials:"same-origin",cache:"no-store"}),data=await response.json();
   if(!response.ok)throw new Error(data.error||"دیدگاه‌ها دریافت نشدند.");
   const all=data.comments||[],parents=all.filter(x=>!x.parent_comment_id),children=new Map();
   all.filter(x=>x.parent_comment_id).forEach(x=>{if(!children.has(x.parent_comment_id))children.set(x.parent_comment_id,[]);children.get(x.parent_comment_id).push(x);});
   list.replaceChildren();
   if(!parents.length)list.append(node("div","post-comments-empty","هنوز دیدگاهی ثبت نشده؛ اولین نفر باش."));
   parents.forEach(comment=>{const group=node("div","post-comment-group");group.append(makeComment(comment));const replies=children.get(comment.id)||[];
    if(replies.length){const toggle=node("button","post-comment-view-replies","— دیدن "+fa(replies.length)+" پاسخ"),replyList=node("div","post-comment-replies");replyList.hidden=true;replies.forEach(x=>replyList.append(makeComment(x)));toggle.onclick=()=>{replyList.hidden=!replyList.hidden;toggle.textContent=replyList.hidden?"— دیدن "+fa(replies.length)+" پاسخ":"— پنهان‌کردن پاسخ‌ها";};group.append(toggle,replyList);}
    list.append(group);
   });
   if(countNode){post.commentsCount=all.length;countNode.textContent=fa(all.length);}
  }catch(e){list.replaceChildren(node("p","post-comments-error",e.message));}
 }
 form.onsubmit=async e=>{e.preventDefault();if(!state.user){toast("برای دیدگاه گذاشتن وارد حساب شو.");return;}const body=input.value.trim();if(!body)return;if(bad(body)){toast("این متن با قوانین محتوایی یسناگرام سازگار نیست.");return;}send.disabled=true;
  try{const response=await fetch("/api/posts/"+encodeURIComponent(post.id)+"/comments",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({body,parentCommentId:replyTo?.id||null})}),data=await response.json();if(!response.ok)throw new Error(data.error||"ثبت دیدگاه انجام نشد.");input.value="";clearReply();if(data.status==="pending")toast(data.message||"دیدگاه برای بررسی ارسال شد.");else await loadComments();}
  catch(e){toast(e.message);}finally{send.disabled=false;}
 };
 panel.append(handle,head,list,quick,banner,form);backdrop.append(panel);document.body.append(backdrop);backdrop.addEventListener("click",e=>{if(e.target===backdrop)backdrop.remove();});loadComments();
}
function card(p){const a=node("article","post-card");a.dataset.id=p.id;a.id="post-"+p.id;const h=node("div","post-head"),av=node("span","post-avatar",(p.author||"ی")[0]),who=node("div","post-author");const authorName=node("strong","",p.author||"کاربر یسناگرام");if(p.isVerified){const verified=node("span","verified-badge","✓");verified.title="حساب تأییدشده";authorName.append(verified);}who.append(authorName,node("small","post-author-handle",p.username?"@"+p.username:"عضو یسناگرام"),node("small","post-author-date",new Date(p.createdAt).toLocaleString("fa-IR")));if(p.remote&&p.userId){const avatarImage=node("img","post-avatar-image");avatarImage.src="/api/users/"+encodeURIComponent(p.userId)+"/avatar";avatarImage.alt="";avatarImage.loading="lazy";avatarImage.onerror=()=>{av.textContent=(p.author||"ی")[0]};av.replaceChildren(avatarImage);}const more=node("button","more-button");more.type="button";more.title="گزینه‌های پست";more.setAttribute("aria-label","گزینه‌های پست");more.append(icon("more"));more.onclick=async()=>{if(!p.remote){toast("این نوشتهٔ آزمایشی فقط در همین مرورگر است.");return}if(!state.user){toast("برای مدیریت یا گزارش پست وارد حساب شو.");$("#authDialog").showModal();authView("login");return}const own=String(p.userId)===String(state.user.id),admin=!!state.user.isAdmin;if(own){const choice=prompt("مدیریت پست:\n1 ویرایش متن\n2 حذف پست\nشماره را وارد کن.");if(choice==="1"){const body=prompt("متن جدید پست را بنویس:",p.content||"");if(body===null)return;if(!body.trim())return toast("متن پست نمی‌تواند خالی باشد.");try{const response=await fetch("/api/posts/"+encodeURIComponent(p.id),{method:"PATCH",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({body})});const data=await response.json();if(!response.ok)throw new Error(data.error||"ویرایش انجام نشد.");await refreshServerPosts();toast(data.post?.status==="pending"?"متن ویرایش شد و برای بررسی نگه داشته شد.":"پست ویرایش شد.")}catch(err){toast(err.message)}return}if(choice==="2"){if(!confirm("این پست برای همیشه حذف شود؟"))return;try{const response=await fetch("/api/posts/"+encodeURIComponent(p.id),{method:"DELETE",credentials:"same-origin"});const data=await response.json();if(!response.ok)throw new Error(data.error||"حذف انجام نشد.");await refreshServerPosts();toast("پست حذف شد.")}catch(err){toast(err.message)}return}return}if(admin){if(!confirm("این پست به‌عنوان مدیر حذف شود؟"))return;try{const response=await fetch("/api/posts/"+encodeURIComponent(p.id),{method:"DELETE",credentials:"same-origin"});const data=await response.json();if(!response.ok)throw new Error(data.error||"حذف انجام نشد.");await refreshServerPosts();toast("پست حذف شد.")}catch(err){toast(err.message)}return}const reason=prompt("گزینه را انتخاب کن:\n1 = علاقه‌ای به این پست ندارم\n2 = گزارش محتوا","1");if(reason===null)return;if(reason.trim()==="1"){try{const response=await fetch("/api/advanced/posts/"+encodeURIComponent(p.id)+"/not-interested",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:"{}"}),data=await response.json();if(!response.ok)throw new Error(data.error||"ثبت نشد.");a.remove();toast("این پست از پیشنهادها پنهان شد.");}catch(err){toast(err.message)}return}const reportReason=prompt("علت گزارش را وارد کن: spam، abuse، false، inappropriate یا other","other");if(reportReason===null)return;const allowed=["spam","abuse","false","inappropriate","other"];if(!allowed.includes(reportReason.trim().toLowerCase()))return toast("علت گزارش معتبر نیست.");try{const response=await fetch("/api/reports",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({targetType:"post",targetId:p.id,reason:reportReason.trim().toLowerCase()})});const data=await response.json();if(!response.ok)throw new Error(data.error||"ثبت گزارش انجام نشد.");toast(data.message||"گزارش ثبت شد.")}catch(err){toast(err.message)}};h.append(av,who,more);const body=node("p","post-content");appendLinkedText(body,p.content);const actions=node("div","post-actions");if(!p.content)body.hidden=true;let media=null;if(p.remote&&p.mediaType){const isVideo=p.mediaType.startsWith("video/"),image=node(isVideo?"video":"img","post-media");if(isVideo){image.controls=true;image.playsInline=true;image.preload="metadata";}else{image.alt="تصویر پست";image.loading="lazy";}image.src="/api/posts/"+encodeURIComponent(p.id)+"/media";image.onerror=()=>image.remove();media=image;if(!isVideo&&(p.mediaCount||0)>1){const gallery=node("div","post-gallery"),counter=node("span","post-gallery-counter","۱ / "+fa(p.mediaCount)),prev=node("button","post-gallery-arrow post-gallery-prev","‹"),next=node("button","post-gallery-arrow post-gallery-next","›");let position=0;prev.type=next.type="button";const show=()=>{image.src="/api/posts/"+encodeURIComponent(p.id)+"/media/"+position;counter.textContent=fa(position+1)+" / "+fa(p.mediaCount);prev.disabled=position===0;next.disabled=position>=p.mediaCount-1;};prev.onclick=()=>{position=Math.max(0,position-1);show()};next.onclick=()=>{position=Math.min(p.mediaCount-1,position+1);show()};gallery.append(image,prev,next,counter);media=gallery;}}
const like=node("button",p.liked?"action-button icon-action liked":"action-button icon-action");like.type="button";like.title="پسندیدن";like.setAttribute("aria-label","پسندیدن");like.append(icon("heart"));const likeStat=node("div","action-stat");const likeCount=node("small","action-count",fa(p.likes||0));const likeLabel=node("small","action-label","پسند");likeStat.append(likeCount,likeLabel);const likeGroup=node("div","action-group");likeGroup.append(like,likeStat);like.onclick=async()=>{if(p.remote){if(!state.user){toast("برای پسندیدن وارد حساب شو.");return}try{const response=await fetch("/api/posts/"+encodeURIComponent(p.id)+"/likes",{method:p.liked?"DELETE":"POST",credentials:"same-origin"});const data=await response.json();if(!response.ok)throw new Error(data.error||"عملیات انجام نشد.");p.liked=data.liked;p.likes=data.likes;like.classList.toggle("liked",p.liked);likeCount.textContent=fa(p.likes)}catch(err){toast(err.message)}return}p.liked=!p.liked;p.likes=Math.max(0,(p.likes||0)+(p.liked?1:-1));save();render()};
const toggle=node("button","action-button icon-action");toggle.type="button";toggle.title="دیدگاه‌ها";toggle.setAttribute("aria-label","دیدگاه‌ها");toggle.append(icon("message"));const commentStat=node("div","action-stat");const commentCount=node("small","action-count",fa(p.remote?p.commentsCount:(p.comments||[]).length));const commentLabel=node("small","action-label","دیدگاه");commentStat.append(commentCount,commentLabel);const commentGroup=node("div","action-group");commentGroup.append(toggle,commentStat);
const bookmark=node("button",p.saved?"action-button icon-action bookmark-action saved":"action-button icon-action bookmark-action");bookmark.type="button";bookmark.title=p.saved?"ذخیره شده":"ذخیره";bookmark.setAttribute("aria-label","ذخیره");bookmark.append(icon("bookmark"));bookmark.onclick=async()=>{if(p.remote){if(!state.user)return toast("برای ذخیره پست وارد حساب شو.");try{if(p.saved){const response=await fetch("/api/posts/"+encodeURIComponent(p.id)+"/save",{method:"DELETE",credentials:"same-origin"});const data=await response.json();if(!response.ok)throw new Error(data.error||"ذخیره‌سازی انجام نشد.");p.saved=false;state.remoteSavedPosts=state.remoteSavedPosts.filter(x=>String(x.id)!==String(p.id));bookmark.classList.remove("saved");bookmark.title="ذخیره";if(state.filter==="saved")render();toast("از ذخیره‌شده‌ها برداشته شد.");return}const collectionName=prompt("نام مجموعه برای ذخیره این پست را بنویس:","عمومی");if(collectionName===null)return;if(!collectionName.trim())return toast("نام مجموعه را وارد کن.");const response=await fetch("/api/posts/"+encodeURIComponent(p.id)+"/save",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({collectionName:collectionName.trim()})});const data=await response.json();if(!response.ok)throw new Error(data.error||"ذخیره‌سازی انجام نشد.");p.saved=true;bookmark.classList.add("saved");bookmark.title="ذخیره شد";toast("پست در مجموعه «"+data.collectionName+"» ذخیره شد.")}catch(err){toast(err.message)}return}p.saved=!p.saved;save();render();toast(p.saved?"پست ذخیره شد.":"از ذخیره‌شده‌ها برداشته شد.")};const share=node("button","action-button icon-action");share.type="button";share.title="اشتراک‌گذاری";share.setAttribute("aria-label","اشتراک‌گذاری");share.append(icon("share"));share.onclick=async()=>{const url=location.origin+location.pathname+"#post-"+encodeURIComponent(p.id);try{if(navigator.share){await navigator.share({title:"پست در یسناگرام",text:p.content||"یک پست در یسناگرام",url});}else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);toast("پیوند پست کپی شد.");}else{toast("اشتراک‌گذاری در این مرورگر پشتیبانی نمی‌شود.");}}catch(e){if(e.name!=="AbortError")toast("اشتراک‌گذاری انجام نشد.");}};actions.append(likeGroup,commentGroup,share,bookmark);
if(p.remote&&state.user&&String(p.userId)===String(state.user.id)){
 const viewStat=node("div","action-stat post-view-stat"),viewCount=node("small","action-count","…"),viewLabel=node("small","action-label","بازدید");
 viewStat.append(viewCount,viewLabel);actions.append(viewStat);
 fetch("/api/posts/"+encodeURIComponent(p.id)+"/views",{method:"POST",credentials:"same-origin"})
  .then(response=>response.json()).then(data=>{if(data.ok)viewCount.textContent=fa(data.views||0);else viewCount.textContent="—";})
  .catch(()=>{viewCount.textContent="—";});
}
const comments=node("div","comments-area");comments.hidden=true;
if(!p.remote){
 (p.comments||[]).forEach(c=>{const line=node("p","comment-item");line.append(node("strong","",c.author+" "));appendLinkedText(line,c.text);comments.append(line)});
 const form=node("form","comment-form"),input=node("input"),send=node("button","small-button","ارسال");input.placeholder="دیدگاهت را بنویس...";input.maxLength=300;input.setAttribute("aria-label","متن دیدگاه");send.type="submit";form.append(input,send);
 form.onsubmit=e=>{e.preventDefault();const v=input.value.trim();if(!v)return;if(bad(v))return toast("این متن با قوانین محتوایی یسناگرام سازگار نیست.");p.comments=p.comments||[];p.comments.push({author:state.profile.name,text:v});save();render();toast("دیدگاهت ثبت شد.");};
 comments.append(form);toggle.onclick=()=>{comments.hidden=!comments.hidden;input.focus();};
}else{
 toggle.onclick=()=>{openPostComments(p,commentCount);};
}
if(p.remote&&state.user&&String(p.userId)!==String(state.user.id)){
 const recordView=()=>fetch("/api/posts/"+encodeURIComponent(p.id)+"/views",{method:"POST",credentials:"same-origin"}).catch(()=>{});
 if("IntersectionObserver" in window){
  const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){recordView();observer.disconnect();}},{threshold:0.15});
  observer.observe(a);
 }else recordView();
 }
 a.append(h);if(media)a.append(media);if(!body.hidden)a.append(body);a.append(actions,comments);return a}
function sponsoredCard(ad){const a=node("article","post-card sponsored-post"),head=node("div","post-head"),avatar=node("span","post-avatar","ی"),who=node("div","post-author"),name=node("strong","","تبلیغ یسناگرام"),label=node("small","post-author-handle","محتوای حمایت‌شده");who.append(name,label);head.append(avatar,who);const title=node("h3","sponsored-title",ad.title||"");const body=node("p","post-content",ad.body||"");const badge=node("span","sponsored-label","تبلیغ");a.append(head,badge,title,body);if(typeof ad.destination_url==="string"&&/^https:\/\//i.test(ad.destination_url)){const link=node("a","sponsored-link","مشاهده");link.href=ad.destination_url;link.target="_blank";link.rel="noopener noreferrer sponsored";link.referrerPolicy="no-referrer";a.append(link);}return a}
function render(){const feed=$("#feed");if(!feed)return;feed.replaceChildren();let list=state.filter==="saved"?[...state.remoteSavedPosts,...state.posts.filter(p=>p.saved)]:state.filter==="all"&&state.sort==="recommended"?[...state.remoteRecommendedPosts]:[...state.remotePosts,...state.posts];if(state.filter==="saved"&&state.savedCollection!=="همه")list=list.filter(p=>p.collectionName===state.savedCollection);if(state.filter==="mine")list=list.filter(p=>p.author===state.profile.name);const q=($("#searchInput")?.value||"").trim().toLowerCase();if(q)list=list.filter(p=>(p.content+" "+p.author).toLowerCase().includes(q));if(!(state.filter==="all"&&state.sort==="recommended"))list.sort((a,b)=>state.sort==="popular"?(b.likes||0)-(a.likes||0):b.createdAt-a.createdAt);if(state.filter==="saved"){const groups=new Map();list.forEach(p=>{const key=p.collectionName||"عمومی";if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p)});groups.forEach((items,name)=>{const section=node("section","saved-collection-group"),heading=node("h3","saved-collection-title",name+" · "+fa(items.length)+" پست");section.append(heading);items.forEach(p=>section.append(card(p)));feed.append(section)})}else list.forEach((p,index)=>{feed.append(card(p));if(state.filter==="all"&&(index+1)%5===0&&state.ads.length){const ad=state.ads[Math.floor(index/5)%state.ads.length];feed.append(sponsoredCard(ad));}});if($("#emptyState")){const empty=$("#emptyState");empty.hidden=list.length>0;if(state.filter==="all"&&state.sort==="recommended"&&!list.length){empty.querySelector("h3").textContent=state.recommendationLoading?"در حال آماده‌سازی پیشنهادها...":"فعلاً پیشنهادی نداریم";empty.querySelector("p").textContent=state.recommendationLoading?"داریم پست‌های مناسب را پیدا می‌کنیم.":state.recommendationError||"با دنبال‌کردن حساب‌ها و تعامل با پست‌ها، پیشنهادهای مرتبط‌تری می‌بینی.";const action=empty.querySelector("button");if(action)action.hidden=true;}else{empty.querySelector("h3").textContent="هنوز چیزی اینجا نیست";empty.querySelector("p").textContent="اولین پست رو تو منتشر کن و شروع‌کننده باش.";const action=empty.querySelector("button");if(action)action.hidden=false;}}if($("#feedTitle"))$("#feedTitle").textContent=state.filter==="saved"?"ذخیره‌شده‌ها · "+state.savedCollection:state.filter==="mine"?"پست‌های من":state.sort==="recommended"?"پیشنهادی برای تو":"برای تو";if(state.filter==="all"&&state.sort!=="recommended"&&state.serverReady){const more=node("button","outline-button feed-load-more",state.feedLoading?"در حال دریافت پست‌ها...":state.feedError?"تلاش دوباره":"نمایش پست‌های بیشتر");more.type="button";more.disabled=state.feedLoading||(!state.feedHasMore&&!state.feedError);more.hidden=!state.feedHasMore&&!state.feedLoading&&!state.feedError;more.onclick=()=>loadMoreServerPosts();feed.append(more);if(state.feedHasMore&&!state.feedLoading&&"IntersectionObserver"in window){const sentinel=node("div","feed-sentinel");sentinel.setAttribute("aria-hidden","true");feed.append(sentinel);const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();loadMoreServerPosts()}},{rootMargin:"500px"});observer.observe(sentinel)}}stats()}
function stories(){const row=$("#storiesRow");if(!row)return;row.querySelectorAll(".user-story:not(#storyArchiveTrigger)").forEach(n=>n.remove());[...state.stories,...state.remoteStories].forEach(s=>{const b=node("button","story user-story"),c=node("span","story-circle story-purple",(s.author||"ی")[0]),t=node("span","",s.author||"کاربر");b.type="button";if(s.mediaType&&s.remote){const img=node("img","story-thumb");img.src="/api/stories/"+encodeURIComponent(s.id)+"/media";img.alt="";c.replaceChildren(img)}b.append(c,t);b.onclick=()=>{const dialog=$("#storyViewer");if($("#storyViewerName"))$("#storyViewerName").textContent=s.author||"کاربر";
let closeInfo=$("#storyCloseFriendsInfo");if(!closeInfo){closeInfo=node("div","story-close-friends-info");closeInfo.id="storyCloseFriendsInfo";const copy=node("div","story-close-friends-info-copy"),heading=node("strong","","✳ دوستان نزدیک فقط"),detail=node("small","","این استوری فقط برای فهرست دوستان نزدیک منتشر شده است.");copy.append(heading,detail);const actions=node("div","story-close-friends-actions"),add=node("button","story-close-friends-add-button","افزودن به فهرست من"),manage=node("button","story-close-friends-manage-button","مدیریت فهرست");add.type="button";add.onclick=async()=>{if(!s.username)return toast("نام کاربری صاحب استوری در دسترس نیست.");add.disabled=true;try{const response=await fetch("/api/close-friends",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({username:s.username})}),data=await response.json();if(!response.ok)throw new Error(data.error||"افزودن انجام نشد.");add.textContent="✓ اضافه شد";toast("صاحب استوری به فهرست دوستان نزدیکت اضافه شد.");}catch(e){toast(e.message)}finally{add.disabled=false}};manage.type="button";manage.onclick=()=>openCloseFriendsManager();actions.append(add,manage);closeInfo.append(copy,actions);$("#storyViewer")?.append(closeInfo)}
closeInfo.hidden=!(s.remote&&s.audience==="close_friends");if($("#storyViewerText"))$("#storyViewerText").textContent=s.text||"";let image=$("#storyViewerMedia");if(!image){image=node("img","story-viewer-media");image.id="storyViewerMedia";$("#storyViewer")?.append(image)}let video=$("#storyViewerVideo");if(s.mediaType&&s.remote&&s.mediaType.startsWith("video/")){image.hidden=true;image.removeAttribute("src");if(!video){video=node("video","story-viewer-media");video.id="storyViewerVideo";video.controls=true;video.playsInline=true;$("#storyViewer")?.append(video)}video.src="/api/stories/"+encodeURIComponent(s.id)+"/media";video.hidden=false}else{if(video){video.pause();video.hidden=true;video.removeAttribute("src")}if(s.mediaType&&s.remote){image.src="/api/stories/"+encodeURIComponent(s.id)+"/media";image.hidden=false}else{image.removeAttribute("src");image.hidden=true}}let soundtrack=$("#storyViewerAudio");if(s.musicType&&s.remote){if(!soundtrack){soundtrack=node("audio","story-viewer-audio");soundtrack.id="storyViewerAudio";soundtrack.controls=true;$("#storyViewer")?.append(soundtrack)}soundtrack.src="/api/stories/"+encodeURIComponent(s.id)+"/audio";soundtrack.hidden=false}else if(soundtrack){soundtrack.pause();soundtrack.hidden=true;soundtrack.removeAttribute("src")}if(s.remote&&state.user)fetch("/api/stories/"+encodeURIComponent(s.id)+"/view",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:"{}"}).catch(()=>{});let reaction=$("#storyReaction");if(!reaction){reaction=node("button","outline-button","♡ واکنش");reaction.id="storyReaction";reaction.type="button";$("#storyViewer")?.append(reaction)}reaction.onclick=async()=>{if(!state.user)return toast("برای واکنش وارد حساب شو.");try{const response=await fetch("/api/stories/"+encodeURIComponent(s.id)+"/reaction",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({reaction:"love"})});const data=await response.json();if(!response.ok)throw new Error(data.error||"ثبت واکنش انجام نشد.");reaction.textContent="♥ واکنش ثبت شد";}catch(e){toast(e.message||"ثبت واکنش انجام نشد.")}};reaction.hidden=!s.remote;
let stickerPanel=$("#storyStickerPanel");if(!stickerPanel){stickerPanel=node("div","story-sticker-panel");stickerPanel.id="storyStickerPanel";$("#storyViewer")?.append(stickerPanel)}stickerPanel.replaceChildren();stickerPanel.hidden=!(s.remote&&state.user);if(s.remote&&state.user)fetch("/api/stories/"+encodeURIComponent(s.id)+"/stickers",{credentials:"same-origin"}).then(r=>r.json()).then(data=>{stickerPanel.replaceChildren();(data.stickers||[]).forEach(st=>{const box=node("section","story-sticker-card");box.append(node("strong","",st.prompt));if(st.kind==="question"){const input=node("input","");input.placeholder="پاسخت را بنویس";const send=node("button","outline-button","ارسال پاسخ");send.type="button";send.onclick=async()=>{try{const r=await fetch("/api/stories/stickers/"+st.id+"/respond",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({answer:input.value})}),d=await r.json();if(!r.ok)throw Error(d.error||"ارسال پاسخ انجام نشد.");send.textContent="✓ پاسخ ثبت شد";}catch(e){toast(e.message)}};box.append(input,send);}else{(st.options||[]).forEach((opt,index)=>{const b=node("button","story-sticker-option",opt);b.type="button";b.disabled=st.my_vote!==null&&st.my_vote!==undefined;b.onclick=async()=>{try{const r=await fetch("/api/stories/stickers/"+st.id+"/respond",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({optionIndex:index})}),d=await r.json();if(!r.ok)throw Error(d.error||"ثبت رأی انجام نشد.");box.querySelectorAll("button").forEach(x=>x.disabled=true);box.append(node("small","muted",st.kind==="quiz"?(d.is_correct?"پاسخ درست بود":"پاسخ ثبت شد"):"رأی ثبت شد · "+d.results.reduce((n,x)=>n+x.votes,0)+" پاسخ"));}catch(e){toast(e.message)}};box.append(b);});}stickerPanel.append(box);});}).catch(()=>{});
let viewersBtn=$("#storyViewers");
if(!viewersBtn){viewersBtn=node("button","outline-button story-viewers-button","بینندگان استوری");viewersBtn.id="storyViewers";viewersBtn.type="button";$("#storyViewer")?.append(viewersBtn)}
let viewersList=$("#storyViewersList");
if(!viewersList){viewersList=node("div","story-viewers-list");viewersList.id="storyViewersList";$("#storyViewer")?.append(viewersList)}
viewersBtn.hidden=!(s.remote&&state.user&&String(s.userId)===String(state.user.id));
viewersList.replaceChildren();
viewersBtn.onclick=async()=>{viewersBtn.disabled=true;viewersList.replaceChildren(node("p","muted","در حال دریافت فهرست بینندگان..."));try{const response=await fetch("/api/stories/"+encodeURIComponent(s.id)+"/viewers",{credentials:"same-origin",cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error||"دریافت بینندگان انجام نشد.");viewersList.replaceChildren();if(!data.viewers?.length){viewersList.append(node("p","muted","هنوز کسی این استوری را ندیده است."));return}data.viewers.forEach(v=>{const item=node("div","story-viewer-person"),name=node("strong","",v.display_name||v.username||"کاربر یسناگرام"),meta=node("small","", "@"+v.username+" · "+new Date(v.viewed_at).toLocaleString("fa-IR",{dateStyle:"short",timeStyle:"short"}));item.append(name,meta);if(v.reaction){const reactionLabel=node("span","story-viewer-reaction",v.reaction==="love"?"♥":v.reaction==="wow"?"😮":"♡");item.append(reactionLabel)}viewersList.append(item)})}catch(e){viewersList.replaceChildren(node("p","muted",e.message))}finally{viewersBtn.disabled=false}};
let remove=$("#storyDelete");if(!remove){remove=node("button","outline-button","حذف استوری");remove.id="storyDelete";remove.type="button";$("#storyViewer")?.append(remove)}remove.hidden=!(s.remote&&state.user&&String(s.userId)===String(state.user.id));remove.onclick=async()=>{if(!confirm("این استوری حذف شود؟"))return;remove.disabled=true;try{const response=await fetch("/api/stories/"+encodeURIComponent(s.id),{method:"DELETE",credentials:"same-origin"});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"حذف استوری انجام نشد.");if(dialog?.open)dialog.close();await refreshServerStories();toast("استوری حذف شد.");}catch(e){toast(e.message)}finally{remove.disabled=false}};if(dialog&&!dialog.open)dialog.showModal()};row.append(b)})}

async function refreshServerStories(){try{const response=await fetch("/api/stories",{credentials:"same-origin",cache:"no-store"});if(!response.ok)return;const data=await response.json();state.remoteStories=(data.stories||[]).map(s=>({id:s.id,userId:s.user_id,username:s.username||"",author:s.display_name||s.username||"کاربر",text:s.text,mediaType:s.media_type||"",musicType:s.music_type||"",audience:s.audience||"public",createdAt:Date.parse(s.created_at)||Date.now(),expiresAt:Date.parse(s.expires_at)||Date.now(),remote:true}));stories()}catch(e){/* استوری‌های محلی همچنان قابل نمایش‌اند */}}
function authMessage(message,isError=false){const el=$("#authStatus");if(el){el.textContent=message||"";el.classList.toggle("error",!!isError)}}
function authView(mode="login"){
  const signedIn=!!state.user,adding=!!state.addingAccount;
  $("#authTitle").textContent=signedIn&&!adding?"حساب‌های کاربری":mode==="register"?"حساب خودت را در یسناگرام بساز":"به یسناگرام خوش آمدی";
  $("#authDescription").textContent=signedIn&&!adding?"بین حساب‌ها جابه‌جا شو یا حساب دیگری اضافه کن.":mode==="register"?"اطلاعاتت را وارد کن و به جامعه یسناگرام بپیوند.":"با ایمیل، شماره موبایل یا نام کاربری وارد حساب خودت شو.";
  $("#authTabs").hidden=signedIn&&!adding;
  $("#loginForm").hidden=(signedIn&&!adding)||mode!=="login";
  $("#registerForm").hidden=(signedIn&&!adding)||mode!=="register";
  $("#authAccount").hidden=!signedIn||adding;
  $("#authAccountName").textContent=signedIn?"حساب فعال: @"+state.user.username:"";
  document.querySelectorAll("[data-auth-mode]").forEach(b=>b.classList.toggle("active",b.dataset.authMode===mode));
  authMessage(state.authAvailable===false?"سرویس حساب هنوز آماده نیست؛ پایگاه داده سرور پیکربندی نشده است.":state.authAvailable===null?"در حال بررسی وضعیت سرور...":"");
  if(signedIn&&!adding)refreshAccountSwitcher();else setupGoogleSignIn();
}
// Keep the members-only gate persistent: an unauthenticated visitor cannot dismiss it.
const authGateDialog=$("#authDialog");
authGateDialog?.addEventListener("cancel",event=>{
  if(!state.user){event.preventDefault();authView("register");}
});
authGateDialog?.addEventListener("close",()=>{
  if(!state.user && document.body.classList.contains("auth-gate")){
    authView("register");
    window.setTimeout(()=>{if(!state.user && !authGateDialog.open)authGateDialog.showModal();},0);
  }
});
async function refreshAccountSwitcher(){
 const host=$("#authAccounts");if(!host)return;host.replaceChildren();
 try{
  const response=await fetch("/api/auth/accounts",{credentials:"same-origin",cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"فهرست حساب‌ها دریافت نشد.");
  (data.accounts||[]).forEach(account=>{
   const button=node("button","auth-account-item"),avatar=node("span","auth-account-avatar",(account.display_name||account.username||"ی").slice(0,1)),details=node("span","auth-account-details");
   details.append(node("strong","",account.display_name||account.username),node("small","","@"+account.username));
   button.append(avatar,details,node("span","auth-account-state",account.is_current?"حساب فعال":"ورود"));
   button.type="button";button.disabled=!!account.is_current;
   button.addEventListener("click",async()=>{
    button.disabled=true;
    try{await authRequest("/api/auth/switch",{slot:account.slot});state.addingAccount=false;await checkSession();await refreshServerPosts();await refreshAccountSwitcher();toast("حساب @"+account.username+" فعال شد.");}
    catch(e){authMessage(e.message,true);button.disabled=false;}
   });
   host.append(button);
  });
  if((data.accounts||[]).length>=5)$("#addAccountButton").disabled=true;else $("#addAccountButton").disabled=false;
 }catch(e){host.append(node("p","muted",e.message));}
}
async function authRequest(path,payload){
  let response;
  try{response=await fetch(path,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(payload)})}
  catch(e){throw new Error("ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کن.")}
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"درخواست انجام نشد.");
  return data;
}
let googleAuthConfigLoaded=false,googleAuthLoading=false;
async function setupGoogleSignIn(){
 const host=$("#googleSignIn"),divider=$("#authDivider");if(!host||state.user||state.addingAccount||googleAuthConfigLoaded)return;
 googleAuthConfigLoaded=true;
 try{
  const response=await fetch("/api/auth/config",{credentials:"same-origin",cache:"no-store"}),config=await response.json();
  if(!config.googleClientId){host.hidden=true;if(divider)divider.hidden=true;return;}
  if(!window.google?.accounts?.id&&!googleAuthLoading){googleAuthLoading=true;await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://accounts.google.com/gsi/client";script.async=true;script.defer=true;script.onload=resolve;script.onerror=reject;document.head.append(script)});}
  if(!window.google?.accounts?.id)throw new Error("سرویس ورود گوگل بارگذاری نشد.");
  window.google.accounts.id.initialize({client_id:config.googleClientId,callback:async response=>{
   try{authMessage("در حال تأیید حساب گوگل...");const data=await authRequest("/api/auth/google",{credential:response.credential});state.addingAccount=false;setUser(data.user);$("#authDialog").close();toast("با حساب گوگل وارد شدی.");}
   catch(error){authMessage(error.message,true);}
  }});
  host.replaceChildren();window.google.accounts.id.renderButton(host,{type:"standard",theme:"outline",size:"large",shape:"pill",text:"continue_with",locale:"fa",width:280});host.hidden=false;if(divider)divider.hidden=false;
 }catch(error){host.hidden=true;if(divider)divider.hidden=true;authMessage("ورود گوگل فعلاً در دسترس نیست؛ می‌توانی با ایمیل وارد شوی.",true);}
}
function setUser(user){
  state.user=user||null;
  document.body.classList.toggle("auth-ready",!!user);
  document.body.classList.toggle("auth-gate",!user);
  document.body.classList.remove("auth-pending");
  if(user){state.profile={name:user.displayName||user.username,bio:user.bio||""}}else{state.profile={name:"کاربر مهمان",bio:"عضو تازه یسناگرام"}}
  profile();render();authView();if(state.user){installHighlightsPanel();refreshMyHighlights()}else{$("#storyHighlightsPanel")?.remove()}
  $("#authOpen").textContent=user?"حساب من":"ورود / ثبت‌نام";$("#adminOpen").hidden=!(user&&user.isAdmin);$("#adminReelsOpen").hidden=!(user&&user.isAdmin);
}
async function checkSession(){
  try{
    const response=await fetch("/api/auth/me",{credentials:"same-origin",cache:"no-store"});
    const data=await response.json();
    state.authAvailable=response.status!==503;
    if(data.authenticated&&data.user){setUser(data.user);if($("#authDialog")?.open)$("#authDialog").close()}
    else{setUser(null);authView("register");if(!$("#authDialog")?.open)$("#authDialog")?.showModal()}
  }catch(e){state.authAvailable=false;setUser(null);authView("register");authMessage("ارتباط با سرویس حساب برقرار نشد. پس از بررسی اتصال دوباره تلاش کن.",true);if(!$("#authDialog")?.open)$("#authDialog")?.showModal()}
}

function mapServerPost(p){return {id:p.id,userId:p.user_id,username:p.username,isVerified:!!p.is_verified,author:p.display_name||p.username,content:p.body,createdAt:Date.parse(p.created_at)||Date.now(),likes:p.likes_count||0,liked:!!p.liked,comments:[],commentsCount:p.comments_count||0,mediaType:p.media_type||null,mediaCount:Number(p.media_count||0),remote:true}}
async function loadRecommendations(){if(state.recommendationLoading)return;state.recommendationLoading=true;state.recommendationError="";render();try{const response=await fetch("/api/recommendations",{credentials:"same-origin",cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error||"پیشنهادها دریافت نشدند.");state.remoteRecommendedPosts=(data.posts||[]).map(mapServerPost);state.recommendationError="";}catch(err){state.recommendationError=err.message||"دریافت پیشنهادها ناموفق بود.";toast(state.recommendationError)}finally{state.recommendationLoading=false;render()}}
async function refreshServerPosts(){
 try{
  state.feedCursor=null;state.feedHasMore=false;state.feedError="";
  const response=await fetch("/api/posts",{credentials:"same-origin",cache:"no-store"});
  if(!response.ok){state.serverReady=false;return}
  const data=await response.json();state.serverReady=true;
  state.remotePosts=(data.posts||[]).map(mapServerPost);
  try{const adsResponse=await fetch("/api/ads/active",{credentials:"same-origin",cache:"no-store"});if(adsResponse.ok){const adsData=await adsResponse.json();state.ads=Array.isArray(adsData.ads)?adsData.ads:[];}}catch(e){state.ads=[];}
  state.feedHasMore=!!data.hasMore;state.feedCursor=data.nextCursor||null;render();
 }catch(e){state.serverReady=false}
}
async function loadMoreServerPosts(){
 if(state.feedLoading||!state.feedHasMore||!state.feedCursor)return;
 state.feedLoading=true;state.feedError="";render();
 try{
  const params=new URLSearchParams({cursorAt:state.feedCursor.created_at,cursorId:state.feedCursor.id});
  const response=await fetch("/api/posts?"+params.toString(),{credentials:"same-origin",cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"دریافت پست‌های بیشتر انجام نشد.");
  const known=new Set(state.remotePosts.map(p=>p.id));
  for(const item of data.posts||[]){if(!known.has(item.id)){state.remotePosts.push(mapServerPost(item));known.add(item.id)}}
  state.feedHasMore=!!data.hasMore;state.feedCursor=data.nextCursor||null;
 }catch(e){state.feedError="retry";toast(e.message||"دریافت پست‌های بیشتر انجام نشد.")}
 finally{state.feedLoading=false;render()}
}

async function loadAdminReports(){
  const status=$("#adminStatus"),list=$("#adminReports");
  status.textContent="در حال دریافت گزارش‌ها...";list.replaceChildren();
  try{
    const response=await fetch("/api/admin/reports",{credentials:"same-origin",cache:"no-store"});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"دریافت گزارش‌ها ممکن نشد.");
    status.textContent=(data.reports||[]).length+" گزارش برای رسیدگی";
    if(!data.reports?.length){list.append(node("p","admin-empty","گزارش در انتظار رسیدگی وجود ندارد."));return}
    data.reports.forEach(report=>{
      const card=node("article","admin-report"),title=node("strong","",report.target_type+" · "+report.reason),detail=node("p","",report.details||("شناسه محتوا: "+report.target_id)),meta=node("p","","گزارش‌دهنده: "+report.reporter_username+" · "+new Date(report.created_at).toLocaleString("fa-IR")),actions=node("div","admin-report-actions");
      [["reviewing","در حال بررسی",""],["actioned","پنهان‌سازی محتوا","danger"],["dismissed","رد گزارش",""]].forEach(([value,label,cls])=>{const b=node("button",cls,label);b.type="button";b.onclick=()=>reviewReport(report.id,value);actions.append(b)});
      card.append(title,detail,meta,actions);list.append(card);
    });
  }catch(err){status.textContent=err.message;status.classList.add("error")}
}
async function reviewReport(reportId,status){
  try{const response=await fetch("/api/admin/reports",{method:"PUT",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({reportId,status})});const data=await response.json();if(!response.ok)throw new Error(data.error||"رسیدگی انجام نشد.");await loadAdminReports();toast("وضعیت گزارش به‌روزرسانی شد.")}catch(err){$("#adminStatus").textContent=err.message}
}


async function loadAdminReels(){
  const status=$("#adminReelsStatus"),list=$("#adminReelsList");
  if(!status||!list)return;
  status.textContent="در حال دریافت ریلزهای در انتظار بررسی...";
  list.replaceChildren();
  try{
    const response=await fetch("/api/admin/reels",{credentials:"same-origin",cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"دریافت ریلزها ممکن نشد.");
    const reels=data.reels||[];
    status.textContent=fa(reels.length)+" ریلز در انتظار بررسی";
    if(!reels.length){list.append(node("p","admin-empty","در حال حاضر ریلزی برای بررسی وجود ندارد."));return}
    reels.forEach(reel=>{
      const card=node("article","admin-report admin-reel-card");
      const title=node("strong","","ریلز از @"+reel.username);
      const caption=node("p","",reel.caption||"بدون توضیح");
      const meta=node("p","",fa(Math.ceil((reel.byte_size||0)/1024))+" کیلوبایت · "+new Date(reel.created_at).toLocaleString("fa-IR"));
      const video=node("video","admin-reel-video");
      video.controls=true;video.preload="metadata";video.playsInline=true;
      video.src="/api/admin/reels/"+encodeURIComponent(reel.id)+"/video";
      video.setAttribute("aria-label","پیش‌نمایش ریلز ارسالی");
      const actions=node("div","admin-report-actions");
      [["published","تأیید و انتشار",""],["rejected","رد ریلز","danger"]].forEach(([value,label,cls])=>{
        const button=node("button",cls,label);button.type="button";
        button.onclick=()=>reviewAdminReel(reel.id,value,button);
        actions.append(button);
      });
      card.append(title,caption,meta,video,actions);list.append(card);
    });
  }catch(err){status.textContent=err.message;status.classList.add("error")}
}
async function reviewAdminReel(id,status,button){
  button.disabled=true;
  try{
    const response=await fetch("/api/admin/reels/"+encodeURIComponent(id),{
      method:"PUT",credentials:"same-origin",
      headers:{"content-type":"application/json"},
      body:JSON.stringify({status})
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"ثبت تصمیم انجام نشد.");
    toast(status==="published"?"ریلز تأیید و منتشر شد.":"ریلز رد شد.");
    await loadAdminReels();
  }catch(err){toast(err.message);button.disabled=false}
}

function bind(){
$("#authDialog")?.addEventListener("cancel",event=>{if(!state.user)event.preventDefault()});
$("#authOpen")?.addEventListener("click",()=>{authView();$("#authDialog").showModal();if(state.authAvailable===null)checkSession()});
$("#headerAvatar")?.addEventListener("click",()=>{authView();$("#authDialog").showModal();if(state.authAvailable===null)checkSession()});

$("#adminOpen")?.addEventListener("click",()=>{$("#adminDialog").showModal();loadAdminReports()});$("#refreshReports")?.addEventListener("click",loadAdminReports);$("#adminReelsOpen")?.addEventListener("click",()=>{$("#adminReelsDialog").showModal();loadAdminReels()});$("#refreshAdminReels")?.addEventListener("click",loadAdminReels);
document.querySelectorAll("[data-auth-mode]").forEach(b=>b.addEventListener("click",()=>authView(b.dataset.authMode)));
$("#forgotPasswordButton")?.addEventListener("click",async()=>{const email=prompt("ایمیل ثبت‌شده در حساب را وارد کن:");if(email===null)return;try{const data=await authRequest("/api/auth/password-reset",{email:email.trim()});authMessage(data.message||"اگر ایمیل ثبت شده باشد، راهنمای بازیابی ارسال می‌شود.");}catch(err){authMessage(err.message,true)}});
const resetToken=new URLSearchParams(location.search).get("reset");
if(resetToken){const password=prompt("رمز عبور تازه را وارد کن (حداقل ۱۰ نویسه):");if(password){authRequest("/api/auth/password-reset/confirm",{token:resetToken,password}).then(d=>{history.replaceState(null,"",location.pathname);authMessage(d.message||"رمز تغییر کرد.");$("#authDialog")?.showModal();}).catch(err=>{authMessage(err.message,true);$("#authDialog")?.showModal();});}}
const verifyToken=new URLSearchParams(location.search).get("verify");
if(verifyToken){authRequest("/api/auth/verify-email/confirm",{token:verifyToken}).then(d=>{history.replaceState(null,"",location.pathname);toast(d.message||"ایمیل تأیید شد.");}).catch(err=>toast(err.message));}
$("#loginForm")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,button=e.submitter||form.querySelector("button[type=submit]");if(!button||button.disabled)return;const identity=$("#loginIdentity").value.trim(),password=$("#loginPassword").value;if(!identity||!password){authMessage("ایمیل، شماره موبایل یا نام کاربری و رمز عبور را وارد کن.",true);return;}button.disabled=true;button.setAttribute("aria-busy","true");const originalLabel=button.textContent;button.textContent="در حال ورود...";authMessage("در حال بررسی اطلاعات...");try{const data=await authRequest("/api/auth/login",{login:identity,password,otp:state.loginTwoFactorRequired?$("#loginOtp").value.trim():""});if(data.twoFactorRequired){state.loginTwoFactorRequired=true;$("#loginOtpWrap").hidden=false;$("#loginOtp").focus();authMessage("کد برنامه احراز هویت یا یکی از کدهای بازیابی را وارد کن.");return;}if(!data.user)throw new Error("پاسخ ورود از سرور کامل نیست؛ دوباره تلاش کن.");state.loginTwoFactorRequired=false;$("#loginOtpWrap").hidden=true;$("#loginOtp").value="";state.addingAccount=false;await checkSession();if(!state.user)throw new Error("ورود تأیید نشد. اتصال یا کوکی مرورگر را بررسی کن و دوباره تلاش کن.");$("#loginPassword").value="";if($("#authDialog")?.open)$("#authDialog").close();await refreshServerPosts();await refreshServerStories();toast("با موفقیت وارد یسناگرام شدی.");}catch(err){authMessage(err.message||"ورود انجام نشد. دوباره تلاش کن.",true);}finally{button.disabled=false;button.removeAttribute("aria-busy");button.textContent=originalLabel;}});
$("#registerForm")?.addEventListener("submit",async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;authMessage("در حال ساخت حساب...");try{const data=await authRequest("/api/auth/register",{username:$("#registerUsername").value.trim(),email:$("#registerEmail").value.trim(),phone:$("#registerPhone").value.trim(),password:$("#registerPassword").value});state.addingAccount=false;setUser(data.user);$("#registerPassword").value="";$("#authDialog").close();toast("حسابت ساخته شد.")}catch(err){authMessage(err.message,true)}finally{button.disabled=false}});
$("#logoutButton")?.addEventListener("click",async()=>{try{await authRequest("/api/auth/logout",{});state.addingAccount=false;await checkSession();if(!state.user){authView("login");$("#authDialog").showModal();toast("از حساب خارج شدی.")}else{await refreshServerPosts();toast("حساب بعدی فعال شد.")}}catch(err){authMessage(err.message,true)}});
$("#addAccountButton")?.addEventListener("click",()=>{state.addingAccount=true;authView("login");$("#loginIdentity").focus()});
$("#showDeleteAccount")?.addEventListener("click",()=>{$("#deleteAccountForm").hidden=false;$("#deleteAccountUsername").value="";$("#deleteAccountPassword").value="";$("#deleteAccountUsername").focus()});
$("#cancelDeleteAccount")?.addEventListener("click",()=>{$("#deleteAccountForm").hidden=true;$("#deleteAccountPassword").value=""});
$("#deleteAccountForm")?.addEventListener("submit",async e=>{
 e.preventDefault();
 if(!state.user)return authMessage("ابتدا وارد حساب شو.",true);
 if(!confirm("حذف دائمی حساب @"+state.user.username+" و تمام اطلاعات وابسته به آن؟ این کار قابل بازگشت نیست."))return;
 const button=e.submitter||e.currentTarget.querySelector('button[type="submit"]');button.disabled=true;authMessage("در حال حذف امن حساب...");
 try{
  const response=await fetch("/api/auth/account",{method:"DELETE",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({username:$("#deleteAccountUsername").value.trim(),password:$("#deleteAccountPassword").value})});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"حذف حساب انجام نشد.");
  state.addingAccount=false;await checkSession();
  if(state.user){await refreshServerPosts();await refreshAccountSwitcher();toast("حساب حذف شد؛ حساب دیگر فعال شد.");}
  else{authView("register");if(!$("#authDialog").open)$("#authDialog").showModal();toast("حساب و اطلاعات وابسته به آن حذف شد.");}
 }catch(err){authMessage(err.message,true);}
 finally{button.disabled=false;}
});
document.querySelectorAll("[data-auth-mode]").forEach(button=>button.addEventListener("click",()=>authView(button.dataset.authMode)));
$("#postForm")?.addEventListener("submit",async e=>{e.preventDefault();const v=$("#postInput").value.trim(),files=Array.from($("#postMediaInput")?.files||[]);if(!v&&!files.length)return;if(!state.user){toast("برای انتشار پست ابتدا وارد حساب شو.");$("#authDialog").showModal();authView("login");return}if(bad(v))return toast("این محتوا با قوانین ایمنی سازگار نیست.");if(files.length>10)return toast("حداکثر ۱۰ تصویر برای هر پست مجاز است.");if(files.some(f=>!["image/jpeg","image/png","image/webp"].includes(f.type)||f.size>8*1024*1024)||files.reduce((n,f)=>n+f.size,0)>60*1024*1024)return toast("هر تصویر حداکثر ۸ مگابایت و مجموع تصاویر حداکثر ۶۰ مگابایت باشد.");const submit=e.submitter;submit.disabled=true;try{const mediaItems=await Promise.all(files.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({mediaType:file.type,mediaBase64:String(reader.result).split(",")[1]||""});reader.onerror=reject;reader.readAsDataURL(file)})));const response=await fetch("/api/posts",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({body:v,mediaItems})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"انتشار پست انجام نشد.");$("#postInput").value="";$("#postMediaInput").value="";$("#mediaFileName").textContent="تا ۱۰ تصویر · هر تصویر حداکثر ۸ مگابایت";$("#charCount").textContent="۰ / ۱۲۰۰";state.filter="all";if(data.status==="pending")toast(data.message||"پست برای بررسی نگه داشته شد.");else{await refreshServerPosts();toast("پست در یسناگرام منتشر شد.")}}catch(err){toast(err.message)}finally{submit.disabled=false}});
$("#postInput")?.addEventListener("input",e=>$("#charCount").textContent=fa(e.target.value.length)+" / ۱۲۰۰");
$("#searchInput")?.addEventListener("input",render);
document.querySelectorAll("[data-filter]").forEach(b=>b.onclick=async()=>{state.filter=b.dataset.filter;document.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("active",x===b));if(state.filter==="saved"&&state.user){try{const response=await fetch("/api/saved",{credentials:"same-origin",cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error||"ذخیره‌شده‌ها دریافت نشدند.");state.remoteSavedPosts=(data.posts||[]).map(p=>({id:p.id,userId:p.user_id,author:p.display_name||p.username,content:p.body,createdAt:Date.parse(p.created_at)||Date.now(),likes:p.likes_count||0,liked:!!p.liked,saved:true,comments:[],commentsCount:0,collectionName:p.collection_name||"عمومی",remote:true}));}catch(err){toast(err.message)}}else if(state.filter==="saved"&&!state.user){state.remoteSavedPosts=[];toast("برای دیدن ذخیره‌شده‌ها وارد حساب شو.")}render()});
document.querySelectorAll("[data-sort]").forEach(b=>b.onclick=()=>{state.sort=b.dataset.sort;document.querySelectorAll("[data-sort]").forEach(x=>x.classList.toggle("active",x===b));if(state.sort==="recommended")loadRecommendations();else render()});
document.querySelectorAll("[data-focus-composer]").forEach(b=>b.onclick=()=>{$("#composer").scrollIntoView({behavior:"smooth"});$("#postInput").focus()});
async function loadPrivacySetting(){if(!state.user)return;try{const response=await fetch("/api/profile/privacy",{credentials:"same-origin"});const data=await response.json();if(response.ok)$("#privateProfileInput").checked=!!data.isPrivate}catch(e){toast("تنظیم حریم خصوصی بارگذاری نشد.")}}
$("#editProfile")?.addEventListener("click",()=>{loadPrivacySetting();$("#profileDialog").showModal()});["#profileOpen","#navProfile","#mobileProfile"].forEach(sel=>$(sel)?.addEventListener("click",()=>{if(window.YasnaGramOpenProfile)window.YasnaGramOpenProfile();else $("#profileDialog").showModal()}));
$("#profileForm")?.addEventListener("submit",async e=>{e.preventDefault();const n=$("#nameInput").value.trim(),bio=$("#bioInput").value.trim(),website=$("#websiteInput").value.trim();if(!n)return toast("نام نمایشی را وارد کن.");if(website){try{const url=new URL(website);if(!["http:","https:"].includes(url.protocol))throw new Error("invalid");}catch{return toast("لینک باید با https:// یا http:// معتبر باشد.");}}if(state.user){const button=e.submitter;button.disabled=true;try{const response=await fetch("/api/profile",{method:"PUT",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({displayName:n,bio,website})});const data=await response.json();if(!response.ok)throw new Error(data.error||"ذخیره نمایه انجام نشد.");const privacyResponse=await fetch("/api/profile/privacy",{method:"PUT",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({isPrivate:$("#privateProfileInput").checked})});const privacyData=await privacyResponse.json();if(!privacyResponse.ok)throw new Error(privacyData.error||"ذخیره حریم خصوصی انجام نشد.");state.user=data.user;state.profile={name:data.user.displayName,bio:data.user.bio};profile();render();$("#profileDialog").close();toast("نمایه و حریم خصوصی ذخیره شد.")}catch(err){toast(err.message)}finally{button.disabled=false}return}state.profile={name:n,bio};save();profile();render();$("#profileDialog").close();toast("نمایه محلی به‌روزرسانی شد.")});
$("#addStory")?.addEventListener("click",()=>$("#storyDialog").showModal());
const storyPreview=$("#storyEditorPreview"),storyImage=$("#storyEditorImage"),storyEmpty=$("#storyEditorEmpty"),storyOverlay=$("#storyOverlayText"),storyCanvas=$("#storyDrawCanvas"),storyCaption=$("#storyOverlayCaption");
let storyMediaUrl="",storyFilterIndex=0,storyStickerIndex=0,storyDrawing=false,storyDrawCtx=null;
const storyFilters=["none","contrast(1.12) saturate(1.2)","sepia(.22) saturate(1.25)","grayscale(.25) contrast(1.08)"];
const storyStickers=["✨","💙","🌸","⭐","☀️","🦋","🎉","🤍"];
function resetStoryEditor(){if(storyMediaUrl)URL.revokeObjectURL(storyMediaUrl);storyMediaUrl="";storyImage.hidden=true;storyImage.removeAttribute("src");$("#storyEditorVideo")?.remove();storyEmpty.hidden=false;storyOverlay.textContent="";storyCaption.textContent="";storyCanvas.hidden=true;storyCanvas.width=storyCanvas.height=1;storyCanvas.getContext("2d")?.clearRect(0,0,1,1);$("#storyInput").value="";$("#storyOverlayInput").value="";$("#storyMediaInput").value="";$("#storyMusicInput").value="";$("#storyMusicStatus").hidden=true;$("#storyMusicStatus").textContent="";storyFilterIndex=0;storyStickerIndex=0;storyPreview.style.filter="none";document.querySelectorAll("[data-story-audience]").forEach(b=>b.classList.toggle("active",b.dataset.storyAudience==="public"));$("#storyAudience").value="public";}
$("#addStory")?.addEventListener("click",()=>{resetStoryEditor();$("#storyDialog").showModal();});
$("#storyQuickUpload")?.addEventListener("click",()=>$("#storyMediaInput")?.click());
$("#storyMediaInput")?.addEventListener("change",e=>{const file=e.target.files?.[0];if(!file)return;if(!["image/jpeg","image/png","image/webp","video/mp4","video/webm"].includes(file.type)||file.size>5*1024*1024){toast("عکس یا ویدئو باید JPG، PNG، WebP، MP4 یا WebM و حداکثر ۵ مگابایت باشد.");e.target.value="";return;}if(storyMediaUrl)URL.revokeObjectURL(storyMediaUrl);storyMediaUrl=URL.createObjectURL(file);storyEmpty.hidden=true;storyImage.hidden=true;$("#storyEditorVideo")?.remove();if(file.type.startsWith("image/")){storyImage.src=storyMediaUrl;storyImage.hidden=false;storyImage.onload=()=>{storyCanvas.width=storyImage.naturalWidth;storyCanvas.height=storyImage.naturalHeight;storyCanvas.hidden=false;storyDrawCtx=storyCanvas.getContext("2d");};}else{const video=node("video","story-editor-video");video.id="storyEditorVideo";video.src=storyMediaUrl;video.controls=true;video.muted=true;video.playsInline=true;storyPreview.prepend(video);} });
$("#storyMusicInput")?.addEventListener("change",e=>{const f=e.target.files?.[0],status=$("#storyMusicStatus");if(status){status.hidden=!f;status.textContent=f?"♫ "+f.name.slice(0,18):"";}if(f)toast("موسیقی انتخاب شد؛ هنگام انتشار به استوری پیوست می‌شود.");});
$("#storyOverlayInput")?.addEventListener("input",e=>{storyOverlay.textContent=e.target.value;});
$("#storyInput")?.addEventListener("input",e=>{storyCaption.textContent=e.target.value;});
document.querySelectorAll("[data-story-tool]").forEach(button=>button.addEventListener("click",()=>{
 const tool=button.dataset.storyTool;
 if(tool==="music"){$("#storyMusicInput")?.click();}
 if(tool==="text"){const input=$("#storyOverlayInput"),value=prompt("متن روی استوری را بنویس:",input.value||"");if(value!==null){input.value=value.slice(0,160);storyOverlay.textContent=input.value;}}
 if(tool==="sticker"){storyOverlay.textContent+=(storyStickers[storyStickerIndex++%storyStickers.length]);$("#storyOverlayInput").value=storyOverlay.textContent;}
 if(tool==="filter"){storyFilterIndex=(storyFilterIndex+1)%storyFilters.length;storyPreview.style.filter=storyFilters[storyFilterIndex];}
 if(tool==="draw"){if(!storyCanvas.width){toast("برای نقاشی ابتدا یک عکس انتخاب کن.");return;}storyCanvas.hidden=false;storyDrawing=!storyDrawing;button.classList.toggle("active",storyDrawing);storyCanvas.style.pointerEvents=storyDrawing?"auto":"none";storyCanvas.style.touchAction=storyDrawing?"none":"auto";toast(storyDrawing?"حالت نقاشی روشن شد؛ روی عکس بکش.":"حالت نقاشی خاموش شد.");}
}));
function storyPoint(e){const r=storyCanvas.getBoundingClientRect();return{x:(e.clientX-r.left)*storyCanvas.width/r.width,y:(e.clientY-r.top)*storyCanvas.height/r.height};}
storyCanvas?.addEventListener("pointerdown",e=>{if(!storyDrawing||!storyDrawCtx)return;storyCanvas.setPointerCapture(e.pointerId);const p=storyPoint(e);storyDrawCtx.beginPath();storyDrawCtx.moveTo(p.x,p.y);storyDrawCtx.strokeStyle="#ffffff";storyDrawCtx.lineWidth=Math.max(5,storyCanvas.width/150);storyDrawCtx.lineCap="round";storyDrawCtx.lineJoin="round";});
storyCanvas?.addEventListener("pointermove",e=>{if(!storyDrawing||!e.buttons||!storyDrawCtx)return;const p=storyPoint(e);storyDrawCtx.lineTo(p.x,p.y);storyDrawCtx.stroke();});
storyCanvas?.addEventListener("pointerup",()=>{if(storyDrawCtx)storyDrawCtx.closePath();});
document.querySelectorAll("[data-story-audience]").forEach(button=>button.addEventListener("click",()=>{$("#storyAudience").value=button.dataset.storyAudience;document.querySelectorAll("[data-story-audience]").forEach(b=>b.classList.toggle("active",b===button));}));
async function refreshCloseFriends(){const list=$("#closeFriendsList");if(!list)return;try{const response=await fetch("/api/close-friends",{credentials:"same-origin",cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error||"فهرست دوستان دریافت نشد.");list.replaceChildren();(data.friends||[]).forEach(friend=>{const row=node("div","story-close-friend-item"),name=node("span","",friend.display_name||friend.username),remove=node("button","","حذف");remove.type="button";remove.onclick=async()=>{try{const r=await fetch("/api/close-friends/"+encodeURIComponent(friend.username),{method:"DELETE",credentials:"same-origin"});const d=await r.json();if(!r.ok)throw new Error(d.error||"حذف انجام نشد.");refreshCloseFriends();}catch(e){toast(e.message)}};row.append(name,remove);list.append(row)});$("#closeFriendsStatus").textContent=(data.friends||[]).length+" دوست نزدیک";}catch(e){list.replaceChildren();$("#closeFriendsStatus").textContent=e.message;}}
$("#addStory")?.addEventListener("click",()=>refreshCloseFriends());

async function openCloseFriendsManager(prefillUsername=""){
 if(!state.user){toast("برای مدیریت دوستان نزدیک ابتدا وارد حساب شو.");$("#authDialog")?.showModal();return;}
 let dlg=$("#closeFriendsManagerDialog");
 if(!dlg){
  dlg=node("dialog","modal close-friends-manager");dlg.id="closeFriendsManagerDialog";
  const close=node("button","close-button","×");close.type="button";close.setAttribute("aria-label","بستن");close.onclick=()=>dlg.close();
  const mark=node("div","close-friends-mark","★"),title=node("h2","","دوستان نزدیک"),desc=node("p","muted","فقط افرادی که اینجا اضافه می‌کنی می‌توانند استوری‌های مخصوص دوستان نزدیکت را ببینند.");
  const form=node("form","close-friends-add-form");form.addEventListener("submit",async e=>{e.preventDefault();const input=$("#closeFriendsManagerUsername"),username=input.value.trim();if(!username)return;const submit=form.querySelector("button");submit.disabled=true;try{const response=await fetch("/api/close-friends",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({username})});const data=await response.json();if(!response.ok)throw new Error(data.error||"افزودن انجام نشد.");input.value="";await loadManagerFriends();toast("به فهرست دوستان نزدیک اضافه شد.");}catch(err){toast(err.message)}finally{submit.disabled=false}});
  const input=node("input");input.id="closeFriendsManagerUsername";input.maxLength=24;input.placeholder="نام کاربری برای افزودن";input.autocomplete="off";input.setAttribute("aria-label","نام کاربری دوست نزدیک");
  const add=node("button","", "افزودن");add.type="submit";form.append(input,add);
  const count=node("p","close-friends-count","");count.id="closeFriendsManagerCount";
  const list=node("div","close-friends-manager-list");list.id="closeFriendsManagerList";
  const done=node("button","primary-button full","انجام شد");done.type="button";done.onclick=()=>dlg.close();
  dlg.append(close,mark,title,desc,form,count,list,done);document.body.append(dlg);
 }
 async function loadManagerFriends(){
  const list=$("#closeFriendsManagerList"),count=$("#closeFriendsManagerCount");list.replaceChildren(node("p","muted","در حال دریافت فهرست..."));
  try{
   const response=await fetch("/api/close-friends",{credentials:"same-origin",cache:"no-store"}),data=await response.json();
   if(!response.ok)throw new Error(data.error||"فهرست دریافت نشد.");
   list.replaceChildren();const friends=data.friends||[];count.textContent=friends.length+" نفر در فهرست";
   if(!friends.length)list.append(node("p","muted","هنوز کسی را اضافه نکرده‌ای."));
   friends.forEach(friend=>{const row=node("div","close-friends-manager-item"),avatar=node("span","close-friends-manager-avatar",(friend.display_name||friend.username||"؟").slice(0,1).toUpperCase()),copy=node("span","close-friends-manager-copy"),name=node("strong","",friend.display_name||friend.username),handle=node("small","","@"+friend.username),remove=node("button","close-friends-remove","حذف");copy.append(name,handle);remove.type="button";remove.onclick=async()=>{remove.disabled=true;try{const r=await fetch("/api/close-friends/"+encodeURIComponent(friend.username),{method:"DELETE",credentials:"same-origin"}),d=await r.json();if(!r.ok)throw new Error(d.error||"حذف انجام نشد.");await loadManagerFriends();toast("از فهرست دوستان نزدیک حذف شد.");}catch(err){toast(err.message)}finally{remove.disabled=false}};row.append(avatar,copy,remove);list.append(row)});
  }catch(err){list.replaceChildren(node("p","muted",err.message));count.textContent="";}
 }
 const input=$("#closeFriendsManagerUsername");input.value=prefillUsername||"";await loadManagerFriends();if(!dlg.open)dlg.showModal();if(prefillUsername)input.focus();
}
$("#addCloseFriend")?.addEventListener("click",async()=>{if(!state.user){toast("ابتدا وارد حساب شو.");return;}const username=$("#closeFriendUsername").value.trim();if(!username)return toast("نام کاربری را وارد کن.");try{const response=await fetch("/api/close-friends",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({username})});const data=await response.json();if(!response.ok)throw new Error(data.error||"افزودن انجام نشد.");$("#closeFriendUsername").value="";await refreshCloseFriends();toast("به فهرست دوستان نزدیک اضافه شد.");}catch(e){toast(e.message)}});
async function fileBase64(file){return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.onerror=reject;reader.readAsDataURL(file)});}
let storyPublishing=false;
async function publishStory(e){
 if(e?.preventDefault)e.preventDefault();
 if(storyPublishing)return;
 const file=$("#storyMediaInput")?.files?.[0],music=$("#storyMusicInput")?.files?.[0],caption=$("#storyInput")?.value.trim()||"",overlayText=$("#storyOverlayInput")?.value.trim()||"",audience=$("#storyAudience")?.value||"public";
 if(!caption&&!file&&!overlayText)return toast("متن یا رسانه استوری را وارد کن.");
 if(!state.user){toast("برای انتشار استوری ابتدا وارد حساب شو.");$("#authDialog").showModal();authView("login");return;}
 if(bad(caption)||bad(overlayText))return toast("این متن برای استوری مجاز نیست.");
 if(file&&file.size>50*1024*1024)return toast("حجم رسانه استوری بیشتر از ۵۰ مگابایت است.");
 if(music&&(!["audio/mpeg","audio/mp4","audio/ogg","audio/wav"].includes(music.type)||music.size>10*1024*1024))return toast("موسیقی باید MP3، M4A، OGG یا WAV و حداکثر ۱۰ مگابایت باشد.");
 const button=$("#storyPublishButton");storyPublishing=true;button.disabled=true;button.setAttribute("aria-busy","true");button.textContent="…";
 try{
  let mediaBase64="",mediaType=file?.type||"";
  if(file&&file.type.startsWith("image/")){
   const img=new Image();img.src=storyMediaUrl;await img.decode();
   const scale=Math.min(1,2560/Math.max(img.naturalWidth,img.naturalHeight));
   const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=canvas.getContext("2d");ctx.filter=storyFilters[storyFilterIndex];ctx.drawImage(img,0,0,canvas.width,canvas.height);ctx.filter="none";
   if(storyCanvas.width>1&&storyCanvas.height>1)ctx.drawImage(storyCanvas,0,0,canvas.width,canvas.height);
   if(overlayText){ctx.fillStyle="#0008";ctx.fillRect(canvas.width*.06,canvas.height*.72,canvas.width*.88,Math.min(canvas.height*.18,150));ctx.fillStyle="#fff";ctx.textAlign="center";ctx.font="bold "+Math.max(28,canvas.width*.045)+"px sans-serif";ctx.fillText(overlayText.slice(0,70),canvas.width/2,canvas.height*.82,canvas.width*.82);}
   const dataUrl=canvas.toDataURL(file.type==="image/png"?"image/png":"image/jpeg",.88);mediaBase64=dataUrl.split(",")[1]||"";mediaType=dataUrl.slice(5,dataUrl.indexOf(";"));
  }else if(file){mediaBase64=await fileBase64(file);}
  const musicBase64=music?await fileBase64(music):"";
  const combinedText=[caption,overlayText&&!file?overlayText:""].filter(Boolean).join(" · ").slice(0,160);
  const response=await fetch("/api/stories",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({text:combinedText,mediaType,mediaBase64,audience,musicType:music?.type||"",musicBase64})});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"انتشار استوری انجام نشد.");
  $("#storyDialog").close();resetStoryEditor();
  if(data.status==="pending")toast(data.message||"استوری برای بررسی نگه داشته شد.");else{await refreshServerStories();toast(audience==="close_friends"?"استوری برای دوستان نزدیک منتشر شد.":"استوری برای ۲۴ ساعت منتشر شد.");}
 }catch(err){toast(err.message||"انتشار استوری انجام نشد.");}
 finally{storyPublishing=false;button.disabled=false;button.removeAttribute("aria-busy");button.textContent="➜";}
}
$("#storyForm")?.addEventListener("submit",publishStory);
$("#storyPublishButton")?.addEventListener("click",e=>{e.preventDefault();publishStory(e);});
$("#themeToggle")?.addEventListener("click",()=>{state.theme=state.theme==="dark"?"light":"dark";document.documentElement.dataset.theme=state.theme;save()});
document.querySelectorAll("[data-topic]").forEach(b=>b.onclick=()=>{$("#searchInput").value=b.dataset.topic;render();$("#searchInput").scrollIntoView({behavior:"smooth",block:"center"})});
}


async function refreshMyHighlights(){
 if(!state.user)return;
 try{
  const response=await fetch("/api/highlights/"+encodeURIComponent(state.user.id),{credentials:"same-origin",cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"هایلایت‌ها دریافت نشدند.");
  renderMyHighlights(data.highlights||[]);
 }catch(e){const list=$("#storyHighlightsList");if(list)list.replaceChildren(node("p","muted",e.message))}
}
function installHighlightsPanel(){
 const card=$(".ig-profile-card");if(!card||$("#storyHighlightsPanel"))return;
 const panel=node("section","story-highlights-panel");panel.id="storyHighlightsPanel";
 const head=node("div","story-highlights-head"),title=node("strong","","هایلایت‌های من"),add=node("button","outline-button","＋ ساخت");
 add.type="button";add.onclick=openCreateHighlight;head.append(title,add);
 const list=node("div","story-highlights-list");list.id="storyHighlightsList";
 panel.append(head,list);const edit=$("#editProfile");card.insertBefore(panel,edit||null);
}
function renderMyHighlights(highlights){
 const list=$("#storyHighlightsList");if(!list)return;list.replaceChildren();
 if(!highlights.length){list.append(node("p","muted","هنوز هایلایتی نساخته‌ای."));return}
 highlights.forEach(h=>{
  const wrap=node("div","story-highlight-chip-wrap"),b=node("button","story-highlight-chip"),circle=node("span","story-highlight-cover","✦"),name=node("span","",""+h.title);
  b.type="button";b.append(circle,name);b.onclick=()=>openHighlightViewer(h);const more=node("button","story-highlight-more","•••");more.type="button";more.title="مدیریت هایلایت";
  more.onclick=async()=>{const choice=prompt("مدیریت «"+h.title+"»:\n1 تغییر نام\n2 حذف هایلایت");if(choice==="1"){const title=prompt("نام جدید هایلایت:",h.title);if(title===null)return;try{const response=await fetch("/api/highlights/"+encodeURIComponent(h.id),{method:"PATCH",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({title})});const data=await response.json();if(!response.ok)throw new Error(data.error||"تغییر نام انجام نشد.");await refreshMyHighlights();toast("نام هایلایت تغییر کرد.")}catch(e){toast(e.message)}}else if(choice==="2"&&confirm("این هایلایت حذف شود؟ استوری‌های آرشیو حذف نمی‌شوند.")){try{const response=await fetch("/api/highlights/"+encodeURIComponent(h.id),{method:"DELETE",credentials:"same-origin"});const data=await response.json();if(!response.ok)throw new Error(data.error||"حذف انجام نشد.");await refreshMyHighlights();toast("هایلایت حذف شد.")}catch(e){toast(e.message)}}};
  wrap.append(b,more);list.append(wrap);
 });
}
async function openCreateHighlight(){
 if(!state.user){toast("ابتدا وارد حساب شو.");return}
 let dlg=$("#createHighlightDialog");
 if(!dlg){
  dlg=node("dialog","modal story-highlight-dialog");dlg.id="createHighlightDialog";
  const close=node("button","close-button","×");close.type="button";close.onclick=()=>dlg.close();
  const heading=node("h2","","ساخت هایلایت"),sub=node("p","muted","از استوری‌های آرشیوشده انتخاب کن؛ آن‌ها در پروفایلت می‌مانند.");
  const title=node("input","");title.id="highlightTitleInput";title.maxLength=32;title.placeholder="مثلاً سفرها";
  const list=node("div","story-highlight-pick-list");list.id="highlightPickList";
  const submit=node("button","primary-button full","ساخت هایلایت");submit.type="button";submit.onclick=async()=>{
   const ids=[...list.querySelectorAll("input[type=checkbox]:checked")].map(x=>x.value),name=title.value.trim();
   if(!name)return toast("نام هایلایت را وارد کن.");if(!ids.length)return toast("حداقل یک استوری انتخاب کن.");
   submit.disabled=true;try{const response=await fetch("/api/highlights",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({title:name,storyIds:ids})});const data=await response.json();if(!response.ok)throw new Error(data.error||"ساخت هایلایت انجام نشد.");dlg.close();await refreshMyHighlights();toast("هایلایت ساخته شد.")}catch(e){toast(e.message)}finally{submit.disabled=false}
  };
  dlg.append(close,heading,sub,title,list,submit);document.body.append(dlg);
 }
 const list=$("#highlightPickList");list.replaceChildren(node("p","muted","در حال دریافت آرشیو..."));$("#highlightTitleInput").value="";
 if(!dlg.open)dlg.showModal();
 try{
  const response=await fetch("/api/stories/archive",{credentials:"same-origin",cache:"no-store"}),data=await response.json();
  if(!response.ok)throw new Error(data.error||"آرشیو دریافت نشد.");
  list.replaceChildren();
  if(!data.stories?.length){list.append(node("p","muted","برای ساخت هایلایت ابتدا یک استوری منتشر کن."));return}
  data.stories.forEach(story=>{
   const label=node("label","story-highlight-pick"),check=node("input");check.type="checkbox";check.value=story.id;
   const preview=node("span","story-archive-preview",story.has_media?"▧":"✦");
   if(story.has_media){const img=node("img","");img.src="/api/stories/"+encodeURIComponent(story.id)+"/media";img.alt="";preview.replaceChildren(img)}
   const copy=node("span","story-archive-copy");copy.append(node("strong","",story.text||"استوری تصویری"),node("small","",new Date(story.created_at).toLocaleDateString("fa-IR")));
   label.append(check,preview,copy);list.append(label);
  });
 }catch(e){list.replaceChildren(node("p","muted",e.message))}
}
function openHighlightViewer(highlight){
 let dlg=$("#viewHighlightDialog");
 if(!dlg){dlg=node("dialog","modal story-highlight-dialog");dlg.id="viewHighlightDialog";const close=node("button","close-button","×");close.type="button";close.onclick=()=>dlg.close();dlg.append(close);document.body.append(dlg)}
 dlg.querySelectorAll(".story-highlight-content").forEach(n=>n.remove());
 const content=node("div","story-highlight-content");content.append(node("h2","",highlight.title));
 const stories=highlight.stories||[];
 if(!stories.length)content.append(node("p","muted","این هایلایت خالی است."));
 stories.forEach((story,index)=>{
  const item=node("article","story-highlight-view-item");
  item.append(node("p","story-archive-full-text",story.text||"استوری تصویری"));
  if(story.media_type){const img=node("img","story-archive-full-media");img.src="/api/stories/"+encodeURIComponent(story.id)+"/media";img.alt="تصویر هایلایت";item.append(img)}
  const remove=node("button","outline-button","حذف از هایلایت");remove.type="button";remove.onclick=async()=>{if(!confirm("این استوری از هایلایت برداشته شود؟"))return;try{const response=await fetch("/api/highlights/"+encodeURIComponent(highlight.id)+"/stories/"+encodeURIComponent(story.id),{method:"DELETE",credentials:"same-origin"});const data=await response.json();if(!response.ok)throw new Error(data.error||"حذف استوری انجام نشد.");highlight.stories.splice(index,1);openHighlightViewer(highlight);await refreshMyHighlights()}catch(e){toast(e.message)}};item.append(remove);content.append(item);
 });
 dlg.append(content);if(!dlg.open)dlg.showModal();
}
async function openStoryArchive(){
 if(!state.user){toast("برای دیدن آرشیو وارد حساب شو.");return}
 let dlg=$("#storyArchiveDialog");
 if(!dlg){
  dlg=node("dialog","modal story-archive-dialog");dlg.id="storyArchiveDialog";
  const close=node("button","close-button","×");close.type="button";close.setAttribute("aria-label","بستن");close.onclick=()=>dlg.close();
  const heading=node("h2","","آرشیو استوری‌ها"),sub=node("p","muted","استوری‌های قبلی فقط برای خودت قابل مشاهده‌اند.");
  const list=node("div","story-archive-list");list.id="storyArchiveList";dlg.append(close,heading,sub,list);document.body.append(dlg);
 }
 const list=$("#storyArchiveList");list.replaceChildren(node("p","muted","در حال دریافت آرشیو..."));
 if(!dlg.open)dlg.showModal();
 try{
  const response=await fetch("/api/stories/archive",{credentials:"same-origin",cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"دریافت آرشیو انجام نشد.");
  list.replaceChildren();
  if(!data.stories?.length){list.append(node("p","muted","هنوز استوری‌ای در آرشیوت نیست."));return}
  data.stories.forEach(story=>{
   const item=node("button","story-archive-item"),preview=node("span","story-archive-preview",story.has_media?"▧":"✦"),copy=node("span","story-archive-copy");
   const title=node("strong","",story.text||"استوری تصویری"),date=node("small","",new Date(story.created_at).toLocaleString("fa-IR",{dateStyle:"medium",timeStyle:"short"}));
   if(story.has_media){const img=node("img","");img.src="/api/stories/"+encodeURIComponent(story.id)+"/media";img.alt="";preview.replaceChildren(img)}
   copy.append(title,date);item.append(preview,copy);item.type="button";
   item.onclick=()=>{list.replaceChildren();const back=node("button","outline-button","← بازگشت به آرشیو");back.type="button";back.onclick=()=>openStoryArchive();list.append(back,node("p","story-archive-full-text",story.text||"استوری تصویری"));if(story.has_media){const img=node("img","story-archive-full-media");img.src="/api/stories/"+encodeURIComponent(story.id)+"/media";img.alt="تصویر استوری آرشیوشده";list.append(img)}list.append(node("small","muted",new Date(story.created_at).toLocaleString("fa-IR",{dateStyle:"full",timeStyle:"short"})))};
   list.append(item);
  });
 }catch(e){list.replaceChildren(node("p","muted",e.message))}
}
function installStoryArchiveButton(){
 const row=$("#storiesRow");if(!row||$("#storyArchiveTrigger"))return;
 const b=node("button","story user-story story-archive-trigger"),circle=node("span","story-circle story-archive-circle","↻"),label=node("span","","آرشیو");
 b.id="storyArchiveTrigger";b.type="button";b.append(circle,label);b.addEventListener("click",openStoryArchive);row.append(b);
}

load();document.documentElement.dataset.theme=state.theme;bind();profile();stories();installStoryArchiveButton();render();checkSession();refreshServerPosts();refreshServerStories();
})();