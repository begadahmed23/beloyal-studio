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
test("Jordan fixed prefix and grouped input support paste and cap at eight more digits", () => {
  const {jordanInput, jordanSuffix} = load("jordan");
  for (const input of ["0791234567", "+962 7 9123 4567","٧٩١٢٣٤٥٦٧","9123 4567"]) {
    assert.equal(jordanInput(input,true),"0791234567");
  }
  assert.equal(jordanSuffix("0791234567"),"9123 4567");
  assert.equal(jordanInput("7123 45678"),null);
  assert.equal(validJordanPhone("079123456"),false);
  assert.equal(validJordanPhone("07912345678"),false);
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
