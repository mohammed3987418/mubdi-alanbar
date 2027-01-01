// جدول السومو بنظام خروج المغلوب، دون اتصال أو عرض، حتى يسهل اختباره
const random = (n) => { // عدد عشوائي من ٠ إلى n-1 دون تحيّز
  const max = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= max);
  return a[0] % n;
};
// يعيد ترتيب الخانات: كل خانتين متتاليتين نزال، والخانة الفارغة عبور مباشر لمنافسها
export function draw(codes, rand = random) {
  const list = [...codes];
  for (let i = list.length - 1; i > 0; i--) { const j = rand(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  let size = 2;
  while (size < list.length) size *= 2;
  const pairs = size / 2, byes = size - list.length, order = [];
  // توزيع مقاعد العبور متباعدة حتى لا يلتقي العابرون مبكرًا
  const spread = Array.from({ length: pairs }, (_, i) => i).sort((a, b) => flip(a, pairs) - flip(b, pairs));
  const free = new Set(spread.slice(0, byes));
  for (let i = 0; i < pairs; i++) order.push(list.pop(), free.has(i) ? "" : list.pop());
  return order;
}
function flip(i, n) { let r = 0; for (let b = 1; b < n; b *= 2) { r = r * 2 + (i & 1); i >>= 1; } return r; }

// النتائج: { r0m1: { w: 0 أو 1, s: "2-0" | "2-1" | "wo", note } }
export function rounds(order, results = {}) {
  const all = [];
  let slots = order;
  for (let r = 0; slots.length > 1; r++) {
    const list = [];
    for (let m = 0; m < slots.length / 2; m++) {
      const key = `r${r}m${m}`, a = slots[m * 2], b = slots[m * 2 + 1], bye = r === 0 && b === "", res = a && b ? results[key] : null;
      list.push({ key, a, b, bye, res, winner: bye ? a : res ? [a, b][res.w] : null });
    }
    all.push(list);
    slots = list.map((x) => x.winner);
  }
  return all;
}
export const podium = (order, results) => {
  const last = rounds(order, results).at(-1)[0];
  return { champion: last.winner, second: last.winner && !last.bye ? (last.winner === last.a ? last.b : last.a) : null };
};
// النزالات اللاحقة التي تعتمد على هذا النزال، فتُلغى نتائجها إذا تغيّر الفائز
export function after(key, total) {
  let [r, m] = key.slice(1).split("m").map(Number);
  const out = [];
  while (++r < total) out.push(`r${r}m${m >>= 1}`);
  return out;
}
export const roundName = (r, total) => ["النزال الختامي", "نصف النهائي", "ربع النهائي", "دور الـ١٦", "دور الـ٣٢"][total - 1 - r] || `الدور ${r + 1}`;
export const bracketId = (stage, category, district = "") => `${stage}_${category}_${district}`;
