(() => {
  "use strict";
  const capacitor = window.Capacitor;
  const isNative = !!(capacitor && typeof capacitor.isNativePlatform === "function" && capacitor.isNativePlatform());
  if (!isNative) return;

  const API_BASE = "https://yasnagram-app.onrender.com";
  window.YASNAGRAM_API_BASE = API_BASE;
  const rewrite = value => {
    if (typeof value !== "string") return value;
    if (value.startsWith("/api/")) return API_BASE + value;
    if (value.startsWith("api/")) return API_BASE + "/" + value;
    return value;
  };

  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const raw = typeof input === "string" ? input : (input && input.url) || String(input);
    const url = rewrite(raw);
    const isApi = typeof url === "string" && url.startsWith(API_BASE + "/api/");
    if (!isApi) return originalFetch(input, init);
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init.headers || {}).forEach((value, key) => headers.set(key, value));
    headers.set("X-YasnaGram-App", "capacitor-v1");
    return originalFetch(url, { ...init, headers, credentials: "include" });
  };

  const xhrOpen = XMLHttpRequest.prototype.open;
  const xhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    const rewritten = rewrite(String(url));
    this.__yasnaGramNativeApi = typeof rewritten === "string" && rewritten.startsWith(API_BASE + "/api/");
    return xhrOpen.call(this, method, rewritten, ...rest);
  };
  XMLHttpRequest.prototype.send = function(body) {
    if (this.__yasnaGramNativeApi) {
      this.withCredentials = true;
      this.setRequestHeader("X-YasnaGram-App", "capacitor-v1");
    }
    return xhrSend.call(this, body);
  };

  const patchSrc = prototype => {
    if (!prototype) return;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "src");
    if (!descriptor || !descriptor.set || !descriptor.get || descriptor.configurable === false) return;
    Object.defineProperty(prototype, "src", {
      configurable: true,
      enumerable: descriptor.enumerable,
      get() { return descriptor.get.call(this); },
      set(value) {
        const rewritten = rewrite(String(value));
        if (typeof rewritten === "string" && rewritten.startsWith(API_BASE + "/api/")) {
          this.crossOrigin = "use-credentials";
        }
        descriptor.set.call(this, rewritten);
      }
    });
  };
  patchSrc(window.HTMLImageElement && HTMLImageElement.prototype);
  patchSrc(window.HTMLMediaElement && HTMLMediaElement.prototype);
  patchSrc(window.HTMLSourceElement && HTMLSourceElement.prototype);
})();
