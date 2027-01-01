// روبوت مستشفى توضيحي: يحسب أقصر طريق في الممرات (بحث بالعرض أولًا)، ويعيد الحساب عند ظهور عائق.
import { $, h, arDigits } from "./ui.js";

const W = 13, H = 9, SPEED = 3.2, MAX_BLOCKS = 6;
// كل غرفة ٣ × ٣، وبابها خلية واحدة يقف فيها الروبوت. الأولى هي الصيدلية.
const ROOMS = [
  { x: 9, y: 1, door: [10, 3] }, { x: 5, y: 1, door: [6, 1] }, { x: 1, y: 1, door: [2, 3] },
  { x: 9, y: 5, door: [10, 7] }, { x: 5, y: 5, door: [6, 5] }, { x: 1, y: 5, door: [1, 6] },
];
const key = (x, y) => y * W + x;
const corridor = (x, y) => x >= 0 && y >= 0 && x < W && y < H && (x % 4 === 0 || y % 4 === 0);
const doors = new Map(ROOMS.map((r, i) => [key(...r.door), i]));
const roomAt = (x, y) => ROOMS.findIndex((r) => x >= r.x && x < r.x + 3 && y >= r.y && y < r.y + 3);
const roomName = (i) => `الغرفة ${arDigits(i)}`;

// أقصر طريق من خلية إلى أخرى. يعيد المسار دون نقطة البداية، وترتيب الخلايا التي فُحصت.
export function route(from, to, blocked) {
  const goal = key(...to), dist = new Map([[key(...from), 0]]), prev = new Map(), line = [from];
  for (let n = 0; n < line.length; n++) {
    const [x, y] = line[n], k = key(x, y);
    if (k === goal) {
      const path = [];
      for (let c = k; prev.has(c); c = prev.get(c)) path.unshift([c % W, Math.floor(c / W)]);
      return { path, dist };
    }
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const nx = x + dx, ny = y + dy, nk = key(nx, ny);
      const inside = nx >= 0 && ny >= 0 && nx < W && ny < H;
      if (!inside || dist.has(nk) || blocked.has(nk) || !(corridor(nx, ny) || nk === goal)) continue;
      dist.set(nk, dist.get(k) + 1); prev.set(nk, k); line.push([nx, ny]);
    }
  }
  return { path: null, dist };
}

const canvas = $("#ward"), g = canvas.getContext("2d");
const status = $("#wardState"), count = $("#wardCount"), toggle = $("#wardToggle"), blockBtn = $("#wardBlock"), clearBtn = $("#wardClear");
let auto = !matchMedia("(prefers-reduced-motion: reduce)").matches, frozen = false;
let scale = 1, onScreen = false, last = 0, time = 0, done = 0;
let cell = [...ROOMS[0].door], next = null, pos = [...cell], angle = Math.PI / 2;
let path = [], wave = null, job = null, mode = "home", timer = 1, stuck = false;
const queue = [], blocks = new Set([key(8, 4), key(4, 2)]), served = new Map();

function say(text, loud) {
  status.setAttribute("aria-live", loud ? "polite" : "off");
  status.textContent = text;
}
const goal = () => (mode === "back" ? ROOMS[0].door : ROOMS[job.room].door);

function plan(rerouted) {
  const found = route(next || cell, goal(), blocks);
  wave = { dist: found.dist, at: time };
  stuck = !found.path;
  path = found.path || [];
  const where = mode === "back" ? "الصيدلية" : roomName(job.room), loud = job?.asked;
  if (stuck) say(`الطريق إلى ${where} مسدود. أزل عائقًا ليكمل الروبوت.`, true);
  else if (rerouted) say(`وجد الروبوت عائقًا، فحسب طريقًا جديدًا إلى ${where}.`, loud);
  else if (mode === "go") say(`الروبوت ينقل الدواء إلى ${where}.`, loud);
}

function order(room) {
  if (job?.room === room && mode !== "back") { job.asked = true; say(`الروبوت في مهمة ${roomName(room)} الآن.`, true); return; }
  served.delete(room);
  if (job && !job.asked && (mode === "load" || mode === "go")) { // طلب الزائر أولى من الجولة التلقائية
    job = { room, asked: true };
    if (mode === "go") plan(); else say(`الروبوت يجهّز دواء ${roomName(room)}.`, true);
  } else {
    if (!queue.includes(room)) queue.push(room);
    say(`أُضيف طلب ${roomName(room)}.`, true);
    if (mode === "home") timer = 0;
  }
}

function block(x, y) {
  const k = key(x, y);
  if (blocks.delete(k)) { if (stuck) plan(true); else say("أُزيل العائق.", true); return true; }
  if (k === key(...cell) || (next && k === key(...next))) { say("الروبوت واقف هنا. اختر مكانًا آخر.", true); return false; }
  if (blocks.size >= MAX_BLOCKS) { say(`الحد الأعلى ${arDigits(MAX_BLOCKS)} عوائق. اضغط على عائق لإزالته.`, true); return false; }
  blocks.add(k);
  if (path.some((c) => key(...c) === k)) plan(true); else say("وُضع عائق في الممر.", true);
  return true;
}

function arrive() {
  if (mode === "back") { mode = "home"; job = null; timer = queue.length ? 0.3 : 2.2; return; }
  mode = "drop"; timer = 1.1;
}

function step(dt) {
  time += dt;
  if (mode === "home") {
    timer -= dt;
    if (timer > 0 || (!queue.length && !auto)) return;
    const asked = queue.length > 0;
    let room = asked ? queue.shift() : 1 + Math.floor(Math.random() * 5);
    if (!asked && served.has(room)) room = (room % 5) + 1;
    job = { room, asked }; mode = "load"; timer = 0.9;
    served.delete(room);
    say(`الروبوت يجهّز دواء ${roomName(room)}.`, asked);
  } else if (mode === "load" || mode === "drop") {
    timer -= dt;
    if (timer > 0) return;
    if (mode === "load") mode = "go";
    else {
      served.set(job.room, time); done++;
      count.textContent = arDigits(done);
      say(`وصل الدواء إلى ${roomName(job.room)}.`, job.asked);
      mode = "back";
    }
    plan();
  } else move(dt);
}

function move(dt) {
  let left = SPEED * dt;
  while (left > 0) {
    if (!next) {
      if (stuck) return;
      if (!path.length) return arrive();
      next = path.shift();
    }
    const dx = next[0] - pos[0], dy = next[1] - pos[1], d = Math.hypot(dx, dy);
    const turn = d ? Math.atan2(Math.sin(Math.atan2(dy, dx) - angle), Math.cos(Math.atan2(dy, dx) - angle)) : 0;
    if (Math.abs(turn) > 0.06) { // يستدير في مكانه ثم يتحرك
      angle += Math.sign(turn) * Math.min(Math.abs(turn), 9 * dt);
      return;
    }
    if (d <= left) { pos = [...next]; cell = next; next = null; left -= d; }
    else { pos[0] += (dx / d) * left; pos[1] += (dy / d) * left; left = 0; }
  }
}

const box = (x, y, w, hh, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, hh, r); g.fill(); };
const plus = (x, y, s, fill) => { box(x - s, y - s / 3, s * 2, s / 1.5, s / 6, fill); box(x - s / 3, y - s, s / 1.5, s * 2, s / 6, fill); };
const tick = (x, y, s) => { g.beginPath(); g.moveTo(x - s, y); g.lineTo(x - s * 0.25, y + s * 0.75); g.lineTo(x + s, y - s * 0.75); g.stroke(); };

function drawRoom(r, i) {
  const calling = (job?.room === i && mode !== "back") || queue.includes(i), ok = served.has(i) && time - served.get(i) < 7;
  box(r.x, r.y, 3, 3, 0.28, i === 0 ? "#00695c" : calling ? "#fbe0ae" : "#cfe7e1");
  const [dx, dy] = r.door; // فتحة الباب
  const side = dx === r.x ? [-0.1, 0.12, 0.3, 0.76] : dy === r.y ? [0.12, -0.1, 0.76, 0.3] : [0.12, 0.8, 0.76, 0.3];
  box(dx + side[0], dy + side[1], side[2], side[3], 0.05, "#fff");
  const cx = r.x + 1.5, top = dy === r.y ? r.y + 2 : dx === r.x ? r.y + 0.62 : r.y + 1;
  g.textAlign = "center"; g.textBaseline = "middle"; g.direction = "rtl";
  if (i === 0) {
    plus(cx, r.y + 0.85, 0.45, "#fff");
    g.fillStyle = "#fff"; g.font = "700 .52px Alexandria, Tahoma"; g.fillText("الصيدلية", cx, r.y + 1.75);
    return;
  }
  const bx = dx === r.x ? r.x + 1.35 : r.x + 1.2, by = top - 0.38; // سرير المريض
  box(bx, by, 1.5, 0.78, 0.14, "#fff"); box(bx + 0.55, by, 0.95, 0.78, 0.14, "#62b5a7"); box(bx + 0.1, by + 0.16, 0.32, 0.46, 0.1, "#17324d");
  g.fillStyle = "#17324d"; g.font = "700 .72px Alexandria, Tahoma"; g.fillText(arDigits(i), r.x + 0.62, top + 0.04);
  if (ok) {
    const mx = r.x + 2.5, my = dy === r.y ? r.y + 0.6 : r.y + 2.45;
    g.fillStyle = "#00695c"; g.beginPath(); g.arc(mx, my, 0.34, 0, 7); g.fill();
    g.strokeStyle = "#fff"; g.lineWidth = 0.11; tick(mx, my, 0.15);
  }
}

function draw() {
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.lineCap = g.lineJoin = "round";
  box(0, 0, W, H, 0.35, "#fff");
  if (wave) { // موجة البحث: الخلايا التي فحصها قبل اختيار الطريق
    const t = time - wave.at;
    for (const [k, d] of wave.dist) {
      const age = t - d * 0.035;
      if (age > 0 && age < 0.9 && !doors.has(k)) { g.globalAlpha = 0.75 * (1 - age / 0.9); box((k % W) + 0.08, Math.floor(k / W) + 0.08, 0.84, 0.84, 0.16, "#62d2c0"); }
    }
    g.globalAlpha = 1;
  }
  ROOMS.forEach(drawRoom);
  if (path.length || next) {
    g.strokeStyle = mode === "back" ? "#9fbdb7" : "#f5b041"; g.lineWidth = 0.13; g.setLineDash([0.02, 0.3]);
    g.beginPath(); g.moveTo(pos[0] + 0.5, pos[1] + 0.5);
    for (const [x, y] of next ? [next, ...path] : path) g.lineTo(x + 0.5, y + 0.5);
    g.stroke(); g.setLineDash([]);
  }
  for (const k of blocks) {
    const x = k % W, y = Math.floor(k / W);
    box(x + 0.14, y + 0.14, 0.72, 0.72, 0.12, "#17324d");
    g.strokeStyle = "#f5b041"; g.lineWidth = 0.12;
    g.beginPath(); g.moveTo(x + 0.34, y + 0.66); g.lineTo(x + 0.66, y + 0.34); g.stroke();
  }
  g.save();
  g.translate(pos[0] + 0.5, pos[1] + 0.5); g.rotate(angle);
  box(-0.48, -0.49, 0.96, 0.98, 0.24, "#fff"); // إطار يميزه عن لون الصيدلية
  box(-0.34, -0.43, 0.68, 0.86, 0.1, "#17324d"); // العجلات
  box(-0.42, -0.35, 0.84, 0.7, 0.2, "#00695c");
  box(0.25, -0.22, 0.1, 0.44, 0.05, stuck ? "#f5b041" : "#9ff0df"); // الحساس الأمامي
  if (mode === "go" || mode === "drop" || mode === "load") { box(-0.3, -0.23, 0.46, 0.46, 0.08, "#f5b041"); plus(-0.07, 0, 0.14, "#17324d"); }
  else plus(-0.07, 0, 0.17, "#fff");
  g.restore();
}

function size() {
  const px = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
  if (!px || px === canvas.width) return;
  canvas.width = px; canvas.height = Math.round((px * H) / W); scale = px / W;
  draw();
}
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!frozen && onScreen) { step(dt); draw(); }
  requestAnimationFrame(loop);
}
function label() { toggle.textContent = frozen ? "شغّل الحركة" : "أوقف الحركة"; }
const wake = () => { if (frozen) { frozen = false; label(); } };

$("#wardRooms").append(...ROOMS.slice(1).map((_, i) => h("button", { type: "button", onclick: () => { wake(); order(i + 1); } }, roomName(i + 1))));
canvas.addEventListener("click", (e) => {
  const b = canvas.getBoundingClientRect(), x = Math.floor(((e.clientX - b.left) / b.width) * W), y = Math.floor(((e.clientY - b.top) / b.height) * H);
  const room = roomAt(x, y);
  wake();
  if (room > 0) order(room); else if (room < 0 && corridor(x, y)) block(x, y);
});
blockBtn.addEventListener("click", () => {
  wake();
  const free = path.filter((c) => !doors.has(key(...c)));
  if (!free.length) return say("انتظر حتى يتحرك الروبوت، ثم ضع العائق في طريقه.", true);
  block(...free[Math.min(2, free.length - 1)]);
});
clearBtn.addEventListener("click", () => { wake(); blocks.clear(); if (stuck) plan(true); else say("أُزيلت كل العوائق.", true); });
toggle.addEventListener("click", () => { frozen = !frozen; label(); });

label(); size();
if (!auto) say("اختر غرفة ليبدأ الروبوت.");
$("#wardPanel").hidden = false;
new ResizeObserver(size).observe(canvas);
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(canvas);
requestAnimationFrame((t) => { last = t; loop(t); });
