(() => {
  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        console.warn("YasnaGram offline support could not be registered.");
      });
    }, { once: true });
  }
  window.addEventListener("online", () => {
    const node=document.getElementById("toast");
    if(node){node.textContent="اتصال اینترنت برقرار شد.";node.classList.add("show");}
  });
  window.addEventListener("offline", () => {
    const node=document.getElementById("toast");
    if(node){node.textContent="اتصال اینترنت قطع شد.";node.classList.add("show");}
  });
})();