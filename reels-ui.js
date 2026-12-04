(() => {
  const $ = (s, root=document) => root.querySelector(s);
  const el = (tag, cls, text) => { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; };
  const toast = msg => { const n=$("#toast"); if(n){n.textContent=msg;n.classList.add("show");setTimeout(()=>n.classList.remove("show"),2600);} };
  const style = document.createElement("style");
  style.textContent = `
    .reels-dialog{width:min(720px,96vw);height:min(88vh,900px);max-height:92vh;padding:0;border:1px solid var(--line);border-radius:20px;background:var(--surface);color:var(--text);overflow:hidden}
    .reels-dialog::backdrop{background:#10101bcc;backdrop-filter:blur(5px)}
    .reels-head{height:60px;display:flex;align-items:center;justify-content:space-between;padding:10px 16px;border-bottom:1px solid var(--line)}
    .reels-head h2{font-size:17px;margin:0}.reels-head-actions{display:flex;gap:8px;align-items:center}
    .reels-scroll{height:calc(100% - 60px);overflow-y:auto;scroll-snap-type:y mandatory;background:#101018}
    .reel-card{min-height:100%;height:100%;position:relative;display:grid;place-items:center;scroll-snap-align:start;background:#111;overflow:hidden}
    .reel-card video{width:100%;height:100%;max-height:calc(88vh - 60px);object-fit:contain;background:#090909}
    .reel-overlay{position:absolute;inset:auto 0 0;padding:55px 18px 22px;background:linear-gradient(transparent,#000b);color:white;display:flex;align-items:end;justify-content:space-between;gap:15px;pointer-events:none}
    .reel-info{min-width:0}.reel-info strong{font-size:14px}.reel-info p{font-size:13px;margin:5px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
    .reel-actions{display:grid;gap:9px;pointer-events:auto}.reel-actions button{border:1px solid #ffffff55;border-radius:20px;background:#1119;color:white;padding:9px 11px;font-size:12px}
    .reel-actions button.liked{color:#ff789b}.reel-empty{color:white;text-align:center;padding:35px 20px}
    .reel-upload{padding:14px;background:var(--surface);border-bottom:1px solid var(--line);display:grid;gap:9px}
    .reel-upload input,.reel-upload textarea{width:100%;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--text);font:inherit}
    .reel-upload small{font-size:11px;color:var(--muted)}
    .reel-admin{padding:14px;background:var(--surface);color:var(--text);display:grid;gap:10px}
    .reel-admin-item{padding:10px;border:1px solid var(--line);border-radius:12px;display:grid;gap:8px}
    .reel-admin-item video{width:100%;max-height:280px;background:#111}
    .reel-admin-actions{display:flex;gap:8px}
    .reel-admin-actions button{border:0;border-radius:9px;padding:8px 12px;background:var(--primary);color:white}
    .reel-admin-actions button.reject{background:#b53f5c}
    .reel-comment-panel{position:absolute;inset:0;background:var(--surface);color:var(--text);z-index:2;padding:18px;display:flex;flex-direction:column}
    .reel-comment-list{flex:1;overflow:auto}.reel-comment-list p{font-size:13px;border-bottom:1px solid var(--line);padding:7px 0}
    .reel-comment-form{display:flex;gap:8px}.reel-comment-form input{flex:1;min-width:0;padding:9px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--text)}
    .reel-comment-form button{border:0;border-radius:9px;background:var(--primary);color:white;padding:8px 12px}
    .reels-dialog .close-button{background:#222;color:white;border-color:#555}
    .reel-nav-button{width:100%;text-align:right;border:0;background:transparent;color:var(--muted);padding:12px 15px;border-radius:12px;font-weight:700}
    .reel-nav-button.active,.reel-nav-button:hover{background:var(--soft);color:var(--primary)}
    .reel-nav-button span{display:inline-block;width:29px;font-size:18px}
    @media(max-width:700px){.reels-dialog{width:100vw;height:100dvh;max-height:100dvh;border:0;border-radius:0}.reel-card video{max-height:calc(100dvh - 60px)}.reel-nav-button{padding:9px;font-size:12px}}
  `;
  document.head.append(style);

  const dialog=el("dialog","reels-dialog");
  dialog.innerHTML = `
    <header class="reels-head"><h2>🎬 ریلز یسناگرام</h2><div class="reels-head-actions"><button type="button" class="outline-button" id="reelUploadOpen">＋ ساخت ریلز</button><button type="button" class="close-button" id="reelClose" aria-label="بستن">×</button></div></header>
    <section class="reel-upload" id="reelUpload" hidden>
      <strong>انتشار ریلز جدید</strong>
      <input id="reelFile" type="file" accept="video/mp4,video/webm">
      <textarea id="reelCaption" maxlength="180" rows="2" placeholder="برای ویدئوت توضیح بنویس..."></textarea>
      <small>MP4 یا WebM، حداکثر ۸ مگابایت و ۶۰ ثانیه. همه ویدئوها قبل از انتشار در صف بررسی مدیر قرار می‌گیرند.</small>
      <button type="button" class="primary-button" id="reelUploadSubmit">ارسال برای بررسی</button>
    </section>
    <section class="reels-scroll" id="reelFeed"><div class="reel-empty">در حال دریافت ریلزها...</div></section>
    <section class="reel-admin" id="reelAdmin" hidden></section>
  `;
  document.body.append(dialog);
  const nav=$(".side-nav");
  if(nav){const b=el("button","reel-nav-button","");b.innerHTML="<span>▶</span> ریلز";b.type="button";b.addEventListener("click",openReels);nav.append(b);}
  const mobile=$(".mobile-footer");
  if(mobile){const b=el("button","reel-nav-button","▶ ریلز");b.type="button";b.addEventListener("click",openReels);mobile.prepend(b);}

  let isAdmin=false, signedIn=false, feed=[];
  async function json(url,options={}) {
    const res=await fetch(url,{credentials:"same-origin",...options});
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(data.error||"درخواست انجام نشد.");
    return data;
  }
  async function checkUser(){
    try{const data=await json("/api/auth/me");signedIn=!!data.authenticated;isAdmin=!!data.user?.isAdmin;}catch{signedIn=false;isAdmin=false;}
  }
  async function openReels(){
    if(!dialog.open)dialog.showModal();
    $("#reelUpload").hidden=true;$("#reelAdmin").hidden=true;
    await checkUser();await loadFeed();
  }
  $("#reelClose").addEventListener("click",()=>dialog.close());
  $("#reelUploadOpen").addEventListener("click",()=>{
    if(!signedIn){toast("برای ساخت ریلز ابتدا وارد حساب شو.");$("#authOpen")?.click();return;}
    $("#reelUpload").hidden=!$("#reelUpload").hidden;
  });

  async function loadFeed(){
    const root=$("#reelFeed");root.replaceChildren();
    try{
      const data=await json("/api/reels");feed=data.reels||[];
      if(!feed.length){const empty=el("div","reel-empty","هنوز ریلزی منتشر نشده است. اولین ریلز را ارسال کن!");root.append(empty);return;}
      feed.forEach(reel=>{
        const card=el("article","reel-card"),video=el("video");
        video.src="/api/reels/"+encodeURIComponent(reel.id)+"/video";video.controls=true;video.playsInline=true;video.loop=true;video.muted=true;video.preload="metadata";
        const overlay=el("div","reel-overlay"),info=el("div","reel-info");
        info.append(el("strong","", "@"+reel.username+" · "+(reel.display_name||reel.username)));
        if(reel.caption)info.append(el("p","",reel.caption));
        const actions=el("div","reel-actions"),like=el("button","", (reel.liked?"♥ ":"♡ ")+reel.likes_count+" پسند");
        if(reel.liked)like.classList.add("liked");
        like.addEventListener("click",async()=>{
          if(!signedIn){toast("برای پسندیدن وارد حساب شو.");return;}
          try{const d=await json("/api/reels/"+reel.id+"/likes",{method:reel.liked?"DELETE":"POST"});reel.liked=d.liked;reel.likes_count=d.likes;like.textContent=(reel.liked?"♥ ":"♡ ")+d.likes+" پسند";like.classList.toggle("liked",reel.liked);}catch(e){toast(e.message);}
        });
        const comment=el("button","","◯ "+reel.comments_count+" دیدگاه");comment.addEventListener("click",()=>showComments(card,reel));
        actions.append(like,comment);overlay.append(info,actions);card.append(video,overlay);root.append(card);
      });
      const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{const v=$("video",entry.target);if(entry.isIntersecting){v?.play().catch(()=>{});}else v?.pause();}),{root,threshold:.65});
      root.querySelectorAll(".reel-card").forEach(card=>observer.observe(card));
    }catch(e){root.append(el("div","reel-empty",e.message));}
  }
  async function showComments(card,reel){
    const panel=el("section","reel-comment-panel"),head=el("div","","دیدگاه‌ها");
    const close=el("button","close-button","×");close.type="button";close.addEventListener("click",()=>panel.remove());head.append(close);
    const list=el("div","reel-comment-list","در حال بارگذاری...");
    const form=el("form","reel-comment-form"),input=el("input"),send=el("button","","ارسال");input.placeholder="دیدگاه بنویس...";send.type="submit";form.append(input,send);
    form.addEventListener("submit",async e=>{e.preventDefault();if(!signedIn){toast("برای دیدگاه گذاشتن وارد حساب شو.");return;}const body=input.value.trim();if(!body)return;try{await json("/api/reels/"+reel.id+"/comments",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({body})});input.value="";await loadComments();}catch(err){toast(err.message);}});
    async function loadComments(){try{const d=await json("/api/reels/"+reel.id+"/comments");list.replaceChildren();(d.comments||[]).forEach(c=>{const p=el("p","");p.append(el("strong","",c.display_name||c.username),document.createTextNode(" "+c.body));list.append(p);});reel.comments_count=(d.comments||[]).length;}catch(e){list.textContent=e.message;}}
    panel.append(head,list,form);card.append(panel);await loadComments();
  }

  $("#reelUploadSubmit").addEventListener("click",async()=>{
    if(!signedIn){toast("ابتدا وارد حساب شو.");return;}
    const file=$("#reelFile").files[0],caption=$("#reelCaption").value.trim(),button=$("#reelUploadSubmit");
    if(!file){toast("ابتدا یک ویدئو انتخاب کن.");return;}
    if(!["video/mp4","video/webm"].includes(file.type)){toast("فقط MP4 یا WebM انتخاب کن.");return;}
    if(file.size>8*1024*1024){toast("حجم ویدئو باید حداکثر ۸ مگابایت باشد.");return;}
    const url=URL.createObjectURL(file),probe=document.createElement("video");probe.preload="metadata";probe.src=url;
    const duration=await new Promise(resolve=>{probe.onloadedmetadata=()=>resolve(probe.duration);probe.onerror=()=>resolve(Infinity);});
    URL.revokeObjectURL(url);
    if(!Number.isFinite(duration)||duration>60){toast("مدت ویدئو باید حداکثر ۶۰ ثانیه باشد.");return;}
    button.disabled=true;button.textContent="در حال ارسال...";
    try{
      const res=await fetch("/api/reels",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/octet-stream","X-Reel-Mime":file.type,"X-Reel-Caption":encodeURIComponent(caption)},body:file});
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new Error(data.error||"ارسال ریلز انجام نشد.");
      $("#reelFile").value="";$("#reelCaption").value="";$("#reelUpload").hidden=true;
      toast(data.message||"ریلز برای بررسی ارسال شد.");
      if(isAdmin)await loadPending();
    }catch(e){toast(e.message);}
    finally{button.disabled=false;button.textContent="ارسال برای بررسی";}
  });

  async function loadPending(){
    const root=$("#reelAdmin");root.hidden=false;root.replaceChildren(el("strong","","بررسی ریلزهای در انتظار"));
    try{
      const data=await json("/api/admin/reels");
      if(!data.reels?.length){root.append(el("p","","موردی برای بررسی وجود ندارد."));return;}
      data.reels.forEach(r=>{
        const item=el("article","reel-admin-item");item.append(el("strong","",r.username+" · "+r.caption));
        const video=el("video");video.src="/api/admin/reels/"+r.id+"/video";video.controls=true;video.playsInline=true;item.append(video);
        const actions=el("div","reel-admin-actions");
        [["published","تأیید و انتشار",""],["rejected","رد و حذف","reject"]].forEach(([status,label,cls])=>{const b=el("button",cls,label);b.type="button";b.addEventListener("click",async()=>{try{await json("/api/admin/reels/"+r.id,{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({status})});item.remove();toast("وضعیت ریلز ثبت شد.");}catch(e){toast(e.message);}});actions.append(b);});
        item.append(actions);root.append(item);
      });
    }catch(e){root.append(el("p","",e.message));}
  }
  const adminBtn=el("button","outline-button","صف بررسی مدیر");
  adminBtn.type="button";adminBtn.hidden=true;adminBtn.addEventListener("click",loadPending);
  $(".reels-head-actions").prepend(adminBtn);
  const oldOpen=openReels;
  const openButton=nav?.querySelector(".reel-nav-button");
  openButton?.addEventListener("click",async()=>{await checkUser();adminBtn.hidden=!isAdmin;});
  mobile?.querySelector(".reel-nav-button")?.addEventListener("click",async()=>{await checkUser();adminBtn.hidden=!isAdmin;});
})();