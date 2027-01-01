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

const { draw, rounds, podium, after } = await import("../js/bracket.js");
const { winners } = await import("../js/winners.js");
test("القرعة: كل فريق مرة واحدة، ولا نزال فارغ، والعبور بعدد المقاعد الناقصة", () => {
  for (let n = 1; n <= 40; n++) {
    const codes = Array.from({ length: n }, (_, i) => "T" + i), order = draw(codes), first = rounds(order)[0];
    assert.deepEqual(order.filter(Boolean).sort(), [...codes].sort());
    assert.ok(first.every((m) => m.a)); assert.equal(Math.log2(order.length) % 1, 0);
    assert.equal(first.filter((m) => m.bye).length, order.length - n);
  }
  const six = rounds(draw(["a", "b", "c", "d", "e", "f"])); // مثال ورقة العمل: نزالان وعابران في جهتين مختلفتين
  assert.equal(six[0].filter((m) => !m.bye).length, 2);
  assert.equal(six[0].slice(0, 2).filter((m) => m.bye).length, 1);
});
test("القرعة عادلة", () => {
  const n = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 9000; i++) n[draw(["a", "b", "c"]).find((x, j, l) => l[j + 1] === "" && j % 2 === 0)]++;
  for (const v of Object.values(n)) assert.ok(v > 2750 && v < 3250, JSON.stringify(n));
});
test("تقدّم الفائزين والبطل", () => {
  const order = ["a", "b", "c", "d"], res = { r0m0: { w: 1, s: "2-0" }, r0m1: { w: 0, s: "2-1" }, r1m0: { w: 1, s: "2-1" } };
  assert.deepEqual(rounds(order, res)[1][0].a + rounds(order, res)[1][0].b, "bc");
  assert.deepEqual(podium(order, res), { champion: "c", second: "b" });
  assert.equal(podium(order, { r0m0: res.r0m0 }).champion, null);
  assert.deepEqual(podium(["a", ""], {}), { champion: "a", second: null });
  assert.deepEqual(after("r0m3", 3), ["r1m1", "r2m0"]); assert.deepEqual(after("r2m0", 3), []);
});
test("الفائزون للنشر: بلا لقب للمنفرد، وثلاثة مراكز للتحكيم", () => {
  const regs = [reg("A"), reg("B"), reg("C"), reg("D"), reg("S", { track: "sumo" }), reg("T", { track: "sumo" }), reg("U", { track: "sumo", category: "university" })];
  const scores = [["A", 90], ["B", 80], ["C", 70], ["D", 60]].flatMap(([c, t]) => cards(c, [t, t], "final"));
  const br = [{ stage: "final", order: ["S", "T"], results: { r0m0: { w: 1, s: "2-0" } } }, { stage: "final", order: ["U", ""], results: {} }, { stage: "district", order: ["S", ""], results: {} }];
  assert.deepEqual(winners("final", regs, scores, ["A", "B", "C", "D"], br).map((x) => x.reg.code + x.place), ["T1", "S2", "A1", "B2", "C3"]);
  assert.deepEqual(winners("district", regs, [], [], br).map((x) => x.reg.code), ["S"]);
});

test("ملف ZIP سليم", async () => {
  const { zip, crc32, safeName } = await import("../js/zip.js");
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  assert.equal(safeName('فريق: أ/ب* "ج". '), "فريق أ ب ج");
  const b = Buffer.concat(zip([["أ/نص.txt", "مرحبا"], ["b.bin", new Uint8Array([1, 2, 3])]]).map((x) => Buffer.from(x)));
  assert.equal(b.readUInt32LE(0), 0x04034b50); assert.equal(b.readUInt32LE(b.length - 22), 0x06054b50); assert.equal(b.readUInt16LE(b.length - 12), 2);
  assert.equal(b.readUInt32LE(b.readUInt32LE(b.length - 6)), 0x02014b50);
});
