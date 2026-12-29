/**
 * Comparison with the study's own staging engine. Its results have not been received, so nothing is compared yet.
 * The stages below are what this website gives, written by hand from the rules. They are regression anchors, not study results.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { EQUATIONS } from "../../../mosi2/assets/js/domain/registry.js";
import { stageCase } from "../../../mosi2/assets/js/domain/staging.js";
import { buildCase } from "../../../mosi2/assets/js/domain/validation.js";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const study = read("../fixtures/study-cases.json");
const WEBSITE = {
  "dialysis-day-45": "IV", "dialysis-day-46": "III,IV", "dialysis-day-400": "III,IV", "dialysis-recovered": "III", "dialysis-one-improved-value": "III,IV",
  "dialysis-acute-only": "I", "dialysis-unknown": "I,III,IV", "dialysis-unknown-with-ckd": "III,IV", "dialysis-unknown-with-nephropathy": "II,III,IV",
  "kidney-graft-functioning": "III", "liver-graft-functioning": "I", "liver-graft-failure-day-180": "IV",
  "graft-failure-organ-unspecified": "I,III,IV", "graft-failure-organ-unspecified-on-dialysis": "IV",
  "uacr-with-type-2": "II", "uacr-without-type-2": "I", "fib4-exactly-2.67": "I", "fib4-above-2.67-day-365": "III", "fib4-above-2.67-day-366": "I",
  "type-1-only": "I", "other-diabetes": "I,II",
};
const staged = (c) => {
  const { input, errors, missing } = buildCase(c.answers);
  assert.deepEqual([errors, missing], [[], []], c.id);
  return stageCase(input);
};

test("website regression anchors for the proposed study cases", () => {
  assert.deepEqual(study.cases.map((c) => c.id), Object.keys(WEBSITE));
  for (const c of study.cases) assert.equal(staged(c).stages.join(), WEBSITE[c.id], c.id);
});

test("a study result is only accepted with its source, and must then match", (t) => {
  const received = study.cases.filter((c) => c.expected !== null);
  const native = study.cases.filter((c) => c.kind === "native");
  t.diagnostic(`study-engine parity: ${received.length} of ${native.length} comparable cases have study results`);
  assert.deepEqual([native.length, study.cases.length], [16, 21]);
  if (!received.length) {
    assert.ok(Object.values(study.studyEngine).every((x) => x === null));
    return;
  }
  assert.match(study.studyEngine.sha256, /^[0-9a-f]{64}$/);
  assert.ok(study.studyEngine.revision && study.studyEngine.producedBy && study.studyEngine.producedOn);
  for (const c of received) {
    assert.equal(c.kind, "native", c.id);
    const s = staged(c);
    assert.deepEqual({ m: s.m, si: s.si.tiers, stages: s.stages }, { m: c.expected.m, si: c.expected.si, stages: c.expected.stages }, c.id);
    assert.deepEqual([s.o.min, s.o.max], [c.expected.o, c.expected.o], c.id);
  }
});

test("the model hand-off schema covers all 17 equations and holds no model values", () => {
  const schema = read("../../../docs/mosi2/model-handoff.schema.json");
  assert.deepEqual(schema.properties.equationId.enum, EQUATIONS.map((e) => e.id));
  assert.doesNotMatch(JSON.stringify(schema), /"(default|examples?)":/);
});

test("a hand-off file uses the same field names as the engine", () => {
  const schema = read("../../../docs/mosi2/model-handoff.schema.json");
  const { model } = read("../fixtures/reference.json");
  const known = (value, s, at) => {
    const options = s.oneOf ?? [s];
    const fit = options.find((o) => Object.keys(value).every((k) => Object.hasOwn(o.properties, k))
      && ["type", "op", "kind"].every((k) => o.properties[k]?.const === undefined || o.properties[k].const === value[k]));
    assert.ok(fit, at);
    for (const [k, v] of Object.entries(value)) {
      const child = fit.properties[k];
      if (Array.isArray(v) && child.items && typeof v[0] === "object") v.forEach((x, i) => known(x, child.items, `${at}.${k}[${i}]`));
      else if (v && typeof v === "object" && !Array.isArray(v)) known(v, child, `${at}.${k}`);
    }
  };
  known(model, schema, "model");
});
