# BeLoyal Studio | Hybrid loyalty and OJA Pilates

Review build · 16 December 2026 · feature/hybrid-oja-review · Studio setup, dashboard, join page and QR update from 0c96f5d

## Immediate stamp programme changes · 18 December 2026

Owner edits to stamp target or milestones update unfinished cycles atomically alongside the new configuration. For example, 6/10 becomes 6/8 and 9/10 completes one eight-stamp cycle plus 1/8 carried forward. Completed cycles do not receive a second entitlement when rules change. Existing stamp validity is retained, including carried stamps. Existing earned gifts retain their descriptions and original expiry; reception can fulfill them once using the member's redemption code even after a completed cycle rolls forward. A moved or edited milestone cannot award a second gift for an already rewarded slot in that cycle. New package/point terms remain prospective.

The settings transaction uses the checkout configuration lock and appends internal notice events marked `stampRevision` for unfinished cycles, then updates cached stamp counts. No schema migration. **Do not roll back to code that lacks stampRevision replay support after any revised events have been saved**; deploy a compatible fix or disable further edits instead. Test against isolated data, not the production-connected preview database. Physical Wallet delivery remains a separate device smoke check.

## Simplified rewards and Apple Wallet · 16 December 2026

This revision supersedes the reminder controls described below. Hybrid campaigns retain manual sends and history. Wallet messages follow actions. Scheduled notices are retired (the former jobs endpoint returns HTTP 410), and new Hybrid pass payloads omit nearby locations. Historical settings and events remain readable. Expiry checks remain in the ledger on reads and transactions. An idle saved pass can show old information until refreshed.

Expand one reward to edit it. Package savings use EGP, session and first-package savings use percentages, and gifts have no discount field. For a friend, staff apply the percentage at the desk and confirm the redemption separately. Editing the discount does not rewrite the custom reward name.

OJA Standard shows stamp progress and reward markers. Gold uses dark bronze and champagne with session progress. Both use native Apple header balances and transparent logo artwork. Identity and QR are unchanged. Studio previews approximate the actual device. Tests passed for both signed pass payloads, all six package activation periods, and reward units. The full isolated run passed 104/104 with no skips, plus production build and changed TypeScript file lint. Local DOM checks covered all nine reward rows and changing and saving a reward type. No physical device test or mass update. No migration. Roll back to af43268 if necessary.

## Dashboard and Wallet revision · 16 December 2026

Overview shows four summaries, recent visits and expandable metrics. Members includes tier filters, search and ordering by join date, last stamp, visit or points. Settings groups programme changes and reserves card design for Studio. Campaigns separates reminders, compose, nearby and history. Phone requests camera access on entry and after clearing. USB accepts keyboard input followed by Enter. The member opens Show redemption code on the web card and staff enter the eight digits to confirm a gift or discount.

Google uses separate versioned OJA banners on one class. Apple uses revised type and progress art. Existing passes receive art on update. No bulk refresh or schema migration. To roll back this revision redeploy f713902 and retain the event journal.

Local build passed. The full isolated suite passed 102/102 with file concurrency set to one after a parallel run hit a pharmacy serialization conflict. Mobile Chromium exercised confirmation, cancellation, cashier freeze and resume, clearing, simulated scanner entry and owner navigation. Physical devices and provider delivery remain unverified. Older demo and screenshots below predate this revision.

## Production pilot · 16 December 2026

The user approved the OJA production pilot after review. The earlier review notes and release hold below describe the previous build. Only Pilates Studio named OJA or OJA Pilates with slug oja may be provisioned for Hybrid in production. Create it in Studio after deployment. The public join URL will be /join/oja. Automatic reminder jobs remain off. No synthetic records or demo codes are installed in production.

Standard checkout shows paid singles and gifts. Gold shows purchases, attendance, points and bonuses. Other transactions permits a sale that changes tier. Earlier gifts remain accessible. Google retains its shared class and stable object with separate forest and champagne hero images. Verify actual presentation and update latency on devices. The trial limit is 100 extra reception points per member per day. The existing production schema has no Prisma migration ledger. Apply only the reviewed additive Hybrid SQL transaction, rehearsed on oja-preflight-20261216. Do not replay historical migrations. Keep the rollback and open issues below in view.

## Earlier review status

The branch contains a working Next.js and PostgreSQL implementation. Hold production approval. No production database operation, real enrollment, campaign, merge or production deployment was performed. The existing project's generic preview DATABASE_URL also targets production. The review branch disables automatic Git deployments.

[Open the protected Vercel review](https://beloyal-studio-gxifismtf-beloyal-studio.vercel.app/) with a BeLoyal Vercel account. This separate static deployment uses synthetic records and the shared rules engine and UI. Vercel reported READY and an authenticated fetch returned HTTP 200. The demo runs in browser memory. Reload to reset. Select Reception, choose Laila, record an attendance, then open Cards. Choose Nour to try a first package with her stamp discount. Demo code 12345678 works only in this simulation. Use Owner for reporting and Studio for configuration. Camera, uploads, authentication, live signup, Wallet issuance and server persistence require the full application.

The latest offline review is OJA-Trial.html. Under Cards use the demo switch button to see both directions on one card. Only staff can switch a real card. In Owner, tap a recent visit or choose Members → Laila Ali. Freeze sits next to the active package. Enter a reason and confirm. Use Resume to restart the countdown or Extend to add days. The adjustment log is below the checkout actions. In Reception select Nour, buy a 12-session package, check Cards and record the first package session. The clock starts on that session. Join & QR shows screenshots from the local test studio. Do not print the example code for customers.

## Reception trial

After scanning, use Add stamp for a paid single, Sell package or Renew package for purchases, Give bonus for extra points, or Give gift for stamp rewards and store gifts. Package attendance remains separate. Stamp gifts unlock automatically. Confirm handover with Mark as given and the web card redemption code. Apply discounts to the matching transaction. Rewards shows who received each gift and who recorded it.

Try Nour for socks, Laila for an early 8 to 12 upgrade (+680), and Maya for referrals. Before Maya’s first sale, link Nour with 00000000 or 01000000000. Staff phone lookups are tenant-scoped and the journal stores the resolved member ID. Public signup accepts the eight-character code or referral link. The referrer earns 100 for a first full-price single and 300 if the first package has at least eight sessions. Signup alone earns nothing.

The OJA trial assumes a discretionary 100-point reception limit per member per Cairo day across branches. Confirm before release. Settings → Reception bonus limit can change it or set zero. Other businesses and older configs default to zero. A reason and an enabled assigned cashier with a scanned member are required. Owners retain deductions, reversals and package exceptions. Automatic bonuses do not use this allowance.

Mobile Chromium tested all four shortcuts in the standalone trial. Local PostgreSQL tests verified phone and code attribution, referral payouts, duplicate gift rejection, a discounted package paying 440 points, a scanned cashier awarding 60 points, rejection of excess, negative, missing-reason and wrong-branch attempts, owner audit and reversal.

## Creating OJA

1. In an isolated Studio choose Create Business → Pilates Studio. Enter OJA or OJA Pilates and leave Hybrid selected. Check the slug, owner credentials and billing as usual. The preset notice appears automatically. There is no second preset-loading step.
2. Creation copies the two card designs, logo, Cairo timezone, ten stamps, four milestone gifts, six packages, seven bonuses, nine shop rewards, activation and exception policies into the new tenant. The name check ignores case and surrounding whitespace. Other names, types, explicit Stamps or Points choices and existing businesses keep their own settings. A rename never reapplies the preset.
3. Review the main branch name and links. In the owner dashboard select Join QR, choose the branch and download its poster. The OJA artwork follows the supplied OJA logo. A replacement logo falls back to generic Hybrid artwork. Always verify the configured public origin and branch before printing. The signup QR opens enrollment. The QR on an existing card keeps its BL member token.
4. The four overview summaries open their related pages. More insights expands all remaining metrics. On mobile the section picker replaces the tab row. Recent visits open member details directly. Owners and assigned cashiers can freeze and resume. Standard and Gold use the same signup and recovery form, with the existing consent controls.

## Confirmed OJA policies

| Package sessions | Owner term | Current editable days |
| --- | --- | --- |
| 4, 6, 8 | One month | 30 |
| 12 | One and a half months | 45 |
| 16, 24 | Two months | 60 |

- These are elapsed 24-hour periods until calendar arithmetic is confirmed. Settings → Package catalogue → Validity (days) changes future sales only. On an older isolated test tenant, load the new preset into a draft, review any customised settings before saving and retain past sale snapshots. No live tenant settings were rewritten.
- All OJA purchases start on first package attendance. The first package is awaiting activation. A renewal behind a started package is queued. Completion or expiry releases it to awaiting activation. QR attendance activates the eligible package, computes its expiry from the purchased duration, deducts one visit, awards eligible monthly bonuses and updates the customer in one transaction. Paid singles switch to Standard and add one stamp. No booking connection is required.
- The +100 renewal award requires remaining sessions and an unexpired current package at checkout. Completing a package removes this eligibility immediately. The upgrade bonus is independent. A renewal of 8 to 12 sessions before completion earns 480 + 100 + 100. After completion it earns 480 + 100. Only one unstarted purchase can be pending at once.
- OJA enables the exceptional adjustment setting. Generic Hybrid businesses default to disabled. The owner or assigned cashier can freeze a started unexpired package and resume it without entering a reason. Only the owner can extend it with a reason by adding positive whole days (up to 1,095 per action). Disabling exceptions prevents new freezes and extensions but permits resuming a live freeze. Frozen time is the exact elapsed interval between freeze and resume. A frozen package still occupies its slot and retains unused-session renewal eligibility while its clock is paused. A manual extension during a freeze adds time separately. There is no automatic transfer, public freeze benefit, or retroactive revival of expired packages.
- Existing HybridEvent JSON stores purchase terms, actor, branch, target, reason, timestamp, original and adjusted expiry, and elapsed freeze time on resume. Freezing holds the previous expiry as the reference until resumption. HybridActive retains the slot throughout the pause. The journal determines the effective state. No new SQL migration beyond the initial Hybrid migration is needed. The route checks roles and the database transaction rechecks the enabled owning user. The transaction checks assigned cashier access for freeze and resume. Cashiers cannot extend validity or read private reasons.
- Expiry prompts and inactivity reminders skip paused packages as appropriate. A rescheduled expiry has its own reminder key. Web and Wallet progress show the pending or paused validity state. The saved pass identity stays stable. End-to-end push delivery still requires provider testing.

## What changed

- Prisma adds PILATES and HYBRID alongside the existing modes. Studio creates a HybridConfig and a main location for a new Hybrid tenant. Existing rows retain their mode. Studio and owner Settings share the editor. For Pilates, Load OJA preset copies both designs, rewards, bonuses, catalogue and policy defaults into a draft. Save programme applies changes. An ordinary Hybrid business starts with empty catalogues.
- The two web cards use a crop of the supplied wordmark and tagline. The preset uses forest, cream, sage and champagne gold with bronze accents. Owners can edit both palettes and upload individual logos. The current theme preset is scoped to the Hybrid editor. Existing global themes stay in place.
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

## Live tier switching

A visible Hybrid card checks for changes 1.25 seconds after the previous check completes. Short-lived signed watches use a per-card and IP rate limit. Unchanged checks return HTTP 204 before replaying history. After five seconds the next check refreshes the complete card, including time-based expiry and the rotating redemption code. Background tabs skip polling and the page requests fresh data on return. The same QR stays mounted. The 260 ms colour and stamp transitions respect reduced motion. This increases database and rate-limiter reads for visible Hybrid cards. Measure cost and load before releasing. Legacy polling retains its five-second interval.

Apple and Google updates are scheduled after commit. Both use the existing identifiers. A successful Hybrid Google PATCH rechecks the customer revision and retries once with current state if a newer change raced the request. The repair is bounded and does not replace a durable delivery queue. A mocked late response test exercised the correction. Native device delivery time and rapid sequences on real phones remain unverified.

## Verification

- In local mobile Chromium an already open Standard web card switched to Gold, Standard, Gold and Standard in 1,175, 829, 772 and 260 ms respectively from HTTP acknowledgment to the new heading. The same QR node remained connected and decoded to the original member token after every transition. These measurements use a synthetic account, local PostgreSQL and a rate-limit stub. They exclude network and physical Wallet latency.

- Chromium exercised the Studio dialog default and slug, created a synthetic OJA via the authenticated Studio endpoint, read its configuration back, signed in as its new owner, decoded the PNG and opened the correct local branch. The join form switched between create and recovery. Both web card QR images decoded to the expected BL tokens. No physical camera, live domain or printed poster was used.
- The new mobile owner controls were exercised against local PostgreSQL. Freeze blocked package attendance, Extend kept it blocked and Resume restored attendance. The adjustment history included the three entries. The standalone preview uses simulated members.

- 102 tests passed on the latest full run, zero skipped, with PHARMACY_TEST_DATABASE_URL pointing at isolated PostgreSQL. This includes existing cafe, restaurant, pharmacy, barbershop, staff and Wallet coverage. An earlier run before this design update hit a PostgreSQL serialization conflict (40001) in the existing pharmacy catalogue concurrency test. Both subsequent runs passed without changing pharmacy code. The initial unchanged suite had one failing assertion. The existing points refund SQL requires a non-null reason, so the stale test now expects the runtime fallback “No reason provided”. Legacy refund code did not change.
- Hybrid tests cover milestones, expiry, tier preservation, combined discounts, early upgrade, queue policies, monthly thresholds, Cairo midnight, referrals, FIFO, duplicate spending and corrections. The isolated seed checks owner and cashier permissions, exception event details, a paused active slot and resume arithmetic. Mobile browser tests verified all three owner actions, denied all three cashier API calls, confirmed redacted correction reasons and successfully recorded a visit after resume. The demo seed additionally asserts cross-tenant denial, duplicate request consistency and competing attendance writes against real PostgreSQL.
- Local Chromium at 390 and 1440 pixels exercised synthetic registration, authenticated owner settings, cashier QR input, tier switching and a confirmed gift. Cross-branch, mismatched-token, missing-code, settings and adjustment attempts were rejected. Super Admin editor rendered. Local rate-limit responses were simulated. Hardware cameras, physical scanners, Blob uploads and live Redis were not verified.
- Offline Apple tests signed both tiers with temporary certificates and inspected pass.json. Mocked Google PATCH calls preserved IDs and barcode. No issuer or customer device was contacted.
- TypeScript, Prisma generation, the production-mode Next build and scoped Hybrid lint passed. Full ESLint reports 76 errors and 12 warnings on both the base and this branch. The baseline includes CommonJS test imports and React effects. The full migration chain on an empty database fails at the historical customer-consent migration because the original Customer table predates this repository's migrations. The isolated test initialized the base schema, applied the Hybrid SQL, and restored the pharmacy partial unique index and pg_trgm support from existing migrations.

## Local full-stack review

1. Use Node 24, npm ci and an empty disposable PostgreSQL database on 127.0.0.1 port 54892 with user oja. Set DATABASE_URL to that database. Never point the seed, test suite or schema bootstrap at an existing customer database.
2. For a fresh local demo only, run npx prisma db push then npx prisma generate. For migration rehearsal use the pre-change schema and apply the new SQL once. The pharmacy integration tests also require their migration-only indexes and pg_trgm.
3. Set HYBRID_REVIEW_SLUGS=oja-demo,oja and NEXT_PUBLIC_APP_URL=http://localhost:3000 before building. Use a strong local BETTER_AUTH_SECRET and a private HYBRID_DEMO_PASSWORD of at least 16 characters. Provide isolated Upstash REST credentials for rate limits. Leave Wallet, jobs, messaging and production credentials unset.
4. Run npx tsx scripts/hybrid-demo.ts once. The script requires an empty cafe table, local host, specified port and no Vercel environment. It prints the synthetic tenant and card tokens. Run npm run dev. Open /join/oja-demo or /card/ followed by a printed token.
5. Sign in at /login with cafe_admin@example.test, cashier@example.test or super_admin@example.test using the chosen local password. Open /dashboard or /studio/cafes/ followed by the tenant ID. In Reception paste BL: followed by the member token. Use the current web-card code for a gift. Demo credentials are local only.

## Decisions and release blockers

- Confirm the exact calendar conversion. The welcome stamp still defaults to the first paid single, with a configurable registration option. Validate the paused-package renewal interpretation, whole-day extension limit and the single pending purchase limit during final review.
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
