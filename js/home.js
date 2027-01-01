import { doc, getDoc } from "../vendor/firebase-firestore-lite.js";
import { db, configured } from "./firebase.js";
import { $, h, fmtDate, arDigits } from "./ui.js";
import { TRACKS, TRACK_RULES } from "./config.js";

export async function registrationState() {
  const s = (await getDoc(doc(db, "settings", "public"))).data();
  if (!s) return { open: false, text: "لم يُفتح التسجيل بعد.", data: {} };
  const ended = s.closesAt && s.closesAt.toDate() <= new Date();
  const open = s.open && !ended;
  let text = open ? "التسجيل مفتوح" + (s.closesAt ? ` حتى ${fmtDate(s.closesAt)}.` : ".")
    : ended ? "انتهت مدة التسجيل." : "التسجيل مغلق حاليًا.";
  if (s.message) text += " " + s.message;
  return { open, text, data: s };
}

$("#terms")?.append(...Object.entries(TRACK_RULES).map(([key, rules]) => h("article", { class: "k-" + key },
  h("h3", {}, TRACKS[key]), h("ul", {}, ...rules.map((t) => h("li", {}, t))))));

const still = $("#botsToggle");
if (still) {
  still.hidden = false;
  still.addEventListener("click", () => { still.textContent = $("#bots").classList.toggle("still") ? "شغّل الحركة" : "أوقف الحركة"; });
}

const el = $("#state");
if (el && configured) {
  registrationState().then((s) => { el.textContent = s.text; el.classList.toggle("open", s.open); details(s); }).catch(() => {});
  getDoc(doc(db, "settings", "results")).then((d) => { $("#announce").hidden = !d.data()?.rows.length; }).catch(() => {});
}

function details({ open, data }) {
  const day = (v) => new Intl.DateTimeFormat("ar-IQ-u-nu-arab", { dateStyle: "long", timeZone: "UTC" }).format(new Date(v + "T00:00:00Z"));
  if (data.closesAt) $("#whenReg").textContent = `حتى ${fmtDate(data.closesAt)}`;
  if (data.districtAt) $("#whenDistrict").textContent = day(data.districtAt);
  if (data.finalAt) $("#whenFinal").textContent = day(data.finalAt);
  // المرحلة الحالية: التسجيل ما دام مفتوحًا، ثم أقرب موعد معلن
  const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), items = $("#plan").children;
  const now = open ? 0 : data.districtAt && data.districtAt >= today ? 1 : data.finalAt && data.finalAt >= today ? 2 : -1;
  if (now >= 0) items[now].classList.add("now");
  if (data.phone) {
    $("#contact").hidden = false;
    $("#contactWa").href = `https://wa.me/964${data.phone.slice(1)}`;
    $("#contactTel").href = `tel:${data.phone}`;
    $("#contactTel").replaceChildren("اتصل ", h("bdi", {}, data.phone));
  }
  if (open && data.closesAt) countdown(data.closesAt.toMillis());
}
function countdown(end) {
  const box = $("#countdown"), parts = [["يوم", 864e5], ["ساعة", 36e5], ["دقيقة", 6e4], ["ثانية", 1e3]].map(([t, ms]) => ({ ms, b: h("b", {}), t }));
  box.setAttribute("role", "timer");
  box.setAttribute("aria-label", "الوقت المتبقي على إغلاق التسجيل");
  box.append(h("span", { class: "cap" }, "يُغلق التسجيل بعد"), ...parts.map((p) => h("span", {}, p.b, p.t)));
  const tick = () => {
    let left = end - Date.now();
    if (left <= 0) { box.hidden = true; clearInterval(timer); el.textContent = "انتهت مدة التسجيل."; el.classList.remove("open"); return; }
    for (const p of parts) { p.b.textContent = arDigits(Math.floor(left / p.ms)); left %= p.ms; }
    box.hidden = false;
  };
  const timer = setInterval(tick, 1000);
  tick();
}
