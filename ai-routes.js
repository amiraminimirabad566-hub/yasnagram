const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 8;
const requestWindows = new Map();

const cleanText = (value, max = 2400) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

function rateLimit(userId) {
  const now = Date.now();
  const recent = (requestWindows.get(userId) || []).filter(time => now - time < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) return false;
  recent.push(now);
  requestWindows.set(userId, recent);
  return true;
}

function isSameOrigin(req) {
  return !!req.get("origin") && req.get("origin") === `${req.protocol}://${req.get("host")}`;
}

async function askClaude({ system, messages, maxTokens = 800 }) {
  if (process.env.ANTHROPIC_MINORS_SAFEGUARDS_READY !== "true") {
    const error = new Error("فعال‌سازی Claude تا تکمیل بررسی سنی، پالایش محتوا، پایش و الزامات حریم خصوصی کاربران کم‌سن غیرفعال است.");
    error.status = 503;
    throw error;
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    const error = new Error("اتصال Claude هنوز کامل نشده است؛ کلید API باید در تنظیمات امن سرور ثبت شود.");
    error.status = 503;
    throw error;
  }

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-6",
      max_tokens: maxTokens,
      system,
      messages
    }),
    signal: AbortSignal.timeout(30_000)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(response.status === 401
      ? "کلید Claude معتبر نیست؛ تنظیمات API را بررسی کن."
      : response.status === 429
        ? "سرویس Claude فعلاً درخواست‌های زیادی دریافت کرده؛ کمی بعد دوباره امتحان کن."
        : "ارتباط با Claude برقرار نشد؛ کمی بعد دوباره تلاش کن.");
    error.status = response.status === 429 ? 429 : 502;
    throw error;
  }

  const answer = (data.content || [])
    .filter(block => block.type === "text")
    .map(block => block.text)
    .join("\n")
    .trim();

  if (!answer) {
    const error = new Error("Claude پاسخ متنی برنگرداند؛ دوباره تلاش کن.");
    error.status = 502;
    throw error;
  }
  return answer.slice(0, 9000);
}

const BASE_SYSTEM = [
  "تو دستیار هوشمند فارسی‌زبان یسناگرام هستی.",
  "با لحن دوستانه، روشن، محترمانه و مختصر پاسخ بده.",
  "کاربران ممکن است نوجوان باشند؛ محتوای مناسب سن ارائه کن و از محتوای جنسی صریح، خشونت گرافیکی، خودآسیبی و راهنمایی فعالیت‌های خطرناک خودداری کن.",
  "اطلاعات خصوصی کاربران را درخواست نکن و درباره داده‌هایی که در اختیار نداری ادعا نساز.",
  "برای پست‌ها و کپشن‌ها متن اصیل بساز و هشتگ‌های مرتبط و غیرگمراه‌کننده پیشنهاد بده."
].join(" ");

export async function installAiFeatures(app, pool, requireUser) {
  app.get("/api/ai/status", requireUser, (req, res) => {
    res.json({ enabled: process.env.ANTHROPIC_MINORS_SAFEGUARDS_READY === "true" && !!process.env.ANTHROPIC_API_KEY });
  });

  app.post("/api/ai/assist", requireUser, async (req, res) => {
    try {
      if (!isSameOrigin(req)) return res.status(403).json({ error: "درخواست نامعتبر است." });
      if (!rateLimit(req.user.id)) {
        return res.status(429).json({ error: "برای جلوگیری از مصرف بیش از حد، کمی صبر کن و دوباره تلاش کن." });
      }

      const action = String(req.body?.action || "");
      const text = cleanText(req.body?.text, 2400);
      const prompts = {
        caption: "بر اساس ایده یا توضیح زیر، یک کپشن فارسی جذاب و طبیعی برای پست شبکه اجتماعی بنویس. از اغراق و ادعاهای ساختگی پرهیز کن. فقط کپشن را برگردان.",
        hashtags: "برای متن زیر ۸ تا ۱۲ هشتگ فارسی یا انگلیسی مرتبط، کوتاه و واقعی پیشنهاد بده. هشتگ‌ها را در یک یا دو خط بنویس و از هشتگ‌های نامرتبط یا گمراه‌کننده پرهیز کن.",
        rewrite: "متن زیر را روان‌تر، خواناتر و خوش‌ساخت‌تر بازنویسی کن، بدون اینکه معنی یا لحن اصلی آن بی‌دلیل عوض شود. فقط نسخه بازنویسی‌شده را برگردان.",
        summarize: "متن زیر را به فارسی در چند جمله کوتاه و دقیق خلاصه کن. نکته مهمی را اضافه یا حذف نکن.",
        chat: ""
      };

      if (!["caption", "hashtags", "rewrite", "summarize", "chat"].includes(action)) {
        return res.status(400).json({ error: "درخواست هوش مصنوعی معتبر نیست." });
      }

      let messages;
      if (action === "chat") {
        const incoming = Array.isArray(req.body?.messages) ? req.body.messages.slice(-8) : [];
        messages = incoming
          .filter(item => item && ["user", "assistant"].includes(item.role))
          .map(item => ({ role: item.role, content: cleanText(item.content, 1800) }))
          .filter(item => item.content);
        if (!messages.length || messages[messages.length - 1].role !== "user") {
          return res.status(400).json({ error: "پیامت را بنویس." });
        }
      } else {
        if (!text) return res.status(400).json({ error: "ابتدا متن یا ایده‌ات را وارد کن." });
        messages = [{ role: "user", content: prompts[action] + "\n\n" + text }];
      }

      const answer = await askClaude({ system: BASE_SYSTEM, messages, maxTokens: action === "chat" ? 900 : 500 });
      res.json({ ok: true, answer, model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-6" });
    } catch (error) {
      console.error("claude_assist_error", error?.message || "unknown");
      res.status(error.status || 502).json({ error: error.status ? error.message : "درخواست به Claude انجام نشد." });
    }
  });

  app.post("/api/ai/review-report", requireUser, async (req, res) => {
    try {
      if (!isSameOrigin(req)) return res.status(403).json({ error: "درخواست نامعتبر است." });
      if (!req.user.is_admin) return res.status(403).json({ error: "فقط مدیر می‌تواند گزارش‌ها را با کمک هوش مصنوعی بررسی کند." });
      if (!rateLimit("admin:" + req.user.id)) {
        return res.status(429).json({ error: "کمی صبر کن و دوباره تلاش کن." });
      }

      const reportId = cleanText(req.body?.reportId, 100);
      if (!reportId) return res.status(400).json({ error: "شناسه گزارش وارد نشده است." });
      const reportResult = await pool.query(
        "SELECT id,target_type,target_id,reason,details,status FROM reports WHERE id=$1",
        [reportId]
      );
      if (!reportResult.rowCount) return res.status(404).json({ error: "گزارش پیدا نشد." });

      const report = reportResult.rows[0];
      let targetText = "";
      if (report.target_type === "post") {
        const target = await pool.query("SELECT body AS content FROM posts WHERE id=$1", [report.target_id]);
        targetText = target.rows[0]?.content || "";
      } else if (report.target_type === "comment") {
        const target = await pool.query("SELECT body AS content FROM comments WHERE id=$1", [report.target_id]);
        targetText = target.rows[0]?.content || "";
      } else if (report.target_type === "story") {
        const target = await pool.query("SELECT text AS content FROM stories WHERE id=$1", [report.target_id]);
        targetText = target.rows[0]?.content || "";
      } else if (report.target_type === "user") {
        const target = await pool.query(
          "SELECT u.username,p.bio AS content FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=$1",
          [report.target_id]
        );
        targetText = target.rows[0] ? "@" + target.rows[0].username + "\n" + (target.rows[0].content || "") : "";
      }

      const answer = await askClaude({
        system: BASE_SYSTEM + " تو فقط یک دستیار کمکی برای مدیر هستی. تصمیم نهایی همیشه با انسان است. از یک گزارش تنها نتیجه قطعی نگیر؛ زمینه، احتمال سوءتفاهم و شواهد ناکافی را روشن کن. هیچ اقدامی روی حساب یا محتوا انجام نده.",
        messages: [{
          role: "user",
          content: [
            "گزارش کاربر برای بررسی انسانی:",
            "نوع هدف: " + report.target_type,
            "علت گزارش: " + report.reason,
            "توضیح گزارش‌دهنده: " + cleanText(report.details, 700),
            "متن هدف گزارش‌شده: " + cleanText(targetText, 1800),
            "لطفاً خلاصه بی‌طرفانه، نکات مرتبط با قوانین جامعه و مواردی را که مدیر باید پیش از تصمیم بررسی کند، ارائه بده. تصمیم یا اقدام خودکار نکن."
          ].join("\n")
        }],
        maxTokens: 650
      });
      res.json({ ok: true, answer, reportStatus: report.status });
    } catch (error) {
      console.error("claude_report_review_error", error?.message || "unknown");
      res.status(error.status || 502).json({ error: error.status ? error.message : "تحلیل گزارش انجام نشد." });
    }
  });
}
