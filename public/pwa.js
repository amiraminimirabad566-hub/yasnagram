(() => {
  const buttons = Array.from(document.querySelectorAll("#pwaInstallButton, #pwaInstallButtonMobile"));
  if (!buttons.length) return;
  let installPrompt = null;
  const isInstalled = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    navigator.standalone === true;
  const toast = message => {
    const node = document.getElementById("toast");
    if (!node) return;
    node.textContent = message;
    node.classList.add("show");
    window.setTimeout(() => node.classList.remove("show"), 4200);
  };
  const updateButtons = () => {
    const installed = isInstalled();
    buttons.forEach(button => {
      button.hidden = installed || !installPrompt;
      button.textContent = button.id === "pwaInstallButtonMobile" ? "نصب برنامه" : "نصب یسناگرام";
      button.setAttribute("aria-label", "نصب برنامه یسناگرام");
    });
  };
  updateButtons();
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    updateButtons();
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    updateButtons();
    toast("نصب برنامهٔ یسناگرام با موفقیت انجام شد.");
  });
  buttons.forEach(button => button.addEventListener("click", async () => {
    if (isInstalled()) {
      updateButtons();
      toast("برنامهٔ یسناگرام از قبل نصب شده است.");
      return;
    }
    if (!installPrompt) {
      button.hidden = true;
      toast("این مرورگر فعلاً نصب واقعی برنامه را ارائه نمی‌کند؛ ساخت میانبر به معنی نصب برنامه نیست.");
      return;
    }
    const promptEvent = installPrompt;
    installPrompt = null;
    updateButtons();
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === "accepted") toast("درخواست نصب پذیرفته شد؛ منتظر تکمیل نصب بمان.");
      else toast("نصب لغو شد.");
    } catch {
      toast("مرورگر نتوانست پنجرهٔ نصب برنامه را باز کند.");
    }
  }));
  window.addEventListener("online", () => toast("اتصال اینترنت برقرار شد."));
  window.addEventListener("offline", () => toast("آفلاین شدی؛ فقط پوستهٔ ذخیره‌شده در دسترس است."));
  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        console.warn("YasnaGram offline support could not be registered.");
      });
    }, { once: true });
  }
})();