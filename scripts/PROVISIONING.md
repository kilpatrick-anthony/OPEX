# Dedicated client preview

Use a reviewed checkout of the intended preview branch and Node 24 with dependencies installed. Use synthetic data for previews. Keep the downloaded file outside the repository in a private folder. It contains administrator contact details and location names.

1. Open Company settings → Client dashboard → Create company. Review and save the profile. Download the private setup file.
2. Run `node scripts/provision-preview.mjs /private/client-setup.json` to validate it offline. No credentials are needed.
3. Before applying, select a separate test organisation and team with permission to create billable projects. Confirm the Vercel GitHub integration can read the selected private repository. Use a reviewed, trusted commit on the preview branch. That code will run with access to the new client database.
4. In a private shell supply NEON_API_KEY, NEON_ORG_ID, NEON_REGION_ID, VERCEL_TOKEN, VERCEL_TEAM_ID, PREVIEW_REPO_ID (numeric GitHub repository ID), PREVIEW_BRANCH (branch name), PREVIEW_SHA (40-character Git commit) and FIRST_ADMIN_PASSWORD (at least 16 characters, up to 72 bytes). Use a unique password from a password manager. Leave DATABASE_URL and CLIENT_DATABASE_URL unset. Never save provider tokens in the portal or setup file.
5. Run `node scripts/provision-preview.mjs /private/client-setup.json --apply` once. This can incur charges. It creates a Neon project, runs setup and verification, creates a new Vercel project with preview variables and requests a preview build. Clear credentials from the shell afterwards.
6. Review the project and source SHA in Vercel. The requested portal address is the authentication origin. Configure a verified test domain for the preview and confirm HTTPS before sign-in. Test role access, locations and modules. For optional status enforcement follow Portal access on the client dashboard. No DNS, production release, billing or email changes are performed by the script.

## Interrupted runs

Read ducks-CLIENT_ID.progress beside the setup file. The journal prevents repeat starts in that directory only. Keep the original file and journal together. Do not retry from another directory. Check both providers for the project name in the first entry, especially after a timeout.

- No resources created and no requests pending — correct the configuration and retain a backup of the journal before starting again.
- Neon exists — obtain its connection privately and set CLIENT_DATABASE_URL, CLIENT_PROFILE_ID and NEXTAUTH_URL. Run `node scripts/verify-client.mjs /private/client-setup.json`. Only run setup-client.mjs against a confirmed empty client database.
- Database verified — reuse the database. If the Vercel project is missing, create a separate Next.js project with preview variables CLIENT_DATABASE_URL, CLIENT_PROFILE_ID, NEXTAUTH_URL, NEXT_PUBLIC_APP_URL and a unique NEXTAUTH_SECRET of at least 32 characters.
- Vercel project exists — inspect its preview variables and build logs. Retry the preview deployment in that same project. Never rerun the full command to fix a build.

No automatic deletion is performed. Review unused resources for ongoing charges.
