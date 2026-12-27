const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function load(path, resolve = require) {
  const exports = {};
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  new Function("exports", "require", outputText)(exports, resolve);
  return exports;
}

const themes = load("lib/cafe-theme.ts", id => id === "./pharmacy/branding" ? load("lib/pharmacy/branding.ts") : id === "./business/black-gold" ? load("lib/business/black-gold.ts") : require(id));
const validation = load("app/api/cafe/settings/validation.ts", (id) =>
  id === "@/lib/cafe-theme" ? themes : require(id),
);
const mbVape = load("lib/business/mb-vape.ts", id => id === "./black-gold" ? load("lib/business/black-gold.ts") : require(id));
const { dashboardPaletteUpdate, getBaseDashboardPalette, getDashboardPalette } = load(
  "lib/business/dashboard-palette.ts",
  (id) => id === "./mb-vape" ? mbVape : id === "../cafe-theme" ? themes : require(id),
);
const savedBusiness = {
  slug: "sample-cafe", businessType: "CAFE",
  theme: "COFFEE_CLASSIC", primaryColor: "#7b4f35", secondaryColor: "#6f4a35", backgroundColor: "#f3ede5",
  dashboardTheme: null, dashboardPrimaryColor: null, dashboardSecondaryColor: null, dashboardBackgroundColor: null,
};

test("a section validates and returns only the fields it owns", () => {
  const validate = validation.validateCafeSettingsPatch;
  assert.deepEqual(validate({ section: "general", name: "  Sample shop ", logoUrl: "", rewardName: "unsaved" }),
    { name: "Sample shop", logoUrl: null });
  assert.deepEqual(validate({ section: "branding", theme: "DARK_LUXURY", name: "unsaved", googleReviewUrl: "invalid" }),
    { theme: "DARK_LUXURY" });
  assert.deepEqual(validate({ section: "loyalty", rewardTarget: "7", rewardName: "50% off", minimumPurchaseAmount: "150", feedbackEnabled: true }),
    { rewardTarget: 7, rewardName: "50% off", rewardDescription: null, eligiblePurchaseDescription: null, minimumPurchaseAmount: 150 });
  assert.deepEqual(validate({ section: "feedback", feedbackEnabled: false, feedbackRewardEnabled: false }),
    { feedbackEnabled: false, feedbackRewardEnabled: false });
  assert.deepEqual(validate({ section: "reviews", googleReviewUrl: "" }), { googleReviewUrl: null });
  assert.throws(() => validate({ section: "loyalty", rewardTarget: "invalid", rewardName: "Test" }), /whole number/);
  assert.throws(() => validate({ section: "constructor" }), /Invalid settings section/);
});

test("cached clients can still submit the previously supported full payload", () => {
  const settings = validation.validateCafeSettingsPatch({
    name: "Sample shop", theme: "COFFEE_CLASSIC", rewardTarget: 7, rewardName: "Test reward",
    primaryColor: "#6a4937", feedbackEnabled: false, googleReviewUrl: "https://example.com/review",
  });
  assert.equal(settings.name, "Sample shop");
  assert.equal(settings.rewardTarget, 7);
  assert.equal(settings.primaryColor, "#6a4937");
  assert.equal(settings.feedbackEnabled, false);
  assert.equal(settings.googleReviewUrl, "https://example.com/review");
  assert.equal(Object.hasOwn(settings, "birthdayRewardsEnabled"), false);
});

test("saving dashboard branding leaves the customer card palette intact", () => {
  assert.equal(getDashboardPalette(savedBusiness).hasDashboardPalette, false);

  const paletteChange = dashboardPaletteUpdate({ theme: "DARK_LUXURY", primaryColor: "#debb93" });
  assert.deepEqual(paletteChange, {
    dashboardTheme: "DARK_LUXURY", dashboardPrimaryColor: "#debb93",
    dashboardPaletteOverride: require("@prisma/client").Prisma.DbNull,
  });

  const updatedBusiness = { ...savedBusiness, ...paletteChange };
  assert.equal(updatedBusiness.theme, savedBusiness.theme);
  assert.equal(updatedBusiness.primaryColor, savedBusiness.primaryColor);
  assert.equal(getDashboardPalette(updatedBusiness).theme, "DARK_LUXURY");
  assert.equal(getDashboardPalette(updatedBusiness).primaryColor, "#debb93");
  assert.equal(getDashboardPalette(updatedBusiness).secondaryColor, savedBusiness.secondaryColor);
});

test("Apple Green changes dashboard colors while preserving the palette used by the join page", () => {
  const business = { ...savedBusiness, dashboardTheme: "MODERN_MINIMAL", dashboardPrimaryColor: "#395447" };
  const branding = validation.validateCafeSettingsPatch({ section: "branding", theme: "APPLE_GREEN" });
  const updated = { ...business, ...dashboardPaletteUpdate(branding) };
  const dashboard = getDashboardPalette(updated);

  assert.equal(dashboard.theme, "APPLE_GREEN");
  assert.equal(dashboard.hasDashboardPalette, true);
  assert.equal(themes.getDashboardTheme(dashboard.theme, dashboard).accentSoft, "#9acd32");
  assert.equal(dashboard.primaryColor, "#294b38");
  assert.equal(dashboard.backgroundColor, "#e9e8e4");
  assert.deepEqual(getBaseDashboardPalette(updated), getBaseDashboardPalette(business));

  const custom = dashboardPaletteUpdate({ backgroundColor: "#eeeeee" }, updated.dashboardPaletteOverride);
  assert.equal(getDashboardPalette({ ...updated, ...custom }).backgroundColor, "#eeeeee");
  assert.equal(getDashboardPalette({ ...updated, ...dashboardPaletteUpdate({ theme: "MODERN_MINIMAL" }) }).theme, "MODERN_MINIMAL");
});

test("the old Green preset is unavailable while Black & Gold can be selected", () => {
  assert.throws(() => validation.validateCafeSettingsPatch({ section: "branding", theme: "ORGANIC" }), /Invalid business theme/);
  assert.equal(themes.getDefaultBusinessTheme("OTHER"), "MODERN_MINIMAL");
  assert.deepEqual(themes.getBusinessThemeColors("BLACK_GOLD", "BARBERSHOP"), ["#e4ba51", "#f4d98c", "#000000"]);
});

test("loyalty save writes the owner’s badge, reward position and both names in one business update", async () => {
  const calls = [];
  const deps = {
    "@/lib/business/milestone": load("lib/business/milestone.ts"),
    "@/lib/business/dashboard-palette": {dashboardPaletteUpdate, dashboardPaletteSelect:{}},
    "@/lib/cafe-theme":themes,
    "@/lib/prisma":{prisma:{cafe:{update: async args=>{ calls.push(args);return args.data; }}}},
    "./validation":validation,
  };
  const {updateCafeSettings}=load("app/api/cafe/settings/update-settings.ts", id=>deps[id]);
  const current={loyaltyMode:"STAMPS",milestoneAt:5};
  const input={section:"loyalty",milestoneAt:3,milestoneLabel:"🎁",milestoneReward:"Free case",rewardTarget:"6",rewardName:"Accessory bundle"};
  const saved=await updateCafeSettings("phone",input,current);
  assert.equal(calls[0].where.id,"phone");
  assert.equal(saved.milestoneAt,3);
  assert.equal(saved.milestoneLabel,"🎁");
  assert.equal(saved.milestoneReward,"Free case");
  assert.equal(saved.rewardName,"Accessory bundle");
  assert.equal(saved.rewardTarget,6);
  await assert.rejects(updateCafeSettings("phone",{...input,milestoneAt:5},current));
  assert.equal(calls.length,1);
});
