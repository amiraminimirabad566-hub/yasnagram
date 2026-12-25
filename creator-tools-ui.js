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
  (data.channels||[]).forEach(channel=>item(host,channel.title,channel.description+" · "+channel.members_count+" عضو · شناسه: "+channel.id,async()=>{const body=prompt("پیام جدید کانال را بنویس:");if(!body)return;await api("/api/channels/"+encodeURIComponent(channel.id)+"/messages",{method:"POST",body:JSON.stringify({body})});notify("پیام کانال منتشر شد.")},"ارسال پیام"));
  if(!host.children.length)host.textContent="هنوز کانالی نساخته‌ای یا عضو کانالی نیستی.";
  const discover=await api("/api/channels/discover"),discoverHost=$("#creatorChannelDiscoverList");discoverHost.replaceChildren();
  (discover.channels||[]).forEach(channel=>item(discoverHost,channel.title,"@"+channel.username+" · "+channel.members_count+" عضو · "+channel.description,async()=>{await api("/api/channels/"+encodeURIComponent(channel.id)+"/join",{method:"POST",body:"{}"});await loadChannels();notify("عضویت در کانال انجام شد.")},"عضویت"));
  if(!discoverHost.children.length)discoverHost.textContent="کانال تازه‌ای برای عضویت وجود ندارد.";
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
let liveState=null,liveSignalTimer=null,liveMemberTimer=null,liveChatTimer=null;
async function loadLiveRooms(){
  const data=await api("/api/live"),host=$("#creatorLiveRooms");host.replaceChildren();
  (data.rooms||[]).forEach(room=>item(host,room.title,"میزبان: @"+room.username+" · بیننده: "+room.viewers,()=>joinLiveRoom(room),"ورود به پخش"));
  if(!host.children.length)host.textContent="در حال حاضر پخش زنده‌ای وجود ندارد.";
}
async function liveSignal(roomId,recipientId,payload){
  await api("/api/live/"+encodeURIComponent(roomId)+"/signals",{method:"POST",body:JSON.stringify({recipientId,payload})});
}
function makeLivePeer(roomId,targetId,hostMode){
  const pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});
  pc.onicecandidate=event=>{if(event.candidate)liveSignal(roomId,targetId,{type:"candidate",candidate:event.candidate.toJSON()}).catch(()=>{});};
  pc.ontrack=event=>{
    if(hostMode)return;
    const host=$("#creatorLiveRemote");host.replaceChildren();
    const video=document.createElement("video");video.autoplay=true;video.playsInline=true;video.controls=false;video.srcObject=event.streams[0];host.append(video);video.play().catch(()=>{});
  };
  return pc;
}
async function hostConnectViewer(member){
  if(!liveState||!liveState.isHost||liveState.peers.has(member.id))return;
  const pc=makeLivePeer(liveState.id,member.id,true);liveState.peers.set(member.id,{pc,pending:[]});
  liveState.stream.getTracks().forEach(track=>pc.addTrack(track,liveState.stream));
  const offer=await pc.createOffer();await pc.setLocalDescription(offer);await liveSignal(liveState.id,member.id,{type:"offer",sdp:pc.localDescription});
}
async function pollLiveSignals(){
  if(!liveState)return;
  try{
    const data=await api("/api/live/"+encodeURIComponent(liveState.id)+"/signals?after="+liveState.after);
    for(const signal of data.signals||[]){
      liveState.after=Math.max(liveState.after,Number(signal.id)||0);
      const payload=signal.payload||{};
      if(liveState.isHost){
        const peer=liveState.peers.get(signal.sender_id);if(!peer)continue;
        if(payload.type==="answer"&&!peer.pc.remoteDescription){await peer.pc.setRemoteDescription(payload.sdp);for(const candidate of peer.pending.splice(0))await peer.pc.addIceCandidate(candidate).catch(()=>{});}
        else if(payload.type==="candidate"&&payload.candidate){if(peer.pc.remoteDescription)await peer.pc.addIceCandidate(payload.candidate).catch(()=>{});else peer.pending.push(payload.candidate);}
      }else{
        if(payload.type==="offer"&&!liveState.peer){
          const pc=makeLivePeer(liveState.id,liveState.hostId,false);liveState.peer={pc,pending:[]};
          await pc.setRemoteDescription(payload.sdp);for(const candidate of liveState.earlyCandidates.splice(0))await pc.addIceCandidate(candidate).catch(()=>{});for(const candidate of liveState.peer.pending.splice(0))await pc.addIceCandidate(candidate).catch(()=>{});
          const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await liveSignal(liveState.id,liveState.hostId,{type:"answer",sdp:pc.localDescription});
        }else if(payload.type==="candidate"&&payload.candidate){
          if(liveState.peer?.pc.remoteDescription)await liveState.peer.pc.addIceCandidate(payload.candidate).catch(()=>{});else if(liveState.peer)liveState.peer.pending.push(payload.candidate);else liveState.earlyCandidates.push(payload.candidate);
        }
      }
    }
  }catch(error){/* polling retries */}
}
async function loadLiveChat(){
  if(!liveState)return;
  try{const data=await api("/api/live/"+encodeURIComponent(liveState.id)+"/chat"),host=$("#creatorLiveChat");host.replaceChildren();(data.messages||[]).forEach(m=>item(host,"@"+m.username,m.body));host.scrollTop=host.scrollHeight;}
  catch(error){status(error.message,true)}
}
async function enterLiveRoom(room,isHost){
  const stage=$("#creatorLiveStage");stage.hidden=false;$("#creatorLiveRooms").hidden=true;
  const members=await api("/api/live/"+encodeURIComponent(room.id)+"/members");
  let stream=null;
  if(isHost){stream=await navigator.mediaDevices.getUserMedia({audio:true,video:true});$("#creatorLiveLocal").srcObject=stream;$("#creatorLiveLocal").hidden=false;}
  else{$("#creatorLiveLocal").hidden=true;}
  liveState={id:room.id,isHost,hostId:members.host_id,stream,peers:new Map(),peer:null,after:0,earlyCandidates:[]};
  $("#creatorLiveStatus").textContent=isHost?"پخش زنده فعال است؛ در انتظار بیننده...":"وارد پخش شدی؛ در حال اتصال به میزبان...";
  if(isHost){
    for(const member of members.members||[])if(member.id!==window.__yasnaOwnId)await hostConnectViewer(member);
    liveMemberTimer=setInterval(async()=>{if(!liveState?.isHost)return;try{const current=await api("/api/live/"+encodeURIComponent(liveState.id)+"/members");for(const member of current.members||[])if(member.id!==window.__yasnaOwnId)await hostConnectViewer(member);}catch{}},1800);
  }
  liveSignalTimer=setInterval(pollLiveSignals,800);liveChatTimer=setInterval(loadLiveChat,3000);await loadLiveChat();
}
async function startLiveRoom(event){
  event.preventDefault();const button=event.submitter;button.disabled=true;
  try{if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw new Error("پخش زنده در این مرورگر پشتیبانی نمی‌شود.");const data=await api("/api/live",{method:"POST",body:JSON.stringify({title:$("#creatorLiveTitle").value})});$("#creatorLiveTitle").value="";await enterLiveRoom({id:data.id},true);notify("پخش زنده شروع شد.");}
  catch(error){status(error.message,true)}finally{button.disabled=false}
}
async function joinLiveRoom(room){
  try{if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw new Error("تماشای زنده در این مرورگر پشتیبانی نمی‌شود.");await api("/api/live/"+encodeURIComponent(room.id)+"/join",{method:"POST",body:"{}"});await enterLiveRoom(room,false);}
  catch(error){status(error.message,true)}
}
async function leaveLiveRoom(){
  const current=liveState;if(!current)return;liveState=null;
  [liveSignalTimer,liveMemberTimer,liveChatTimer].forEach(timer=>{if(timer)clearInterval(timer)});liveSignalTimer=liveMemberTimer=liveChatTimer=null;
  try{await api("/api/live/"+encodeURIComponent(current.id)+"/leave",{method:"DELETE"})}catch{}
  current.peers.forEach(peer=>peer.pc.close());current.peer?.pc.close();current.stream?.getTracks().forEach(track=>track.stop());
  $("#creatorLiveLocal").srcObject=null;$("#creatorLiveRemote").replaceChildren();$("#creatorLiveStage").hidden=true;$("#creatorLiveRooms").hidden=false;await loadLiveRooms();
}
async function loadStories(){
  const data=await api("/api/creator/stories"),host=$("#creatorStoriesList");host.replaceChildren();
  (data.stories||[]).forEach(story=>item(host,story.text||"استوری بدون متن","شناسه: "+story.id,()=>{$("#creatorPollStoryId").value=story.id;notify("شناسه استوری انتخاب شد.")},"انتخاب"));
  if(!host.children.length)host.textContent="استوری فعال خودت را ابتدا منتشر کن.";
}

  const data=await api("/api/creator/analytics"),s=data.summary||{},host=$("#creatorAnalytics");
  host.replaceChildren();
  [["بازدیدها",s.views_count],["پسندها",s.likes_count],["دیدگاه‌ها",s.comments_count],["دنبال‌کنندگان",s.followers_count],["ریلز",s.reels_count]].forEach(([name,value])=>{
    const card=document.createElement("div");card.className="creator-metric";const strong=document.createElement("strong");strong.textContent=Number(value||0).toLocaleString("fa-IR");const label=document.createElement("small");label.textContent=name;card.append(strong,label);host.append(card);
  });
}
async function loadCreatorTools(){
  status("در حال دریافت اطلاعات...");
  try{await Promise.all([loadPreferences(),loadTwoFactor(),loadMap(),loadScheduled(),loadChannels(),loadMusic(),loadSponsorship(),loadAnalytics(),loadLiveRooms(),loadStories()]);status("اطلاعات مرکز حرفه‌ای به‌روز شد.");}
  catch(e){status(e.message,true)}
}
$("#creatorToolsOpen")?.addEventListener("click",()=>{$("#authDialog")?.close();$("#profileDialog")?.close();$("#creatorToolsDialog").showModal();loadCreatorTools()});
$("#creatorToolsRefresh")?.addEventListener("click",loadCreatorTools);

$("#creatorLiveForm")?.addEventListener("submit",startLiveRoom);
$("#creatorLiveLeave")?.addEventListener("click",leaveLiveRoom);
$("#creatorLiveChatForm")?.addEventListener("submit",async e=>{e.preventDefault();if(!liveState)return;try{await api("/api/live/"+encodeURIComponent(liveState.id)+"/chat",{method:"POST",body:JSON.stringify({body:$("#creatorLiveChatInput").value})});$("#creatorLiveChatInput").value="";await loadLiveChat();}catch(error){status(error.message,true)}});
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
  try{
    const scheduledAt=new Date($("#creatorScheduleAt").value),file=$("#creatorScheduleImage").files?.[0];let mediaBase64="",mediaType="";
    if(file){if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>2*1024*1024)throw new Error("تصویر باید JPG، PNG یا WebP و حداکثر ۲ مگابایت باشد.");const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(file)});mediaBase64=dataUrl.split(",")[1]||"";mediaType=file.type;}
    await api("/api/creator/scheduled-posts",{method:"POST",body:JSON.stringify({body:$("#creatorScheduleBody").value,scheduledAt:scheduledAt.toISOString(),mediaBase64,mediaType})});
    $("#creatorScheduleBody").value="";$("#creatorScheduleImage").value="";await loadScheduled();notify("پست برای انتشار زمان‌بندی شد.");
  }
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
