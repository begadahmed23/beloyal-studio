/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const scheduler = {};
const source = ts.transpileModule(readFileSync("lib/pharmacy/scheduler-auth.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function("exports", "require", source)(scheduler, require);

test("wallet jobs accept the verified main workflow and reject other claims and signatures", async () => {
  const { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } = await import("jose");
  const key = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(key.publicKey), kid: "test" }] });
  const claims = {
    repository_id: "1307692155", ref: "refs/heads/main", event_name: "schedule",
    workflow_ref: "begadahmed23/beloyal-studio/.github/workflows/pharmacy-wallet-jobs.yml@refs/heads/main",
  };
  const signed = (overrides = {}, signingKey = key.privateKey) => new SignJWT({ ...claims, ...overrides })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer("https://token.actions.githubusercontent.com")
    .setAudience("https://getbeloyal.app/api/pharmacy/jobs")
    .setSubject("repo:begadahmed23/beloyal-studio:ref:refs/heads/main")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(signingKey);
  const authorize = async token => scheduler.isPharmacySchedulerAuthorized(`Bearer ${await token}`, keys);
  assert.equal(await authorize(signed()), true);
  assert.equal(await authorize(signed({ event_name: "workflow_dispatch" })), true);
  assert.equal(await authorize(signed({ event_name: "pull_request" })), false);
  assert.equal(await authorize(signed({ repository_id: "other" })), false);
  assert.equal(await authorize(signed({ ref: "refs/heads/preview" })), false);
  assert.equal(await authorize(signed({ workflow_ref: "other-workflow" })), false);
  assert.equal(await authorize(signed({}, other.privateKey)), false);
  assert.equal(await scheduler.isPharmacySchedulerAuthorized(null, keys), false);
});
