// شاشة العرض العامة: تُحدَّث من قاعدة البيانات كل بضع ثوانٍ، ومن نافذة الحكم فورًا إذا كانت في المتصفح نفسه
import { doc, getDoc, getDocs, collection, query, limit } from "../vendor/firebase-firestore-lite.js";
import { db, configured } from "./firebase.js";
import { CATEGORIES, STAGES } from "./config.js";
import { h, $, arDigits, explain, NOT_CONFIGURED } from "./ui.js";
import { rounds, podium, roundName } from "./bracket.js";

const screen = $("#screen"), note = $("#note"), title = $("#title");
const label = (d) => `${d.stage === "final" ? STAGES.final : d.district}، ${CATEGORIES[d.category]}`;
let id = "", data = null, live = null, seen = 0, timer, last = "";

function side(d, m, code, i) {
  const won = m.winner && m.winner === code;
  return h("div", { class: "side" + (won ? " won" : m.winner && code ? " lost" : "") }, h("span", {}, code ? d.names[code] : m.bye ? "عبور مباشر" : "بانتظار الفائز"), m.res && m.res.s !== "wo" && h("b", {}, arDigits(m.res.w === i ? 2 : m.res.s[2])));
}
function draw() {
  const d = data, all = rounds(d.order, d.results), { champion } = podium(d.order, d.results), alone = d.order.filter(Boolean).length === 1;
  title.textContent = `بطولة السومو، ${label(d)}`;
  const now = d.now, m = now && all.flat().find((x) => x.key === now.key && x.a && x.b), pts = live?.now?.key === now?.key && live?.now ? live.now : now;
  // الجداول الكبيرة تبدأ من أول دور لم يكتمل حتى تبقى الأسماء مقروءة
  const first = d.order.length > 16 ? Math.min(all.findIndex((l) => l.some((x) => !x.winner)) < 0 ? all.length - 1 : all.findIndex((l) => l.some((x) => !x.winner)), all.length - 1) : 0;
  const next = !m && !champion && all.flat().find((x) => x.a && x.b && !x.winner);
  const board = h("div", { class: "fit" }, h("div", { class: "bracket" }, all.slice(first).map((list, r) => h("div", { class: "round" }, h("h3", {}, roundName(r + first, all.length)), h("div", { class: "games" }, list.map((x) =>
    h("div", { class: "slot" }, h("div", { class: "game" + (x.key === now?.key ? " playing" : "") + (x.bye ? " bye" : "") }, side(d, x, x.a, 0), side(d, x, x.b, 1)))))))));
  screen.replaceChildren(...[
    m && h("section", { class: "stage-now", "aria-label": "النزال الحالي" }, h("div", {}, h("strong", {}, d.names[m.a]), h("b", { class: "pts" }, arDigits(pts.a))), h("div", { class: "clock", id: "clock" }, h("b", { class: "clock-face" }, "ضد"), h("span", {}, "النزال الحالي")), h("div", {}, h("strong", {}, d.names[m.b]), h("b", { class: "pts" }, arDigits(pts.b)))),
    champion && h("div", { class: "champ" }, h("span", {}, alone ? "متأهل دون لقب محلي" : d.stage === "final" ? "بطل المحافظة" : "بطل القضاء"), h("strong", {}, d.names[champion])),
    next && h("p", { class: "next" }, "النزال التالي: ", h("strong", {}, `${d.names[next.a]} ضد ${d.names[next.b]}`)),
    !alone && h("div", { class: "board" }, board)].filter(Boolean));
  fit(); clock();
}
// يكبّر الجدول أو يصغّره ليملأ الشاشة
function fit() {
  const box = $(".board"), inner = $(".fit");
  if (!box) return;
  inner.style.transform = "none";
  const k = Math.min(box.clientWidth / inner.offsetWidth, box.clientHeight / inner.offsetHeight, 2);
  inner.style.transform = `translateX(-50%) scale(${k})`;
}
function clock() {
  const el = $("#clock"), c = live?.clock;
  if (!el || !c || Date.now() - seen > 3000) return;
  el.className = "clock " + c.phase; el.firstChild.textContent = c.face; el.lastChild.textContent = c.label;
}
async function poll() {
  clearTimeout(timer);
  let wait = 5000;
  if (!document.hidden) try {
    const snap = await getDoc(doc(db, "displays", id));
    note.textContent = "";
    if (!snap.exists()) { data = null; last = ""; title.textContent = "شاشة العرض"; screen.replaceChildren(h("p", { class: "next" }, "توقف عرض هذه المنافسة. ستظهر هنا عند بدء العرض مجددًا.")); }
    else {
      const d = snap.data(), stamp = String(d.at.seconds) + d.at.nanoseconds;
      if (Date.now() - d.at.toMillis() > 2 * 36e5) wait = 60000; // توفير للقراءات بعد انتهاء المنافسة
      if (stamp !== last) { last = stamp; data = d; draw(); }
    }
  } catch (err) { note.textContent = explain(err); wait = 15000; }
  timer = setTimeout(poll, wait);
}
async function choose() {
  title.textContent = "شاشة العرض";
  const snap = await getDocs(query(collection(db, "displays"), limit(40)));
  const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at.toMillis() - a.at.toMillis());
  screen.replaceChildren(h("div", { class: "choose" }, h("p", { class: "next" }, list.length ? "اختر المنافسة التي تريد عرضها:" : "لا توجد منافسة معروضة الآن. يبدأ العرض من تبويب السومو في لوحة الإدارة."), list.map((d) => h("a", { class: "btn", href: "#" + encodeURIComponent(d.id) }, label(d)))));
}
function start() {
  clearTimeout(timer); last = ""; data = null; live = null; screen.replaceChildren(); note.textContent = "";
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { id = ""; }
  if (/^(district|final)_(school|university|graduate)_[^/]*$/.test(id)) poll(); else choose().catch((err) => { note.textContent = explain(err); });
}
if (!configured) note.textContent = NOT_CONFIGURED;
else {
  new BroadcastChannel("mubdi-display").addEventListener("message", ({ data: m }) => {
    if (m.id !== id) return;
    if (m.refresh) return void poll();
    const changed = live?.now?.a !== m.now.a || live?.now?.b !== m.now.b;
    live = m; seen = Date.now();
    if (data?.now && changed) draw(); else clock();
  });
  addEventListener("hashchange", start); addEventListener("resize", fit);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && data) poll(); });
  document.fonts?.ready.then(fit);
  start();
}
$("#full").addEventListener("click", () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()));
