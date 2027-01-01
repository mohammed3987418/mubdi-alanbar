import { test } from "node:test";
import assert from "node:assert/strict";
import { finalMark, standings, qualifiers } from "../js/scoring.js";
import { CRITERIA } from "../js/config.js";

const reg = (code, over = {}) => ({ code, status: "accepted", track: "robots", category: "school", district: "هيت", ...over });
const cards = (code, totals, stage = "district") => totals.map((total, i) => ({ code, stage, total, by: "j" + i }));

test("مجموع كل معايير مئة", () => { for (const c of Object.values(CRITERIA)) assert.equal(Object.values(c).reduce((n, x) => n + x[2], 0), 100); });
test("متوسط حكمين، ووسطى لثلاثة أو أكثر", () => {
  assert.equal(finalMark([]), null); assert.equal(finalMark([90]), null); assert.equal(finalMark([80, 71]), 75.5);
  assert.equal(finalMark([100, 9, 70]), 70); assert.equal(finalMark([60, 90, 70, 80]), 75); assert.equal(finalMark([0, 0]), 0);
});
test("الترتيب والتأهل والتعادل", () => {
  const regs = [reg("A"), reg("B"), reg("C"), reg("D"), reg("E", { district: "عنه" }), reg("F", { category: "university" }), reg("G", { status: "rejected" }), reg("H", { track: "sumo" })];
  const scores = [...cards("A", [80, 80]), ...cards("B", [90, 70]), ...cards("C", [60, 60]), ...cards("D", [99]), ...cards("E", [69, 70]), ...cards("F", [70, 70]), ...cards("G", [100, 100])];
  const g = standings(regs, scores, "district");
  assert.equal(g.length, 3);
  assert.deepEqual(g[0].rows.map((x) => [x.reg.code, x.rank, x.leads]), [["A", 1, true], ["B", 1, true], ["C", 3, false], ["D", null, false]]);
  assert.equal(g[0].tie, true); assert.equal(g[0].pending, 1);
  assert.deepEqual(qualifiers(regs, scores), ["A", "B", "F"]); // ٦٩٫٥ دون الحد
});
test("النهائي يبدأ من الصفر وللمتأهلين فقط", () => {
  const regs = [reg("A"), reg("B", { district: "عنه" }), reg("C")], scores = [...cards("A", [95, 95]), ...cards("A", [50, 50], "final"), ...cards("B", [60, 60], "final")];
  const g = standings(regs, scores, "final", ["A", "B"]);
  assert.deepEqual(g.map((x) => x.rows.map((y) => [y.reg.code, y.mark, y.leads])), [[["B", 60, true], ["A", 50, false]]]);
});
