// نزال سومو مصغّر: روبوتان يبحثان ويهاجمان ويتجنبان الحافة، ومساراتهما ترسم لوحة مختلفة كل مرة.
// الأبعاد بالسنتيمتر كما في مواصفات الحلبة: القطر ١٢٠، والشريط الأبيض ٥، والروبوت ٢٠ × ٢٠.
import { $, arDigits } from "./ui.js";

const canvas = $("#ring"), g = canvas.getContext("2d");
const trail = document.createElement("canvas"), tg = trail.getContext("2d");
const button = $("#ringToggle"), score = $("#score");
const R = 60, EDGE = 5, SIZE = 20, NEAR = 19, TAU = Math.PI * 2;
const COLORS = ["#f5b041", "#62d2c0"];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let bots, wins = [0, 0], phase, clock, scale, ended, paused = calm, onScreen = true, last = 0;

const rand = (a, b) => a + Math.random() * (b - a);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function start() {
  const side = Math.random() < 0.5 ? 1 : -1;
  const tilt = rand(-0.5, 0.5);
  bots = [0, 1].map((i) => {
    const s = i ? -side : side;
    return { x: 24 * s * Math.cos(tilt), y: 24 * s * Math.sin(tilt), a: (s > 0 ? Math.PI : 0) + rand(-1.3, 1.3),
      spin: Math.random() < 0.5 ? 1 : -1, back: 0, power: rand(0.85, 1.15), beat: rand(0, 9), sees: false };
  });
  phase = "ready"; clock = 0;
}

function think(me, foe, dt, touching) {
  const toFoe = wrap(Math.atan2(foe.y - me.y, foe.x - me.x) - me.a);
  const far = Math.hypot(me.x, me.y), nose = Math.hypot(me.x + Math.cos(me.a) * 13, me.y + Math.sin(me.a) * 13);
  me.sees = Math.abs(toFoe) < 0.42;
  let speed = 0;
  if (me.back > 0) { me.back -= dt; speed = -26; me.a += me.spin * 2.6 * dt; }
  else if (!touching && nose > R - EDGE && far > 20) { me.back = rand(0.35, 0.7); me.spin = -me.spin; }
  else if (me.sees) { speed = 44; me.a += toFoe * 5 * dt; }
  else { speed = 15; me.a += me.spin * 2.5 * dt; }
  me.x += Math.cos(me.a) * speed * dt;
  me.y += Math.sin(me.a) * speed * dt;
}

function step(dt) {
  clock += dt;
  if (phase === "ready") { if (clock > 1.2) { phase = "fight"; clock = 0; } return; }
  if (phase === "over") { if (clock > 1.8) { if (Math.max(...wins) === 2) { wins = [0, 0]; tg.clearRect(0, 0, trail.width, trail.height); } start(); show(); } return; }
  const [a, b] = bots, before = bots.map((m) => [m.x, m.y]);
  let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
  const touching = d < NEAR + 1.5;
  think(a, b, dt, touching); think(b, a, dt, touching);
  dx = b.x - a.x; dy = b.y - a.y; d = Math.hypot(dx, dy) || 1;
  if (d < NEAR) {
    const nx = dx / d, ny = dy / d, gap = (NEAR - d) / 2;
    const force = (m, s) => Math.max(0, s * (Math.cos(m.a) * nx + Math.sin(m.a) * ny)) * (m.power + 0.45 * Math.sin(clock * 2.1 + m.beat));
    const net = (force(a, 1) - force(b, -1)) * (34 + clock * 4) * dt;
    a.x += nx * (net - gap); a.y += ny * (net - gap);
    b.x += nx * (net + gap); b.y += ny * (net + gap);
  }
  bots.forEach((m, i) => {
    tg.strokeStyle = COLORS[i]; tg.globalAlpha = 0.5; tg.lineWidth = 0.55;
    tg.beginPath(); tg.moveTo(...before[i]); tg.lineTo(m.x, m.y); tg.stroke();
  });
  const out = bots.map((m) => Math.hypot(m.x, m.y) > R - 2);
  if (out[0] || out[1] || clock > 22) {
    if (out[0] !== out[1]) { ended = out[0] ? 1 : 0; wins[ended]++; } else ended = -1;
    phase = "over"; clock = 0; show();
  }
}

function robot(m, i) {
  g.save();
  g.translate(m.x, m.y); g.rotate(m.a);
  if (phase === "over" && ended === 1 - i) g.globalAlpha = Math.max(0.25, 1 - clock);
  if (phase === "fight" && m.back <= 0) { // حساس المسافة
    g.fillStyle = COLORS[i]; g.globalAlpha = m.sees ? 0.26 : 0.1;
    g.beginPath(); g.moveTo(9, 0); g.arc(9, 0, 30, -0.42, 0.42); g.fill(); g.globalAlpha = 1;
  }
  const h = SIZE / 2;
  g.fillStyle = "#0b1a22"; g.fillRect(-8, -h, 16, 3); g.fillRect(-8, h - 3, 16, 3);
  g.fillStyle = COLORS[i]; g.beginPath(); g.roundRect(-h, -h + 2, SIZE - 2, SIZE - 4, 2.5); g.fill();
  g.fillStyle = "#fff"; g.fillRect(h - 2, -h + 2, 1.6, SIZE - 4);
  g.fillStyle = "#17324d"; g.beginPath(); g.roundRect(-6, -4.5, 9, 9, 1.5); g.fill();
  g.strokeStyle = "#fff"; g.lineWidth = 0.9; g.lineCap = g.lineJoin = "round";
  g.beginPath(); g.moveTo(-3.2, -2); g.lineTo(-0.2, 0); g.lineTo(-3.2, 2); g.stroke();
  g.restore();
}

function draw() {
  g.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
  g.clearRect(-70, -70, 140, 140);
  g.fillStyle = "#fff"; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
  g.fillStyle = "#12212b"; g.beginPath(); g.arc(0, 0, R - EDGE, 0, TAU); g.fill();
  g.save(); g.beginPath(); g.arc(0, 0, R - EDGE, 0, TAU); g.clip();
  g.drawImage(trail, -65, -65, 130, 130); g.restore();
  if (phase === "ready") { g.fillStyle = "rgb(255 255 255 / .75)"; g.fillRect(-10.5, -10, 1, 20); g.fillRect(9.5, -10, 1, 20); }
  bots.forEach(robot);
}

function show() {
  score.replaceChildren(...[0, 1].map((i) => { const el = document.createElement("b"); el.className = "s" + i; el.textContent = arDigits(wins[i]); return el; }));
}
function label() { button.textContent = paused ? "شغّل النزال" : "أوقف النزال"; }

function size() {
  const px = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
  if (!px || px === canvas.width) return;
  const old = document.createElement("canvas"); old.width = trail.width; old.height = trail.height;
  if (trail.width) old.getContext("2d").drawImage(trail, 0, 0);
  canvas.width = canvas.height = trail.width = trail.height = px;
  tg.setTransform(1, 0, 0, 1, 0, 0); tg.drawImage(old, 0, 0, px, px);
  tg.setTransform(px / 130, 0, 0, px / 130, px / 2, px / 2);
  scale = px / 130;
  draw();
}

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused && onScreen) { step(dt / 2); step(dt / 2); draw(); }
  requestAnimationFrame(loop);
}

start(); show(); label(); size();
// مسارات أولية حتى تظهر اللوحة مكتملة منذ اللحظة الأولى
for (let i = 0; i < 1500; i++) step(1 / 60);
wins = [0, 0]; start(); show(); draw();
new ResizeObserver(size).observe(canvas);
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(canvas);
button.addEventListener("click", () => { paused = !paused; label(); });
button.hidden = score.parentElement.hidden = false;
requestAnimationFrame((t) => { last = t; loop(t); });
