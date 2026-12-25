const $ = selector => document.querySelector(selector);
const status = (message, error=false) => {
  const el=$("#creatorToolsStatus");
  if(el){el.textContent=message||"";el.classList.toggle("error",!!error)}
};
const notify = message => {
  const el=$("#toast");
  if(el){el.textContent=message;el.classList.add("show");clearTimeout(window.__yasnaCreatorToast);window.__yasnaCreatorToast=setTimeout(()=>el.classList.remove("show"),2600)}
};
async function api(url,options={}){
  const response=await fetch(url,{credentials:"same-origin",...options,headers:{"content-type":"application/json",...(options.headers||{})}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"درخواست انجام نشد.");
  return data;
}
function item(host,title,detail,action,label){
  const row=document.createElement("article");row.className="creator-list-item";
  const copy=document.createElement("div");const h=document.createElement("strong");h.textContent=title;const p=document.createElement("small");p.textContent=detail||"";copy.append(h,p);row.append(copy);
  if(action){const b=document.createElement("button");b.type="button";b.className="outline-button";b.textContent=label||"باز کردن";b.addEventListener("click",action);row.append(b)}
  host.append(row);
}
async function loadPreferences(){
  const data=await api("/api/creator/preferences");$("#creatorPersonalized").checked=data.preferences.personalized!==false;$("#creatorMutedTopics").value=(data.preferences.muted_topics||[]).join(", ");
}
async function loadTwoFactor(){
  const data=await api("/api/security/2fa");
  $("#creatorTwoFactorStatus").textContent=data.enabled?"تأیید دومرحله‌ای فعال است.":"تأیید دومرحله‌ای غیرفعال است.";
  $("#creatorTwoFactorSetup").hidden=!!data.enabled;
  $("#creatorTwoFactorDisableForm").hidden=!data.enabled;
  $("#creatorTwoFactorPending").hidden=true;
}
async function loadScheduled(){
  const data=await api("/api/creator/scheduled-posts"),host=$("#creatorScheduledList");host.replaceChildren();
  (data.posts||[]).forEach(p=>item(host,p.body,new Date(p.scheduled_at).toLocaleString("fa-IR"),async()=>{if(!confirm("این پست زمان‌بندی‌شده لغو شود؟"))return;await api("/api/creator/scheduled-posts/"+encodeURIComponent(p.id),{method:"DELETE"});await loadScheduled();notify("زمان‌بندی لغو شد.")},"لغو"));
  if(!host.children.length)host.textContent="پست زمان‌بندی‌شده‌ای نداری.";
}
async function loadChannels(){
  const data=await api("/api/channels"),host=$("#creatorChannelsList");host.replaceChildren();
  (data.channels||[]).forEach(c=>item(host,c.title,c.description+" · "+c.members_count+" عضو · شناسه: "+c.id,async()=>{const body=prompt("پیام جدید کانال را بنویس:");if(!body)return;await api("/api/channels/"+encodeURIComponent(c.id)+"/messages",{method:"POST",body:JSON.stringify({body})});notify("پیام کانال منتشر شد.")},"ارسال پیام"));
  if(!host.children.length)host.textContent="هنوز کانالی نساخته‌ای یا عضو کانالی نیستی.";
}
async function loadMusic(){
  const data=await api("/api/creator/music"),host=$("#creatorMusicList");host.replaceChildren();
  (data.tracks||[]).forEach(t=>{
    const row=document.createElement("article");row.className="creator-list-item";
    const title=document.createElement("strong");title.textContent=t.title;
    const audio=document.createElement("audio");audio.controls=true;audio.preload="none";audio.src="/api/creator/music/"+encodeURIComponent(t.id)+"/audio";
    row.append(title,audio);host.append(row);
  });
  if(!host.children.length)host.textContent="هنوز فایل صوتی شخصی بارگذاری نکرده‌ای.";
}
async function loadSponsorship(){
  const data=await api("/api/creator/sponsorship"),host=$("#creatorSponsorshipList");host.replaceChildren();
  (data.requests||[]).forEach(r=>item(host,r.title,"وضعیت: "+r.status+" · "+new Date(r.created_at).toLocaleDateString("fa-IR")));
  if(!host.children.length)host.textContent="درخواستی ثبت نشده است.";
}
async function loadMap(){
  const data=await api("/api/creator/map");$("#creatorMapCity").value=data.mine.city||"";$("#creatorMapEnabled").checked=!!data.mine.enabled;
  const host=$("#creatorMapFriends");host.replaceChildren();
  (data.friends||[]).forEach(friend=>item(host,friend.display_name||friend.username,friend.city));
  if(!host.children.length)host.textContent="هنوز دوستی شهرش را با تو به اشتراک نگذاشته است.";
}
async function loadAnalytics(){
  const data=await api("/api/creator/analytics"),s=data.summary||{},host=$("#creatorAnalytics");
  host.replaceChildren();
  [["بازدیدها",s.views_count],["پسندها",s.likes_count],["دیدگاه‌ها",s.comments_count],["دنبال‌کنندگان",s.followers_count],["ریلز",s.reels_count]].forEach(([name,value])=>{
    const card=document.createElement("div");card.className="creator-metric";const strong=document.createElement("strong");strong.textContent=Number(value||0).toLocaleString("fa-IR");const label=document.createElement("small");label.textContent=name;card.append(strong,label);host.append(card);
  });
}
async function loadCreatorTools(){
  status("در حال دریافت اطلاعات...");
  try{await Promise.all([loadPreferences(),loadTwoFactor(),loadMap(),loadScheduled(),loadChannels(),loadMusic(),loadSponsorship(),loadAnalytics()]);status("اطلاعات مرکز حرفه‌ای به‌روز شد.");}
  catch(e){status(e.message,true)}
}
$("#creatorToolsOpen")?.addEventListener("click",()=>{$("#profileDialog")?.close();$("#creatorToolsDialog").showModal();loadCreatorTools()});
$("#creatorToolsRefresh")?.addEventListener("click",loadCreatorTools);

$("#creatorTwoFactorSetup")?.addEventListener("click",async()=>{
  try{const data=await api("/api/security/2fa/setup",{method:"POST",body:"{}"});$("#creatorTwoFactorSecret").textContent=data.secret;$("#creatorTwoFactorPending").hidden=false;$("#creatorTwoFactorCode").focus();}
  catch(err){status(err.message,true)}
});
$("#creatorTwoFactorEnableForm")?.addEventListener("submit",async e=>{
  e.preventDefault();try{await api("/api/security/2fa/enable",{method:"POST",body:JSON.stringify({code:$("#creatorTwoFactorCode").value})});$("#creatorTwoFactorCode").value="";await loadTwoFactor();notify("تأیید دومرحله‌ای فعال شد.");}
  catch(err){status(err.message,true)}
});
$("#creatorTwoFactorDisableForm")?.addEventListener("submit",async e=>{
  e.preventDefault();try{await api("/api/security/2fa",{method:"DELETE",body:JSON.stringify({code:$("#creatorTwoFactorDisableCode").value})});$("#creatorTwoFactorDisableCode").value="";await loadTwoFactor();notify("تأیید دومرحله‌ای غیرفعال شد.");}
  catch(err){status(err.message,true)}
});

$("#creatorMapForm")?.addEventListener("submit",async e=>{
  e.preventDefault();try{await api("/api/creator/map",{method:"PUT",body:JSON.stringify({city:$("#creatorMapCity").value,enabled:$("#creatorMapEnabled").checked})});await loadMap();notify("تنظیمات نقشه ذخیره شد.");}
  catch(err){status(err.message,true)}
});
$("#creatorPreferencesForm")?.addEventListener("submit",async e=>{
  e.preventDefault();const button=e.submitter;button.disabled=true;
  try{const mutedTopics=$("#creatorMutedTopics").value.split(",").map(x=>x.trim()).filter(Boolean);await api("/api/creator/preferences",{method:"PUT",body:JSON.stringify({personalized:$("#creatorPersonalized").checked,mutedTopics})});notify("تنظیمات پیشنهادها ذخیره شد.");}
  catch(err){status(err.message,true)}finally{button.disabled=false}
});
$("#creatorScheduleForm")?.addEventListener("submit",async e=>{
  e.preventDefault();const button=e.submitter;button.disabled=true;
  try{const scheduledAt=new Date($("#creatorScheduleAt").value);await api("/api/creator/scheduled-posts",{method:"POST",body:JSON.stringify({body:$("#creatorScheduleBody").value,scheduledAt:scheduledAt.toISOString()})});$("#creatorScheduleBody").value="";await loadScheduled();notify("پست برای انتشار زمان‌بندی شد.");}
  catch(err){status(err.message,true)}finally{button.disabled=false}
});
$("#creatorChannelForm")?.addEventListener("submit",async e=>{
  e.preventDefault();const button=e.submitter;button.disabled=true;
  try{await api("/api/channels",{method:"POST",body:JSON.stringify({title:$("#creatorChannelTitle").value,description:$("#creatorChannelDescription").value})});$("#creatorChannelTitle").value="";$("#creatorChannelDescription").value="";await loadChannels();notify("کانال ساخته شد.");}
  catch(err){status(err.message,true)}finally{button.disabled=false}
});
$("#creatorChannelJoinForm")?.addEventListener("submit",async e=>{
  e.preventDefault();try{await api("/api/channels/"+encodeURIComponent($("#creatorChannelId").value.trim())+"/join",{method:"POST",body:"{}"});$("#creatorChannelId").value="";await loadChannels();notify("عضویت در کانال انجام شد.");}catch(err){status(err.message,true)}
});
$("#creatorPollForm")?.addEventListener("submit",async e=>{
  e.preventDefault();const options=$("#creatorPollOptions").value.split("\n").map(x=>x.trim()).filter(Boolean);
  try{await api("/api/stories/"+encodeURIComponent($("#creatorPollStoryId").value.trim())+"/sticker",{method:"POST",body:JSON.stringify({type:$("#creatorPollType").value,question:$("#creatorPollQuestion").value,options,correctOption:Number($("#creatorPollCorrect").value)})});notify("استیکر تعاملی به استوری اضافه شد.");}
  catch(err){status(err.message,true)}
});
$("#creatorMusicForm")?.addEventListener("submit",async e=>{
  e.preventDefault();const file=$("#creatorMusicFile").files[0];if(!file)return status("فایل صوتی را انتخاب کن.",true);if(file.size>8*1024*1024)return status("حجم فایل باید حداکثر ۸ مگابایت باشد.",true);
  const button=e.submitter;button.disabled=true;
  try{const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(file)});const audioBase64=dataUrl.split(",")[1]||"";await api("/api/creator/music",{method:"POST",body:JSON.stringify({title:$("#creatorMusicTitle").value||file.name,mimeType:file.type,audioBase64})});$("#creatorMusicFile").value="";$("#creatorMusicTitle").value="";await loadMusic();notify("فایل صوتی به کتابخانه شخصی اضافه شد.");}
  catch(err){status(err.message,true)}finally{button.disabled=false}
});
$("#creatorSponsorshipForm")?.addEventListener("submit",async e=>{
  e.preventDefault();try{const data=await api("/api/creator/sponsorship",{method:"POST",body:JSON.stringify({title:$("#creatorSponsorTitle").value,description:$("#creatorSponsorDescription").value})});$("#creatorSponsorTitle").value="";$("#creatorSponsorDescription").value="";await loadSponsorship();notify(data.message||"درخواست ثبت شد.");}
  catch(err){status(err.message,true)}
});
