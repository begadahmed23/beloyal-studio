const { test } = require("node:test");
const assert = require("node:assert/strict");
let reporting, engine;
try {
  const ts = require("typescript");
  const fs = require("node:fs");
  function load(name) {
    const out = {};
    new Function("exports", "require", ts.transpileModule(fs.readFileSync("lib/hybrid/" + name + ".ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText)(out, id => id.startsWith("./") ? load(id.slice(2)) : require(id));
    return out;
  }
  reporting = load("reporting");
  engine = load("engine");
} catch (error) {
  if (error.code !== "MODULE_NOT_FOUND" || !error.message.includes("'typescript'")) throw error;
  // Allows these pure reporting tests to run in Node 24 without an npm install.
  require("node:module").registerHooks({
    resolve(spec, ctx, next) {
      return next(spec === "./engine" && ctx.parentURL?.endsWith("/reporting.ts") ? "./engine.ts" : spec, ctx);
    },
  });
  reporting = require("../lib/hybrid/reporting.ts");
  engine = require("../lib/hybrid/engine.ts");
}
const { revenueReport, revenueRange, revenueSummary, filterReportMembers, customerCsv, initialMemberFilters } = reporting;
const { empty } = engine;
const zone = "Africa/Cairo";
const now = Date.parse("2026-12-18T10:00:00Z");
const h = (kind, at, paid, discount = 0) => ({ kind, at: Date.parse(at), paid, discount });
function person(id, extras = {}, member = {}) {
  return { id, name: id, memberNumber: "BL-" + id, createdAt: "2026-12-01T00:00:00Z", m: { ...empty(), ...member }, ...extras };
}
test("revenue periods follow studio timezone and exclude reversed sales, attendance and future records", () => {
  const a = person("a", {}, { history: [
    h("single", "2026-12-17T22:01:00Z", 300, 20),
    h("purchase", "2026-12-13T08:00:00Z", 1300, 100),
    h("single", "2026-12-11T08:00:00Z", 500),
    h("purchase", "2026-11-30T21:59:00Z", 2000),
    h("Reversed purchase", "2026-12-18T03:00:00Z", 9999),
    h("attend", "2026-12-18T03:00:00Z", 999),
    h("single", "2026-12-18T11:00:00Z", 700),
  ] });
  const today = revenueReport([a], now, zone, "Today");
  assert.equal(today.total, 300);
  assert.equal(today.singleSales, 1);
  assert.equal(today.discounts, 20);
  const week = revenueReport([a], now, zone, "Last 7 days");
  assert.equal(week.total, 1600);
  assert.equal(week.packageSales, 1);
  assert.equal(week.trend.length, 7);
  assert.equal(revenueReport([a], now, zone, "This month").total, 2100);
  assert.equal(revenueReport([a], now, zone, "Last month").total, 2000);
  assert.equal(revenueReport([a], now, zone, "All time").total, 4100);
});
test("previous month ranges cross a year and fill dates correctly", () => {
  assert.deepEqual(revenueRange(Date.parse("2027-01-01T01:00:00Z"), zone, "Last month"),
    { from: "2026-12-01", to: "2026-12-31" });
  assert.equal(revenueReport([], Date.parse("2024-03-15T01:00:00Z"), zone, "Last month").trend.length, 29);
});
test("member filters combine tier, package status, dates, activity and search", () => {
  const a = person("A", { phone: "01012345678" }, { tier: "gold", packs: [{ start: now-100, end: now+100, sessions: 4, used: 1 }],
    visits: [{ date: "2026-12-17" }] });
  const b = person("B", { createdAt: "2026-11-01T00:00:00Z" }, { visits: [{ date: "2026-10-01" }] });
  const c = person("C");
  const members = [a,b,c];
  const run = f => filterReportMembers(members, { ...initialMemberFilters, ...f }, now, zone).map(x => x.id);
  assert.deepEqual(run({ tier: "gold", packageStatus: "Active", search: "010 1234", joinedFrom: "2026-12-01", activity: "recent" }), ["A"]);
  assert.deepEqual(run({ activity: "inactive", packageStatus: "No package" }), ["B"]);
  assert.deepEqual(run({ activity: "never" }), ["C"]);
  assert.deepEqual(run({ joinedTo: "2026-11-30" }), ["B"]);
  assert.deepEqual(run({ tier: "standard", search: "A" }), []);
});
test("CSV escapes special characters and prevents formula injection, excludes unselected members", () => {
  const a = person("A", { name: '=HYPERLINK("x")', phone: "01012345678", instagram: "@unsafe" });
  const csv = customerCsv([a], now, zone);
  assert(csv.startsWith("\uFEFF"));
  assert(csv.includes("\"'=HYPERLINK(\"\"x\"\")\""));
  assert(csv.includes("\"'@unsafe\""));
  assert(csv.includes("01012345678"));
  assert(!csv.includes("BL-B"));
  assert(csv.includes("recorded_revenue_egp"));
});

test("calendar weeks start Saturday in the studio time zone; summary matches all detailed periods", () => {
  const t = Date.parse("2026-12-15T12:00:00Z");
  const a = person("A", {}, { history: [
    h("single", "2026-12-11T21:59:00Z", 200),
    h("purchase", "2026-12-11T22:00:00Z", 900),
    h("single", "2026-12-15T10:00:00Z", 400),
    h("purchase", "2026-11-20T10:00:00Z", 1500),
    h("Reversed purchase", "2026-12-15T09:00:00Z", 999),
    h("single", "2026-12-15T13:00:00Z", 999),
  ] });
  assert.deepEqual(revenueRange(t, zone, "This week"), { from: "2026-12-12", to: "2026-12-15" });
  assert.deepEqual(revenueRange(t, zone, "Last week"), { from: "2026-12-05", to: "2026-12-11" });
  assert.equal(revenueReport([a], t, zone, "Last week").total, 200);
  assert.equal(revenueReport([a], t, zone, "Last 7 days").total, 1500);
  const summary = revenueSummary([a], t, zone);
  assert.deepEqual(summary, { Today: 400, "This week": 1300, "This month": 1500, "All time": 3000 });
  for (const p of Object.keys(summary)) assert.equal(summary[p], revenueReport([a], t, zone, p).total);
});
