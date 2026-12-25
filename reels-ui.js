(() => {
  const $ = (s, root=document) => root.querySelector(s);
  const el = (tag, cls, text) => { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; };
  const iconSvg = name => ({heart:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.8c0 5.2-8.8 10.1-8.8 10.1S3.2 14 3.2 8.8A4.5 4.5 0 0 1 12 6.4a4.5 4.5 0 0 1 8.8 2.4Z"/></svg>',comment:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.2-3A7.5 7.5 0 1 1 20 11.5Z"/></svg>',repost:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/></svg>',share:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>'}[name]||'');
  const toast = msg => { const n=$("#toast"); if(n){n.textContent=msg;n.classList.add("show");setTimeout(()=>n.classList.remove("show"),2600);} };
  const style = document.createElement("style");
  style.textContent = `
    .reels-dialog{width:min(560px,96vw);height:min(94vh,980px);max-height:96vh;padding:0;border:1px solid var(--line);border-radius:20px;background:#090909;color:#fff;overflow:hidden;flex-direction:column}
    .reels-dialog::backdrop{background:#10101bcc;backdrop-filter:blur(5px)}
    .reels-dialog[open]{display:flex}.reels-head{height:60px;flex:0 0 60px;display:flex;align-items:center;justify-content:space-between;padding:10px 16px;border-bottom:1px solid #ffffff22;background:#111;color:#fff}
    .reels-head h2{font-size:17px;margin:0}.reels-head-actions{display:flex;gap:8px;align-items:center}
    .reels-scroll{height:auto;min-height:0;flex:1;overflow-y:auto;overscroll-behavior:contain;scroll-snap-type:y mandatory;background:#101018}
    .reel-card{min-height:100%;height:100%;position:relative;display:grid;place-items:center;scroll-snap-align:start;background:#000;overflow:hidden}
    .reel-card video{width:100%;height:100%;min-height:100%;max-height:100%;object-fit:cover;background:#090909}
    .reel-overlay{position:absolute;inset:auto 0 0;padding:55px 18px 22px;background:linear-gradient(transparent,#000b);color:white;display:flex;align-items:end;justify-content:space-between;gap:15px;pointer-events:none}
    .reel-info{min-width:0;display:grid;grid-template-columns:34px minmax(0,1fr);align-items:center;column-gap:8px}.reel-info strong{font-size:14px}.reel-info p{grid-column:1/-1}.reel-avatar{width:34px;height:34px;border-radius:50%;object-fit:cover;border:1px solid #ffffff88}.reel-info p{font-size:13px;margin:5px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
    .reel-actions{display:grid;gap:9px;pointer-events:auto}.reel-actions button{min-width:76px}.reel-actions button.saved{color:#f6d36b}.reel-actions button{border:1px solid #ffffff55;border-radius:20px;background:#1119;color:white;padding:9px 11px;font-size:12px}
    .reel-actions button.liked{color:#ff789b}.reel-empty{color:white;text-align:center;padding:35px 20px}
    .reel-view-count{color:#fff;font-size:12px;font-weight:700;text-shadow:0 2px 8px #000;white-space:nowrap;align-self:center;padding:6px 8px}
    .reel-upload{flex:0 0 auto;max-height:38vh;overflow:auto;padding:14px;background:#181818;color:#fff;border-bottom:1px solid #ffffff22;display:grid;gap:9px}
    .reel-upload input,.reel-upload textarea{width:100%;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--text);font:inherit}
    .reel-upload small{font-size:11px;color:var(--muted)}
    .reel-upload-progress{display:grid;gap:6px}.reel-upload-progress progress{width:100%;height:12px;accent-color:var(--primary)}.reel-upload-buttons{display:flex;gap:8px;align-items:center}.reel-upload-buttons button{flex:1}.reel-upload-buttons .outline-button{border:1px solid #777;color:#fff;background:#252525}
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
    @media(max-width:700px){.reels-dialog{width:100vw;height:100dvh;max-height:100dvh;border:0;border-radius:0}.reel-nav-button{padding:9px;font-size:12px}.reel-card video{object-fit:contain}}
  `;
  style.textContent += "\n.reels-dialog{position:fixed;inset:0;margin:0;width:100vw;height:100dvh;max-width:none;max-height:none;border:0;border-radius:0;background:#050505;color:#fff;overflow:hidden}\n.reels-dialog[open]{display:flex;flex-direction:column}\n.reels-head{position:absolute;z-index:5;inset:0 0 auto;height:72px;padding:12px 22px;background:linear-gradient(#000b,transparent);color:#fff;pointer-events:none}\n.reels-head>*{pointer-events:auto}\n.reels-head h2{font-size:20px;text-shadow:0 2px 8px #000}\n.reels-head-actions button{background:#171717bb!important;color:#fff!important;border:1px solid #ffffff55!important;border-radius:999px!important;padding:9px 16px!important;backdrop-filter:blur(12px)}\n.reels-scroll{position:absolute;inset:0;width:100%;height:100%;overflow-y:auto;scroll-snap-type:y mandatory;overscroll-behavior:contain;background:#050505}\n.reel-card{width:min(100%,500px);height:100%;min-height:100%;margin:0 auto;position:relative;display:flex;align-items:center;justify-content:center;scroll-snap-align:start;scroll-snap-stop:always;background:#050505}\n.reel-card video{position:absolute;inset:0;width:100%;height:100%;max-height:none;object-fit:cover;background:#050505}\n.reel-overlay{position:absolute;inset:auto 0 0;z-index:2;padding:35px 5vw max(28px,env(safe-area-inset-bottom));background:linear-gradient(transparent,#000b);display:flex;align-items:flex-end;justify-content:space-between;gap:15px;pointer-events:none}\n.reel-info{max-width:calc(100% - 100px);display:flex;flex-direction:column;align-items:flex-start;gap:8px}\n.reel-info strong{font-size:15px;text-shadow:0 2px 8px #000}\n.reel-info p{font-size:14px;line-height:1.8;text-shadow:0 2px 8px #000}\n.reel-avatar{width:42px;height:42px}\n.reel-actions{display:flex;flex-direction:column;gap:15px;align-items:center;pointer-events:auto}\n.reel-actions button{width:62px;min-height:58px;border:0;border-radius:0;background:transparent;color:#fff;padding:5px;font-size:13px;font-weight:800;text-shadow:0 2px 8px #000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px}\n.reel-actions button:first-letter{font-size:27px}\n.reel-actions button.liked{color:#ff477e}.reel-actions button.saved{color:#ffd66b}\n.reel-upload{position:absolute;z-index:8;inset:auto 0 0;max-height:82dvh;overflow:auto;border-radius:24px 24px 0 0;background:#151515;color:#fff;padding:22px max(18px,calc((100vw - 560px)/2)) max(25px,env(safe-area-inset-bottom));box-shadow:0 -15px 50px #0009}\n.reel-upload[hidden]{display:none}\n.reel-upload input,.reel-upload textarea{background:#252525;color:#fff;border:1px solid #444}\n.reel-upload small{color:#ccc}\n.reel-admin{position:absolute;z-index:9;inset:8% 0 0;background:#151515;color:#fff;overflow:auto;border-radius:24px 24px 0 0}\n.reel-admin[hidden]{display:none}\n.reel-comment-panel{position:absolute;z-index:10;inset:0 0 0 auto;width:min(430px,100%);background:#151515;color:#fff;box-shadow:-15px 0 50px #0009}\n@media(max-width:700px){.reels-dialog{width:100vw;height:100dvh;max-height:100dvh}.reel-card video{object-fit:cover}.reel-overlay{padding:25px 12px max(25px,env(safe-area-inset-bottom));gap:5px}.reel-actions{gap:12px}.reel-actions button{width:55px;min-height:53px}.reel-info{max-width:calc(100% - 62px)}.reel-info p{font-size:13px}.reels-head{padding:10px 12px}.reel-comment-panel{inset:auto 0 0;width:100%;height:75dvh;border-radius:22px 22px 0 0}}\n";

  style.textContent += "\n.reel-repost-action.reposted{color:#8bc5ff!important}.reel-repost-attribution{font-size:11px;color:#dbeafe;text-shadow:0 2px 8px #000}\n.reels-head{display:flex;align-items:flex-start;justify-content:space-between;padding:18px 22px;direction:ltr}.reels-top-tabs{display:flex;align-items:center;gap:18px;direction:rtl}.reels-tab{border:0;background:transparent;color:#ffffffa8;font:800 15px inherit;padding:7px 2px;text-shadow:0 2px 8px #000}.reels-tab.active{color:#fff;border-bottom:2px solid #fff}.reels-head-actions{display:flex;gap:8px;align-items:center}.reels-top-icon{width:38px;height:38px;border:0;border-radius:50%;background:#1119;color:#fff;font-size:22px}.reel-creator-line{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.reel-creator-line strong{font-size:13px}.reel-follow-button{border:1px solid #ffffffbb;border-radius:999px;padding:5px 13px;background:#ffffff18;color:#fff;font-size:12px;font-weight:700;backdrop-filter:blur(8px)}.reel-actions{position:absolute;right:10px;bottom:115px;display:flex;flex-direction:column;gap:13px;align-items:center}.reel-actions .reel-action-button{width:52px;min-width:52px;min-height:54px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:0;border:0;border-radius:0;background:transparent;color:#fff;text-shadow:0 2px 8px #000}.reel-action-icon{display:grid;place-items:center;width:31px;height:31px;font-size:29px;line-height:1.05;font-weight:400}.reel-action-count{font-size:10px;font-weight:700;white-space:nowrap}.reel-actions .reel-like-action.liked{color:#ff477e}.reel-actions .reel-action-button.saved{color:#ffd66b}.reel-sound-toggle{position:absolute;z-index:3;top:82px;right:16px;width:36px;height:36px;border:1px solid #ffffff66;border-radius:50%;background:#1118;color:#fff;font-size:19px}.reel-info{max-width:calc(100% - 65px);padding-bottom:12px}.reel-info p{max-width:100%;margin-top:5px}.reel-avatar{width:40px;height:40px}.reel-view-count{display:none!important}.reel-overlay{padding:30px 16px max(26px,env(safe-area-inset-bottom)) 16px}.reel-card video{object-fit:cover}.reels-head h2{display:none}@media(max-width:700px){.reels-head{padding:14px 12px}.reels-top-tabs{gap:15px}.reels-tab{font-size:14px}.reels-head-actions{gap:6px}.reels-head-actions .outline-button{width:35px;height:35px;padding:0!important;font-size:20px}.reel-actions{right:7px;bottom:105px;gap:12px}.reel-actions .reel-action-button{width:43px;min-width:43px;min-height:45px}.reel-action-icon{font-size:27px}.reel-info{max-width:calc(100% - 55px)}.reel-info p{font-size:12px}.reel-follow-button{padding:4px 9px}.reel-sound-toggle{top:68px;right:12px}}\n";

  style.textContent += "\n.reel-comment-backdrop{position:absolute;z-index:20;inset:0;display:flex;align-items:flex-end;justify-content:center;background:#0009;backdrop-filter:blur(2px)}.reel-comment-panel{position:relative!important;inset:auto!important;width:100%!important;max-width:560px;height:min(64dvh,690px);min-height:360px;padding:0!important;border-radius:24px 24px 0 0!important;background:#fff!important;color:#171923!important;box-shadow:0 -12px 45px #0005;display:flex;flex-direction:column;overflow:hidden}.reel-comment-handle{width:42px;height:4px;border-radius:9px;background:#c8cbd2;margin:9px auto 5px;flex:0 0 auto}.reel-comment-head{height:48px;display:flex;align-items:center;justify-content:center;position:relative;border-bottom:1px solid #eef0f4;flex:0 0 auto}.reel-comment-head strong{font-size:14px;font-weight:800}.reel-comment-close{position:absolute;right:13px;top:7px;width:32px;height:32px;border:0;border-radius:50%;background:#f3f5f8;color:#475569;font-size:22px}.reel-comment-list{flex:1;min-height:0;overflow-y:auto;padding:14px 14px 10px;overscroll-behavior:contain}.reel-comment-group{margin-bottom:17px}.reel-comment-item{display:flex;align-items:flex-start;gap:10px;direction:ltr;margin:0 0 9px}.reel-comment-avatar,.reel-comment-own-avatar{width:34px;height:34px;flex:0 0 34px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(145deg,#dcecff,#b9d5fa);color:#20528b;font-size:12px;font-weight:800;overflow:hidden}.reel-comment-avatar img{width:100%;height:100%;object-fit:cover}.reel-comment-content{min-width:0;flex:1;direction:ltr;text-align:left}.reel-comment-meta{display:flex;align-items:center;gap:7px;color:#222;line-height:1.4}.reel-comment-meta strong{font-size:11px;font-weight:800}.reel-comment-meta small{font-size:10px;color:#89909c}.reel-comment-body{margin:3px 0 5px;font-size:12px;line-height:1.65;color:#303746;overflow-wrap:anywhere}.reel-comment-tools{display:flex;align-items:center;gap:15px}.reel-comment-tools button,.reel-comment-view-replies{border:0;background:transparent;color:#7a8494;padding:0;font-size:10px;font-weight:600}.reel-comment-heart{margin-left:auto;color:#8b94a2!important;font-size:10px!important}.reel-comment-heart.liked{color:#ef476f!important}.reel-comment-view-replies{margin:0 0 8px 44px;color:#4777b9;font-size:11px}.reel-comment-replies{margin-left:28px;padding-left:9px;border-left:2px solid #e8edf5}.reel-comment-replies[hidden]{display:none}.reel-comments-empty{padding:30px 12px;text-align:center;color:#8b93a1;font-size:12px}.reel-comment-quick-reactions{height:48px;display:flex;align-items:center;justify-content:space-around;gap:2px;padding:3px 9px;border-top:1px solid #f0f1f4;flex:0 0 auto}.reel-comment-quick-reactions button{border:0;background:transparent;padding:4px;font-size:21px;line-height:1}.reel-comment-reply-banner{display:flex;align-items:center;justify-content:space-between;padding:6px 14px;background:#f4f7fb;color:#65748b;font-size:10px;flex:0 0 auto}.reel-comment-reply-banner[hidden]{display:none!important}.reel-comment-reply-banner button{border:0;background:transparent;color:#2876d2;font-size:10px}.reel-comment-form{display:flex;align-items:center;gap:9px;padding:10px 12px max(12px,env(safe-area-inset-bottom));border-top:1px solid #eef0f4;background:#fff;flex:0 0 auto}.reel-comment-own-avatar{width:32px;height:32px;flex-basis:32px}.reel-comment-input{flex:1;min-width:0;height:40px;padding:0 14px;border:1px solid #e6e9ef;border-radius:22px;background:#f7f8fa;color:#202633;font-size:12px;outline:none}.reel-comment-input:focus{border-color:#9fc8f5;background:#fff}.reel-comment-send{width:36px;height:36px;flex:0 0 36px;border:0;border-radius:50%;background:linear-gradient(145deg,#2878ed,#514ce8);color:#fff;font-size:17px}.reel-comment-send:disabled{opacity:.55}@media(max-width:700px){.reel-comment-backdrop{inset:0}.reel-comment-panel{width:100%!important;height:min(64dvh,690px);max-width:none;border-radius:22px 22px 0 0!important}.reel-comment-list{padding-inline:12px}.reel-comment-quick-reactions{height:47px}.reel-comment-form{padding-bottom:max(12px,env(safe-area-inset-bottom))}}\n";
  style.textContent += "\n.reel-edit-preview{width:100%;max-height:34vh;object-fit:contain;background:#000;border-radius:12px}.reel-editor-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.reel-editor-controls label{display:grid;gap:4px;font-size:11px;color:var(--muted)}.reel-editor-controls input,.reel-editor-controls select{width:100%;min-width:0;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--text);font:inherit}\n";
  style.textContent += ".reel-settings{position:absolute;z-index:12;top:66px;right:14px;width:min(290px,calc(100vw - 28px));padding:14px 16px;border:1px solid #ffffff24;border-radius:16px;background:#171717f2;color:#fff;box-shadow:0 12px 40px #0008;backdrop-filter:blur(18px)}\n.reel-settings[hidden]{display:none!important}.reel-settings-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}.reel-settings-head strong{font-size:14px}.reel-settings-head button{border:0;background:transparent;color:#fff;font-size:24px}.reel-settings label{display:flex;align-items:center;justify-content:space-between;gap:14px;font-size:12px}.reel-settings input{width:18px;height:18px;accent-color:#168bd2}\n.reel-actions .reel-action-button:active{transform:scale(.94)}.reel-actions .reel-action-button:focus-visible,.reels-tab:focus-visible,.reels-top-icon:focus-visible{outline:2px solid #fff;outline-offset:3px}\n.reel-creator-line strong{max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.reel-info p{max-width:min(70vw,430px);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}\n@media(max-width:700px){.reel-actions{right:7px;bottom:112px;gap:13px}.reel-actions .reel-action-button{width:46px;min-width:46px;min-height:48px}.reel-settings{top:60px;right:10px}}";
  document.head.append(style);

  style.textContent += "\n.reel-info{pointer-events:auto!important}.reel-follow-button{pointer-events:auto!important;position:relative;z-index:5;cursor:pointer}\n";

  const dialog=el("dialog","reels-dialog");
  dialog.innerHTML = `
    <header class="reels-head"><div class="reels-top-tabs"><button type="button" class="reels-tab active" id="reelsForYou">ریلز</button><button type="button" class="reels-tab" id="reelsFollowing">دوستان</button></div><div class="reels-head-actions"><button type="button" class="reels-top-icon" id="reelSettings" aria-label="تنظیمات ریلز">☷</button><button type="button" class="outline-button" id="reelUploadOpen">＋</button><button type="button" class="close-button" id="reelClose" aria-label="بستن">×</button></div></header>
    <section class="reel-upload" id="reelUpload" hidden>
      <strong>انتشار ریلز جدید</strong>
      <input id="reelFile" type="file" accept="video/mp4,video/webm">
      <video id="reelEditPreview" class="reel-edit-preview" controls playsinline hidden></video>
      <div class="reel-editor-controls">
        <label>شروع برش (ثانیه)<input id="reelTrimStart" type="number" min="0" step="0.1" value="0"></label>
        <label>پایان برش (ثانیه)<input id="reelTrimEnd" type="number" min="0" step="0.1" placeholder="پایان ویدئو"></label>
        <label>فیلتر<select id="reelEditFilter"><option value="none">بدون فیلتر</option><option value="contrast(1.15) saturate(1.2)">شفاف و پررنگ</option><option value="grayscale(1)">سیاه‌وسفید</option><option value="sepia(.7)">گرم</option><option value="brightness(1.12) saturate(.85)">روشن</option></select></label>
        <label>متن روی ویدئو<input id="reelEditText" maxlength="80" placeholder="متن کوتاه (اختیاری)"></label>
        <label>موسیقی شخصی<select id="reelMusicSelect"><option value="">بدون موسیقی جدید</option></select></label>
        <label>صدای موسیقی<input id="reelMusicVolume" type="range" min="0" max="1" step="0.05" value="0.25"></label>
      </div>
      <textarea id="reelCaption" maxlength="180" rows="2" placeholder="برای ویدئوت توضیح بنویس..."></textarea>
      <small>ابزار ویرایش: برش، فیلتر و متن روی ویدئو. خروجی ویرایش‌شده WebM است؛ MP4 یا WebM اولیه حداکثر ۱۰۰ مگابایت.</small>
      <div class="reel-upload-progress" id="reelUploadProgressWrap" hidden><progress id="reelUploadProgress" max="100" value="0"></progress><small id="reelUploadStatus" aria-live="polite">در حال آماده‌سازی...</small></div>
      <div class="reel-upload-buttons"><button type="button" class="primary-button" id="reelUploadSubmit">ارسال برای بررسی</button><button type="button" class="outline-button" id="reelUploadCancel" hidden>لغو ارسال</button></div>
    </section>
    <section class="reels-scroll" id="reelFeed"><div class="reel-empty">در حال دریافت ریلزها...</div></section>
    <section class="reel-admin" id="reelAdmin" hidden></section><section class="reel-settings" id="reelSettingsPanel" hidden><div class="reel-settings-head"><strong>تنظیمات ریلز</strong><button type="button" id="reelSettingsClose" aria-label="بستن">×</button></div><label><span>پخش خودکار با صدا</span><input id="reelAutoplaySound" type="checkbox"></label></section>
  `;
  document.body.append(dialog);
  const nav=$(".side-nav");
  if(nav){const existing=nav.querySelector(".reel-nav-button");if(existing){existing.addEventListener("click",openReels);}else{const b=el("button","reel-nav-button","");b.innerHTML="<span>▶</span> ریلز";b.type="button";b.addEventListener("click",openReels);nav.append(b);}}
  const mobile=$(".mobile-footer");
  if(mobile){const existing=mobile.querySelector("[data-reels-open], [data-open-social=\"reels\"]");if(existing){existing.classList.add("reel-nav-button");existing.addEventListener("click",openReels);}else{const b=el("button","reel-nav-button","▶ ریلز");b.type="button";b.addEventListener("click",openReels);mobile.prepend(b);}}

  let isAdmin=false, signedIn=false, feed=[], followingOnly=false, autoplayMuted=true;
  const viewedReels=new Set();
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
    $("#reelUpload").hidden=true;$("#reelAdmin").hidden=true;$("#reelSettingsPanel").hidden=true;
    await checkUser();await loadFeed();
  }
  $("#reelsForYou").addEventListener("click",async()=>{followingOnly=false;$("#reelsForYou").classList.add("active");$("#reelsFollowing").classList.remove("active");await loadFeed();});
  $("#reelsFollowing").addEventListener("click",async()=>{if(!signedIn){toast("برای دیدن ریلزهای دنبال‌شده‌ها وارد حساب شو.");return;}followingOnly=true;$("#reelsFollowing").classList.add("active");$("#reelsForYou").classList.remove("active");await loadFeed();});
  $("#reelSettings").addEventListener("click",()=>{$("#reelSettingsPanel").hidden=!$("#reelSettingsPanel").hidden;});
  $("#reelSettingsClose").addEventListener("click",()=>{$("#reelSettingsPanel").hidden=true;});
  $("#reelAutoplaySound").addEventListener("change",event=>{autoplayMuted=!event.target.checked;dialog.querySelectorAll(".reel-card video").forEach(video=>video.muted=autoplayMuted);toast(autoplayMuted?"پخش خودکار بی‌صدا شد.":"پخش خودکار با صدا فعال شد.");});
  $("#reelClose").addEventListener("click",()=>{dialog.close();nav?.querySelector(".reel-nav-button")?.classList.remove("active");nav?.querySelector('[data-filter="all"]')?.classList.add("active");});
  dialog.addEventListener("click",e=>{if(e.target===dialog){dialog.close();}});
  async function loadReelMusicLibrary(){
    const select=$("#reelMusicSelect");select.replaceChildren(new Option("بدون موسیقی جدید",""));
    try{const response=await fetch("/api/creator/music",{credentials:"same-origin"});if(!response.ok)return;const data=await response.json();(data.tracks||[]).forEach(track=>select.add(new Option(track.title, "/api/creator/music/"+encodeURIComponent(track.id)+"/audio")));}
    catch{}
  }
  $("#reelUploadOpen").addEventListener("click",()=>{
    if(!signedIn){toast("برای ساخت ریلز ابتدا وارد حساب شو.");$("#authOpen")?.click();return;}
    activeRemixSource=null;$("#reelCaption").placeholder="برای ویدئوت توضیح بنویس...";
    $("#reelUpload").hidden=!$("#reelUpload").hidden;if(!$("#reelUpload").hidden)loadReelMusicLibrary();
  });

  async function loadFeed(){
    const root=$("#reelFeed");root.replaceChildren();
    try{
      const data=await json("/api/reels"+(followingOnly?"?following=1":""));feed=data.reels||[];
      if(!feed.length){const empty=el("div","reel-empty","هنوز ریلزی منتشر نشده است. اولین ریلز را ارسال کن!");root.append(empty);return;}
      feed.forEach(reel=>{
        const card=el("article","reel-card"),video=el("video");
        card.dataset.reelId=String(reel.id);
        video.src="/api/reels/"+encodeURIComponent(reel.id)+"/video";video.controls=false;video.playsInline=true;video.setAttribute("aria-label","ویدئوی ریلز");video.loop=true;video.muted=autoplayMuted;video.preload="metadata";video.addEventListener("click",()=>{if(video.paused)video.play().catch(()=>{});else video.pause();});
        const overlay=el("div","reel-overlay"),info=el("div","reel-info");
        const creatorLine=el("div","reel-creator-line"),creatorName=el("strong","", "@"+reel.username),follow=el("button","reel-follow-button","دنبال‌کردن");creatorLine.append(creatorName,follow);info.append(creatorLine);
        const followState=reel.follow_status||"none";
        const paintFollow=state=>{follow.textContent=state==="accepted"?"دنبال‌شده":state==="pending"?"درخواست ارسال شد":"دنبال‌کردن";follow.disabled=state==="pending";follow.classList.toggle("following",state==="accepted");};
        paintFollow(followState);
        follow.addEventListener("click",async()=>{if(!signedIn){toast("برای دنبال‌کردن سازنده وارد حساب شو.");return;}try{const result=await json("/api/users/"+encodeURIComponent(reel.user_id)+"/follow",{method:"POST"});reel.follow_status=result.status;paintFollow(result.status);toast(result.status==="pending"?"درخواست دنبال‌کردن ارسال شد.":"سازنده دنبال شد.");}catch(e){toast(e.message);}});
        if(reel.avatar_url){const avatar=el("img","reel-avatar");avatar.src=reel.avatar_url;avatar.alt="";avatar.loading="lazy";info.prepend(avatar);}
        if(reel.caption)info.append(el("p","",reel.caption));
        const actions=el("div","reel-actions"),like=el("button","reel-action-button reel-like-action",""),likeIcon=el("span","reel-action-icon",reel.liked?"♥":"♡"),likeCount=el("small","reel-action-count",String(reel.likes_count||0));likeIcon.innerHTML=iconSvg("heart");like.append(likeIcon,likeCount);
        if(reel.liked)like.classList.add("liked");
        like.addEventListener("click",async()=>{
          if(!signedIn){toast("برای پسندیدن وارد حساب شو.");return;}
          try{const d=await json("/api/reels/"+reel.id+"/likes",{method:reel.liked?"DELETE":"POST"});reel.liked=d.liked;reel.likes_count=d.likes;likeIcon.innerHTML=iconSvg("heart");likeCount.textContent=String(d.likes);like.classList.toggle("liked",reel.liked);}catch(e){toast(e.message);}
        });
        const comment=el("button","reel-action-button",""),commentIcon=el("span","reel-action-icon","○"),commentCount=el("small","reel-action-count",String(reel.comments_count||0));commentIcon.innerHTML=iconSvg("comment");comment.append(commentIcon,commentCount);comment.addEventListener("click",()=>showComments(card,reel));
        
        const viewCount=el("span","reel-view-count","◉ "+(reel.views_count||0)+" بازدید");
        
        const share=el("button","reel-action-button",""),shareIcon=el("span","reel-action-icon","➤"),shareCount=el("small","reel-action-count","");shareIcon.innerHTML=iconSvg("share");share.append(shareIcon,shareCount);share.addEventListener("click",async()=>{const shareUrl=location.origin+"/?reel="+encodeURIComponent(reel.id);try{if(navigator.share)await navigator.share({title:"ریلز یسناگرام",text:reel.caption||("ریلز از @"+reel.username),url:shareUrl});else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(shareUrl);toast("پیوند ریلز کپی شد.");}else{toast("اشتراک‌گذاری در این مرورگر پشتیبانی نمی‌شود.");}}catch(e){if(e.name!=="AbortError")toast("اشتراک‌گذاری انجام نشد.");}});
        if(reel.source_reel_id){const source=el("small","reel-repost-attribution","ریمیکس از @"+(reel.source_username||"کاربر"));info.append(source);}
        if(reel.reposted_by_username){const attribution=el("small","reel-repost-attribution","بازنشر توسط @"+reel.reposted_by_username);info.append(attribution);}
        
        const remix=el("button","reel-action-button reel-repost-action",""),remixIcon=el("span","reel-action-icon",reel.reposted?"↶":"⟳"),remixLabel=el("small","reel-action-count",String(reel.reposts_count||0));remixIcon.innerHTML=iconSvg("repost");remix.append(remixIcon,remixLabel);remix.classList.toggle("reposted",!!reel.reposted);remix.addEventListener("click",async()=>{if(!signedIn){toast("برای بازنشر وارد حساب شو.");return;}try{const d=await json("/api/reels/"+encodeURIComponent(reel.id)+"/reposts",{method:reel.reposted?"DELETE":"POST"});reel.reposted=d.reposted;reel.reposts_count=d.reposts;remixIcon.innerHTML=iconSvg("repost");remixLabel.textContent=String(d.reposts)+" بازنشر";remix.classList.toggle("reposted",reel.reposted);toast(reel.reposted?"ریلز بازنشر شد.":"بازنشر ریلز برداشته شد.");}catch(e){toast(e.message);}});actions.append(like,comment,remix,share);overlay.append(info,actions);card.append(video,overlay);root.append(card);
      });
      const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
        const v=$("video",entry.target);
        if(entry.isIntersecting){
          v?.play().catch(()=>{});
          const reelId=entry.target.dataset.reelId;
          if(signedIn && reelId && !viewedReels.has(reelId)){
            viewedReels.add(reelId);
            const reel=feed.find(item=>String(item.id)===reelId);
            const countNode=$(".reel-view-count",entry.target);
            json("/api/reels/"+encodeURIComponent(reelId)+"/views",{method:"POST"}).then(data=>{
              if(reel)reel.views_count=data.views;
              if(countNode)countNode.textContent="◉ "+data.views+" بازدید";
            }).catch(()=>viewedReels.delete(reelId));
          }
        }else v?.pause();
      }),{root,threshold:.65});
      root.querySelectorAll(".reel-card").forEach(card=>observer.observe(card));
    }catch(e){root.append(el("div","reel-empty",e.message));}
  }
  async function showComments(card,reel){
    card.querySelector(".reel-comment-backdrop")?.remove();
    const backdrop=el("div","reel-comment-backdrop"),panel=el("section","reel-comment-panel"),handle=el("div","reel-comment-handle"),head=el("header","reel-comment-head"),title=el("strong","","دیدگاه‌ها"),close=el("button","reel-comment-close","×");
    close.type="button";close.setAttribute("aria-label","بستن دیدگاه‌ها");close.onclick=()=>backdrop.remove();head.append(title,close);
    const list=el("div","reel-comment-list","در حال بارگذاری..."),quick=el("div","reel-comment-quick-reactions");
    let replyTo=null;
    const replyBanner=el("div","reel-comment-reply-banner"),replyLabel=el("span","","در حال پاسخ"),cancelReply=el("button","","لغو");cancelReply.type="button";replyBanner.append(replyLabel,cancelReply);replyBanner.hidden=true;
    const form=el("form","reel-comment-form"),avatar=el("span","reel-comment-own-avatar","ی"),input=el("input","reel-comment-input"),send=el("button","reel-comment-send","➤");
    input.placeholder="یک دیدگاه اضافه کن...";input.maxLength=500;send.type="submit";send.setAttribute("aria-label","ارسال دیدگاه");form.append(avatar,input,send);
    function setReply(c){replyTo=c;replyLabel.textContent="پاسخ به "+(c.display_name||c.username);replyBanner.hidden=false;input.placeholder="پاسخت را بنویس...";input.focus();}
    function clearReply(){replyTo=null;replyBanner.hidden=true;input.placeholder="یک دیدگاه اضافه کن...";}
    cancelReply.onclick=clearReply;
    ["❤️","🙌","🔥","👏","😢","😍","😮","😂"].forEach(emoji=>{const b=el("button","",emoji);b.type="button";b.onclick=()=>{input.value+=emoji;input.focus();};quick.append(b);});
    function makeComment(c){
      const row=el("article","reel-comment-item"),content=el("div","reel-comment-content"),meta=el("div","reel-comment-meta"),a=el("span","reel-comment-avatar",String((c.display_name||c.username||"ی").trim().slice(0,1)).toUpperCase());
      if(c.avatar_url){const img=el("img");img.src=c.avatar_url;img.alt="";a.replaceChildren(img);}
      meta.append(el("strong","","@"+(c.username||"کاربر")),el("small","",new Date(c.created_at).toLocaleDateString("fa-IR")));
      content.append(meta,el("p","reel-comment-body",c.body));
      const tools=el("div","reel-comment-tools"),reply=el("button","","پاسخ"),heart=el("button","reel-comment-heart",(c.liked?"♥ ":"♡ ")+String(c.likes_count||0));reply.type=heart.type="button";reply.onclick=()=>setReply(c);heart.classList.toggle("liked",!!c.liked);
      heart.onclick=async()=>{if(!signedIn){toast("برای پسندیدن دیدگاه وارد حساب شو.");return;}try{const d=await json("/api/reels/"+reel.id+"/comments/"+c.id+"/like",{method:"POST"});c.liked=d.liked;c.likes_count=d.likes;heart.textContent=(c.liked?"♥ ":"♡ ")+String(c.likes_count);heart.classList.toggle("liked",c.liked);}catch(e){toast(e.message);}};
      tools.append(reply,heart);content.append(tools);row.append(a,content);return row;
    }
    async function loadComments(){
      try{const d=await json("/api/reels/"+reel.id+"/comments"),all=d.comments||[],parents=all.filter(c=>!c.parent_comment_id),children=new Map();
        all.filter(c=>c.parent_comment_id).forEach(c=>{if(!children.has(c.parent_comment_id))children.set(c.parent_comment_id,[]);children.get(c.parent_comment_id).push(c);});list.replaceChildren();
        if(!parents.length)list.append(el("div","reel-comments-empty","هنوز دیدگاهی ثبت نشده؛ اولین نفر باش."));
        parents.forEach(c=>{const group=el("div","reel-comment-group");group.append(makeComment(c));const replies=children.get(c.id)||[];
          if(replies.length){const toggle=el("button","reel-comment-view-replies","— دیدن "+replies.length+" پاسخ"),replyList=el("div","reel-comment-replies");replyList.hidden=true;replies.forEach(x=>replyList.append(makeComment(x)));toggle.onclick=()=>{replyList.hidden=!replyList.hidden;toggle.textContent=replyList.hidden?"— دیدن "+replies.length+" پاسخ":"— پنهان‌کردن پاسخ‌ها";};group.append(toggle,replyList);}list.append(group);});reel.comments_count=all.length;
      }catch(e){list.textContent=e.message;}
    }
    form.onsubmit=async e=>{e.preventDefault();if(!signedIn){toast("برای دیدگاه گذاشتن وارد حساب شو.");return;}const body=input.value.trim();if(!body)return;send.disabled=true;
      try{const result=await json("/api/reels/"+reel.id+"/comments",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({body,parentCommentId:replyTo?.id||null})});input.value="";clearReply();if(result.status==="pending")toast(result.message||"دیدگاه برای بررسی ارسال شد.");else await loadComments();}
      catch(err){toast(err.message);}finally{send.disabled=false;}
    };
    panel.append(handle,head,list,quick,replyBanner,form);backdrop.append(panel);card.append(backdrop);loadComments();backdrop.onclick=e=>{if(e.target===backdrop)backdrop.remove();};
  }

  let activeUpload=null, activeRemixSource=null;
  const uploadProgressWrap=$("#reelUploadProgressWrap");
  const uploadProgress=$("#reelUploadProgress");
  const uploadStatus=$("#reelUploadStatus");
  const uploadCancel=$("#reelUploadCancel");
  uploadCancel.addEventListener("click",()=>{if(activeUpload)activeUpload.abort();});
  let reelPreviewUrl=null;
  const reelFileInput=$("#reelFile"),reelPreview=$("#reelEditPreview");
  const reelFilterCss=()=>$("#reelEditFilter").value||"none";
  reelFileInput.addEventListener("change",()=>{
    if(reelPreviewUrl)URL.revokeObjectURL(reelPreviewUrl);reelPreviewUrl=null;
    const file=reelFileInput.files?.[0];if(!file){reelPreview.hidden=true;return;}
    reelPreviewUrl=URL.createObjectURL(file);reelPreview.src=reelPreviewUrl;reelPreview.hidden=false;
    reelPreview.onloadedmetadata=()=>{$("#reelTrimStart").max=String(reelPreview.duration);$("#reelTrimEnd").max=String(reelPreview.duration);$("#reelTrimEnd").value=String(reelPreview.duration);};
    reelPreview.style.filter=reelFilterCss();
  });
  $("#reelEditFilter").addEventListener("change",()=>{reelPreview.style.filter=reelFilterCss();});
  async function renderEditedReel(file,musicUrl=""){
    const start=Math.max(0,Number($("#reelTrimStart").value)||0);
    const requestedEnd=Number($("#reelTrimEnd").value);
    const sourceUrl=URL.createObjectURL(file),video=document.createElement("video");
    video.src=sourceUrl;video.preload="auto";video.playsInline=true;
    await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error("خواندن ویدئو برای ویرایش ممکن نشد."));});
    const end=Number.isFinite(requestedEnd)&&requestedEnd>0?Math.min(requestedEnd,video.duration):video.duration;
    if(start>=end||end-start>90){URL.revokeObjectURL(sourceUrl);throw new Error("بازه برش باید مثبت و حداکثر ۹۰ ثانیه باشد.");}
    if(!video.captureStream&&!video.mozCaptureStream){URL.revokeObjectURL(sourceUrl);throw new Error("مرورگر برای خروجی گرفتن ویدئوی ویرایش‌شده به captureStream نیاز دارد.");}
    const width=Math.min(1080,video.videoWidth||720),height=Math.round(width*(video.videoHeight||1280)/(video.videoWidth||720));
    const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext("2d"),canvasStream=canvas.captureStream(30);
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;if(!AudioContextClass){URL.revokeObjectURL(sourceUrl);throw new Error("ویرایش صدا در این مرورگر پشتیبانی نمی‌شود.");}
    const audioContext=new AudioContextClass(),audioDestination=audioContext.createMediaStreamDestination(),videoSource=audioContext.createMediaElementSource(video),originalGain=audioContext.createGain();
    originalGain.gain.value=1;videoSource.connect(originalGain);originalGain.connect(audioDestination);
    let musicElement=null,musicSource=null,musicGain=null;
    if(musicUrl){musicElement=new Audio(musicUrl);musicElement.crossOrigin="same-origin";musicElement.loop=true;musicSource=audioContext.createMediaElementSource(musicElement);musicGain=audioContext.createGain();musicGain.gain.value=Number($("#reelMusicVolume").value)||0;musicSource.connect(musicGain);musicGain.connect(audioDestination);}
    const combined=new MediaStream([...canvasStream.getVideoTracks(),...audioDestination.stream.getAudioTracks()]);
    const mimeType=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(type=>MediaRecorder.isTypeSupported(type));
    if(!mimeType){URL.revokeObjectURL(sourceUrl);throw new Error("ضبط خروجی WebM در این مرورگر پشتیبانی نمی‌شود.");}
    const recorder=new MediaRecorder(combined,{mimeType,videoBitsPerSecond:2500000});
    const chunks=[];recorder.ondataavailable=event=>{if(event.data?.size)chunks.push(event.data);};
    const finished=new Promise((resolve,reject)=>{recorder.onerror=()=>reject(new Error("ساخت ویدئوی ویرایش‌شده ناموفق بود."));recorder.onstop=()=>resolve(new Blob(chunks,{type:"video/webm"}));});
    if(start>0)await new Promise((resolve,reject)=>{video.onseeked=resolve;video.onerror=()=>reject(new Error("پرش به نقطه شروع ویدئو ناموفق بود."));video.currentTime=start;});
    const filter=reelFilterCss(),overlay=$("#reelEditText").value.trim();
    let animation=0;
    const draw=()=>{ctx.filter=filter;ctx.drawImage(video,0,0,width,height);ctx.filter="none";if(overlay){ctx.direction="rtl";ctx.textAlign="center";ctx.font="bold "+Math.max(24,Math.round(width*.045))+"px sans-serif";ctx.lineWidth=5;ctx.strokeStyle="#000b";ctx.fillStyle="#fff";ctx.strokeText(overlay,width/2,height*.86,width*.88);ctx.fillText(overlay,width/2,height*.86,width*.88);}if(video.currentTime>=end||video.ended){cancelAnimationFrame(animation);if(recorder.state!=="inactive")recorder.stop();video.pause();return;}animation=requestAnimationFrame(draw);};
    let blob;
    try{recorder.start(250);await audioContext.resume();await video.play();if(musicElement)await musicElement.play();draw();blob=await finished;}
    finally{cancelAnimationFrame(animation);if(recorder.state!=="inactive")recorder.stop();combined.getTracks().forEach(track=>track.stop());musicElement?.pause();musicElement?.removeAttribute("src");await audioContext.close().catch(()=>{});video.pause();video.removeAttribute("src");URL.revokeObjectURL(sourceUrl);}
    if(!blob?.size)throw new Error("خروجی ویدئو خالی است.");return new File([blob],"yasnagram-edited.webm",{type:"video/webm"});
  }
  $("#reelUploadSubmit").addEventListener("click",async()=>{
    if(!signedIn){toast("ابتدا وارد حساب شو.");return;}
    const file=$("#reelFile").files[0],caption=$("#reelCaption").value.trim(),button=$("#reelUploadSubmit");
    if(!file){toast("ابتدا یک ویدئو انتخاب کن.");return;}
    if(!["video/mp4","video/webm"].includes(file.type)){toast("فقط MP4 یا WebM انتخاب کن.");return;}
    if(file.size>100*1024*1024){toast("حجم ویدئو باید حداکثر ۱۰۰ مگابایت باشد.");return;}
    button.disabled=true;button.textContent="در حال آماده‌سازی...";
    uploadProgressWrap.hidden=false;uploadCancel.hidden=false;uploadProgress.value=0;
    uploadStatus.textContent="در حال آماده‌سازی ویدئو...";
    try{
      const start=Number($("#reelTrimStart").value)||0,end=Number($("#reelTrimEnd").value)||0,hasEdits=start>0||($("#reelTrimEnd").value!==""&&end>0&&reelPreview.duration&&end<reelPreview.duration)||reelFilterCss()!=="none"||!!$("#reelEditText").value.trim();
      const musicUrl=$("#reelMusicSelect").value||"",uploadFile=(hasEdits||musicUrl)?await renderEditedReel(file,musicUrl):file;
      if(uploadFile.size>100*1024*1024)throw new Error("حجم خروجی ویدئوی ویرایش‌شده از ۱۰۰ مگابایت بیشتر شد.");
      button.textContent="در حال ارسال...";
      uploadStatus.textContent="در حال اتصال به سرور...";
      const data=await new Promise((resolve,reject)=>{
        const xhr=new XMLHttpRequest();activeUpload=xhr;
        xhr.open("POST","/api/reels",true);xhr.withCredentials=true;xhr.timeout=5*60*1000;
        xhr.setRequestHeader("Content-Type","application/octet-stream");
        xhr.setRequestHeader("X-Reel-Mime",uploadFile.type);
        xhr.setRequestHeader("X-Reel-Caption",encodeURIComponent(caption));
        if(activeRemixSource)xhr.setRequestHeader("X-Reel-Remix-Source",activeRemixSource);
        xhr.upload.addEventListener("progress",event=>{
          if(event.lengthComputable){const percent=Math.round(event.loaded/event.total*100);uploadProgress.value=percent;uploadStatus.textContent="در حال ارسال ویدئو: "+percent+"٪";}
          else uploadStatus.textContent="در حال ارسال ویدئو...";
        });
        xhr.addEventListener("load",()=>{
          let result={};try{result=JSON.parse(xhr.responseText||"{}")}catch{}
          if(xhr.status>=200&&xhr.status<300)resolve(result);
          else reject(new Error(result.error||"ارسال ریلز انجام نشد (کد "+xhr.status+")."));
        });
        xhr.addEventListener("error",()=>reject(new Error("ارتباط با سرور قطع شد. اتصال اینترنت را بررسی کن.")));
        xhr.addEventListener("timeout",()=>reject(new Error("ارسال بیش از حد طول کشید. اینترنت را بررسی کن و دوباره تلاش کن.")));
        xhr.addEventListener("abort",()=>reject(new Error("ارسال ریلز لغو شد.")));
        xhr.send(uploadFile);
      });
      uploadProgress.value=100;uploadStatus.textContent="ارسال کامل شد؛ در انتظار بررسی مدیر.";
      $("#reelFile").value="";if(reelPreviewUrl)URL.revokeObjectURL(reelPreviewUrl);reelPreviewUrl=null;reelPreview.removeAttribute("src");reelPreview.hidden=true;$("#reelCaption").value="";$("#reelEditText").value="";$("#reelTrimStart").value="0";$("#reelTrimEnd").value="";$("#reelEditFilter").value="none";$("#reelMusicSelect").value="";$("#reelMusicVolume").value="0.25";$("#reelUpload").hidden=true;activeRemixSource=null;$("#reelCaption").placeholder="برای ویدئوت توضیح بنویس...";
      toast(data.message||"ریلز برای بررسی ارسال شد.");
      if(isAdmin)await loadPending();
    }catch(e){toast(e.message);uploadStatus.textContent=e.message;}
    finally{activeUpload=null;button.disabled=false;button.textContent="ارسال برای بررسی";uploadCancel.hidden=true;}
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