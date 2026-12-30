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
const {revenueSeries}=load("app/dashboard/preview/series.ts");
const rows=[
 {day:"2028-01-31",branch:"a",hour:0,cents:500,count:1},
 {day:"2028-02-29",branch:"a",hour:1,cents:300,count:1},
 {day:"2028-03-01",branch:"b",hour:8,cents:200,count:1},
 {day:"2028-03-01",branch:"a",hour:9,cents:-100,count:1}
];
for(const [period,branch,total,length] of [["today","",100,24],["today","a",-100,24],["month","",300,29],["7","",400,7],["30","",400,30],["all","a",700,3],["all","",900,3],["7","empty",0,7]]) {
 test(period+" revenue "+branch,()=>{
  const result=revenueSeries(rows,"2028-03-01",period,"2028-02",branch);
  assert.equal(result.total,total);
  assert.equal(result.bars.length,length);
  assert.equal(result.bars.reduce((n,b)=>n+b.cents,0),total);
 });
}
