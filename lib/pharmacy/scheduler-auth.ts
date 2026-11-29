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
      issuer, audience, subject: `repo:${repository}:ref:${main}`,
      algorithms: ["RS256"], requiredClaims: ["exp"], maxTokenAge: "10 minutes", clockTolerance: 15,
    });
    return payload.repository_id === "1307692155" && payload.ref === main &&
      payload.workflow_ref === `${repository}/.github/workflows/pharmacy-wallet-jobs.yml@${main}` &&
      (payload.event_name === "schedule" || payload.event_name === "workflow_dispatch");
  } catch {
    return false;
  }
}
