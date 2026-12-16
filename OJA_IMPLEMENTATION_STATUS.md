# BeLoyal Studio | Hybrid loyalty and OJA Pilates

Review build · 16 December 2026 · feature/hybrid-oja-review · base 6fda03b

## Review status

The branch contains a working Next.js and PostgreSQL implementation. Hold production approval. No production database operation, real enrollment, campaign, merge or production deployment was performed. The existing project's generic preview DATABASE_URL also targets production. The review branch disables automatic Git deployments.

[Open the protected Vercel review](https://beloyal-studio-newxmphli-beloyal-studio.vercel.app/) with a BeLoyal Vercel account. This separate static deployment uses synthetic records and the shared rules engine and UI. Vercel reported READY and an authenticated fetch returned HTTP 200. The demo runs in browser memory. Reload to reset. Select Reception, choose Laila, record an attendance, then open Cards. Choose Nour to try a first package with her stamp discount. Demo code 12345678 works only in this simulation. Use Owner for reporting and Studio for configuration. Camera, uploads, authentication, live signup, Wallet issuance and server persistence require the full application.

See the accompanying OJA-Review.pdf for screenshots from the database-backed app, simulated Wallet layouts and generated Apple strip artwork. The browser-only version is also available as OJA-Review.html.

## What changed

- Prisma adds PILATES and HYBRID alongside the existing modes. Studio creates a HybridConfig and a main location for a new Hybrid tenant. Existing rows retain their mode. Studio and owner Settings share the editor. For Pilates, Load OJA preset copies both designs, rewards, bonuses, catalogue and policy defaults into a draft. Save programme applies changes. An ordinary Hybrid business starts with empty catalogues.
- The two web cards use a crop of the supplied wordmark and tagline. The preset uses forest, cream, sage and warm bronze with a lighter gold accent. Owners can edit both palettes and upload individual logos. The current theme preset is scoped to the Hybrid editor. Existing global themes stay in place.
- Join reuses consent, branch validation, identity and remembered-card flows. A public member number in the ref parameter links referrals during the same transaction as enrollment. Referral bonuses require later qualifying events. Manual linking precedes any visit or purchase. One existing BL token, Apple serial and Google object persist through tier changes.
- The existing USB and phone scanner routes use a dedicated checkout with package, renewal, attendance, paid single, rewards, referral, tier and history actions. It uses the existing BL parser. Same-day repeat visits require confirmation. This flow has no booking integration or cafe cooldown. Owners can reverse events or adjust points with a reason. Reversal replays later events and rejects invalid dependencies or insufficient unexpired credits.
- Owner tabs expose balances, membership, expiry, visits, gifts, financial totals, settings and staff activity. Staff management and campaign announcements link to existing screens. Conversion counts members ever moving from Standard to Gold. Renewal rate counts repeat package buyers divided by all package buyers. Weekly attendance is a rolling seven local dates.
- Stamp cycles snapshot their milestones and expire after 120 days. Earned gifts survive tier switches and completed cycles. Paid singles can switch Gold back to Standard. The first-package discount applies during checkout only. Ten stamps complete a cycle. The next eligible stamp starts another.
- Package purchases snapshot price, actual payment, session count, days and rules. Points are calculated on list price. Enabled bonuses stack. Only package visits count toward monthly thresholds in the business timezone. Points expire in individual lots after 12 calendar months with end-of-month clamping. Redemption consumes soonest-expiring credits. Store rewards are fulfilled immediately or applied in the purchase transaction. No later-use points vouchers are issued.

## Storage, authorization and Wallet

The additive migration is prisma/migrations/20261216000000_hybrid/migration.sql. HybridConfig serializes transactions per business. HybridConfigChange retains settings revisions. HybridEvent holds immutable application events, actor and branch snapshots, rules, effects and unique tenant request keys. HybridActive has a composite primary key for one active projection per tenant and customer. Both member tables use composite customer foreign keys. Packages, visits, cycles, gifts, bonus batches, spend allocations, referrals and membership changes are reconstructed from events. Customer balances and the active projection are caches. Reads and redemptions calculate expiry without depending on a scheduled job.

Server checks reuse Better Auth, active subscriptions, assigned branches and Upstash limits. A tenant version prevents concurrent stale submissions. Cashiers must present the scanned member token. Owner actions include reversal and points adjustment. A short-lived code derived from the card revision uses the existing five-minute claim lifetime. It changes after member updates. It proves access to the web card, not independent identity. Existing public-token access and phone recovery need review before high-value redemptions.

Apple reuses storeCard signing, registration, device push, authentication and serial. The strip carries tier progress. The back field uses a custom change message. Google uses one existing loyalty class per business and patches member-specific balance and text modules in place. The class branding remains shared. The preview cannot guarantee native layout, lock-screen wording or push delivery. Google balance refresh does not itself guarantee an alert.

The authenticated POST /api/hybrid/jobs computes expiry, renewal, inactivity and balance updates. It requires a separate HYBRID_JOB_SECRET of at least 32 characters via Bearer authorization. Default is dry run. HYBRID_RUN_JOBS=true permits writes for review allowlisted tenants only. No cron is registered and no live reminder was sent.

## Verification

- 89 tests passed, zero skipped, with PHARMACY_TEST_DATABASE_URL pointing at isolated PostgreSQL. This includes existing cafe, restaurant, pharmacy, barbershop, staff and Wallet coverage. The initial unchanged suite had one failing assertion. The existing points refund SQL requires a non-null reason, so the stale test now expects the runtime fallback “No reason provided”. Legacy refund code did not change.
- Hybrid tests cover milestones, expiry, tier preservation, combined discounts, early upgrade, queue policies, monthly thresholds, Cairo midnight, referrals, FIFO, duplicate spending and corrections. The demo seed additionally asserts cross-tenant denial, duplicate request consistency and competing attendance writes against real PostgreSQL.
- Local Chromium at 390 and 1440 pixels exercised synthetic registration, authenticated owner settings, cashier QR input, tier switching and a confirmed gift. Cross-branch, mismatched-token, missing-code, settings and adjustment attempts were rejected. Super Admin editor rendered. Local rate-limit responses were simulated. Hardware cameras, physical scanners, Blob uploads and live Redis were not verified.
- Offline Apple tests signed both tiers with temporary certificates and inspected pass.json. Mocked Google PATCH calls preserved IDs and barcode. No issuer or customer device was contacted.
- TypeScript, Prisma generation, the production-mode Next build and scoped Hybrid lint passed. Full ESLint reports 76 errors and 12 warnings on both the base and this branch. The baseline includes CommonJS test imports and React effects. The full migration chain on an empty database fails at the historical customer-consent migration because the original Customer table predates this repository's migrations. The isolated test initialized the base schema, applied the Hybrid SQL, and restored the pharmacy partial unique index and pg_trgm support from existing migrations.

## Local full-stack review

1. Use Node 24, npm ci and an empty disposable PostgreSQL database on 127.0.0.1 port 54892 with user oja. Set DATABASE_URL to that database. Never point the seed, test suite or schema bootstrap at an existing customer database.
2. For a fresh local demo only, run npx prisma db push then npx prisma generate. For migration rehearsal use the pre-change schema and apply the new SQL once. The pharmacy integration tests also require their migration-only indexes and pg_trgm.
3. Set HYBRID_REVIEW_SLUGS=oja-demo, a strong local BETTER_AUTH_SECRET and a private HYBRID_DEMO_PASSWORD of at least 16 characters. Provide isolated Upstash REST credentials for rate limits. Leave Wallet, jobs, messaging and production credentials unset.
4. Run npx tsx scripts/hybrid-demo.ts once. The script requires an empty cafe table, local host, specified port and no Vercel environment. It prints the synthetic tenant and card tokens. Run npm run dev. Open /join/oja-demo or /card/ followed by a printed token.
5. Sign in at /login with cafe_admin@example.test, cashier@example.test or super_admin@example.test using the chosen local password. Open /dashboard or /studio/cafes/ followed by the tenant ID. In Reception paste BL: followed by the member token. Use the current web-card code for a gift. Demo credentials are local only.

## Decisions and release blockers

- Confirm 30 days below 12 sessions, 60 days from 12, first package on purchase, queued package on first attendance, only one pending renewal, and no early bonus after completion by default. Confirm first paid visit as the welcome stamp, monthly package-only counting and staff confirmation for repeat visits. Freezing, extensions and unused-session transfers are absent.
- Review the first full-price referral workflow and friend benefits. Friend gifts are recorded as staff-fulfilled rewards without automatically proving a friend's eligibility or tracking three separate future free visits. Confirm whole-EGP amounts, discount rounding, flat adjustment permissions and how to resolve spent-point refunds.
- The full tenant stream is replayed on reads and writes. Benchmark and add incremental projections, pagination and narrower locking before high-volume use. Audit data retains original and reversed effects, while some owner views show only current projections. Historical packages with a reversal are visible in activity rather than a separate refunded-package list.
- Review cross-branch history visibility, recovery identity, policy consent and automated roles with the owner. Complete real device, campaign, scheduler, provider retry, load and accessibility tests. No production-scale or end-to-end external delivery claim is made. The reminder job has no durable delivery queue. Existing targeted campaigns have not been fully extended for every Hybrid segment.
- Google shares class colours. Apple and Google simulations are design aids. Validate legibility, tap-through, notice text, signing entitlements, brand updates and saved pass refresh on real devices. Only the synthetic preview has been deployed.

## Migration, approval and rollback

1. Keep the release blocked until the owner approves rules and the open checks above pass. Create an isolated staging environment with its own database, rate limiter, Blob and test Wallet credentials. Verify all older migrations and backup restoration, then rehearse the additive migration. Compare legacy tenant counts, balances and modes before and after.
2. Review the exact migration set with prisma migrate status. Only after separate production approval, take a restorable backup, apply the approved pending migrations using prisma migrate deploy, generate the client and deploy the reviewed build with Hybrid disabled. The current gate refuses Vercel production. Enabling production requires a separately reviewed code and configuration change. Do not bulk-convert businesses.
3. Pilot only an explicitly authorized tenant after staff and Wallet smoke checks. Enable scheduled work separately. Monitor duplicates, reconciliation, write latency, branch failures and notification delivery.
4. For rollback stop jobs, block new Hybrid writes, suspend only the pilot and preserve all events and configuration. Reconcile committed purchases and redemptions before reopening. A pre-Hybrid Prisma client may reject new enum values. Use a compatible build with the feature disabled if any Hybrid or Pilates rows exist. Leave additive tables and enum values in place. Restore from backup only under a separately approved incident plan.

## Platform references

[Google loyalty object updates](https://developers.google.com/wallet/retail/loyalty-cards/use-cases/updates) · [Google PATCH](https://developers.google.com/wallet/reference/rest/v1/loyaltyobject/patch) · [Apple pass updates](https://developer.apple.com/library/archive/documentation/UserExperience/Conceptual/PassKit_PG/Updating.html)
