(() => {
  "use strict";
  const $ = (s, root=document) => root.querySelector(s);
  const el = (tag, cls, text) => { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; };
  const signedIn = () => $("#authOpen")?.textContent === "حساب من";
  const request = async (url, options={}) => {
    const response=await fetch(url,{credentials:"same-origin",...options,headers:{"content-type":"application/json",...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||"درخواست انجام نشد.");
    return data;
  };
  const toast = message => { const n=$("#toast"); if(n){n.textContent=message;n.classList.add("show");setTimeout(()=>n.classList.remove("show"),2600);} };

  const overlay=el("section","yasna-call-overlay");
  overlay.hidden=true;overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");overlay.setAttribute("aria-label","تماس یسناگرام");
  const callCard=el("div","yasna-call-card"),callHeader=el("header","yasna-call-header"),callTitle=el("strong","","تماس یسناگرام"),callState=el("p","yasna-call-state","در حال اتصال...");
  const remoteVideo=el("video","yasna-call-remote-video"),localVideo=el("video","yasna-call-local-video"),remoteAudio=el("audio","yasna-call-remote-audio");
  remoteVideo.autoplay=true;remoteVideo.playsInline=true;localVideo.autoplay=true;localVideo.muted=true;localVideo.playsInline=true;remoteAudio.autoplay=true;
  const controls=el("div","yasna-call-controls"),muteButton=el("button","yasna-call-control","میکروفون"),cameraButton=el("button","yasna-call-control","دوربین"),endButton=el("button","yasna-call-control danger","پایان تماس");
  muteButton.type=cameraButton.type=endButton.type="button";controls.append(muteButton,cameraButton,endButton);
  callHeader.append(callTitle,callState);callCard.append(callHeader,remoteVideo,remoteAudio,localVideo,controls);overlay.append(callCard);document.body.append(overlay);

  const incoming=el("section","yasna-incoming-call");incoming.hidden=true;incoming.setAttribute("role","dialog");incoming.setAttribute("aria-modal","true");
  const incomingCard=el("div","yasna-incoming-card"),incomingTitle=el("strong","","تماس ورودی"),incomingInfo=el("p","","");
  const incomingActions=el("div","yasna-incoming-actions"),acceptButton=el("button","yasna-call-control accept","پاسخ"),declineButton=el("button","yasna-call-control danger","رد تماس");
  acceptButton.type=declineButton.type="button";incomingActions.append(acceptButton,declineButton);incomingCard.append(incomingTitle,incomingInfo,incomingActions);incoming.append(incomingCard);document.body.append(incoming);

  let active=null, incomingCall=null, pollTimer=null, incomingTimer=null, lastIncomingId="", handledCandidates=new Set();
  let rtcConfig={iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun.cloudflare.com:3478"}]};
  function setCallState(value){callState.textContent=value;}
  function showCall(name,kind,state){
    callTitle.textContent=(kind==="video"?"تماس تصویری با ":"تماس صوتی با ")+(name||"کاربر یسناگرام");
    setCallState(state||"در حال اتصال...");
    remoteVideo.hidden=kind!=="video";localVideo.hidden=kind!=="video";remoteAudio.hidden=kind==="video";
    overlay.hidden=false;
  }
  function stopMedia(){
    if(!active)return;
    try{active.pc?.close();}catch{}
    active.local?.getTracks().forEach(track=>track.stop());
    if(active.remote){active.remote.getTracks().forEach(track=>track.stop());}
    remoteVideo.srcObject=null;localVideo.srcObject=null;remoteAudio.srcObject=null;
  }
  function cleanup(){
    if(pollTimer)clearInterval(pollTimer);pollTimer=null;
    stopMedia();active=null;handledCandidates=new Set();overlay.hidden=true;
    incoming.hidden=true;incomingCall=null;
  }
  function setTrackEnabled(kind,enabled){
    if(!active?.local)return;
    active.local.getTracks().filter(track=>track.kind===kind).forEach(track=>track.enabled=enabled);
  }
  muteButton.onclick=()=>{
    if(!active?.local)return;
    const track=active.local.getAudioTracks()[0];if(!track)return;
    track.enabled=!track.enabled;muteButton.textContent=track.enabled?"میکروفون":"میکروفون خاموش";muteButton.classList.toggle("is-off",!track.enabled);
  };
  cameraButton.onclick=()=>{
    if(!active?.local)return;
    const track=active.local.getVideoTracks()[0];if(!track)return;
    track.enabled=!track.enabled;cameraButton.textContent=track.enabled?"دوربین":"دوربین خاموش";cameraButton.classList.toggle("is-off",!track.enabled);
  };
  async function endCall(notify=true){
    const id=active?.id;
    if(notify&&id)try{await request("/api/calls/"+encodeURIComponent(id)+"/end",{method:"POST",body:"{}"});}catch{}
    cleanup();
  }
  endButton.onclick=()=>endCall(true);
  async function createPeer(callType){
    const pc=new RTCPeerConnection(rtcConfig);
    const local=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:callType==="video"?{width:{ideal:1280},height:{ideal:720},facingMode:"user"}:false});
    const remote=new MediaStream();
    local.getTracks().forEach(track=>pc.addTrack(track,local));
    pc.ontrack=event=>{
      (event.streams?.[0]?.getTracks()||[event.track]).forEach(track=>{if(!remote.getTracks().some(t=>t.id===track.id))remote.addTrack(track);});
      if(callType==="video"){remoteVideo.srcObject=remote;remoteVideo.play().catch(()=>{});}
      else{remoteAudio.srcObject=remote;remoteAudio.play().catch(()=>{});}
    };
    pc.onconnectionstatechange=()=>{
      if(!active||active.pc!==pc)return;
      if(pc.connectionState==="connected")setCallState("متصل");
      else if(pc.connectionState==="connecting")setCallState("در حال برقراری ارتباط...");
      else if(pc.connectionState==="failed"){setCallState("اتصال برقرار نشد؛ شبکه را بررسی کن.");}
      else if(pc.connectionState==="disconnected")setCallState("ارتباط ناپایدار است...");
    };
    pc.oniceconnectionstatechange=()=>{
      if(pc.iceConnectionState==="failed")setCallState("اتصال شبکه ناموفق بود. ممکن است سرور TURN لازم باشد.");
    };
    localVideo.srcObject=local;
    return {pc,local,remote};
  }
  async function sendCandidate(candidate){
    if(!active||!candidate)return;
    const value=candidate.toJSON?candidate.toJSON():candidate;
    if(!active.id){active.pendingCandidates.push(value);return;}
    try{await request("/api/calls/"+encodeURIComponent(active.id)+"/candidates",{method:"POST",body:JSON.stringify({candidate:value})});}
    catch(e){setCallState(e.message);}
  }
  async function flushPendingCandidates(){
    if(!active?.id||!active.pendingCandidates?.length)return;
    const queued=active.pendingCandidates.splice(0);
    for(const candidate of queued){try{await request("/api/calls/"+encodeURIComponent(active.id)+"/candidates",{method:"POST",body:JSON.stringify({candidate})});}catch(e){setCallState(e.message);}}
  }
  async function applyRemoteCandidates(items){
    if(!active?.pc?.remoteDescription)return;
    for(const item of items||[]){
      if(handledCandidates.has(item.id))continue;
      handledCandidates.add(item.id);
      try{await active.pc.addIceCandidate(new RTCIceCandidate(item.candidate));}catch(e){console.warn("ICE candidate rejected",e);}
    }
  }
  function startPolling(){
    if(pollTimer)clearInterval(pollTimer);
    pollTimer=setInterval(async()=>{
      if(!active?.id)return;
      try{
        const data=await request("/api/calls/"+encodeURIComponent(active.id));
        const call=data.call;
        if(["ended","declined","missed"].includes(call.status)){
          setCallState(call.status==="declined"?"تماس رد شد.":call.status==="missed"?"پاسخی دریافت نشد.":"تماس پایان یافت.");
          const message=call.status==="declined"?"تماس توسط مخاطب رد شد.":call.status==="missed"?"مخاطب پاسخ نداد.":"تماس پایان یافت.";
          toast(message);setTimeout(cleanup,900);return;
        }
        if(active.role==="caller"&&call.answer&&!active.pc.remoteDescription){
          await active.pc.setRemoteDescription(new RTCSessionDescription(call.answer));
          setCallState("در حال اتصال...");
        }
        await applyRemoteCandidates(data.candidates);
      }catch(e){setCallState(e.message);}
    },1400);
  }
  async function startCall(callType){
    const conversation=window.YasnaGramActiveConversation?.();
    if(!conversation?.id){toast("ابتدا یک گفت‌وگوی خصوصی را انتخاب کن.");return;}
    if(Number(conversation.memberCount)!==2){toast("تماس فقط در گفت‌وگوی دونفره فعال است.");return;}
    if(!signedIn()){toast("برای تماس ابتدا وارد حساب شو.");return;}
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection){toast("تماس فقط در مرورگر به‌روز و اتصال امن HTTPS پشتیبانی می‌شود.");return;}
    if(active)return;
    try{
      const config=await request("/api/calls/config");
      if(config.rtcConfig?.iceServers?.length)rtcConfig=config.rtcConfig;
      const media=await createPeer(callType);
      active={...media,id:null,role:"caller",type:callType,name:conversation.name,pendingCandidates:[]};
      showCall(conversation.name,callType,"در حال تماس گرفتن...");
      media.pc.onicecandidate=event=>{if(event.candidate)sendCandidate(event.candidate);};
      const offer=await media.pc.createOffer();await media.pc.setLocalDescription(offer);
      const result=await request("/api/conversations/"+encodeURIComponent(conversation.id)+"/calls",{method:"POST",body:JSON.stringify({callType,offer:media.pc.localDescription.toJSON()})});
      active.id=result.callId;
      await flushPendingCandidates();
      startPolling();
      toast("در حال برقراری تماس...");
    }catch(e){await endCall(false);toast(e.name==="NotAllowedError"?"اجازه دسترسی به دوربین یا میکروفون داده نشد.":e.message||"شروع تماس ممکن نشد.");}
  }
  async function acceptIncoming(){
    if(!incomingCall||active)return;
    const call=incomingCall;incoming.hidden=true;
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection){toast("برای پاسخ به تماس، مرورگر امن و به‌روز لازم است.");incoming.hidden=false;return;}
    try{
      const config=await request("/api/calls/config");
      if(config.rtcConfig?.iceServers?.length)rtcConfig=config.rtcConfig;
      const data=await request("/api/calls/"+encodeURIComponent(call.id));
      const media=await createPeer(call.call_type);
      active={...media,id:call.id,role:"callee",type:call.call_type,name:call.caller_name};
      showCall(call.caller_name,call.call_type,"در حال پاسخ...");
      media.pc.onicecandidate=event=>{if(event.candidate)sendCandidate(event.candidate);};
      await media.pc.setRemoteDescription(new RTCSessionDescription(data.call.offer));
      await applyRemoteCandidates(data.candidates);
      const answer=await media.pc.createAnswer();await media.pc.setLocalDescription(answer);
      await request("/api/calls/"+encodeURIComponent(call.id)+"/answer",{method:"POST",body:JSON.stringify({answer:media.pc.localDescription.toJSON()})});
      incomingCall=null;startPolling();
    }catch(e){
      if(active)await endCall(true);
      else{try{await request("/api/calls/"+encodeURIComponent(call.id)+"/decline",{method:"POST",body:"{}"});}catch{}incomingCall=null;incoming.hidden=true;}
      toast(e.name==="NotAllowedError"?"اجازه دسترسی به دوربین یا میکروفون داده نشد.":e.message||"پاسخ به تماس ممکن نشد.");
    }
  }
  acceptButton.onclick=acceptIncoming;
  declineButton.onclick=async()=>{
    if(!incomingCall)return;
    const id=incomingCall.id;incoming.hidden=true;incomingCall=null;
    try{await request("/api/calls/"+encodeURIComponent(id)+"/decline",{method:"POST",body:"{}"});}catch(e){toast(e.message);}
  };
  window.YasnaGramStartCall=startCall;

  async function pollIncoming(){
    if(!signedIn()||active||!document.visibilityState||document.visibilityState==="hidden")return;
    try{
      const data=await request("/api/calls/incoming"),call=data.call;
      if(!call){if(!incomingCall)lastIncomingId="";return;}
      if(call.id===lastIncomingId||incomingCall)return;
      lastIncomingId=call.id;incomingCall=call;
      incomingTitle.textContent=call.call_type==="video"?"تماس تصویری ورودی":"تماس صوتی ورودی";
      incomingInfo.textContent=(call.caller_name||call.username||"یک کاربر")+" با تو تماس می‌گیرد.";
      incoming.hidden=false;
    }catch{}
  }
  incomingTimer=setInterval(pollIncoming,2200);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")pollIncoming();});
  window.addEventListener("beforeunload",()=>{if(active?.id)navigator.sendBeacon("/api/calls/"+encodeURIComponent(active.id)+"/end",new Blob(["{}"],{type:"application/json"}));cleanup();});
})();