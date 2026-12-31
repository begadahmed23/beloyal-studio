const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const source = require("node:fs").readFileSync("app/dashboard/campaigns/page.tsx","utf8");
const code = ts.transpileModule(source,{compilerOptions:{
  module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022
}}).outputText;

function page(slug, userRole, accent) {
  const theme={accent,accentText:"#111",surface:"#18181b",surfaceRaised:"#09090b"};
  const mocks={
    "next/navigation":{useSearchParams:()=>new URLSearchParams("birthday=BL-123")},
    "@/components/theme/CafeThemeProvider":{useCafeTheme:()=>({cafe:{slug,loyaltyMode:"POINTS",businessType:"OTHER"},theme,userRole})},
    "@/components/wallet/WalletCampaigns":{default:()=>null}
  };
  const out={};
  new Function("exports","require",code)(out,id=>mocks[id]??require(id));
  return out.default();
}
for(const role of ["CAFE_ADMIN","CASHIER"]) test("POINT campaigns use dashboard colors and service wording for "+role,()=>{
  const {style,children}=page("point",role,"#fafafa").props;
  assert.equal(style["--wallet-accent"],"#fafafa");
  assert.equal(style["--wallet-accent-text"],"#111");
  assert.equal(style.backgroundColor,"#09090b");
  assert.equal(children.props.carService,true);
  assert.equal(children.props.cashier,role==="CASHIER");
  assert.equal(children.props.birthday,"BL-123");
});
test("Firey colors stay scoped to Firey",()=>{
  assert.equal(page("firey-nash","CAFE_ADMIN","#fff").props.style["--wallet-accent"],"#ff9b4b");
  assert.equal(page("another-shop","CAFE_ADMIN","#228855").props.style["--wallet-accent"],"#228855");
  assert.equal(page("another-shop","CASHIER","#228855"),null);
});
