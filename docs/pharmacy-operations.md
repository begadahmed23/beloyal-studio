# Pharmacy release and verification

Studio can create a reusable Pharmacy business with named branches, one to five cashiers per branch, stamp-based loyalty, and a burgundy, cream, and gold theme. Configure each new business in Studio. Existing branch QR and cashier provisioning handle the branches created during setup.

## Privacy release

Keep pharmacy medication processing disabled until the pharmacy and BeLoyal have documented controller and processor responsibilities, obtained the applicable Egyptian Personal Data Protection Center authorization, and approved consent, retention, encryption key management, and cross-border data flows. Review data crossing into hosting, backups, APNs, and Google Wallet. The PDPC requires a genuine choice, separate consent where appropriate, written evidence for sensitive data, and an accessible withdrawal mechanism. Confirm specifically whether loyalty enrollment can require opt-ins for marketing, medication tracking, and Wallet notices. If that model cannot be approved, change enrollment before enabling the feature. Guardian consent for children under 15 needs its own verification flow.

- [Egypt Personal Data Protection Center consent guidelines](https://pdpc.gov.eg/assets/pdf-data/Guidelines/DSConsent.pdf)
- [Egypt Ministry of Communications and Information Technology overview of Law 151/2020](https://mcit.gov.eg/Upcont/Documents/Reports%20and%20Documents_1332025000_Egyptian_FinTech_Landscape_2024_13032025.pdf)
- [Google Wallet Generic Private pass approval](https://developers.google.com/wallet/generic-private-pass)
- [Apple Wallet guidance on change notifications](https://developer.apple.com/design/human-interface-guidelines/wallet)

Use a disposable database and synthetic medication data during review. The release switches are `PHARMACY_PRIVACY_RELEASE` (the approved review reference), `PHARMACY_APPROVED_SLUGS` (comma-separated business slugs, or `*` to enable every Pharmacy business), and `PHARMACY_ENCRYPTION_KEY` (a securely managed, random 32-byte key encoded as 64 hex characters). Retain the key for authorized reads and recoveries. Deploy a migration to re-encrypt records before rotating it. Preserve separate keys and data for test and production.

When the pharmacy workflow is enabled, public join requires all four boxes and records dated, versioned consent. From Members, a pharmacy administrator can create a loyalty member without recording any medication consent. The separate checkboxes let the administrator attest to the member’s written permission for medication processing and, if given, Wallet updates. The consent date, policy version and verification time go on the customer record. The audit entry identifies the administrator and which permissions were recorded. The original written agreement stays with the pharmacy.
 The first medication entry requires staff to verify identity and confirm consent in person. A pharmacy administrator can record a member's withdrawal from the profile and stop future processing. Withdrawal deletes medication histories, removes the verified pass registration from the application, and cancels outstanding jobs. Already delivered device messages remain subject to the user's device and provider. Existing members without recorded pharmacy consent can still earn ordinary stamps. They need a separately verified enrollment flow before staff can add their medication history.

## Data and access

Neon PostgreSQL stores consent on `Customer`, recurring names in `PharmacyMedication`, and missing events in `PharmacyMissingMedication`, including the timestamps and resolution state. Medication names use AES-256-GCM with tenant, customer, and medication identifiers bound to the ciphertext. The encryption key is stored separately in Vercel's production environment. `PharmacyAudit` records the actor, action, member reference, and timestamp without medication names. Wallet delivery jobs store record references and delivery state.

Pharmacy administrators can record and withdraw consent, edit recurring lists, view missing items, and issue verified customer links. Assigned cashiers can view their pharmacy's checklist, record visits and mark items supplied. Cashier access covers customers in the same pharmacy across its branches. The Studio role and other businesses have no access through the pharmacy routes. Public card URLs, standard loyalty downloads, and CSV exports omit medication and consent records. Privileged infrastructure operators with both database and key access can decrypt names. Expiring links are single use, signed Wallet downloads are authenticated at the pass endpoint, and Apple may retain details from a pass or notification already downloaded to a device.

## Wallet verification

`PHARMACY_NAMED_APPLE_NOTICES=true` enables named updates on the separately issued Apple loyalty pass when the Apple signing and Wallet update service are configured. After checking identity in person, an administrator can create a link in the member's Monthly medications dialog. The customer opens the link on their iPhone and adds the verified pass to Apple Wallet. A normal loyalty pass issued from the web card does not carry medication fields. It expires after 10 minutes and works once. A replacement link revokes the previous server-side pass credential. The verified pass shows the current monthly medication list and a separate missing-items field in Pass Details. Only the missing-items field can trigger a named alert. Edits and resolution refresh the pass. The standard public card and standard Wallet download serve no medication names. Confirm install, registration, notification previews, Arabic rendering, withdrawal, and resolution on a physical device before production.

`PHARMACY_GOOGLE_GENERIC_NOTICES=true` enables generic visit notices on a saved Google loyalty pass. Sending medication names via Google requires explicit provider approval and a supported private-pass delivery mechanism. Google controls the notification display and applies per-pass quotas. Google receives no medication names. Apple receives an empty APNs update signal, then Wallet fetches the signed, authenticated pass containing medication names. The pass also carries the customer name, member number, and loyalty QR. The customer may see missing names in the notification and on the lock screen according to device settings.

The pharmacy owner installs the separate Apple administrator pass from Missing Medications. Its notification text contains neither member details nor medication names. The pass links to the authenticated dashboard. Only unresolved visits are eligible for the 24-hour reminder. The database keeps the delivery state, cancels resolved reminders, and retries failures with backoff. Check jobs with 20 attempts, no completion, and no cancellation when investigating delivery failures.

## Database and scheduler

Apply the new Prisma migration to a database with the existing migration history. Test against a disposable copy of the current schema if historical migrations require an external baseline.

The GitHub Actions scheduler checks `/api/pharmacy/jobs` every five minutes using short-lived GitHub OIDC tokens scoped to this repository, workflow, and production branch. The Vercel cron uses `CRON_SECRET` for a daily fallback. A 24-hour reminder is eligible on the first run at or after its deadline. GitHub scheduling delays can postpone the check. The review branch is excluded from Git-triggered Vercel deployments.

Run the standard suite with `node --test tests/*.test.cjs`. Set `PHARMACY_TEST_DATABASE_URL` to a fresh, migrated disposable database to include the database-backed pharmacy test. Run `npx tsc --noEmit` and `npm run build` with synthetic environment settings for local verification.
