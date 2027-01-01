// إدارة نزال السومو بالمؤقت: ٥ ثوانٍ للانطلاق، ثم ٦٠ ثانية، والفوز لأول نقطتين
import { h, options, arDigits } from "./ui.js";

const LEAD = 5, PLAY = 60, REST = 60, REPAIR = 180;
const HOW = ["خروج المنافس من الحلبة", "سكون المنافس ١٠ ثوانٍ", "لمس المنافس روبوته دون إذن", "بداية مبكرة متكررة من المنافس", "الأقل وزنًا بعد تكرار التعادل", "القرعة بعد تساوي الوزنين"];
const LABEL = { idle: "جاهز", lead: "ابتعدوا عن الحلبة", play: "اللعب جارٍ", stop: "توقفت الجولة", over: "انتهى الوقت", rest: "دقيقة التموضع وتبديل الجهتين", repair: "مهلة إصلاح", won: "انتهى النزال" };

let audio;
function beep(freq, ms) {
  try {
    audio ||= new AudioContext();
    audio.resume();
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.frequency.value = freq; o.connect(g).connect(audio.destination);
    g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + ms / 1000);
    o.start(t); o.stop(t + ms / 1000);
  } catch { /* المتصفح لا يتيح الصوت */ }
}
// من يأخذ النقطة عند تكرار التعادل
export function tieBreak(names, [a, b]) {
  if (!a || !b) return "إذا تكرر التعادل فالنقطة للأقل وزنًا. الوزن غير مسجل لأحد الفريقين، فراجع سجل الفحص.";
  if (a === b) return `إذا تكرر التعادل تُجرى قرعة علنية، فالوزنان متساويان (${arDigits(a)} غرام).`;
  const w = a < b ? 0 : 1;
  return `إذا تكرر التعادل فالنقطة لفريق ${names[w]}، لأنه الأقل وزنًا (${arDigits([a, b][w])} مقابل ${arDigits([a, b][1 - w])} غرام).`;
}

// id: مفتاح يحفظ النقاط في المتصفح إذا أُغلقت النافذة أو حُدّثت الصفحة
export function referee({ id, names, weights, onPoints, onClock, onSave }) {
  const KEY = "mubdi-match-" + id;
  let s = { log: [], re: 0, repair: [false, false] }, phase = "idle", end = 0, left = PLAY, timer = null, who = 0, lastBeep = 0;
  try { s = JSON.parse(sessionStorage.getItem(KEY)) || s; } catch { /* قيمة تالفة */ }
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* التخزين ممنوع */ } };
  const points = () => [0, 1].map((i) => s.log.filter((x) => x.w === i).length);
  const winner = () => points().indexOf(2);

  const face = h("b", { class: "clock-face" }), label = h("span"), clock = h("div", { class: "clock", role: "timer" }, face, label);
  const how = h("select", { id: "mHow" }); options(how, HOW);
  const go = h("button", { type: "button", class: "btn", onclick: () => (["lead", "play"].includes(phase) ? halt("stop") : run("lead", LEAD)) });
  const again = h("button", { type: "button", class: "btn alt", onclick: () => { s.re++; keep(); halt("idle"); } }, "أعد الجولة دون نقطة");
  const rest = h("button", { type: "button", class: "btn alt", onclick: () => run("rest", REST) }, "دقيقة التموضع");
  const undo = h("button", { type: "button", class: "btn alt small", onclick: () => { s.log.pop(); s.re = 0; keep(); halt("idle"); onPoints(points()); } }, "تراجع عن آخر نقطة");
  const save = h("button", { type: "button", class: "btn", onclick: () => onSave(save, { w: winner(), s: `2-${Math.min(...points())}`, rounds: s.log }) });
  const score = [0, 1].map(() => h("b", { class: "pts" })), give = [0, 1].map((i) => h("button", { type: "button", class: "btn", onclick: () => point(i) }, "نقطة للفريق"));
  const fix = [0, 1].map((i) => h("button", { type: "button", class: "btn alt small", onclick: () => { s.repair[i] = true; who = i; keep(); run("repair", REPAIR); } }, "مهلة إصلاح"));
  const log = h("ol", { class: "round-log" }), tie = h("p", { class: "hint" }), saveRow = h("div", { class: "champ" }), again2 = h("p", { class: "flag" });

  function point(i) {
    if (winner() >= 0) return;
    const sec = phase === "play" || phase === "stop" || phase === "over" ? Math.min(PLAY, Math.max(0, Math.round(PLAY - remaining()))) : 0;
    s.log.push({ w: i, sec, how: how.value, re: s.re });
    s.re = 0; how.selectedIndex = 0; keep();
    halt(winner() >= 0 ? "won" : "idle");
    onPoints(points());
  }
  const running = () => ["lead", "play", "rest", "repair"].includes(phase);
  const remaining = () => (running() ? Math.max(0, (end - performance.now()) / 1000) : left);
  function run(next, seconds) { phase = next; end = performance.now() + seconds * 1000; lastBeep = 0; clearInterval(timer); timer = setInterval(tick, 100); if (next === "lead") beep(520, 90); draw(); tick(); }
  function halt(next) { if (running()) left = phase === "play" ? remaining() : PLAY; if (next === "idle") left = PLAY; clearInterval(timer); timer = null; phase = next; draw(); tick(); }
  function tick() {
    if (running() && remaining() <= 0) {
      if (phase === "lead") { beep(1040, 500); return run("play", PLAY); }
      beep(330, 900);
      left = 0;
      return halt2(phase === "play" ? "over" : "idle");
    }
    const sec = Math.ceil(remaining());
    if (sec !== lastBeep && ((phase === "lead" && sec < LEAD) || (phase === "play" && sec <= 3))) beep(520, 90);
    lastBeep = sec;
    face.textContent = arDigits(phase === "repair" ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}` : sec);
    clock.className = "clock " + phase;
    onClock({ face: face.textContent, label: label.textContent, phase });
  }
  function halt2(next) { clearInterval(timer); timer = null; phase = next; left = next === "over" ? 0 : PLAY; draw(); tick(); }
  function draw() {
    const p = points(), won = winner(), live = ["lead", "play"].includes(phase), n = s.log.length + 1;
    if (won >= 0) phase = "won";
    label.textContent = phase === "repair" ? `${LABEL.repair}: ${names[who]}` : phase === "won" ? `فاز ${names[won]}` : ["idle", "play"].includes(phase) ? `الجولة ${arDigits(n)}${s.re ? "، إعادة" : ""}: ${LABEL[phase]}` : LABEL[phase];
    go.textContent = live ? "أوقف الجولة" : "ابدأ الجولة"; go.className = "btn " + (live ? "danger" : "");
    score.forEach((el, i) => { el.textContent = arDigits(p[i]); });
    give.forEach((b) => { b.disabled = won >= 0 || phase === "lead"; });
    fix.forEach((b, i) => { b.disabled = live || won >= 0 || s.repair[i]; });
    go.disabled = won >= 0; again.disabled = won >= 0 || live; rest.disabled = live || won >= 0; undo.hidden = !s.log.length;
    tie.textContent = tieBreak(names, weights);
    again2.textContent = s.re > 1 ? `أُعيدت هذه الجولة ${arDigits(s.re)} مرات. اللائحة تسمح بإعادة واحدة عند التعادل، ثم يُطبَّق الحسم.` : ""; again2.hidden = s.re < 2;
    log.replaceChildren(...s.log.map((x) => h("li", {}, h("strong", {}, names[x.w]), ` ${x.how}${x.sec ? `، بعد ${arDigits(x.sec)} ثانية` : ""}${x.re ? "، بعد إعادة" : ""}`)));
    saveRow.hidden = won < 0;
    if (won >= 0) { save.textContent = "احفظ النتيجة"; saveRow.replaceChildren(h("span", {}, "الفائز بالنزال"), h("strong", {}, `${names[won]} ${arDigits(`2–${Math.min(...p)}`)}`), save); }
  }
  const el = h("div", { class: "referee" }, clock,
    h("div", { class: "versus" }, [0, 1].map((i) => h("div", {}, h("strong", {}, names[i]), h("span", { class: "opt" }, weights[i] ? `${arDigits(weights[i])} غرام` : "لم يُسجَّل الوزن"), score[i], give[i], fix[i]))),
    saveRow, h("div", { class: "actions" }, go, rest, again),
    h("div", { class: "field short" }, h("label", { htmlFor: "mHow" }, "سبب النقطة التالية"), how), again2, tie, log, undo);
  draw(); tick();
  return { el, points, stop: () => { clearInterval(timer); timer = null; }, clear: () => { try { sessionStorage.removeItem(KEY); } catch { /* التخزين ممنوع */ } } };
}
