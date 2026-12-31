# Independent portal migration checklist

## Before creating a repository

- Confirm which code, assets, templates and training materials can be reused commercially. Review the intended source revision and exclude private data, client logos, setup files, credentials, historical exports and seed accounts. Use a reviewed source snapshot without unrelated OPEX history.
- Create a private repository and separate Vercel project only once the intended owner and revision are confirmed. Keep the existing deployment and database independent.
- For the owner dashboard set PORTAL_BRAND=independent and use a new DATABASE_URL. Leave CLIENT_DATABASE_URL and CLIENT_PROFILE_ID unset. The independent setting skips legacy branding, location alias consolidation and the fallback standards inbox. It does not erase stored settings or migrate any records.
- Set separate authentication secrets and HTTPS URLs. Keep mail credentials, scheduled delivery and billing disconnected. Review scripts/db-seed.mjs and vercel.json before enabling anything. Never copy production environment files.
- For each customer use a dedicated database and deployment. Follow PROVISIONING.md with the new numeric PREVIEW_REPO_ID, PREVIEW_BRANCH and reviewed PREVIEW_SHA. The repository and branch must be supplied by the operator. They cannot come from a client setup file.

## Before onboarding customers

- Select industry checklists and shift lessons explicitly. The initial packs still assume food service. Check the public website, applicant privacy notice and training link in Company settings. A blank training link opens the internal academy. A blank applicant link omits the notice link.
- Verify login, password reset, HR permissions, reports, PDF exports and custom branding in two independent test deployments. Use synthetic data. Confirm profile and database mismatches fail before granting access.
- Verify mail templates and PDF attachments with synthetic data in lib/email.ts, lib/oakerEmail.ts, lib/actionMail.ts, lib/businessIdeaMail.ts, lib/notificationEmail.ts and app/api/reports. Check recipients, explicit SMTP_FROM and EMAIL_FROM overrides, public URLs and logo assets before enabling delivery. Configure matching HTTPS origins for NEXTAUTH_URL and NEXT_PUBLIC_APP_URL. Inspection reports use uploaded PNG logos or the bundled original logo when selected. Remote logo URLs fall back to company text in PDFs.
- Keep stored survey wording and existing signed documents intact. Legacy translation keys and cookie names are compatibility identifiers. Check existing drafts before publishing.
- Run the automated tests and production build in the new checkout. Verify recovery from backup separately. No production cutover is part of this checklist.
