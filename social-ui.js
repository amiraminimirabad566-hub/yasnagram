(() => {
  "use strict";
  const $ = (s, root=document) => root.querySelector(s);
  const el = (tag, cls, text) => { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; };
  function appendExploreTokens(target,value){
 const source=String(value||""),pattern=/(#[\p{L}\p{N}_]{2,40}|@[a-zA-Z0-9_]{3,24})/gu;
 let cursor=0,match;
 while((match=pattern.exec(source))){
  if(match.index>cursor)target.append(document.createTextNode(source.slice(cursor,match.index)));
  const token=match[0],button=el("button","content-token "+(token.startsWith("#")?"content-hashtag":"content-mention"),token);
  button.type="button";button.addEventListener("click",()=>{search.value=token.startsWith("#")?token:token.slice(1);loadExplore(search.value);});
  target.append(button);cursor=pattern.lastIndex;
 }
 if(cursor<source.length)target.append(document.createTextNode(source.slice(cursor)));
}
  const toast = message => { const n=$("#toast"); if(n){n.textContent=message;n.classList.add("show");setTimeout(()=>n.classList.remove("show"),2600);} };
  const request = async (url, options={}) => {
    const response=await fetch(url,{credentials:"same-origin",...options,headers:{"content-type":"application/json",...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||"درخواست انجام نشد.");
    return data;
  };
  const signedIn = () => $("#authOpen")?.textContent==="حساب من";
  const openDialog = id => { const d=$("#"+id); if(d&&!d.open)d.showModal(); };
  const modal=(id,title,subtitle) => {
    const d=el("dialog","modal social-modal");d.id=id;
    const close=el("form","modal-close");close.method="dialog";const cb=el("button","close-button","×");cb.type="submit";cb.setAttribute("aria-label","بستن");close.append(cb);
    d.append(close,el("h2","",title),el("p","muted",subtitle));
    document.body.append(d);return d;
  };
  const explore=modal("exploreDialog","کاوش در یسناگرام","کاربران و پست‌های عمومی را پیدا کن.");
  const search=el("input","social-search");search.placeholder="جست‌وجوی نام کاربری یا موضوع...";
  const topicBar=el("div","explore-topic-bar");
  const people=el("div","social-results");
  const trendingTags=el("div","explore-topic-bar");
  const popular=el("button","outline-button full","نمایش تازه‌ترین پست‌ها");
  explore.append(search,topicBar,trendingTags,people,popular);
  const topics=["همه","برای تو","آموزش","فناوری","هنر","ورزش","کتاب","سفر","سرگرمی"];
  topics.forEach(topic=>{const chip=el("button","explore-topic-chip",topic);chip.type="button";chip.addEventListener("click",()=>{topicBar.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===chip));if(topic==="برای تو"){search.value="";loadRecommendations();return;}search.value=topic==="همه"?"":topic;if(search.value)loadExplore(search.value);else loadTrending("popular");});topicBar.append(chip);});
  topicBar.querySelector('button')?.classList.add("active");
  const messages=modal("messagesDialog","پیام‌های خصوصی","گفت‌وگوهای حساب تو.");
  const messageLayout=el("div","message-layout"),messageRail=el("nav","message-icon-rail"),threads=el("div","message-threads"),thread=el("section","message-thread");
  messageRail.setAttribute("aria-label","پیمایش اصلی");
  const railItems=[
    ["home","M3 10.5 12 3l9 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5z M9 21v-7h6v7","خانه"],
    ["reels","M4 3h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M10 8l6 4-6 4z","ریلز"],
    ["messages","M22 2 11 13 M22 2l-7 20-4-9-9-4z","پیام‌ها"],
    ["explore","M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M21 21l-4.35-4.35","کاوش"],
    ["notifications","M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8z","اعلان‌ها"],
    ["create","M12 5v14 M5 12h14","ساخت پست"],
    ["profile","M20 21a8 8 0 0 0-16 0 M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8z","پروفایل"]
  ];
  railItems.forEach(([key,path,label])=>{const b=el("button","message-rail-button"+(key==="messages"?" active":""));b.type="button";b.setAttribute("aria-label",label);b.title=label;b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';b.addEventListener("click",()=>{if(key==="messages")return;if(key==="home"){messages.close();document.querySelector('[data-filter="all"]')?.click();}else if(key==="reels"){messages.close();document.querySelector(".reel-nav-button")?.click();}else if(key==="explore"){messages.close();document.querySelector('[data-open-social="explore"]')?.click();}else if(key==="notifications"){messages.close();document.querySelector('[data-open-social="notifications"]')?.click();}else if(key==="create"){messages.close();document.querySelector("[data-focus-composer]")?.click();}else if(key==="profile"){messages.close();document.querySelector("#navProfile")?.click();}});messageRail.append(b);});
  const inboxHeader=el("div","message-inbox-header"),inboxTitle=el("strong","","پیام‌ها"),composeButton=el("button","message-compose-new");composeButton.type="button";composeButton.setAttribute("aria-label","گفت‌وگوی جدید");composeButton.title="گفت‌وگوی جدید";composeButton.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';composeButton.onclick=()=>{const name=prompt("نام کاربری برای شروع گفت‌وگو:");if(name===null||!name.trim())return;request("/api/conversations",{method:"POST",body:JSON.stringify({username:name.trim().replace(/^@/,"")})}).then(async()=>{await loadConversations();toast("گفت‌وگو آماده شد.");}).catch(e=>toast(e.message));};inboxHeader.append(inboxTitle,composeButton);
  const inboxTools=el("div","inbox-tools"),threadSearch=el("input","thread-search");threadSearch.placeholder="جست‌وجوی گفت‌وگو...";threadSearch.setAttribute("aria-label","جست‌وجوی گفت‌وگوها");
  const unreadOnlyButton=el("button","message-tool","خوانده‌نشده‌ها");unreadOnlyButton.type="button";unreadOnlyButton.setAttribute("aria-pressed","false");
  inboxTools.append(threadSearch,unreadOnlyButton);
  const threadHeading=el("div","message-thread-heading"),threadAvatar=el("span","message-header-avatar","ی"),threadHeadCopy=el("div","message-header-copy"),threadTitle=el("strong","","یک گفت‌وگو انتخاب کن"),threadSubtitle=el("small","muted","پیام‌های خصوصی و گروهی"),threadHeadActions=el("div","message-header-actions"),voiceCall=el("button","message-header-action","☎"),videoCall=el("button","message-header-action","▣");voiceCall.type=videoCall.type="button";voiceCall.setAttribute("aria-label","تماس صوتی");videoCall.setAttribute("aria-label","تماس تصویری");let activeRtcCall=null,callSignalTimer=null;
  const callDialog=modal("yasnaCallDialog","تماس یسناگرام","ارتباط مستقیم بین دو حساب");
  const callStatus=el("p","auth-status","آماده تماس"),remoteVideo=el("video","yasna-call-remote"),localVideo=el("video","yasna-call-local"),remoteAudio=el("audio","yasna-call-audio");
  remoteVideo.autoplay=localVideo.autoplay=true;remoteVideo.playsInline=localVideo.playsInline=true;localVideo.muted=true;remoteAudio.autoplay=true;
  const callControls=el("div","yasna-call-controls"),endCallButton=el("button","danger-button","پایان تماس");endCallButton.type="button";callControls.append(endCallButton);callDialog.append(callStatus,remoteVideo,localVideo,remoteAudio,callControls);
  function showCallMedia(type){const video=type==="video";remoteVideo.hidden=!video;localVideo.hidden=!video;remoteAudio.hidden=video;}
  async function sendCallSignal(callId,payload){await request("/api/calls/"+encodeURIComponent(callId)+"/signals",{method:"POST",body:JSON.stringify({payload})});}
  function setupRtcPeer(callId,type){
    const pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});
    const remoteStream=new MediaStream();remoteVideo.srcObject=remoteStream;remoteAudio.srcObject=remoteStream;
    pc.ontrack=event=>{event.streams[0]?.getTracks().forEach(track=>remoteStream.addTrack(track));remoteVideo.play().catch(()=>{});remoteAudio.play().catch(()=>{});};
    pc.onicecandidate=event=>{if(event.candidate)sendCallSignal(callId,{type:"candidate",candidate:event.candidate.toJSON()}).catch(()=>{});};
    pc.onconnectionstatechange=()=>{callStatus.textContent=({connected:"تماس برقرار است",connecting:"در حال برقراری تماس...",disconnected:"اتصال ناپایدار است",failed:"اتصال برقرار نشد؛ ممکن است شبکه به TURN نیاز داشته باشد.",closed:"تماس پایان یافت"})[pc.connectionState]||"در حال اتصال";};
    return pc;
  }
  async function startCallSignalPolling(){
    if(callSignalTimer)clearInterval(callSignalTimer);
    callSignalTimer=setInterval(async()=>{
      if(!activeRtcCall)return;
      try{
        const callInfo=await request("/api/calls/"+encodeURIComponent(activeRtcCall.id));if(["declined","ended"].includes(callInfo.call?.status)){callStatus.textContent=callInfo.call.status==="declined"?"تماس رد شد.":"تماس پایان یافت.";setTimeout(()=>{if(activeRtcCall)endActiveCall("ended")},1200);return;}const data=await request("/api/calls/"+encodeURIComponent(activeRtcCall.id)+"/signals?after="+activeRtcCall.after);
        for(const signal of data.signals||[]){
          activeRtcCall.after=Math.max(activeRtcCall.after,Number(signal.id)||0);
          const payload=signal.payload||{},pc=activeRtcCall.pc;
          if(payload.type==="offer"&&activeRtcCall.role==="callee"&&!pc.remoteDescription){
            await pc.setRemoteDescription(payload.sdp);
            for(const candidate of activeRtcCall.pendingCandidates.splice(0))await pc.addIceCandidate(candidate).catch(()=>{});
            const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await sendCallSignal(activeRtcCall.id,{type:"answer",sdp:pc.localDescription});
          }else if(payload.type==="answer"&&activeRtcCall.role==="caller"&&!pc.remoteDescription){
            await pc.setRemoteDescription(payload.sdp);
            for(const candidate of activeRtcCall.pendingCandidates.splice(0))await pc.addIceCandidate(candidate).catch(()=>{});
          }else if(payload.type==="candidate"&&payload.candidate){
            if(pc.remoteDescription)await pc.addIceCandidate(payload.candidate).catch(()=>{});else activeRtcCall.pendingCandidates.push(payload.candidate);
          }
        }
      }catch(error){/* short polling retries transient network errors */}
    },900);
  }
  async function prepareCall(call,id,type,role){
    const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:type==="video"});
    const pc=setupRtcPeer(id,type);stream.getTracks().forEach(track=>pc.addTrack(track,stream));localVideo.srcObject=stream;showCallMedia(type);
    activeRtcCall={id,type,role,pc,stream,after:0,pendingCandidates:[]};callStatus.textContent=role==="caller"?"در حال تماس گرفتن...":"در حال پاسخ به تماس...";
    callDialog.showModal();await startCallSignalPolling();
    if(role==="caller"){const offer=await pc.createOffer();await pc.setLocalDescription(offer);await sendCallSignal(id,{type:"offer",sdp:pc.localDescription});}
  }
  async function endActiveCall(status="ended"){
    const current=activeRtcCall;activeRtcCall=null;if(callSignalTimer)clearInterval(callSignalTimer);callSignalTimer=null;
    if(current){try{await request("/api/calls/"+encodeURIComponent(current.id),{method:"PATCH",body:JSON.stringify({status})})}catch{}current.pc.close();current.stream.getTracks().forEach(track=>track.stop());}
    remoteVideo.srcObject=null;localVideo.srcObject=null;remoteAudio.srcObject=null;if(callDialog.open)callDialog.close();
  }
  async function beginDirectCall(type){
    if(!activeConversation)return toast("ابتدا یک گفت‌وگوی خصوصی انتخاب کن.");
    if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)return toast("تماس در این مرورگر پشتیبانی نمی‌شود.");
    try{
      const data=await request("/api/conversations/"+encodeURIComponent(activeConversation)+"/members");
      const other=(data.members||[])[0];
      if(!other)return toast("عضو دیگری برای تماس در این گفت‌وگو پیدا نشد.");
      const created=await request("/api/calls",{method:"POST",body:JSON.stringify({username:other.username,type})});
      await prepareCall(null,created.call.id,type,"caller");
    }catch(error){toast(error.message||"شروع تماس انجام نشد.");}
  }
  voiceCall.onclick=()=>beginDirectCall("voice");videoCall.onclick=()=>beginDirectCall("video");
  endCallButton.onclick=()=>endActiveCall("ended");
  async function checkIncomingCalls(){
    if(!signedIn()||activeRtcCall||callDialog.open)return;
    try{
      const data=await request("/api/calls/incoming");
      const incoming=data.calls?.[0];if(!incoming)return;
      if(!confirm("تماس "+(incoming.call_type==="video"?"تصویری":"صوتی")+" از @"+incoming.username+"؛ پاسخ می‌دهی؟")){
        await request("/api/calls/"+encodeURIComponent(incoming.id),{method:"PATCH",body:JSON.stringify({status:"declined"})});return;
      }
      await request("/api/calls/"+encodeURIComponent(incoming.id),{method:"PATCH",body:JSON.stringify({status:"active"})});
      await prepareCall(incoming,incoming.id,incoming.call_type,"callee");
    }catch(error){if(error?.name!=="NotAllowedError"){/* incoming polling is best-effort */}}
  }
  setInterval(checkIncomingCalls,3000);threadHeadCopy.append(threadTitle,threadSubtitle);threadHeadActions.append(voiceCall,videoCall);threadHeading.append(threadAvatar,threadHeadCopy,threadHeadActions);
  const messageList=el("div","message-list"),sendForm=el("form","message-send"),messageInput=el("input","message-composer-input");messageInput.placeholder="پیامت را بنویس...";messageInput.maxLength=4000;messageInput.autocomplete="off";
  const composerTools=el("div","message-composer-tools"),emojiTools=el("div","message-emoji-tools"),composerQuickTools=el("div","message-quick-tools");
  ["😊","❤️","😂","👍","🎉","🙏"].forEach(emoji=>{const b=el("button","message-tool message-emoji",emoji);b.type="button";b.setAttribute("aria-label","افزودن "+emoji);b.onclick=()=>{messageInput.value+=emoji;messageInput.focus();};emojiTools.append(b);});
  const messageFile=el("input","message-image-input");messageFile.type="file";messageFile.accept="image/jpeg,image/png,image/webp";messageFile.setAttribute("aria-label","افزودن تصویر به پیام");
  const attach=el("label","message-attach","▧");attach.title="افزودن عکس";attach.setAttribute("aria-label","افزودن عکس");attach.append(messageFile);
  let voiceFile=null,voiceRecorder=null,voiceStream=null,voiceChunks=[],voiceTimer=null;
  const galleryButton=el("button","message-composer-icon","▣"),stickerButton=el("button","message-composer-icon","☺"),micButton=el("button","message-composer-icon","♩");galleryButton.type=stickerButton.type=micButton.type="button";galleryButton.title="گالری";stickerButton.title="استیکر و ایموجی";micButton.title="ضبط پیام صوتی";galleryButton.onclick=()=>messageFile.click();micButton.onclick=async()=>{
    if(voiceRecorder?.state==="recording"){voiceRecorder.stop();micButton.textContent="♩";return;}
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast("ضبط صدا در این مرورگر پشتیبانی نمی‌شود.");return;}
    try{
      voiceStream=await navigator.mediaDevices.getUserMedia({audio:true});voiceChunks=[];
      voiceRecorder=new MediaRecorder(voiceStream);voiceRecorder.ondataavailable=event=>{if(event.data?.size)voiceChunks.push(event.data)};
      voiceRecorder.onstop=()=>{
        const blob=new Blob(voiceChunks,{type:voiceRecorder.mimeType||"audio/webm"});
        if(blob.size>5*1024*1024){toast("حجم پیام صوتی بیش از ۵ مگابایت است.");voiceFile=null;}
        else{const rawType=voiceRecorder.mimeType||blob.type||"audio/webm",normalizedType=rawType.startsWith("audio/ogg")?"audio/ogg":rawType.startsWith("audio/mp4")?"audio/mp4":"audio/webm";voiceFile=new File([blob],"voice-note."+normalizedType.split("/")[1],{type:normalizedType});imagePreview.replaceChildren();const audio=el("audio","message-voice-preview");audio.controls=true;audio.src=URL.createObjectURL(blob);const remove=el("button","message-tool","حذف پیام صوتی");remove.type="button";remove.onclick=()=>{voiceFile=null;imagePreview.hidden=true;imagePreview.replaceChildren();};imagePreview.append(audio,remove);imagePreview.hidden=false;toast("پیام صوتی آماده ارسال است.");}
        voiceStream?.getTracks().forEach(track=>track.stop());voiceStream=null;micButton.textContent="♩";if(voiceTimer)clearTimeout(voiceTimer);
      };
      voiceRecorder.start();micButton.textContent="■";toast("در حال ضبط؛ برای پایان دوباره دکمه میکروفون را بزن.");
      voiceTimer=setTimeout(()=>{if(voiceRecorder?.state==="recording")voiceRecorder.stop();},60000);
    }catch(error){toast("اجازه دسترسی به میکروفون داده نشد.");voiceStream?.getTracks().forEach(track=>track.stop());voiceStream=null;}
  };stickerButton.onclick=()=>{let panel=sendForm.querySelector(".message-sticker-panel");if(panel){panel.remove();return;}panel=el("div","message-sticker-panel");["😀","🥰","😂","✨","❤️","🔥","👏","🎉","👍","🙏","🌹","💙"].forEach(value=>{const b=el("button","message-sticker",value);b.type="button";b.onclick=()=>{messageInput.value+=value;messageInput.focus();panel.remove();};panel.append(b);});sendForm.insertBefore(panel,composerTools);};composerQuickTools.append(micButton,galleryButton,stickerButton);
  const send=el("button","primary-button message-send-button","ارسال");send.type="submit";composerTools.append(emojiTools,composerQuickTools,send);
  const replyBanner=el("div","message-reply-banner");replyBanner.hidden=true;
  const cancelReply=el("button","message-tool","لغو");cancelReply.type="button";cancelReply.onclick=()=>{delete messageInput.dataset.replyTo;replyBanner.hidden=true;messageInput.placeholder="پیامت را بنویس...";};
  const replyLabel=el("span","","در حال پاسخ به پیام");replyBanner.append(replyLabel,cancelReply);
  const imagePreview=el("div","message-image-preview");imagePreview.hidden=true;
  sendForm.append(replyBanner,messageInput,imagePreview,composerTools);
  thread.append(threadHeading,messageList,sendForm);threads.prepend(inboxHeader);messageLayout.append(messageRail,threads,thread);messages.append(messageLayout);
  const notifications=modal("notificationsDialog","اعلان‌ها","فعالیت‌های جدید حساب تو.");
  const notificationList=el("div","social-results");notifications.append(notificationList);
  const requests=modal("requestsDialog","درخواست‌های دنبال‌کردن","درخواست‌های منتظر تأیید.");
  const requestList=el("div","social-results");requests.append(requestList);
  let activeConversation=null;
  function renderExplorePosts(posts,title="پست‌ها"){
    if(title)people.append(el("h3","explore-section-title",title));
    if(!posts?.length){people.append(el("p","muted","هنوز محتوای عمومی کافی وجود ندارد."));return;}
    posts.forEach(post=>{
      const item=el("article","social-result explore-post-result");
      const head=el("button","social-profile-link",(post.display_name||post.username||"کاربر یسناگرام")+" · @"+(post.username||""));
      const body=el("p","explore-post-body");appendExploreTokens(body,post.body||"نوشته تصویری");
      const meta=el("small","muted","♥ "+(post.likes_count||0)+" · "+new Date(post.created_at).toLocaleDateString("fa-IR"));
      head.type="button";if(post.user_id)head.addEventListener("click",()=>loadPublicProfile(post.user_id));
      item.append(head,body,meta);people.append(item);
    });
  }
  function renderSuggestedUsers(users){
    if(!users?.length)return;
    people.append(el("h3","explore-section-title","حساب‌های پیشنهادی برای دنبال‌کردن"));
    users.forEach(user=>{
      const item=el("article","social-result explore-user-result");
      const info=el("button","social-profile-link explore-user-name",(user.display_name||user.username)+" · @"+user.username);
      info.type="button";info.addEventListener("click",()=>loadPublicProfile(user.id));
      const meta=el("small","muted","دنبال‌کننده: "+Number(user.followers_count||0).toLocaleString("fa-IR")+(Number(user.mutual_followers_count||0)?" · "+Number(user.mutual_followers_count).toLocaleString("fa-IR")+" دنبال‌شوندهٔ مشترک":""));
      const follow=el("button","small-button","دنبال‌کردن");follow.type="button";
      follow.addEventListener("click",async()=>{
        if(!signedIn()){toast("برای دنبال‌کردن وارد حساب شو.");return;}
        follow.disabled=true;
        try{const result=await request("/api/users/"+encodeURIComponent(user.id)+"/follow",{method:"POST",body:"{}"});follow.textContent=result.status==="pending"?"درخواست ارسال شد":"دنبال می‌کنی";meta.textContent=result.status==="pending"?"درخواست دنبال‌کردن ارسال شد.":"اکنون این حساب را دنبال می‌کنی.";}
        catch(e){follow.disabled=false;toast(e.message);}
      });
      const row=el("div","explore-user-footer");row.append(meta,follow);item.append(info,row);people.append(item);
    });
  }
  async function loadTrending(sort="popular"){
    people.replaceChildren(el("p","muted","در حال پیدا کردن نوشته‌های عمومی..."));
    try{
      const [data,tags,suggestions]=await Promise.all([request("/api/explore?sort="+encodeURIComponent(sort)),request("/api/hashtags/trending"),request("/api/suggestions")]);
      people.replaceChildren();
      trendingTags.replaceChildren();
      (tags.hashtags||[]).forEach(item=>{const chip=el("button","explore-topic-chip","#"+item.tag+" · "+item.posts_count);chip.type="button";chip.addEventListener("click",()=>{search.value="#"+item.tag;loadExplore(search.value);});trendingTags.append(chip);});
      renderSuggestedUsers(suggestions.users||[]);renderExplorePosts(data.posts||[],sort==="popular"?"محبوب در یسناگرام":"تازه‌های یسناگرام");
    }catch(e){people.replaceChildren(el("p","muted",e.message));}
  }
  async function loadRecommendations(){
    people.replaceChildren(el("p","muted","در حال پیدا کردن پیشنهادهای مناسب..."));
    try{
      const data=await request("/api/recommendations");
      people.replaceChildren();
      renderExplorePosts(data.posts||[],data.personalized?"پیشنهادهایی بر اساس دنبال‌کردن‌ها و علاقه‌مندی‌ها":"پیشنهادهای محبوب یسناگرام");
    }catch(e){people.replaceChildren(el("p","muted",e.message));}
  }
  async function loadExplore(q=""){
    people.replaceChildren();
    if(!q){await loadTrending("popular");return;}
    try{
      if(q.trim().startsWith("#")){
        const tag=q.trim().slice(1).replace(/[^\p{L}\p{N}_]/gu,"");
        if(!tag){people.append(el("p","muted","نام هشتگ معتبر نیست."));return;}
        const tagged=await request("/api/hashtags/"+encodeURIComponent(tag));
        renderExplorePosts(tagged.posts||[],"نوشته‌های #"+tag);
        return;
      }
      const data=await request("/api/search?q="+encodeURIComponent(q));
      const users=data.users||[],posts=data.posts||[];
      if(!users.length&&!posts.length){people.append(el("p","muted","نتیجه‌ای برای این جست‌وجو پیدا نشد."));return;}
      if(users.length){
        people.append(el("h3","explore-section-title","حساب‌ها"));
        users.forEach(user=>{
          const item=el("article","social-result"),info=el("button","social-profile-link",(user.display_name||user.username)+" · @"+user.username),actions=el("div","social-result-actions");info.type="button";info.addEventListener("click",()=>loadPublicProfile(user.id));
          const follow=el("button","small-button","دنبال‌کردن");follow.type="button";follow.onclick=async()=>{try{const result=await request("/api/users/"+encodeURIComponent(user.id)+"/follow",{method:"POST",body:"{}"});follow.textContent=result.status==="pending"?"درخواست ارسال شد":"دنبال می‌کنی";follow.disabled=true;}catch(e){toast(e.message)}};
          const dm=el("button","outline-button","پیام");dm.type="button";dm.onclick=async()=>{try{const result=await request("/api/conversations",{method:"POST",body:JSON.stringify({username:user.username})});openDialog("messagesDialog");await loadConversations();await loadMessages(result.conversationId,user.display_name||user.username);}catch(e){toast(e.message)}};
          actions.append(follow,dm);item.append(info,actions);people.append(item);
        });
      }
      if(posts.length)renderExplorePosts(posts,"پست‌های عمومی");
    }catch(e){people.append(el("p","muted",e.message));}
  }
  let conversationCache=[],showUnreadOnly=false,imagePreviewUrl=null;
  function renderConversationList(){
    const list=el("div","message-thread-list"),q=threadSearch.value.trim().toLocaleLowerCase();
    const filtered=conversationCache.filter(c=>(c.conversation_name||c.title||"").toLocaleLowerCase().includes(q)||(c.last_message||"").toLocaleLowerCase().includes(q)).filter(c=>!showUnreadOnly||Number(c.unread_count)>0);
    if(!filtered.length)list.append(el("p","muted message-empty",showUnreadOnly?"گفت‌وگوی خوانده‌نشده‌ای نداری.":"گفت‌وگویی مطابق جست‌وجو پیدا نشد."));
    filtered.forEach(c=>{
      const label=c.conversation_name||c.title||"گفت‌وگو",b=el("button","thread-choice"+(c.unread_count>0?" has-unread":"")+(activeConversation===c.id?" active":""));b.type="button";
      const avatar=el("span","thread-avatar",(label.trim()[0]||"گ").toUpperCase()),content=el("span","thread-choice-content");
      content.append(el("span","thread-choice-title",label),el("small","thread-choice-preview",c.last_message||"هنوز پیامی ارسال نشده است."),el("small","thread-choice-meta",c.last_message_at?new Date(c.last_message_at).toLocaleString("fa-IR",{dateStyle:"short",timeStyle:"short"}):(c.member_count>2?c.member_count+" عضو":"گفت‌وگوی خصوصی")));
      b.append(avatar,content);if(c.unread_count>0)b.append(el("span","thread-unread-count",String(c.unread_count)));
      b.onclick=async()=>{await loadMessages(c.id,label);await loadConversations();};list.append(b);
    });
    threads.querySelector(".message-thread-list")?.remove();threads.append(list);
  }
  async function loadConversations(){
    const createGroup=el("button","outline-button full","＋ ساخت گفت‌وگوی گروهی");createGroup.type="button";
    createGroup.onclick=async()=>{const raw=prompt("نام کاربری اعضای گروه را با ویرگول جدا کن (حداکثر ۲۰ نفر):");if(raw===null)return;const usernames=raw.split(",").map(x=>x.trim().replace(/^@/,"")).filter(Boolean);if(!usernames.length)return toast("نام کاربری اعضا را وارد کن.");const title=prompt("نام گروه را وارد کن:","گروه جدید")||"گروه جدید";try{const result=await request("/api/conversations",{method:"POST",body:JSON.stringify({usernames,title})});await loadConversations();await loadMessages(result.conversationId,title);toast("گروه ساخته شد.");}catch(e){toast(e.message);}};
    if(!threads.contains(inboxTools))threads.prepend(inboxTools);
    threads.querySelector(".full")?.remove();threads.insertBefore(createGroup,threads.querySelector(".message-thread-list")||null);
    try{const data=await request("/api/conversations");conversationCache=data.conversations||[];renderConversationList();if(activeConversation&&!conversationCache.some(c=>c.id===activeConversation)){activeConversation=null;threadTitle.textContent="یک گفت‌وگو انتخاب کن";messageList.replaceChildren(el("p","muted","این گفت‌وگو دیگر در دسترس نیست."));}}
    catch(e){threads.querySelector(".message-thread-list")?.remove();threads.append(el("p","muted",e.message));}
  }
  threadSearch.addEventListener("input",renderConversationList);
  unreadOnlyButton.onclick=()=>{showUnreadOnly=!showUnreadOnly;unreadOnlyButton.classList.toggle("active",showUnreadOnly);unreadOnlyButton.setAttribute("aria-pressed",String(showUnreadOnly));renderConversationList();};
  async function loadMessages(id,name){
    activeConversation=id;threadTitle.textContent=name;threadSubtitle.textContent="گفت‌وگوی امن یسناگرام";threadAvatar.textContent=String((name||"ی").trim().slice(0,1)).toUpperCase();messageList.replaceChildren();
    try{
      const data=await request("/api/conversations/"+encodeURIComponent(id)+"/messages");
      if(!data.messages?.length){messageList.append(el("p","muted message-empty","گفت‌وگو را شروع کن؛ اولین پیام را بفرست."));return;}
      data.messages.forEach(m=>{
        const mine=String(m.sender_id)===String(window.__yasnagramUserId),item=el("article","message-row "+(mine?"mine":"theirs")),avatar=el("span","message-sender-avatar",String((m.display_name||m.username||"ی").trim().slice(0,1)).toUpperCase()),bubble=el("div",mine?"message-bubble mine":"message-bubble");
        if(!mine)bubble.append(el("small","message-sender-name",m.display_name||m.username||"عضو گفت‌وگو"));
        if(m.reply_to_id)bubble.append(el("small","message-reply-preview","پاسخ به: "+(m.reply_body||"پیام حذف‌شده")));
        if(m.deleted_at)bubble.append(el("p","message-deleted","این پیام حذف شده است."));else if(m.body)bubble.append(el("p","message-body",m.body));
        if(m.media_type&&!m.deleted_at){const mediaUrl="/api/conversations/"+encodeURIComponent(id)+"/messages/"+encodeURIComponent(m.id)+"/media";if(m.media_type.startsWith("audio/")){const audio=el("audio","message-audio");audio.controls=true;audio.preload="none";audio.src=mediaUrl;bubble.append(audio);}else{const image=el("img","message-media");image.src=mediaUrl;image.alt="تصویر پیام";image.loading="lazy";bubble.append(image);}}
        const footer=el("div","message-footer");footer.append(el("small","message-time",new Date(m.created_at).toLocaleTimeString("fa-IR",{hour:"2-digit",minute:"2-digit"})+(m.edited_at?" · ویرایش‌شده":"")));if(mine&&!m.deleted_at)footer.append(el("small","message-read-state",m.read_by_other?"✓✓ خوانده‌شده":"✓ ارسال‌شده"));bubble.append(footer);
        if(!m.deleted_at){
          const actions=el("div","message-actions"),reply=el("button","message-tool","پاسخ"),react=el("button","message-tool","واکنش"),copy=el("button","message-tool","کپی");reply.type=react.type=copy.type="button";
          reply.onclick=()=>{messageInput.dataset.replyTo=m.id;replyLabel.textContent="پاسخ به: "+(m.body||"تصویر");replyBanner.hidden=false;messageInput.focus();};
          react.onclick=()=>{const picker=el("div","message-reaction-picker");["👍","❤️","😂","😮","😢","👏"].forEach(value=>{const b=el("button","message-tool",value);b.type="button";b.onclick=async()=>{try{await request("/api/conversations/"+encodeURIComponent(id)+"/messages/"+encodeURIComponent(m.id)+"/reactions",{method:"POST",body:JSON.stringify({reaction:value})});await loadMessages(id,name);}catch(e){toast(e.message);}};picker.append(b);});actions.after(picker);react.disabled=true;};
          copy.onclick=async()=>{try{await navigator.clipboard.writeText(m.body||"");toast("متن پیام کپی شد.");}catch(e){toast("کپی پیام در این مرورگر در دسترس نیست.");}};
          actions.append(reply,react,copy);
          if(mine){const edit=el("button","message-tool","ویرایش"),remove=el("button","message-tool","حذف");edit.type=remove.type="button";edit.onclick=async()=>{const body=prompt("متن جدید پیام:",m.body||"");if(body===null)return;try{await request("/api/conversations/"+encodeURIComponent(id)+"/messages/"+encodeURIComponent(m.id),{method:"PATCH",body:JSON.stringify({body})});await loadMessages(id,name);}catch(e){toast(e.message);}};remove.onclick=async()=>{if(!confirm("این پیام برای همه اعضای گفت‌وگو حذف شود؟"))return;try{await request("/api/conversations/"+encodeURIComponent(id)+"/messages/"+encodeURIComponent(m.id),{method:"DELETE"});await loadMessages(id,name);await loadConversations();}catch(e){toast(e.message);}};actions.append(edit,remove);}
          bubble.append(actions);
        }
        if(Array.isArray(m.reactions)&&m.reactions.length){const badges=el("div","message-reactions");m.reactions.forEach(r=>badges.append(el("span","message-reaction",r.reaction+" "+r.count+(r.mine?" · تو":""))));bubble.append(badges);}
        item.append(avatar,bubble);messageList.append(item);
      });messageList.scrollTop=messageList.scrollHeight;
    }catch(e){toast(e.message);}
  }
  messageFile.addEventListener("change",()=>{
    if(imagePreviewUrl)URL.revokeObjectURL(imagePreviewUrl);imagePreviewUrl=null;imagePreview.replaceChildren();const file=messageFile.files?.[0];if(!file){imagePreview.hidden=true;return;}voiceFile=null;
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){messageFile.value="";imagePreview.hidden=true;toast("تصویر باید JPG، PNG یا WebP و حداکثر ۵ مگابایت باشد.");return;}
    imagePreviewUrl=URL.createObjectURL(file);const img=el("img","message-preview-thumb");img.src=imagePreviewUrl;img.alt="پیش‌نمایش تصویر پیوست‌شده";const remove=el("button","message-tool","حذف تصویر");remove.type="button";remove.onclick=()=>{messageFile.value="";imagePreview.hidden=true;imagePreview.replaceChildren();if(imagePreviewUrl)URL.revokeObjectURL(imagePreviewUrl);imagePreviewUrl=null;};imagePreview.append(img,remove);imagePreview.hidden=false;
  });
  setInterval(()=>{if(messages.open&&signedIn()){loadConversations();if(activeConversation)loadMessages(activeConversation,threadTitle.textContent);}},10000);
  sendForm.addEventListener("submit",async e=>{
    e.preventDefault();const body=messageInput.value.trim(),file=messageFile.files?.[0]||voiceFile;if((!body&&!file)||!activeConversation)return;
    const imageTypes=["image/jpeg","image/png","image/webp"],audioTypes=["audio/webm","audio/mp4","audio/ogg","audio/wav"];
    if(file&&(!(imageTypes.includes(file.type)||audioTypes.includes(file.type))||file.size>5*1024*1024)){toast("فایل پیام باید تصویر یا صدای پشتیبانی‌شده و حداکثر ۵ مگابایت باشد.");return;}
    send.disabled=true;send.textContent="در حال ارسال...";
    try{let mediaBase64="";if(file)mediaBase64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.onerror=reject;reader.readAsDataURL(file)});
      await request("/api/conversations/"+encodeURIComponent(activeConversation)+"/messages",{method:"POST",body:JSON.stringify({body,mediaType:file?.type||"",mediaBase64,replyToId:messageInput.dataset.replyTo||null})});
      messageInput.value="";delete messageInput.dataset.replyTo;replyBanner.hidden=true;messageInput.placeholder="پیامت را بنویس...";messageFile.value="";voiceFile=null;imagePreview.hidden=true;imagePreview.replaceChildren();if(imagePreviewUrl)URL.revokeObjectURL(imagePreviewUrl);imagePreviewUrl=null;
      await loadMessages(activeConversation,threadTitle.textContent);await loadConversations();
    }catch(err){toast(err.message);}finally{send.disabled=false;send.textContent="ارسال";}
  });
  async function loadNotifications(){
    notificationList.replaceChildren();
    const toolbar=el("div","notification-toolbar");
    const filters=el("div","notification-filters");
    let activeFilter="all",currentNotifications=[];
    const allButton=el("button","notification-filter active","همه");
    const unreadButton=el("button","notification-filter","خوانده‌نشده");
    allButton.type=unreadButton.type="button";
    filters.append(allButton,unreadButton);
    const markAll=el("button","outline-button","خواندن همه");
    const clearRead=el("button","outline-button","پاک‌کردن خوانده‌شده‌ها");
    markAll.type=clearRead.type="button";
    toolbar.append(filters,markAll,clearRead);
    notificationList.append(toolbar);
    const list=el("div","notification-list");
    notificationList.append(list);
    const labels={message:"پیام جدید برایت فرستاده شد",follow_request:"درخواست دنبال‌کردن جدید",follow:"یک نفر تو را دنبال کرد",follow_accepted:"درخواست دنبال‌کردنت پذیرفته شد",like:"پستت پسندیده شد",comment:"برای پستت دیدگاه ثبت شد",story_reaction:"به استوری‌ات واکنش نشان داده شد",mention_post:"در یک پست از تو نام برده شد",mention_comment:"در یک دیدگاه از تو نام برده شد",mention_story:"در یک استوری از تو نام برده شد"};
    const updateBadge=()=>{const unread=currentNotifications.filter(n=>!n.read_at).length;document.querySelectorAll('[data-open-social="notifications"]').forEach(b=>{b.dataset.unread=String(unread);b.setAttribute("aria-label",unread?"اعلان‌ها، "+unread+" خوانده‌نشده":"اعلان‌ها");});markAll.disabled=!unread;clearRead.disabled=!currentNotifications.some(n=>n.read_at);};
    const render=()=>{
      list.replaceChildren();
      const shown=activeFilter==="unread"?currentNotifications.filter(n=>!n.read_at):currentNotifications;
      if(!shown.length){list.append(el("p","muted",activeFilter==="unread"?"اعلان خوانده‌نشده‌ای نداری.":"اعلانی برای نمایش وجود ندارد."));return;}
      shown.forEach(n=>{
        const item=el("article","social-result notification-item"+(n.read_at?"":" unread"));
        const info=el("button","notification-open",(n.display_name||n.username||"کاربر یسناگرام")+" · "+(labels[n.kind]||"فعالیت جدید"));info.type="button";
        const meta=el("small","notification-time",new Date(n.created_at).toLocaleString("fa-IR",{dateStyle:"medium",timeStyle:"short"}));
        const actions=el("div","social-result-actions");
        const read=el("button","outline-button",n.read_at?"خوانده‌شده":"خواندم");read.type="button";read.disabled=!!n.read_at;
        const remove=el("button","outline-button notification-delete","حذف");remove.type="button";
        const markRead=async()=>{if(n.read_at)return;await request("/api/notifications/"+encodeURIComponent(n.id)+"/read",{method:"PUT",body:"{}"});n.read_at=new Date().toISOString();item.classList.remove("unread");read.textContent="خوانده‌شده";read.disabled=true;updateBadge();};
        read.onclick=async()=>{try{await markRead();}catch(e){toast(e.message);}};
        info.onclick=async()=>{try{await markRead();}catch(e){toast(e.message);return;}if(n.kind==="message"){notifications.close();openDialog("messagesDialog");await loadConversations();}else if(n.actor_id){notifications.close();loadPublicProfile(n.actor_id);}};
        remove.onclick=async()=>{remove.disabled=true;try{await request("/api/notifications/"+encodeURIComponent(n.id),{method:"DELETE"});currentNotifications=currentNotifications.filter(x=>x.id!==n.id);updateBadge();render();}catch(e){remove.disabled=false;toast(e.message);}};
        actions.append(read,remove);item.append(info,meta,actions);list.append(item);
      });
    };
    allButton.onclick=()=>{activeFilter="all";allButton.classList.add("active");unreadButton.classList.remove("active");render();};
    unreadButton.onclick=()=>{activeFilter="unread";unreadButton.classList.add("active");allButton.classList.remove("active");render();};
    markAll.onclick=async()=>{markAll.disabled=true;try{await request("/api/notifications/read",{method:"PUT",body:"{}"});currentNotifications.forEach(n=>{if(!n.read_at)n.read_at=new Date().toISOString();});updateBadge();render();}catch(e){toast(e.message);updateBadge();}};
    clearRead.onclick=async()=>{if(!confirm("همه اعلان‌های خوانده‌شده پاک شوند؟"))return;clearRead.disabled=true;try{await request("/api/notifications/read",{method:"DELETE"});currentNotifications=currentNotifications.filter(n=>!n.read_at);updateBadge();render();toast("اعلان‌های خوانده‌شده پاک شدند.");}catch(e){toast(e.message);updateBadge();}};
    try{
      const data=await request("/api/notifications");
      currentNotifications=data.notifications||[];
      updateBadge();render();
    }catch(e){list.append(el("p","muted",e.message));}
  }
  async function loadRequests(){
    requestList.replaceChildren();
    try{
      const data=await request("/api/follow-requests");
      if(!data.requests?.length)requestList.append(el("p","muted","درخواستی برای تأیید وجود ندارد."));
      data.requests.forEach(u=>{const item=el("article","social-result"),name=el("span","",u.display_name+" · @"+u.username),accept=el("button","small-button","تأیید");accept.type="button";accept.onclick=async()=>{try{await request("/api/follow-requests/"+encodeURIComponent(u.id)+"/accept",{method:"POST",body:"{}"});item.remove();toast("درخواست پذیرفته شد.");}catch(e){toast(e.message)}};item.append(name,accept);requestList.append(item);});
    }catch(e){requestList.append(el("p","muted",e.message));}
  }
  async function loadHomeSuggestions(){
    const list=$("#suggestionList");if(!list)return;list.replaceChildren();
    try{
      const data=await request("/api/suggestions");
      if(!data.users?.length){list.append(el("p","muted","فعلاً حساب تازه‌ای برای پیشنهاد وجود ندارد."));return;}
      data.users.forEach(user=>{
        const item=el("article","home-suggestion"),avatar=el("span","home-suggestion-avatar",(user.display_name||user.username||"ی").slice(0,1)),info=el("div","home-suggestion-info");
        const profileLink=el("button","social-profile-link",user.display_name||user.username);profileLink.type="button";profileLink.addEventListener("click",()=>loadPublicProfile(user.id));info.append(profileLink,el("small","","@"+user.username));
        const follow=el("button","suggest-follow","دنبال‌کردن");follow.type="button";
        follow.onclick=async()=>{if(!signedIn()){toast("برای دنبال‌کردن وارد حساب شو.");return;}follow.disabled=true;try{const result=await request("/api/users/"+encodeURIComponent(user.id)+"/follow",{method:"POST",body:"{}"});follow.textContent=result.status==="pending"?"درخواست شد":"دنبال می‌کنی";}catch(e){follow.disabled=false;toast(e.message);}};
        item.append(avatar,info,follow);list.append(item);
      });
    }catch(e){list.append(el("p","muted","پیشنهادها فعلاً بارگذاری نشدند."));}
  }

  const followListDialog=modal("yasnaFollowListDialog","ارتباطات کاربر","فهرست دنبال‌کننده‌ها و دنبال‌شونده‌ها.");
  const followListContent=el("div","social-results");
  followListDialog.append(followListContent);
  async function openFollowList(userId,kind){
    const title=kind==="followers"?"دنبال‌کننده‌ها":"دنبال‌شونده‌ها";
    followListContent.replaceChildren(el("p","muted","در حال بارگذاری..."));
    openDialog("yasnaFollowListDialog");
    const heading=followListDialog.querySelector("h2");if(heading)heading.textContent=title;
    try{
      const data=await request("/api/users/"+encodeURIComponent(userId)+"/"+kind);
      followListContent.replaceChildren();
      if(!data.users?.length){followListContent.append(el("p","muted",kind==="followers"?"هنوز کسی این حساب را دنبال نمی‌کند.":"این حساب هنوز کسی را دنبال نمی‌کند."));return;}
      data.users.forEach(person=>{
        const item=el("article","social-result"),info=el("button","social-profile-link",(person.display_name||person.username)+" · @"+person.username);
        info.type="button";info.addEventListener("click",()=>{followListDialog.close();loadPublicProfile(person.id);});
        item.append(info);followListContent.append(item);
      });
    }catch(e){followListContent.replaceChildren(el("p","muted",e.message));}
  }

  const analyticsDialog=modal("yasnaAnalyticsDialog","آمار حرفه‌ای حساب","نمای کلی عملکرد محتوا در ۳۰ روز اخیر.");
  const analyticsContent=el("div","social-results");
  analyticsDialog.append(analyticsContent);
  async function loadCreatorAnalytics(){
    analyticsContent.replaceChildren(el("p","muted","در حال محاسبه آمار..."));
    openDialog("yasnaAnalyticsDialog");
    try{
      const data=await request("/api/creator/analytics"),s=data.summary||{};
      analyticsContent.replaceChildren();
      const metrics=[[s.views_count||0,"بازدید کل"],[s.interactions_count||0,"تعامل‌ها"],[s.posts_count||0,"پست‌های منتشرشده"],[s.reels_count||0,"ریلزهای منتشرشده"],[s.followers_count||0,"دنبال‌کننده‌ها"],[s.active_stories_count||0,"استوری‌های فعال"]];
      const grid=el("div","yasna-profile-stats");
      metrics.forEach(([value,label])=>{const cell=el("div","");cell.append(el("strong","",Number(value).toLocaleString("fa-IR")),el("span","",label));grid.append(cell);});
      analyticsContent.append(grid,el("h3","yasna-profile-section-title","بازدید روزانه"));
      const days=data.daily_views||[];
      if(!days.length)analyticsContent.append(el("p","muted","هنوز داده‌ای برای نمایش ثبت نشده است."));
      else days.slice(-14).forEach(day=>analyticsContent.append(el("p","notification-time",new Date(day.day+"T12:00:00").toLocaleDateString("fa-IR")+" · "+Number(day.views).toLocaleString("fa-IR")+" بازدید")));
    }catch(e){analyticsContent.replaceChildren(el("p","muted",e.message));}
  }

  const ownHighlights=el("div","yasna-profile-highlights"),publicHighlights=el("div","yasna-profile-highlights");
  const highlightViewer=modal("yasnaHighlightViewer","هایلایت","استوری‌های ذخیره‌شده در این مجموعه.");
  function showProfileHighlights(container,items){
    container.replaceChildren();
    if(!items?.length){container.append(el("p","muted","هنوز هایلایتی برای نمایش وجود ندارد."));return;}
    items.forEach(h=>{
      const button=el("button","yasna-profile-highlight",h.title||"هایلایت");button.type="button";button.prepend(el("span","yasna-profile-highlight-cover","✦"));
      button.addEventListener("click",()=>{
        highlightViewer.querySelectorAll(".yasna-highlight-content").forEach(n=>n.remove());
        const content=el("div","yasna-highlight-content");content.append(el("h2","",h.title||"هایلایت"));
        (h.stories||[]).forEach(story=>{const item=el("article","yasna-highlight-story");if(story.text)item.append(el("p","",story.text));if(story.media_type){const img=el("img","");img.src="/api/stories/"+encodeURIComponent(story.id)+"/media";img.alt="تصویر استوری";item.append(img);}content.append(item);});
        if(!(h.stories||[]).length)content.append(el("p","muted","این هایلایت خالی است."));
        highlightViewer.append(content);openDialog("yasnaHighlightViewer");
      });
      container.append(button);
    });
  }
  const profileDialog=modal("yasnaProfileDialog","فضای شخصی","پروفایل، رسانه و امنیت حساب تو.");
  profileDialog.classList.add("yasna-profile-dialog");
  const profileHero=el("section","yasna-profile-hero"),profileCover=el("img","yasna-profile-cover"),profileAvatar=el("img","yasna-profile-avatar"),profileIdentity=el("div","yasna-profile-identity"),profileStats=el("div","yasna-profile-stats"),profileBio=el("p","yasna-profile-bio","هنوز معرفی‌ای ثبت نشده است."),profileWebsite=el("a","yasna-profile-website"),profilePosts=el("div","yasna-profile-posts");
  profileAvatar.alt="تصویر نمایه";profileAvatar.src="";profileCover.alt="تصویر کاور";profileCover.hidden=true;
  const editProfileBtn=el("button","primary-button","ویرایش نمایه");editProfileBtn.type="button";editProfileBtn.addEventListener("click",()=>{profileDialog.close();$("#editProfile")?.click();});
  const mediaControls=el("div","yasna-account-tools"),avatarInput=el("input"),coverInput=el("input");
  avatarInput.type="file";avatarInput.accept="image/jpeg,image/png,image/webp";avatarInput.setAttribute("aria-label","انتخاب عکس پروفایل");
  coverInput.type="file";coverInput.accept="image/jpeg,image/png,image/webp";coverInput.setAttribute("aria-label","انتخاب عکس کاور");
  const avatarBtn=el("button","outline-button","تغییر عکس پروفایل"),coverBtn=el("button","outline-button","تغییر کاور"),analyticsBtn=el("button","outline-button","آمار حرفه‌ای"),verifyBtn=el("button","outline-button","تأیید ایمیل"),sessionsBtn=el("button","outline-button","مدیریت نشست‌ها"),exportBtn=el("button","outline-button","خروجی اطلاعات حساب");
  avatarBtn.type=coverBtn.type=analyticsBtn.type=verifyBtn.type=sessionsBtn.type=exportBtn.type="button";
  analyticsBtn.addEventListener("click",loadCreatorAnalytics);
  avatarBtn.onclick=()=>avatarInput.click();coverBtn.onclick=()=>coverInput.click();
  async function uploadProfileImage(file,kind){
    if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>3*1024*1024){toast("فقط JPG، PNG یا WebP تا ۳ مگابایت مجاز است.");return;}
    try{const mediaBase64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.onerror=reject;reader.readAsDataURL(file)});
      await request("/api/profile/media",{method:"POST",body:JSON.stringify({kind,mediaType:file.type,mediaBase64})});
      if(kind==="avatar"){profileAvatar.src="/api/users/"+encodeURIComponent(window.__yasnaOwnId)+"/avatar?v="+Date.now();}else{profileCover.src="/api/users/"+encodeURIComponent(window.__yasnaOwnId)+"/cover?v="+Date.now();profileCover.hidden=false;}
      toast(kind==="avatar"?"عکس پروفایل به‌روزرسانی شد.":"کاور پروفایل به‌روزرسانی شد.");
    }catch(e){toast(e.message);}
  }
  avatarInput.addEventListener("change",()=>uploadProfileImage(avatarInput.files?.[0],"avatar"));
  coverInput.addEventListener("change",()=>uploadProfileImage(coverInput.files?.[0],"cover"));
  verifyBtn.onclick=async()=>{try{const d=await request("/api/auth/verify-email",{method:"POST",body:"{}"});toast(d.message||"پیوند تأیید ارسال شد.");}catch(e){toast(e.message);}};
  sessionsBtn.onclick=async()=>{try{const d=await request("/api/account/sessions"),lines=(d.sessions||[]).map((s,i)=>(i+1)+") "+(s.is_current?"این دستگاه":"نشست دیگر")+" · "+new Date(s.created_at).toLocaleString("fa-IR")+" · "+s.id);if(!lines.length)return toast("نشست فعالی پیدا نشد.");const choice=prompt("نشست‌ها:\n"+lines.join("\n")+"\nبرای خروج از نشست دیگر، شماره آن را وارد کن:");if(!choice)return;const s=d.sessions[Number(choice)-1];if(!s||s.is_current)return toast("شماره نشست معتبر نیست یا نشست فعلی را نمی‌توان از اینجا بست.");await request("/api/account/sessions/"+encodeURIComponent(s.id),{method:"DELETE",body:"{}"});toast("نشست انتخاب‌شده بسته شد.");}catch(e){toast(e.message);}};
  exportBtn.onclick=()=>{if(!confirm("خروجی اطلاعات غیرمحرمانه حساب‌ها دانلود شود؟ این فایل جایگزین پشتیبان کامل پایگاه داده نیست."))return;window.open("/api/admin/data-export","_blank","noopener");};
  mediaControls.append(avatarInput,coverInput,avatarBtn,coverBtn,analyticsBtn,verifyBtn,sessionsBtn,exportBtn);
  profileIdentity.append(el("h2","","کاربر یسناگرام"),el("p","muted","@username"));profileHero.append(profileCover,profileAvatar,profileIdentity,editProfileBtn);
  profileDialog.append(profileHero,mediaControls,profileStats,profileBio,profileWebsite,el("h3","yasna-profile-section-title","هایلایت‌ها"),ownHighlights,el("h3","yasna-profile-section-title","نوشته‌های من"),profilePosts);
  async function loadOwnProfile(){
    if(!signedIn()){toast("برای دیدن پروفایل وارد حساب شو.");$("#authOpen")?.click();return;}
    openDialog("yasnaProfileDialog");profilePosts.replaceChildren(el("p","muted","در حال دریافت نوشته‌ها..."));
    try{
      const [me,posts]=await Promise.all([request("/api/auth/me"),request("/api/posts")]);
      const u=me.user||{},mine=(posts.posts||[]).filter(p=>String(p.user_id)===String(u.id)),profileData=u.id?await request("/api/users/"+encodeURIComponent(u.id)): {},highlightData=u.id?await request("/api/highlights/"+encodeURIComponent(u.id)).catch(()=>({highlights:[]})): {highlights:[]};
      window.__yasnaOwnId=u.id;profileAvatar.src="/api/users/"+encodeURIComponent(u.id)+"/avatar?v="+Date.now();profileCover.src="/api/users/"+encodeURIComponent(u.id)+"/cover?v="+Date.now();profileCover.hidden=false;profileCover.onerror=()=>{profileCover.hidden=true;};profileAvatar.onerror=()=>{profileAvatar.removeAttribute("src");profileAvatar.alt=(u.displayName||u.username||"ی").slice(0,1);};
      profileIdentity.replaceChildren(el("h2","",u.displayName||u.username||"کاربر یسناگرام"),el("p","muted","@"+(u.username||"")));
      profileBio.textContent=u.bio||"هنوز معرفی‌ای ثبت نکرده‌ای.";profileWebsite.replaceChildren();profileWebsite.hidden=true;if(profileData.user?.website){try{const link=new URL(profileData.user.website);if(["http:","https:"].includes(link.protocol)){profileWebsite.href=link.href;profileWebsite.target="_blank";profileWebsite.rel="noopener noreferrer";profileWebsite.textContent=link.hostname;profileWebsite.hidden=false;}}catch{}}verifyBtn.hidden=!!u.emailVerified;exportBtn.hidden=!u.isAdmin;
      profileStats.replaceChildren();
      const ownCounts=profileData.user||{};
      [[ownCounts.posts_count??mine.length,"نوشته",null],[ownCounts.followers_count||0,"دنبال‌کننده","followers"],[ownCounts.following_count||0,"دنبال‌شونده","following"]].forEach(([n,l,kind])=>{
        const cell=kind?el("button","profile-stat-button"):el("div","");
        if(kind){cell.type="button";cell.addEventListener("click",()=>openFollowList(u.id,kind));}
        cell.append(el("strong","",String(n)),el("span","",l));profileStats.append(cell);
      });
      showProfileHighlights(ownHighlights,highlightData.highlights||[]);
      profilePosts.replaceChildren();
      if(!mine.length){profilePosts.append(el("div","yasna-profile-empty","هنوز نوشته‌ای منتشر نکرده‌ای. از صفحهٔ خانه اولین نوشته‌ات را بساز."));return;}
      mine.sort((a,b)=>{if(a.pinned_at&&!b.pinned_at)return -1;if(!a.pinned_at&&b.pinned_at)return 1;return new Date(b.created_at)-new Date(a.created_at);}).forEach(p=>{
         const card=el("article","yasna-profile-post"),top=el("div","yasna-profile-post-top");
         if(p.pinned_at)top.append(el("span","yasna-pinned-label","📌 سنجاق‌شده"));
         const pin=el("button","yasna-pin-post",p.pinned_at?"برداشتن سنجاق":"سنجاق‌کردن");pin.type="button";pin.disabled=false;
         pin.addEventListener("click",async()=>{pin.disabled=true;try{await request("/api/posts/"+encodeURIComponent(p.id)+"/pin",{method:"PUT",body:JSON.stringify({pinned:!p.pinned_at})});toast(p.pinned_at?"سنجاق برداشته شد.":"پست در پروفایل سنجاق شد.");await loadOwnProfile();}catch(e){toast(e.message);pin.disabled=false;}});
         top.append(pin);card.append(top,el("p","",p.body||"نوشتهٔ تصویری"),el("small","",new Date(p.created_at).toLocaleDateString("fa-IR")+" · ♥ "+(p.likes_count||0)));profilePosts.append(card);
       });
    }catch(e){profilePosts.replaceChildren(el("p","muted",e.message));}
  }
  window.YasnaGramOpenProfile=loadOwnProfile;
  const publicProfileDialog=modal("yasnaPublicProfileDialog","نمایه کاربر","اطلاعات و نوشته‌های عمومی این حساب.");
  publicProfileDialog.classList.add("yasnaPublicProfileDialog");
  const publicProfileHero=el("section","yasna-profile-hero"),publicProfileAvatar=el("img","yasna-profile-avatar"),publicProfileIdentity=el("div","yasna-profile-identity"),publicProfileStats=el("div","yasna-profile-stats"),publicProfileBio=el("p","yasna-profile-bio",""),publicProfilePosts=el("div","yasna-profile-posts"),publicFollow=el("button","primary-button","دنبال‌کردن"),publicVerify=el("button","outline-button","تأیید حساب");
  publicFollow.type=publicVerify.type="button";publicProfileAvatar.alt="تصویر نمایه";publicProfileHero.append(publicProfileAvatar,publicProfileIdentity,publicFollow,publicVerify);
  publicProfileDialog.append(publicProfileHero,publicProfileStats,publicProfileBio,el("h3","yasna-profile-section-title","هایلایت‌ها"),publicHighlights,el("h3","yasna-profile-section-title","نوشته‌های عمومی"),publicProfilePosts);
  let publicProfileUser=null;
  async function loadPublicProfile(userId){
    openDialog("yasnaPublicProfileDialog");publicProfilePosts.replaceChildren(el("p","muted","در حال دریافت نمایه..."));
    try{
      const [data,me,highlightData]=await Promise.all([request("/api/users/"+encodeURIComponent(userId)),signedIn()?request("/api/auth/me"):Promise.resolve({user:null}),request("/api/highlights/"+encodeURIComponent(userId)).catch(()=>({highlights:[]}))]),u=data.user||{};publicProfileUser=u;
      publicProfileAvatar.src="/api/users/"+encodeURIComponent(u.id)+"/avatar?v="+Date.now();publicProfileAvatar.onerror=()=>{publicProfileAvatar.removeAttribute("src");publicProfileAvatar.alt=(u.display_name||u.username||"ی").slice(0,1);};
      const publicName=el("h2","",u.display_name||u.username);if(u.is_verified){const verified=el("span","verified-badge","✓");verified.title="حساب تأییدشده";publicName.append(verified);}publicProfileIdentity.replaceChildren(publicName,el("p","muted","@"+u.username));
      publicProfileBio.textContent=data.private?"این حساب خصوصی است. برای دیدن نوشته‌ها درخواست دنبال‌کردن بفرست.":(u.bio||"هنوز معرفی‌ای ثبت نشده است.");
      showProfileHighlights(publicHighlights,highlightData.highlights||[]);
      publicProfileStats.replaceChildren();
      [[u.posts_count||0,"نوشته",null],[u.followers_count||0,"دنبال‌کننده","followers"],[u.following_count||0,"دنبال‌شونده","following"]].forEach(([n,l,kind])=>{
        const cell=kind?el("button","profile-stat-button"):el("div","");
        if(kind){cell.type="button";cell.addEventListener("click",()=>openFollowList(u.id,kind));}
        cell.append(el("strong","",String(n)),el("span","",l));publicProfileStats.append(cell);
      });
      publicVerify.hidden=!me.user?.isAdmin;
      publicVerify.textContent=u.is_verified?"لغو نشان تأیید":"تأیید حساب";
      publicVerify.onclick=async()=>{try{const result=await request("/api/admin/users/"+encodeURIComponent(u.id)+"/verification",{method:"PUT",body:JSON.stringify({verified:!u.is_verified})});toast(result.user.is_verified?"نشان تأیید فعال شد.":"نشان تأیید برداشته شد.");await loadPublicProfile(u.id);}catch(e){toast(e.message);}};
      publicFollow.hidden=!signedIn()||!u.id||String(me.user?.id)===String(u.id);
      let followStatus=u.follow_status||"none";
      const updateFollowButton=()=>{
        publicFollow.disabled=false;
        publicFollow.textContent=followStatus==="accepted"?"✓ دنبال می‌کنی · لغو":followStatus==="pending"?"درخواست ارسال شده · لغو":"دنبال‌کردن";
        publicFollow.classList.toggle("following",followStatus==="accepted");
      };
      updateFollowButton();
      publicFollow.onclick=async()=>{
        if(!publicProfileUser)return;
        publicFollow.disabled=true;
        try{
          if(followStatus==="none"){
            const result=await request("/api/users/"+encodeURIComponent(publicProfileUser.id)+"/follow",{method:"POST",body:"{}"});
            followStatus=result.status||"accepted";
            toast(followStatus==="pending"?"درخواست دنبال‌کردن ارسال شد.":"این حساب را دنبال می‌کنی.");
          }else{
            const message=followStatus==="pending"?"درخواست دنبال‌کردن لغو شود؟":"دیگر این حساب را دنبال نکنی؟";
            if(!confirm(message)){publicFollow.disabled=false;return;}
            await request("/api/users/"+encodeURIComponent(publicProfileUser.id)+"/follow",{method:"DELETE",body:"{}"});
            followStatus="none";
            toast("دنبال‌کردن لغو شد.");
          }
          updateFollowButton();
        }catch(e){publicFollow.disabled=false;toast(e.message);}
      };
      publicProfilePosts.replaceChildren();
      if(data.private){publicProfilePosts.append(el("div","yasna-profile-empty","این نمایه خصوصی است."));return;}
      if(!data.posts?.length){publicProfilePosts.append(el("div","yasna-profile-empty","هنوز نوشته عمومی منتشر نشده است."));return;}
      data.posts.forEach(p=>{const card=el("article","yasna-profile-post");if(p.pinned_at)card.append(el("span","yasna-pinned-label","📌 سنجاق‌شده"));card.append(el("p","",p.body||"نوشته تصویری"),el("small","","♥ "+(p.likes_count||0)+" · "+new Date(p.created_at).toLocaleDateString("fa-IR")));publicProfilePosts.append(card);});
    }catch(e){publicProfilePosts.replaceChildren(el("p","muted",e.message));}
  }

  setInterval(()=>{if(document.visibilityState==="visible"&&signedIn()){request("/api/notifications").then(data=>{const unread=(data.notifications||[]).filter(n=>!n.read_at).length;document.querySelectorAll('[data-open-social="notifications"]').forEach(b=>{b.dataset.unread=String(unread);b.setAttribute("aria-label",unread?"اعلان‌ها، "+unread+" خوانده‌نشده":"اعلان‌ها");});}).catch(()=>{});}},15000);
  loadHomeSuggestions();
  function openSocialSection(section){
    if(section==="explore"){openDialog("exploreDialog");loadExplore(search.value);}
    if(section==="messages"){if(!signedIn())return toast("ابتدا وارد حساب شو.");openDialog("messagesDialog");loadConversations();}
    if(section==="notifications"){if(!signedIn())return toast("ابتدا وارد حساب شو.");openDialog("notificationsDialog");loadNotifications();}
    if(section==="requests"){if(!signedIn())return toast("ابتدا وارد حساب شو.");openDialog("requestsDialog");loadRequests();}
    if(section==="reels")$(".reel-nav-button")?.click();
    if(section==="profile")loadOwnProfile();
  }
  document.querySelectorAll("[data-open-social]").forEach(b=>b.addEventListener("click",()=>openSocialSection(b.dataset.openSocial)));
  $("[data-mobile-home]")?.addEventListener("click",()=>{document.querySelector('[data-filter="all"]')?.click();window.scrollTo({top:0,behavior:"smooth"});});
  search.addEventListener("input",()=>loadExplore(search.value.trim()));
  let exploreSort="popular";
  popular.addEventListener("click",async()=>{
    exploreSort=exploreSort==="popular"?"recent":"popular";
    popular.textContent=exploreSort==="popular"?"نمایش تازه‌ترین پست‌ها":"نمایش پست‌های محبوب";
    search.value="";
    topicBar.querySelectorAll("button").forEach((x,i)=>x.classList.toggle("active",i===0));
    await loadTrending(exploreSort);
  });
})();