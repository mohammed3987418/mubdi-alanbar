// الفائزون والمتأهلون من التحكيم والسومو، للنشر والشهادات
import { standings } from "./scoring.js";
import { podium } from "./bracket.js";

export const PLACES = { 1: "المركز الأول", 2: "المركز الثاني", 3: "المركز الثالث" };
// يُنشر اسم الفريق أو عنوان المشروع، ولا تُنشر أسماء المشاركين
export const publicName = (r) => r.teamName || r.projectTitle;

// تعيد [{ reg, place, title }]، والمكان صفر لمتأهلي التصفيات
export function winners(stage, regs, scores, finalists, brackets) {
  const out = [], byCode = new Map(regs.map((r) => [r.code, r]));
  for (const g of standings(regs, scores, stage, finalists))
    for (const x of g.rows) {
      if (stage === "district" ? x.leads : x.rank && x.rank <= 3) out.push({ reg: x.reg, place: stage === "district" ? 0 : x.rank, pending: g.pending > 0 });
    }
  for (const b of brackets.filter((x) => x.stage === stage)) {
    const { champion, second } = podium(b.order, b.results);
    if (!champion || !byCode.has(champion)) continue;
    const alone = b.order.filter(Boolean).length === 1; // المنفرد لا يُمنح لقبًا
    if (stage === "district") out.push({ reg: byCode.get(champion), place: 0 });
    else if (!alone) for (const [code, place] of [[champion, 1], [second, 2]]) if (byCode.has(code)) out.push({ reg: byCode.get(code), place });
  }
  const order = ["sumo", "systems", "robots", "challenge"], cats = ["school", "university", "graduate"];
  return out.sort((a, b) => order.indexOf(a.reg.track) - order.indexOf(b.reg.track) || cats.indexOf(a.reg.category) - cats.indexOf(b.reg.category) || a.place - b.place || a.reg.district.localeCompare(b.reg.district, "ar"));
}
