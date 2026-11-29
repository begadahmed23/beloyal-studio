# Pharmacy release and verification

Studio can create a reusable Pharmacy business with named branches, one to five cashiers per branch, stamp-based loyalty, and a burgundy, cream, and gold theme. Configure each new business in Studio. Existing branch QR and cashier provisioning handle the branches created during setup.

## Privacy release

Keep pharmacy medication processing disabled until the pharmacy and BeLoyal have documented controller and processor responsibilities, obtained the applicable Egyptian Personal Data Protection Center authorization, and approved consent, retention, encryption key management, and cross-border data flows. Review data crossing into hosting, backups, APNs, and Google Wallet. The PDPC requires a genuine choice, separate consent where appropriate, written evidence for sensitive data, and an accessible withdrawal mechanism. Confirm specifically whether loyalty enrollment can require opt-ins for marketing, medication tracking, and Wallet notices. If that model cannot be approved, change enrollment before enabling the feature. Guardian consent for children under 15 needs its own verification flow.

- [Egypt Personal Data Protection Center consent guidelines](https://pdpc.gov.eg/assets/pdf-data/Guidelines/DSConsent.pdf)
- [Egypt Ministry of Communications and Information Technology overview of Law 151/2020](https://mcit.gov.eg/Upcont/Documents/Reports%20and%20Documents_1332025000_Egyptian_FinTech_Landscape_2024_13032025.pdf)
- [Google Wallet Generic Private pass approval](https://developers.google.com/wallet/generic-private-pass)
- [Apple Wallet guidance on change notifications](https://developer.apple.com/design/human-interface-guidelines/wallet)

Use a disposable database and synthetic medication data during review. The release switches are `PHARMACY_PRIVACY_RELEASE` (the approved review reference), `PHARMACY_APPROVED_SLUGS` (comma-separated business slugs), and `PHARMACY_ENCRYPTION_KEY` (a securely managed, random 32-byte key encoded as 64 hex characters). Retain the key for authorized reads and recoveries. Deploy a migration to re-encrypt records before rotating it. Preserve separate keys and data for test and production.

When the pharmacy workflow is enabled, join requires all four boxes and records dated, versioned consent. The first medication entry requires staff to verify identity and confirm consent in person. A pharmacy administrator can record a member's withdrawal from the profile and stop future processing. Withdrawal deletes medication histories, removes the verified pass registration from the application, and cancels outstanding jobs. Already delivered device messages remain subject to the user's device and provider. Existing members without recorded pharmacy consent can still earn ordinary stamps. They need a separately verified enrollment flow before staff can add their medication history.

## Wallet verification

`PHARMACY_NAMED_APPLE_NOTICES=true` enables named updates on the separately issued Apple loyalty pass when the Apple signing and Wallet update service are configured. After checking identity in person, an administrator can create a link in the member's Monthly medications dialog. The customer uses the link on their iPhone. It expires after 10 minutes and works once. A replacement link revokes the previous server-side pass credential. The verified pass shows the current monthly medication list and a separate missing-items field in Pass Details. Only the missing-items field can trigger a named alert. Edits and resolution refresh the pass. The standard public card and standard Wallet download serve no medication names. Confirm install, registration, notification previews, Arabic rendering, withdrawal, and resolution on a physical device before production.

`PHARMACY_GOOGLE_GENERIC_NOTICES=true` enables generic visit notices on a saved Google loyalty pass. Sending medication names via Google requires explicit provider approval and a supported private-pass delivery mechanism. Google controls the notification display and applies per-pass quotas.

The pharmacy owner installs the separate Apple administrator pass from Missing Medications. Its notification text contains neither member details nor medication names. The pass links to the authenticated dashboard. Only unresolved visits are eligible for the 24-hour reminder. The database keeps the delivery state, cancels resolved reminders, and retries failures with backoff. Check jobs with 20 attempts, no completion, and no cancellation when investigating delivery failures.

## Database and scheduler

Apply the new Prisma migration to a database with the existing migration history. Test against a disposable copy of the current schema if historical migrations require an external baseline.

The GitHub Actions scheduler checks `/api/pharmacy/jobs` every five minutes using short-lived GitHub OIDC tokens scoped to this repository, workflow, and production branch. The Vercel cron uses `CRON_SECRET` for a daily fallback. A 24-hour reminder is eligible on the first run at or after its deadline. GitHub scheduling delays can postpone the check. The review branch is excluded from Git-triggered Vercel deployments.

Run the standard suite with `node --test tests/*.test.cjs`. Set `PHARMACY_TEST_DATABASE_URL` to a fresh, migrated disposable database to include the database-backed pharmacy test. Run `npx tsc --noEmit` and `npm run build` with synthetic environment settings for local verification.
