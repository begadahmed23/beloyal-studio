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
const {dashboardNavigation} = load("components/dashboard/cafe-navigation.ts");
for (const [businessType,loyaltyMode,slug] of [
  ["BARBERSHOP","STAMPS","barber"], ["BARBERSHOP","POINTS","other"],
  ["CAFE","STAMPS","cafe"], ["WOMENS_SALON","POINTS","salon"],
  ["PILATES","HYBRID","oja"], ["PHARMACY","STAMPS","pharmacy"]
]) for (const userRole of ["CASHIER","CAFE_ADMIN"]) {
  test([businessType,loyaltyMode,userRole].join(" "), () => {
    const items = dashboardNavigation({businessType,loyaltyMode,slug,userRole,pharmacyEnabled:businessType==="PHARMACY"});
    const mobile = items.filter(i=>!i.desktopOnly).map(i=>i.href);
    assert.ok(mobile.includes("/dashboard/scanner/phone"));
    assert.ok(items.some(i=>i.href==="/dashboard/scanner" && i.desktopOnly));
    assert.equal(items[1].label, ["BARBERSHOP","WOMENS_SALON"].includes(businessType) ? "Clients" : "Members");
    for (const path of ["customers","campaigns","settings"]) assert.equal(mobile.includes("/dashboard/"+path), userRole==="CAFE_ADMIN");
    assert.equal(mobile.includes("/dashboard/missing-medications"),businessType==="PHARMACY");
  });
}
