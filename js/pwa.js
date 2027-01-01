// تشغيل التطبيق المثبّت، وأزرار تثبيته
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
if ("serviceWorker" in navigator && (!local || new URLSearchParams(location.search).has("sw"))) {
  // المتصفحات التي تفرض Trusted Types تقبل هذا الملف وحده
  const policy = self.trustedTypes?.createPolicy("mubdi", { createScriptURL: (url) => { if (url !== "sw.js") throw new TypeError("غير مسموح"); return url; } });
  navigator.serviceWorker.register(policy ? policy.createScriptURL("sw.js") : "sw.js").catch(() => {});
}

const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const $ = (id) => document.getElementById(id);
let ask;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; if ($("install")) $("install").hidden = false; });
addEventListener("appinstalled", () => { if ($("install")) $("install").hidden = true; say("تم التثبيت. افتح «مبدع الأنبار» من شاشة هاتفك."); });
function say(text) { const el = $("installState"); if (el) { el.textContent = text; el.hidden = false; } }
$("install")?.addEventListener("click", async () => { if (!ask) return; ask.prompt(); await ask.userChoice; ask = null; $("install").hidden = true; });

if (installed) { if ($("getApp")) $("getApp").hidden = true; say("أنت تستخدم التطبيق الآن."); }
// خطوات الجهاز الحالي أولًا
if (ios && $("iosSteps")) $("iosSteps").parentElement.prepend($("iosSteps"));
if ($("appQr")) import("./card.js").then(({ qrSvg }) => { const svg = qrSvg(new URL("app.html", location.href).href); svg.setAttribute("aria-label", "رمز QR لصفحة التطبيق"); $("appQr").prepend(svg); });
