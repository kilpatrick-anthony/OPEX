# OPEX Tracker and Approval System

A lightweight OPEX tracker for a multi-location retail business in Ireland.

## Features

- Next.js App Router frontend
- NextAuth authentication (Google Workspace + credentials)
- Neon Postgres persistence
- Request and approval workflow
- Director-level dashboard and reporting views

## Environment setup

Create `.env.local` from `.env.example` and configure:

- `DATABASE_URL` (Neon Postgres connection string)
- `NEXTAUTH_URL` (local or production app URL)
- `NEXTAUTH_SECRET` (strong random secret)
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_ALLOWED_DOMAIN` (for example `oakberry.ie`)

## Local run

1. Install dependencies:

```bash
npm install
```

2. Initialize database schema:

```bash
npm run db:init
```

3. Optional clean reset before a fresh load:

```bash
npm run db:reset
```

4. Seed stores and users:

```bash
npm run db:seed
```

5. Run development server:

```bash
npm run dev
```

## Live deployment (Vercel)

1. Import this repository into Vercel.
2. Add all required environment variables in the Vercel project.
3. Set `NEXTAUTH_URL` to your production domain.
4. In Google Cloud OAuth settings, add redirect URI:

```text
https://YOUR_DOMAIN/api/auth/callback/google
```

5. Deploy and test sign-in, request submission, and approval actions.

## Data operations

- `npm run db:init`: creates required tables.
- `npm run db:reset`: truncates users, stores, requests, approvals.
- `npm run db:seed`: inserts baseline stores and user accounts.

Seeded credential users are created with default password `ChangeMe123!`.
Rotate these passwords immediately after first login.

## Seeded login accounts

After `npm run db:seed`, use `/login` and sign in with:

- Directors:
	- `anthony.kilpatrick@oakberry.ie`
	- `alvin.galligan@oakberry.ie`
	- `nick.twomey@oakberry.ie`
	- `cian.odonoghue@oakberry.ie`
- Field team: first-name.last-name pattern, for example `emma.barrett@oakberry.ie`
- Store managers: `manager.<store-slug>@oakberry.ie`
	- Example: `manager.anne-street@oakberry.ie`
	- Example: `manager.swords-pavilions@oakberry.ie`

## Notes

- Google users are restricted by `GOOGLE_ALLOWED_DOMAIN`.
- If a Google user does not exist yet, the app auto-creates them as an employee.
- New requests are created with `pending` status.

## HR pilot

The HR tile opens `/hr`. Existing portal permissions control entry. Give the
`HR` permission to named pilot accounts through Admin. A named Super Admin can
open HR by default. HR requires the same production authentication secret as
NextAuth, with at least 32 characters.

In HR, a Super Admin creates employee profiles, optionally adds the core
onboarding checklist, and links each profile to its individual login. Leave
the login unlinked for employees who do not need access yet. Shared store
accounts must not be linked. Give Store Lead access to each approved location
from the lead's profile. Store Lead access is explicit and supports multiple
locations. Directors with HR access can view company-wide records, so agree
which locations and employing entities belong in the pilot before adding data.

HR tables are created on first use in the configured Postgres database. First
verify roles, archived profiles, and file downloads against an isolated staging
database using synthetic people. Store Leads can see team records by location.
Directors and Super Admins manage the work-permission records and PDF files.
A PDF can be downloaded by its employee when the record and PDF were both
shared with them. Uploaded PDFs are limited to 2 MB, delivered as downloads,
and stored in the database with the employee record.

The Vercel scheduler checks the digest endpoint daily. It sends a weekly
checklist on Mondays and sends work-permission or probation reminders at 14 and
7 days before the deadline, on the due date and the next day. Set
`HR_REMINDER_EMAILS=true` when the pilot's recipients have been verified.
The endpoint uses the existing `CRON_SECRET`, SMTP settings and `NEXTAUTH_URL`.

## People & Access and staff submissions

- Use **Admin → People & Access** to add and link profiles, create HR-only personal
  logins, and assign Store Leads. Newly created employees use **Forgot password**
  to set their own password. Use **Review HR grants** to audit current entitlements
  and remove legacy grants on shared store logins. Shared store logins are blocked
  from HR even if a legacy grant still exists.
- **Anonymous Staff Feedback** and **Berry Good Ideas** are linked from the
  signed-in platform chooser. They work independently of HR permission.
  Feedback records contain the message, a random reference, the Dublin calendar
  date and review state. They contain no submitter user, store, IP or email fields.
  Keep feedback bodies out of logging, analytics and session replay. Confirm
  hosting log controls and the notice shown on the form before launch.
- Set `STAFF_FEEDBACK_EMAILS=true` to enable the daily director email.
  It links to the restricted feedback inbox and omits the message and submitter
  information. The worker uses the existing cron secret, SMTP and portal URL.
  Pending deliveries are retried. Test with named pilot recipients before
  enabling live delivery.
- Berry Good Ideas uses the signed-in staff form at `/staff/ideas`. The former
  public form URL, `/berrygoodideas`, forwards there when public intake is off.
- Idea notifications are queued for new submissions in Vercel production. Each email links
  to the signed-in Ideas Inbox. Super Admins can choose recipients or pause email from
  **People & Access → Berry Good Ideas notifications**. The initial setting uses all
  active Directors. Delivery is attempted on submission and retried by the daily cron.
  It uses the project SMTP configuration and does not backfill older ideas.

## People development and culture surveys

- Staff open **My Week** from the platform chooser. It groups assigned shift tasks,
  visible HR items, store notices and open culture surveys.
- HR leads assign the five-shift journey from **Skills matrix**. Transferable skills
  follow the employee. Store induction, opening and closing, and lead handover
  are signed off per location. Secondary-store visibility in the matrix does not
  add access to the employee's private HR records.
- Directors and Super Admins can publish and archive targeted notices, see named
  acknowledgements, and maintain versioned, searchable handbook articles. A lead
  with access to an OAKER finding can create coaching from its action dialog.
- Directors and Super Admins create and publish culture surveys. Dates use the
  Ireland calendar and the last day is inclusive. Questions are locked when
  published. The staff page accepts one submission per active personal account.
- The culture response table has no account, store, or response-time column.
  A separate participation table prevents repeat votes. The web and database
  infrastructure can still log connection or processing details. Review logging
  and the staff notice before collecting live responses.
- After close, reports require five responses and suppress ratings or written
  prompts with fewer than five relevant answers. The report shows theme scores,
  rating distributions, priority votes, written responses, findings and actions.
  **Print or save PDF** includes the aggregate results, curated findings and action
  plan and excludes raw comments and editing controls.

### HR document templates and electronic signatures

Directors and Super Admins can save reusable Google Docs master links under
Documents & Signatures, create a draft for an employee with a named HR account,
edit a separate working copy in Google Docs, and upload the exported PDF. The
optional Google integration can copy a master and export the edited draft PDF
from the portal. The Google editor opens in its own tab.

For automatic copying and export, configure these server-only environment variables:

- `HR_GOOGLE_SERVICE_ACCOUNT`: Google service account JSON (enable Drive API).
- `HR_GOOGLE_DRAFT_FOLDER_ID`: ID of a restricted shared-drive folder that the
  service account can create files in. Grant only authorised HR editors access.
  Share the master documents with the service account. Do not use a public folder.

Without these variables, the manual Google Docs copy and PDF upload workflow is
available. Review the exact PDF snapshot before issuing. An authorised employer
can optionally sign at issue; the employee downloads the original, consents,
re-enters their individual portal password and signs by typing their full name.
The final PDF appends an audit page documenting the original SHA-256 digest,
authenticated signers, consent and UTC timestamps. The original, signed PDF
and final digest are retained in the signing record, and a signed copy is filed
in the existing employee files. This is a simple electronic signature workflow,
not a certificate-backed qualified electronic signature. The portal does not
email documents or automatically mark onboarding requirements complete.
