const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const vm = require("node:vm");
const code = ts.transpileModule(fs.readFileSync("components/language/language-store.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function load(window) {
  const exports = {};
  vm.runInNewContext(code, { window, Event, exports });
  return exports;
}

test("card and dashboard keep independent language preferences after reload and cross-tab changes", () => {
  const window = new EventTarget();
  const data = new Map([["beloyal-language", "ar"]]);
  window.localStorage = { getItem: key => data.get(key), setItem: (key,value) => data.set(key,value) };
  const { customerLanguage: card, dashboardLanguage: staff } = load(window);
  let cardChanges = 0, staffChanges = 0;
  const unsubscribe = card.subscribe(() => cardChanges++);
  staff.subscribe(() => staffChanges++);
  assert.equal(card.read(), true);
  assert.equal(staff.read(), false);
  card.setArabic(false);
  staff.setArabic(true);
  assert.deepEqual([cardChanges, staffChanges], [1, 1]);
  assert.equal(load(window).customerLanguage.read(), false);
  assert.equal(load(window).dashboardLanguage.read(), true);
  data.set("beloyal-language", "ar");
  window.dispatchEvent(Object.assign(new Event("storage"), { key: "beloyal-language" }));
  assert.deepEqual([cardChanges, staffChanges], [2, 1]);
  unsubscribe();
  card.setArabic(false);
  assert.equal(cardChanges, 2);
  assert.equal(staff.read(), true);
});

test("blocked storage keeps both toggles independent in memory", () => {
  const { customerLanguage: card, dashboardLanguage: staff } = load(new EventTarget());
  card.setArabic(true);
  assert.equal(staff.read(), false);
  staff.setArabic(true);
  card.setArabic(false);
  assert.equal(staff.read(), true);
  assert.equal(card.read(), false);
});

test("Rony opens in Arabic and keeps its own language preference after reload", () => {
  const window = new EventTarget();
  const data = new Map([["beloyal-dashboard-language", "en"]]);
  window.localStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const { salonLanguage, dashboardLanguage } = load(window);
  assert.equal(salonLanguage.serverLanguage(), true);
  assert.equal(salonLanguage.read(), true);
  assert.equal(dashboardLanguage.read(), false);
  salonLanguage.setArabic(false);
  assert.equal(load(window).salonLanguage.read(), false);
});
