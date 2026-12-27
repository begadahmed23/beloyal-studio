const ts = require("typescript");
const fs = require("node:fs");
function loadBusiness(name) {
  const exports = {};
  const source = ts.transpileModule(
    fs.readFileSync("lib/business/" + name + ".ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  new Function("exports", "require", source)(exports, (id) =>
    id.startsWith("./") ? loadBusiness(id.slice(2)) : require(id),
  );
  return exports;
}
module.exports = loadBusiness;
