// حساب نتائج التحكيم، دون أي اتصال أو عرض، حتى يسهل اختباره
import { CRITERIA, PASS_MARK } from "./config.js";

export const sum = (marks) => Object.values(marks).reduce((a, b) => a + b, 0);

// حكمان: المتوسط. ثلاثة فأكثر: الدرجة الوسطى. حكم واحد لا يكفي لإصدار نتيجة.
export function finalMark(totals) {
  if (totals.length < 2) return null;
  const s = [...totals].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// يعيد مجموعات المنافسة: مسار وفئة، ومعهما القضاء في التصفيات
export function standings(regs, scores, stage, finalists = []) {
  const groups = new Map();
  for (const r of regs) {
    if (r.status !== "accepted" || !CRITERIA[r.track] || (stage === "final" && !finalists.includes(r.code))) continue;
    const key = [r.track, r.category, stage === "final" ? "" : r.district].join("|");
    if (!groups.has(key)) groups.set(key, { track: r.track, category: r.category, district: stage === "final" ? "" : r.district, rows: [] });
    const cards = scores.filter((s) => s.code === r.code && s.stage === stage);
    groups.get(key).rows.push({ reg: r, cards, mark: finalMark(cards.map((c) => c.total)) });
  }
  for (const g of groups.values()) {
    g.rows.sort((a, b) => (b.mark ?? -1) - (a.mark ?? -1));
    g.rows.forEach((x) => { x.rank = x.mark === null ? null : 1 + g.rows.filter((y) => y.mark > x.mark).length; x.leads = x.rank === 1 && (stage === "final" || x.mark >= PASS_MARK); });
    g.pending = g.rows.filter((x) => x.mark === null).length;
    g.tie = g.rows.filter((x) => x.leads).length > 1;
  }
  return [...groups.values()];
}
export const qualifiers = (regs, scores) => standings(regs, scores, "district").flatMap((g) => g.rows.filter((x) => x.leads).map((x) => x.reg.code));
