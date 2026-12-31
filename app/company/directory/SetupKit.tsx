'use client';
import { useState, type FormEvent } from 'react';
import { ModulePicker } from '../ModulePicker';
import { moduleKeys, parseModules, setupLocations, type ModuleKey, type Company } from '@/lib/company';

export function SetupKit({
  id,
  origin,
  company,
  assigned,
}: {
  id: string;
  origin: string;
  company: Company;
  assigned: ModuleKey[] | null;
}) {
  const [error, setError] = useState('');
  function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const adminName = String(data.get('adminName')).trim();
    const email = String(data.get('email')).trim();
    const modules = assigned ?? parseModules(data.getAll('module'));
    if (!modules) return setError('Select at least one workspace.');
    const locations = setupLocations(String(data.get('locations')));
    if (!locations || !adminName || !/^\S+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Check the administrator details and enter 1–100 unique locations, up to 80 characters each.');
      return;
    }
    setError('');
    const kit = {
      version: 1,
      id,
      origin,
      brand: company,
      modules,
      adminName,
      email,
      locations: locations.join('\n'),
    };
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(kit, null, 2)], { type: 'application/json' }));
    link.download = 'client-setup.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <details className="mt-4 border-t pt-4 text-sm">
      <summary className="cursor-pointer font-semibold">Set up a new portal</summary>
      {!origin ? (
        <p className="mt-3">Edit the profile to add the new portal’s HTTPS address first.</p>
      ) : (
        <>
          <p className="mt-3">
            Prepare a setup file for {company.name} at {origin}. The file includes this profile’s branding and
            the details below. Keep it private.
          </p>
          <form onSubmit={download} className="hr-form">
            {assigned ? (
              <p className="sm:col-span-2">
                Saved package · {assigned.map((key) => company[key]).join(', ')}
              </p>
            ) : (
              <ModulePicker company={company} available={[...moduleKeys]} enabled={[...moduleKeys]} />
            )}
            <label>
              First administrator
              <input required maxLength={100} name="adminName" autoComplete="off" />
            </label>
            <label>
              Administrator email
              <input type="email" name="email" maxLength={254} required autoComplete="off" />
            </label>
            <label className="sm:col-span-2">
              Locations, one per line
              <textarea name="locations" required rows={3} maxLength={8100} />
            </label>
            <p className="sm:col-span-2">
              Starting budgets are zero. The first administrator can manage the selected workspaces.
            </p>
            {error && (
              <p role="alert" className="sm:col-span-2 text-red-700">
                {error}
              </p>
            )}
            <button className="hr-button justify-center sm:col-span-2">Download setup file</button>
          </form>
          <h3 className="mt-5 font-semibold">Deployment steps</h3>
          <ol className="list-decimal pl-5 mt-2 space-y-3">
            <li>
              Use a separate deployment and an empty Neon database. Set these server variables for the setup
              command and deployment.
              <code className="block my-2 whitespace-pre-wrap rounded-lg bg-slate-100 p-3 break-all">
                CLIENT_PROFILE_ID={id}
                {'\n'}NEXTAUTH_URL={origin}
              </code>
              Set CLIENT_DATABASE_URL to the new database connection and leave DATABASE_URL unset.
            </li>
            <li>
              In a private terminal, set FIRST_ADMIN_PASSWORD for setup only (16 or more characters, up to 72
              bytes). From the repository root with Node 24 and dependencies installed, run
              <code className="block my-2 rounded-lg bg-slate-100 p-3">
                node scripts/setup-client.mjs /path/to/client-setup.json
              </code>
              Clear FIRST_ADMIN_PASSWORD after setup and keep the file outside the repository.
            </li>
            <li>
              Setup automatically verifies the new database. To repeat only the read-only check, run
              <code className="block my-2 rounded-lg bg-slate-100 p-3 break-all">
                node scripts/verify-client.mjs /path/to/client-setup.json
              </code>
              If verification fails, review the differences before deployment. Never rerun setup on an
              existing database.
            </li>
            <li>
              Set a unique random NEXTAUTH_SECRET of at least 32 characters on the deployment. Set any public
              app URL to {origin}. Deploy, sign in at the new address and review the locations, budgets and
              roster settings.
            </li>
          </ol>
        </>
      )}
    </details>
  );
}
