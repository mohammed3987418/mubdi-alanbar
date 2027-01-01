// تبويب النسخة الاحتياطية، لمدير النظام فقط
import { doc, getDoc, getDocs, collection, Timestamp, Bytes } from "../vendor/firebase-firestore-lite.js";
import { db } from "./firebase.js";
import { h, notice, arDigits, fmtDate } from "./ui.js";
import { zip, safeName } from "./zip.js";

const LAST = "mubdi-backup";
// تواريخ Firestore تُحفظ بدقتها الكاملة حتى يمكن استرجاعها كما كانت
const pack = (v) => v instanceof Timestamp ? { $time: [v.seconds, v.nanoseconds] } : v instanceof Bytes ? { $bytes: v.toBase64() }
  : Array.isArray(v) ? v.map(pack) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)])) : v;

export function renderBackup({ me, content, msg, busy, csv }) {
  const files = h("input", { type: "checkbox", checked: true }), bar = h("progress", { max: 1, value: 0, hidden: true, "aria-label": "تقدم النسخ" }), step = h("p", { role: "status" });
  const last = h("p", { class: "opt" }), go = h("button", { class: "btn", onclick: (e) => busy(e.target, run) }, "نزّل نسخة احتياطية");
  const showLast = () => { const t = Number(localStorage.getItem(LAST)); last.textContent = t ? `آخر نسخة نُزّلت من هذا الجهاز: ${fmtDate(new Date(t))}.` : "لم تُنزَّل أي نسخة من هذا الجهاز بعد."; };
  try { showLast(); } catch { /* التخزين ممنوع */ }
  content.append(h("h2", {}, "النسخة الاحتياطية"),
    h("p", {}, "ملف ZIP واحد فيه الطلبات وسجلاتها، ودرجات الحكام، وجداول السومو، والحضور، والفحص الفني، والمواعيد، والاعتراضات، والنتائج، والكادر، والإعدادات."),
    h("label", { class: "check" }, files, h("span", {}, "مع صور البطاقات والوثائق ", h("span", { class: "opt" }, "(حجم أكبر ووقت أطول)"))),
    h("div", { class: "actions" }, go), bar, step, last,
    h("div", { class: "notice warn" }, "في الملف بيانات شخصية للطلاب، وبعضهم قاصرون. احفظه في حاسوبك أو في ذاكرة خارجية عندك، ولا ترسله في واتساب أو البريد."));

  async function run() {
    const now = new Date(), out = { format: "mubdi-alanbar-backup", version: 1, createdAt: now.toISOString(), createdBy: me.name, withFiles: files.checked };
    notice(msg, ""); bar.hidden = false; bar.removeAttribute("value"); files.disabled = true;
    const warn = (e) => e.preventDefault();
    addEventListener("beforeunload", warn);
    try {
      step.textContent = "يجري نسخ البيانات…";
      const all = async (name) => (await getDocs(collection(db, name))).docs;
      const MORE = { inspections: "الفحص الفني", schedule: "المواعيد", objections: "الاعتراضات", displays: "شاشة العرض" }, skipped = [];
      const [regs, ...rest] = await Promise.all(["registrations", "scores", "brackets", "attendance", "staff"].map(all));
      // الأقسام الأحدث: إذا لم تُنشر قواعدها بعد فهي فارغة أصلًا، ويُذكر ذلك في الملخص
      const more = await Promise.all(Object.keys(MORE).map((name) => all(name).catch((err) => { if (err.code !== "permission-denied") throw err; skipped.push(MORE[name]); return []; })));
      const table = (docs) => Object.fromEntries(docs.map((d) => [d.id, pack(d.data())]));
      ["scores", "brackets", "attendance", "staff"].forEach((name, i) => { out[name] = table(rest[i]); });
      Object.keys(MORE).forEach((name, i) => { out[name] = table(more[i]); });
      out.settings = {};
      for (const id of ["public", "judging", "results"]) { const d = await getDoc(doc(db, "settings", id)); if (d.exists()) out.settings[id] = pack(d.data()); }
      out.registrations = {};
      const entries = [], queue = [...regs];
      let done = 0, count = 0, failed = false;
      // أي فشل يوقف النسخ كله، فلا تُحفظ نسخة ناقصة
      async function worker() {
        for (let d; (d = queue.shift());) {
          const r = d.data(), item = { ...pack(r), id: d.id };
          const subs = await Promise.all(["log", ...(files.checked ? ["files"] : [])].map((s) => getDocs(collection(db, "registrations", d.id, s))));
          item.$log = table(subs[0].docs);
          if (subs[1]) {
            item.$files = {};
            const folder = `المرفقات/${safeName(`${d.id} ${r.teamName || r.members[0].name}`)}`;
            for (const f of subs[1].docs) {
              const { type, data } = f.data(), [kind, i] = f.id.split("_"), who = r.members[i]?.name || "";
              const label = kind === "id" ? `${r.category === "graduate" ? "وثيقة التخرج" : "البطاقة الوطنية"} ${who}` : kind === "consent" ? `موافقة ولي الأمر ${who}` : "استكمال";
              const path = `${folder}/${safeName(`${f.id} ${label}`)}.${type === "application/pdf" ? "pdf" : "jpg"}`;
              entries.push([path, data.toUint8Array()]);
              item.$files[f.id] = { type, path };
              count++;
            }
          }
          if (failed) return;
          out.registrations[d.id] = item;
          bar.value = ++done / regs.length;
          step.textContent = `نُسخ ${arDigits(done)} من ${arDigits(regs.length)} طلب${count ? `، و${arDigits(count)} مرفق` : ""}.`;
        }
      }
      try { await Promise.all(Array.from({ length: 4 }, worker)); } catch (err) { failed = true; queue.length = 0; throw err; }
      const list = regs.map((d) => ({ code: d.id, ...d.data() })).sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis());
      const summary = `طلبات: ${list.length}، بطاقات تحكيم: ${Object.keys(out.scores).length}، جداول سومو: ${Object.keys(out.brackets).length}، تسجيلات حضور: ${Object.keys(out.attendance).length}، حسابات كادر: ${Object.keys(out.staff).length}، فحوص فنية: ${Object.keys(out.inspections).length}، مواعيد: ${Object.keys(out.schedule).length}، اعتراضات: ${Object.keys(out.objections).length}، مرفقات: ${files.checked ? count : "غير مشمولة"}${skipped.length ? `، أقسام لم تُقرأ لأن قواعدها غير منشورة: ${skipped.join("، ")}` : ""}`;
      const blob = new Blob(zip([["اقرأني.txt", `\ufeffنسخة احتياطية من نظام تسجيل مبدع الأنبار\r\nالتاريخ: ${fmtDate(now)}\r\n${summary}\r\n\r\nالطلبات.csv يُفتح في Excel.\r\nbackup.json فيه كل البيانات كاملة للاسترجاع، فلا تعدّله.\r\nكلمات المرور ليست في النسخة.\r\n`],
        ["الطلبات.csv", csv(list)], ["backup.json", JSON.stringify(out)], ...entries], now), { type: "application/zip" });
      const pad = (n) => String(n).padStart(2, "0"), url = URL.createObjectURL(blob);
      h("a", { href: url, download: `mubdi-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.zip` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      try { localStorage.setItem(LAST, String(now.getTime())); showLast(); } catch { /* التخزين ممنوع */ }
      step.textContent = arDigits(summary) + `. الحجم ${arDigits((blob.size / 1048576).toFixed(1)).replace(".", "٫")} ميغابايت.`;
      notice(msg, "اكتملت النسخة ونزلت في مجلد التنزيلات. افتحها وتأكد من محتواها.", "info");
    } catch (err) { step.textContent = "لم تكتمل النسخة، ولم يُنزَّل أي ملف."; throw err; } finally { bar.hidden = true; files.disabled = false; removeEventListener("beforeunload", warn); }
  }
}
