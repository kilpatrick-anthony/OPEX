# Independent portal migration checklist

## Before creating a repository

- Confirm which code, assets, templates and training materials can be reused commercially. Review the intended source revision and exclude private data, client logos, setup files, credentials, historical exports and seed accounts. Use a reviewed source snapshot without unrelated OPEX history.
- Create a private repository and separate Vercel project only once the intended owner and revision are confirmed. Keep the existing deployment and database independent.
- For the owner dashboard set PORTAL_BRAND=independent and use a new DATABASE_URL. Leave CLIENT_DATABASE_URL and CLIENT_PROFILE_ID unset. The independent setting skips legacy branding, location alias consolidation and the fallback standards inbox. It does not erase stored settings or migrate any records.
- Set separate authentication secrets and HTTPS URLs. Keep mail credentials, scheduled delivery and billing disconnected. Review scripts/db-seed.mjs and vercel.json before enabling anything. Never copy production environment files.
- For each customer use a dedicated database and deployment. Follow PROVISIONING.md with the new numeric PREVIEW_REPO_ID, PREVIEW_BRANCH and reviewed PREVIEW_SHA. The repository and branch must be supplied by the operator. They cannot come from a client setup file.

## Before onboarding customers

- Select industry checklists and shift lessons explicitly. The independent snapshot uses general workplace lessons. The original host retains its food-service pack. Check the public website, applicant privacy notice and training link in Company settings. A blank training link opens the internal academy. A blank applicant link omits the notice link.
- Verify login, password reset, HR permissions, reports, PDF exports and custom branding in two independent test deployments. Use synthetic data. Confirm profile and database mismatches fail before granting access.
- Verify mail templates and PDF attachments with synthetic data in lib/email.ts, lib/oakerEmail.ts, lib/actionMail.ts, lib/businessIdeaMail.ts, lib/notificationEmail.ts and app/api/reports. Check recipients, explicit SMTP_FROM and EMAIL_FROM overrides, public URLs and logo assets before enabling delivery. Configure matching HTTPS origins for NEXTAUTH_URL and NEXT_PUBLIC_APP_URL. Inspection reports use uploaded PNG logos or the bundled original logo when selected. Remote logo URLs fall back to company text in PDFs.
- Keep stored survey wording and existing signed documents intact. Legacy translation keys and cookie names are compatibility identifiers. Check existing drafts before publishing.
- Run the automated tests and production build in the new checkout. Verify recovery from backup separately. No production cutover is part of this checklist.

## Prepare a reviewed source snapshot

From a full source checkout, run `node scripts/independent-snapshot.mjs <full-commit-sha>` with no destination. This reads tracked Git objects and prints a path inventory only. It ignores uncommitted changes. Review the exact revision and every proposed file before copying. The path and text checks are limited, and candidate status does not establish commercial reuse rights or absence of private data.

- Excluded files include the public logo and other unapproved assets, environment files, deployment schedules, seeds, reset and import scripts, symlinks, and the migration tool itself. Review any missing dependencies separately. Rebuild deployment configuration independently.
- Files in review need manual edits or updated rules. Review training and onboarding lessons, checklists, message templates, public copy, authentication defaults and third-party licences even if the scanner reports no match.
- For approved files only, run `node scripts/independent-snapshot.mjs <full-commit-sha> ../new-review-directory <path> [more-paths...]` with the same revision. Pass individual approved paths. Use a fresh directory outside the checkout. The command creates local files only. Discard a partial output if a write fails.
- Inspect the output independently before committing anything. The rules remove the legacy logo, links, fallback inbox, Warehouse creation and field-location consolidation, and replace the bundled inspection bank with an empty list. Configure and verify a separately approved bank before enabling inspections. Existing databases and stored questions are outside this process.
- Confirm the package and lockfile agree, inspect the source for private references and credentials, check imports and assets, and run tests and a build in isolation. No step grants permission to publish, connect a database or enable delivery.

## Training, templates and reuse review

- The snapshot builds six new lessons from scripts/independent-lessons.mjs. The tasks, guidance, questions and three choices have English, Irish, Portuguese, French, Spanish and German text. Verify the wording with each employer before assigning it. The team and lead paths share four shifts and finish with different tasks. The lesson generator stays in the source project.
- The independent dashboard checks signed contract, handbook acknowledgement and identity records plus applicable recorded items. These three baseline checks are fixed even when an employer edits the starter checklist. Keep the three entries in the starter policy until the reporting model is configurable. The snapshot removes automatic food qualifications, fitness declarations and the Level 1 training exception. Accepted applicants use the same role and probation settings as manual hires.
- Document management code stores template references in the database. Start with empty document tables and separate Google credentials and draft folder. Do not copy document identifiers, issued documents, signature records, service credentials or template contents. The preparation tool flags common fixed Google document and folder links. Review attachments, template text and sharing settings separately.
- At source revision 4e09df571a15b0bbdde946b3815392164f8b7cb0 the package manifest names MIT. The root LICENSE, LICENSE.md and NOTICE paths did not resolve and README.md contained no licensing statement. Confirm the right to reuse the selected source and any required notices with the owner before creating the independent repository. Check dependencies and any materials supplied separately. No commercial clearance is recorded by the automated checks.
