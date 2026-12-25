(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const make = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  const toast = message => {
    const node = $("#toast");
    if (node) {
      node.textContent = message;
      node.classList.add("show");
      setTimeout(() => node.classList.remove("show"), 2800);
    } else {
      window.alert(message);
    }
  };
  const request = async (url, body) => {
    const response = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "درخواست انجام نشد.");
    return data;
  };

  const dialog = make("dialog", "modal social-modal yasna-ai-dialog");
  dialog.id = "yasnaAiDialog";
  const closeRow = make("form", "modal-close");
  closeRow.method = "dialog";
  const close = make("button", "close-button", "×");
  close.type = "submit";
  close.setAttribute("aria-label", "بستن");
  closeRow.append(close);

  const heading = make("div", "yasna-ai-heading");
  const mark = make("span", "yasna-ai-mark", "✦");
  const headingCopy = make("div");
  headingCopy.append(make("h2", "", "دستیار هوشمند یسناگرام"), make("p", "muted", "با قدرت Claude"));
  heading.append(mark, headingCopy);

  const privacyNote = make("p", "yasna-ai-note", "این گفت‌وگو با هوش مصنوعی است، نه انسان. متن ارسالی برای پاسخ‌گویی به Claude فرستاده می‌شود؛ اطلاعات خصوصی یا رمزها را وارد نکن.");
  const tabs = make("div", "yasna-ai-tabs");
  const chatTab = make("button", "yasna-ai-tab active", "گفت‌وگو");
  const toolsTab = make("button", "yasna-ai-tab", "ابزار نوشتن");
  chatTab.type = toolsTab.type = "button";
  tabs.append(chatTab, toolsTab);

  const chatPanel = make("section", "yasna-ai-panel");
  const chatMessages = make("div", "yasna-ai-chat-messages");
  const chatInput = make("textarea", "yasna-ai-input");
  chatInput.placeholder = "پیامت را برای دستیار بنویس...";
  chatInput.maxLength = 1800;
  chatInput.rows = 3;
  const chatSend = make("button", "primary-button", "ارسال");
  chatSend.type = "button";
  const chatComposer = make("div", "yasna-ai-chat-composer");
  chatComposer.append(chatInput, chatSend);
  chatPanel.append(chatMessages, chatComposer);

  const toolsPanel = make("section", "yasna-ai-panel");
  toolsPanel.hidden = true;
  const toolInput = make("textarea", "yasna-ai-input");
  toolInput.placeholder = "ایده یا متن خودت را اینجا بنویس...";
  toolInput.maxLength = 2400;
  toolInput.rows = 5;
  const toolButtons = make("div", "yasna-ai-tool-buttons");
  const actions = [
    ["caption", "ساخت کپشن"],
    ["hashtags", "پیشنهاد هشتگ"],
    ["rewrite", "بازنویسی متن"],
    ["summarize", "خلاصه‌سازی"]
  ];
  actions.forEach(([action, label]) => {
    const button = make("button", "outline-button", label);
    button.type = "button";
    button.dataset.aiAction = action;
    toolButtons.append(button);
  });
  const toolOutput = make("div", "yasna-ai-output");
  toolOutput.hidden = true;
  const useOutput = make("button", "primary-button", "قرار دادن متن در پست");
  useOutput.type = "button";
  useOutput.hidden = true;
  toolsPanel.append(toolInput, toolButtons, toolOutput, useOutput);

  const reviewPanel = make("section", "yasna-ai-review-panel");
  reviewPanel.hidden = true;
  reviewPanel.append(make("h3", "", "کمک به بررسی گزارش‌ها (ویژه مدیر)"));
  const reportId = make("input", "yasna-ai-report-id");
  reportId.placeholder = "شناسه گزارش";
  reportId.setAttribute("aria-label", "شناسه گزارش برای تحلیل");
  const reviewButton = make("button", "outline-button", "تحلیل بی‌طرفانه گزارش");
  reviewButton.type = "button";
  const reviewOutput = make("div", "yasna-ai-output");
  reviewOutput.hidden = true;
  reviewPanel.append(reportId, reviewButton, reviewOutput);

  dialog.append(closeRow, heading, privacyNote, tabs, chatPanel, toolsPanel, reviewPanel);
  document.body.append(dialog);

  let history = [];
  let latestOutput = "";
  let busy = false;

  function addChatMessage(role, text) {
    const item = make("div", "yasna-ai-message " + role);
    item.textContent = text;
    chatMessages.append(item);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }
  async function sendChat() {
    const text = chatInput.value.trim();
    if (!text || busy) return;
    history.push({ role: "user", content: text });
    addChatMessage("user", text);
    chatInput.value = "";
    busy = true;
    chatSend.disabled = true;
    chatSend.textContent = "در حال پاسخ...";
    const pending = make("div", "yasna-ai-message assistant", "Claude در حال نوشتن پاسخ است...");
    chatMessages.append(pending);
    try {
      const result = await request("/api/ai/assist", { action: "chat", messages: history.slice(-8) });
      pending.textContent = result.answer;
      history.push({ role: "assistant", content: result.answer });
    } catch (error) {
      pending.remove();
      history.pop();
      toast(error.message);
    } finally {
      busy = false;
      chatSend.disabled = false;
      chatSend.textContent = "ارسال";
      chatInput.focus();
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }
  }

  async function runTool(action) {
    const text = toolInput.value.trim();
    if (!text || busy) return toast("ابتدا متن یا ایده‌ات را وارد کن.");
    busy = true;
    toolButtons.querySelectorAll("button").forEach(button => button.disabled = true);
    toolOutput.hidden = false;
    toolOutput.textContent = "Claude در حال آماده‌کردن متن است...";
    useOutput.hidden = true;
    try {
      const result = await request("/api/ai/assist", { action, text });
      latestOutput = result.answer;
      toolOutput.textContent = latestOutput;
      useOutput.hidden = false;
    } catch (error) {
      toolOutput.textContent = error.message;
    } finally {
      busy = false;
      toolButtons.querySelectorAll("button").forEach(button => button.disabled = false);
    }
  }

  function showTab(tab) {
    const chat = tab === "chat";
    chatTab.classList.toggle("active", chat);
    toolsTab.classList.toggle("active", !chat);
    chatPanel.hidden = !chat;
    toolsPanel.hidden = chat;
  }
  chatTab.onclick = () => showTab("chat");
  toolsTab.onclick = () => showTab("tools");
  chatSend.onclick = sendChat;
  chatInput.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendChat();
    }
  });
  toolButtons.addEventListener("click", event => {
    const button = event.target.closest("[data-ai-action]");
    if (button) runTool(button.dataset.aiAction);
  });
  useOutput.onclick = () => {
    const postInput = $("#postInput");
    if (!postInput || !latestOutput) return;
    postInput.value = latestOutput;
    postInput.dispatchEvent(new Event("input", { bubbles: true }));
    dialog.close();
    postInput.focus();
    toast("متن در کادر پست قرار گرفت؛ قبل از انتشار آن را بررسی کن.");
  };
  reviewButton.onclick = async () => {
    if (!reportId.value.trim() || busy) return toast("شناسه گزارش را وارد کن.");
    busy = true;
    reviewButton.disabled = true;
    reviewOutput.hidden = false;
    reviewOutput.textContent = "در حال تحلیل گزارش...";
    try {
      const result = await request("/api/ai/review-report", { reportId: reportId.value.trim() });
      reviewOutput.textContent = result.answer + "\n\nیادآوری: تصمیم نهایی و هرگونه اقدام فقط با مدیر انسانی است.";
    } catch (error) {
      reviewOutput.textContent = error.message;
    } finally {
      busy = false;
      reviewButton.disabled = false;
    }
  };

  function openAssistant() {
    if ($("#authOpen")?.textContent !== "حساب من") {
      toast("برای استفاده از دستیار هوشمند ابتدا وارد حساب شو.");
      $("#authOpen")?.click();
      return;
    }
    if (!dialog.open) dialog.showModal();
  }
  document.querySelectorAll("[data-open-ai]").forEach(button => button.addEventListener("click", openAssistant));
  $("#aiCaptionButton")?.addEventListener("click", async () => {
    if ($("#authOpen")?.textContent !== "حساب من") {
      toast("برای استفاده از دستیار هوشمند ابتدا وارد حساب شو.");
      $("#authOpen")?.click();
      return;
    }
    const postInput = $("#postInput");
    const idea = postInput?.value.trim();
    if (!idea) return toast("ابتدا ایده یا موضوع پستت را بنویس.");
    const button = $("#aiCaptionButton");
    button.disabled = true;
    button.textContent = "در حال ساخت کپشن...";
    try {
      const result = await request("/api/ai/assist", { action: "caption", text: idea });
      postInput.value = result.answer;
      postInput.dispatchEvent(new Event("input", { bubbles: true }));
      toast("کپشن آماده شد؛ قبل از انتشار بررسی‌اش کن.");
    } catch (error) {
      toast(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "✦ کمک Claude برای کپشن";
    }
  });

  Promise.all([
    fetch("/api/auth/me", { credentials: "same-origin" }).then(response => response.ok ? response.json() : null),
    fetch("/api/ai/status", { credentials: "same-origin" }).then(response => response.ok ? response.json() : { enabled: false })
  ]).then(([account, status]) => {
    if (account?.user?.isAdmin) reviewPanel.hidden = false;
    if (!status?.enabled) {
      document.querySelectorAll("[data-open-ai]").forEach(button => button.hidden = true);
      const captionButton = $("#aiCaptionButton");
      if (captionButton) captionButton.hidden = true;
    }
  }).catch(() => {
    document.querySelectorAll("[data-open-ai]").forEach(button => button.hidden = true);
    const captionButton = $("#aiCaptionButton");
    if (captionButton) captionButton.hidden = true;
  });
})();
