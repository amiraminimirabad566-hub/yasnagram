(() => {
  const button = document.getElementById("pwaInstallButton");
  if (!button) return;

  let installPrompt = null;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  const isInstalled = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    navigator.standalone === true;

  const toast = message => {
    const node = document.getElementById("toast");
    if (!node) return;
    node.textContent = message;
    node.classList.add("show");
    window.setTimeout(() => node.classList.remove("show"), 3200);
  };

  const updateButton = () => {
    button.hidden = isInstalled();
  };

  updateButton();

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    updateButton();
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    updateButton();
    toast("یسناگرام با موفقیت نصب شد.");
  });

  button.addEventListener("click", async () => {
    if (isIOS && !installPrompt) {
      toast("در Safari گزینهٔ Share و سپس Add to Home Screen را انتخاب کن.");
      return;
    }

    if (!installPrompt) {
      toast("از منوی مرورگر گزینهٔ Install app یا Add to Home Screen را انتخاب کن.");
      return;
    }

    try {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === "accepted") {
        toast("درخواست نصب یسناگرام پذیرفته شد.");
      }
    } catch {
      toast("نصب خودکار در این مرورگر در دسترس نیست؛ از منوی مرورگر استفاده کن.");
    } finally {
      installPrompt = null;
      updateButton();
    }
  });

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
