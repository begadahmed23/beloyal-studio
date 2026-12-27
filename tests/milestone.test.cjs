const assert = require("node:assert/strict");
const { test } = require("node:test");
const load = require("./load-business.cjs");
const { validMilestone, milestoneStrip } = load("milestone");
const { currency, jordanPhone, validJordanPhone } = load("jordan");
test("Jordan phone normalization and currency stay scoped", () => {
  for (const number of ["+962 79 123 4567", "٠٧٩١٢٣٤٥٦٧", "00962791234567"]) {
    assert.equal(jordanPhone(number), "0791234567");
    assert.ok(validJordanPhone(number));
  }
  assert.equal(validJordanPhone("01012345678"), false);
  assert.equal(currency("cut-n-shave"), "JOD");
  assert.equal(currency("bebo-barbershop"), "EGP");
});
test("Milestone badge is printable, safe and independent from final gift", () => {
  const rule = {
    milestoneAt: 5,
    milestoneLabel: "20%",
    milestoneReward: "20% discount",
  };
  assert.ok(validMilestone(rule, 10));
  assert.ok(!validMilestone(rule, 5));
  assert.ok(!validMilestone({}, 10));
  assert.throws(() => milestoneStrip(5, 10, 5, "<svg>", false));
  const before = milestoneStrip(4, 10, 5, "20%", false);
  const after = milestoneStrip(5, 10, 5, "20%", false);
  assert.match(before, />20%<\/text>/);
  assert.match(after, />20%<\/text>/);
  assert.notEqual(before, after);
  assert.doesNotMatch(milestoneStrip(5, 10, 5, "20%", true), />20%</);
});
test("Jordan local numbers, international paste and Arabic numerals normalize consistently", () => {
  const {jordanInput, formatJordanPhone} = load("jordan");
  for (const input of ["0712258880", "+962 71 225 8880","٠٧١٢٢٥٨٨٨٠","712258880","00962712258880"]) {
    assert.equal(jordanInput(input),"0712258880");
    assert.ok(validJordanPhone(input));
  }
  assert.equal(formatJordanPhone("0712258880"),"071 225 8880");
  assert.equal(jordanInput("07122588800"),null);
  for (const bad of ["0701234567","079123456","07912345678","0612258880"]) assert.equal(validJordanPhone(bad),false);
});

test("owner edits both rewards together without enabling milestones on other accounts", () => {
  const {ownerMilestonePatch} = load("milestone");
  const current = {loyaltyMode:"STAMPS",milestoneAt:5};
  const patch = {section:"loyalty",rewardTarget:6,rewardName:"Bundle",milestoneAt:3,milestoneLabel:"🎁",milestoneReward:" Phone case "};
  assert.deepEqual(ownerMilestonePatch(patch,current),{milestoneAt:3,milestoneLabel:"🎁",milestoneReward:"Phone case"});
  for(const bad of [{milestoneAt:5},{milestoneAt:0},{milestoneLabel:"<img>"},{milestoneReward:" "}]) {
    assert.throws(()=>ownerMilestonePatch({...patch,...bad},current));
  }
  assert.throws(()=>ownerMilestonePatch(patch,{...current,milestoneAt:null}));
  assert.throws(()=>ownerMilestonePatch(patch,{...current,loyaltyMode:"POINTS"}));
  assert.deepEqual(ownerMilestonePatch({section:"branding"},current),{});
  assert.equal(currency("luxurious-phone"),"JOD");
});
