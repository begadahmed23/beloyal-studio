import { timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

const issuer = "https://token.actions.githubusercontent.com";
const audience = "https://getbeloyal.app/api/pharmacy/jobs";
const repository = "begadahmed23/beloyal-studio";
const main = "refs/heads/main";
const githubKeys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"), { timeoutDuration: 4000 });

export async function isPharmacySchedulerAuthorized(authorization: string | null, keys: JWTVerifyGetKey = githubKeys) {
  if (!authorization?.startsWith("Bearer ")) return false;
  const token = authorization.slice(7);
  if (token.length > 8192) return false;
  const secret = process.env.CRON_SECRET;
  const supplied = Buffer.from(token);
  if (secret && secret.length >= 32) {
    const expected = Buffer.from(secret);
    if (supplied.length === expected.length && timingSafeEqual(supplied, expected)) return true;
  }

  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer, audience,
      algorithms: ["RS256"], requiredClaims: ["exp"], maxTokenAge: "10 minutes", clockTolerance: 15,
    });
    const expectedRepository = String(payload.repository_id) === "1307692155";
    const expectedBranch = payload.ref === main;
    const expectedWorkflow = payload.workflow_ref === `${repository}/.github/workflows/pharmacy-wallet-jobs.yml@${main}`;
    const expectedEvent = payload.event_name === "schedule" || payload.event_name === "workflow_dispatch";
    const authorized = expectedRepository && expectedBranch && expectedWorkflow && expectedEvent;
    if (!authorized) console.warn("Pharmacy scheduler claims rejected", { expectedRepository, expectedBranch, expectedWorkflow, expectedEvent });
    return authorized;
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "unavailable";
    const claim = error && typeof error === "object" && "claim" in error && typeof error.claim === "string" ? error.claim : undefined;
    console.warn("Pharmacy scheduler token verification failed", { code, claim });
    return false;
  }
}
