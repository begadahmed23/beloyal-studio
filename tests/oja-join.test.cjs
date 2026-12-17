const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const ts = require("typescript");
const React = require("react");

function loadComponent(file, mocks = {}, navigator = {}) {
  const exports = {};
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  new Function("exports", "require", "navigator", compiled)(exports, id => {
    if (id.endsWith(".css")) return {};
    return Object.hasOwn(mocks, id) ? mocks[id] : require(id);
  }, navigator);
  return exports;
}

function walk(element) {
  if (Array.isArray(element)) return element.flatMap(walk);
  if (!React.isValidElement(element)) return [];
  return [element, ...walk(element.props.children)];
}

const standard = { title: "OJA Standard Club", paper: "#FFFFEB", ink: "#486A59", accent: "#95ADA0", logo: "/brands/oja/logo.jpg" };
const gold = { title: "OJA Gold Club", paper: "#EBD5A5", ink: "#213F35", accent: "#826636", logo: standard.logo };

test("OJA tier descriptions are static list items in both languages", () => {
  const { Welcome } = loadComponent("components/hybrid/Welcome.tsx");
  for (const arabic of [false, true]) {
    const tree = walk(Welcome({ name: "OJA", standard, gold, arabic }));
    assert.equal(tree.filter(el => el.type === "li").length, 2);
    assert.equal(tree.filter(el => el.type === "button" || el.type === "a" || el.props.role === "button" || el.props.onClick).length, 0);
    assert.deepEqual(tree.filter(el => el.type === "bdi").map(el => el.props.children), ["Standard Club", "Gold Club"]);
  }
});

test("the referral clipboard contains only the displayed eight-character code", async () => {
  const clipboard = [];
  const labels = [];
  const stub = () => null;
  const { ClubCard } = loadComponent("components/hybrid/Card.tsx", {
    react: { ...React, useState: initial => [initial, label => labels.push(label)] },
    "@/lib/business/oja": {},
    "./StampGift": { StampGifts: stub },
    "./MemberRewards": { MemberRewards: stub },
    "@/lib/hybrid/ribbon": {},
    "@/lib/hybrid/bonus": {},
    "@/lib/hybrid/engine": { available: () => [], balance: () => 0 },
    "@/lib/hybrid/display": { display: () => ({ ...standard, gold: false, target: 0, rewards: [] }) },
  }, { clipboard: { writeText: async value => clipboard.push(value) } });
  const code = "ABCD1234";
  const tree = walk(ClubCard({
    m: { stamps: 0, history: [], gifts: [], packs: [], lots: [] },
    r: { standard, gold, bonuses: [], shop: [] },
    name: "Member", token: "member-token", referralCode: code, now: 0,
  }));
  assert.ok(tree.some(el => el.type === "b" && el.props.children === code));
  const copy = tree.find(el => el.type === "button" && el.props.children === "Copy referral code");
  assert.ok(copy);
  await copy.props.onClick();
  assert.deepEqual(clipboard, [code]);
  assert.deepEqual(labels, ["Referral code copied"]);
});
