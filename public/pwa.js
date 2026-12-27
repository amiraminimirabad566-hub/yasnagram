(() => {
  const buttons = Array.from(document.querySelectorAll("#pwaInstallButton, #pwaInstallButtonMobile"));
  if (!buttons.length) return;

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
    window.setTimeout(() => node.classList.remove("show"), 4200);
  };

  const updateButtons = () => {
    const standalone = isInstalled();
    buttons.forEach(button => {
      button.hidden = standalone;
      button.textContent = standalone ? "یسناگرام نصب است" : (button.id === "pwaInstallButtonMobile" ? "نصب" : "نصب یسناگرام");
      button.setAttribute("aria-label", standalone ? "یسناگرام نصب شده است" : "نصب یسناگرام");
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
    toast("یسناگرام نصب شد. اگر آیکون روی صفحهٔ اصلی نیست، فهرست برنامه‌های گوشی را بررسی کن و یسناگرام را به صفحهٔ اصلی اضافه کن.");
  });

  buttons.forEach(button => button.addEventListener("click", async () => {
    if (isInstalled()) {
      toast("یسناگرام نصب شده است؛ برای نمایش آیکون، آن را از فهرست برنامه‌های گوشی به صفحهٔ اصلی اضافه کن.");
      return;
    }

    if (isIOS && !installPrompt) {
      toast("در Safari گزینهٔ Share و سپس Add to Home Screen را انتخاب کن.");
      return;
    }

    if (!installPrompt) {
      toast("برای نصب، منوی سه‌نقطهٔ Chrome را باز کن و «نصب برنامه» را بزن. اگر نصب شده ولی آیکون نیست، فهرست برنامه‌های گوشی را بررسی کن.");
      return;
    }

    try {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === "accepted") {
        toast("درخواست نصب پذیرفته شد؛ پس از نصب، آیکون یسناگرام را در فهرست برنامه‌ها هم می‌توانی پیدا کنی.");
      }
    } catch {
      toast("نصب خودکار در این مرورگر در دسترس نیست؛ از منوی مرورگر استفاده کن.");
    } finally {
      installPrompt = null;
      updateButtons();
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
