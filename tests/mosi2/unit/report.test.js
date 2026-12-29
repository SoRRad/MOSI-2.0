import assert from "node:assert/strict";
import test from "node:test";
import { EXAMPLES } from "../../../mosi2/assets/js/app/examples.js";
import { stageCase } from "../../../mosi2/assets/js/domain/staging.js";
import { buildCase } from "../../../mosi2/assets/js/domain/validation.js";
import { buildReport, displayBmi, reportText } from "../../../mosi2/assets/js/reporting/report.js";

const example = (id) => EXAMPLES.find((x) => x.id === id).values;
const report = (values) => {
  const { input, errors, missing } = buildCase(values);
  assert.deepEqual([errors, missing], [[], []]);
  return buildReport({ input, staging: stageCase(input) });
};

test("each fictional example gives its intended stage", () => {
  const want = { ordinary: "Stage I", nephropathy: "Stage II", ckd: "Stage III", kidneyGraft: "Stage III", liverGraft: "Stage I", dialysis: "Stage IV", pastDialysis: "Stage III or IV", graftUnknown: "Stage I or IV" };
  assert.deepEqual(Object.fromEntries(EXAMPLES.map((x) => [x.id, report(x.values).headline])), want);
});

test("three and four conditions are both shown as O3", () => {
  const three = { ...example("ordinary"), lipids: "present", osa: "present" };
  for (const [values, count] of [[three, "3 of 4"], [{ ...three, glycemia: "prediabetes" }, "4 of 4"]]) {
    const chip = report(values).chips[1];
    assert.equal(chip.code, "O3");
    assert.ok(chip.detail.startsWith(count));
  }
});

test("a displayed BMI never moves into the next class", () => {
  assert.equal(displayBmi(34.9999), "34.99");
  assert.equal(displayBmi(35), "35.00");
  assert.equal(displayBmi(38.4), "38.40");
});

test("an unmeasured test is reported as missing, never as normal", () => {
  for (const values of [example("ordinary"), example("ckd")]) {
    const r = report(values);
    assert.match(r.notMeasured, /UACR, eGFR and FIB-4 evidence not entered.*not proof of normal/);
    assert.doesNotMatch(reportText(r), /healthy|low risk|kidneys normal/i);
  }
});

test("a possible result names the question that would settle it, separately from missing tests", () => {
  const r = report(example("graftUnknown"));
  assert.deepEqual(r.settle.map((x) => x.id), ["graft"]);
  assert.match(r.reasons.join(), /function of the transplanted organ is unknown/);
});

test("the escalation from Si1 names what caused it", () => {
  const si1 = { ...example("nephropathy"), bmiDirect: "45" };
  assert.match(report(si1).rule, /Si1 with BMI of 45 or above gives Stage III/);
  assert.match(report({ ...si1, lipids: "present" }).rule, /BMI of 45 or above and three or more metabolic conditions/);
});

test("copied text carries the notice, answers and versions", () => {
  const text = reportText(report(example("dialysis")));
  for (const part of ["Not for clinical decision-making", "Stage IV", "Days before baseline: 3 days", "App 0.2.1", "AMENDED_ALT_A"]) assert.ok(text.includes(part), part);
});

const enter = { ...example("ckd"), ckd: "not_established" };

test("a possible stage always says what keeps it open", () => {
  const past = { ...enter, dialysis: "maintenance", dialysisRecency: "beyond" };
  const unknown = report({ ...past, recovery: "unknown" });
  assert.equal(unknown.headline, "Stage III or IV");
  const wording = "Stage III or IV — current dialysis status is unresolved. Maintenance dialysis was documented, but recent ongoing treatment or sustained recovery has not been established.";
  assert.equal(unknown.rule, wording);
  assert.ok(reportText(unknown).includes(wording));
  assert.deepEqual(unknown.settle.map((x) => x.id), ["recovery"]);

  const notMet = report({ ...past, recovery: "not_met" });
  assert.equal(notMet.rule, wording);
  assert.deepEqual(notMet.settle, [], "an answered question is not asked again");
  assert.match(notMet.cannotNarrow, /cannot be narrowed further/);

  const three = report({ ...example("ordinary"), htn: "unknown", lipids: "unknown", osa: "unknown" });
  assert.equal(three.headline, "Stage I or II");
  assert.deepEqual(three.settle.map((x) => x.id), ["htn", "lipids", "osa"]);
  for (const r of [unknown, notMet, three]) {
    assert.deepEqual(r.otherGaps, []);
    assert.doesNotMatch(r.gapsTitle, /does not change/);
  }
});

test("every open answer leads to a reason, over all reference cases", async () => {
  const { readFileSync } = await import("node:fs");
  const cases = JSON.parse(readFileSync(new URL("../fixtures/reference.json", import.meta.url))).evidence.filter((c) => c.status === "possible");
  assert.ok(cases.length > 500);
  for (const { input } of cases) {
    const r = buildReport({ input, staging: stageCase(input) });
    assert.ok(r.reasons.length > 0 || r.rule.includes("current dialysis status is unresolved"), JSON.stringify(input));
    assert.ok(r.settle.length > 0 || r.cannotNarrow, JSON.stringify(input));
  }
});

test("recorded evidence that does not count is explained", () => {
  assert.match(report({ ...example("ordinary"), uacr: "persistent" }).noted.join(), /counts only with documented type 2 diabetes/);
  assert.match(report({ ...enter, dialysis: "nonqualifying" }).noted.join(), /does not establish maintenance dialysis/);
  assert.match(report(example("liverGraft")).noted.join(), /other than the kidney does not raise the stage/);
  assert.deepEqual(report(example("ordinary")).noted, []);
});

test("another type of diabetes leaves the O point open and the type 2 routes closed", () => {
  const r = report({ ...enter, bmiDirect: "37", htn: "present", glycemia: "other", uacr: "persistent" });
  assert.equal(r.headline, "Stage I or II");
  assert.equal(r.chips[2].code, "Si0");
  assert.deepEqual(r.settle.map((x) => x.id), ["glycemia"], "prediabetes or the HbA1c criterion would settle it");
});

test("an unusable number in an out-of-scope case prints as unusable, and no stage is claimed", () => {
  for (const [raw, line] of [[{ ...enter, adult: "no", bmiDirect: "36,2" }, "Baseline BMI: Entry cannot be used"], [{ ...enter, bmiDirect: "25", fib4: "abc" }, "FIB-4: Entry cannot be used"]]) {
    const { input } = buildCase(raw);
    const r = buildReport({ input, staging: stageCase(input) });
    assert.equal(r.headline, "Outside scope");
    assert.equal(r.kind, "This report gives no stage.");
    assert.ok(reportText(r).includes(line), line);
    assert.doesNotMatch(reportText(r), /object/);
  }
});

test("the past-dialysis explanation also appears next to other open evidence", () => {
  const past = { ...enter, bmiDirect: "37", htn: "present", dialysis: "maintenance", dialysisRecency: "beyond", recovery: "unknown" };
  for (const extra of [{ transplant: "kidney", graft: "unknown" }, { ckd: "present", egfr: "conflicting" }]) {
    const r = report({ ...past, ...extra });
    assert.equal(r.headline, "Stage III or IV");
    assert.match(r.rule, /^Stage III or IV — current dialysis status is unresolved\./);
    assert.ok(r.settle.some((x) => x.id === "recovery"));
    assert.ok(r.reasons.length > 0, "the other open evidence is listed too");
  }
});

test("type 1 diabetes is listed as recorded but not counted", () => {
  const r = report({ ...enter, bmiDirect: "37", glycemia: "t1d" });
  assert.match(r.noted.join(), /Type 1 diabetes alone/);
});
