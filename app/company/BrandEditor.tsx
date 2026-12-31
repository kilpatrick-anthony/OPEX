'use client';
import { useState, type CSSProperties } from 'react';
import { defaults, parseCompany, type Company } from '@/lib/company';
import { CompanyProvider, Wordmark, Icon } from '@/components/Workspace';

const labels: Record<keyof Company, string> = {
  name: 'Company name',
  colour: 'Brand colour',
  logo: 'Public logo URL (HTTPS)',
  opex: 'Expenses',
  hr: 'People',
  oaker: 'Standards',
  ideas: 'Staff ideas name',
  website: 'Public website (optional HTTPS link)',
  trainingUrl: 'Training resource (HTTPS, blank opens the Training Academy)',
  applicantPrivacyUrl: 'Applicant privacy notice (HTTPS)',
};
export function BrandEditor({
  initial,
  resetBrand = defaults,
  revision,
  submit,
  profile,
}: {
  initial: Company;
  resetBrand?: Company;
  revision: number;
  submit: (data: FormData) => Promise<void>;
  profile?: { id: string; origin: string };
}) {
  const [values, setValues] = useState(initial);
  const [notice, setNotice] = useState('');
  const clean = parseCompany(values);
  async function importBrand(file: File) {
    try {
      if (file.size > 180000) throw Error();
      const input = JSON.parse(await file.text());
      const parsed = input?.version === 1 && parseCompany(input.brand);
      if (!parsed) throw Error();
      setValues(parsed);
      setNotice('Brand loaded for review. Save to apply.');
    } catch {
      setNotice('Choose a valid portal branding JSON file under 180 KB.');
    }
  }
  return (
    <form action={submit} className="workspace-card mt-4 grid gap-4 p-5">
      <input type="hidden" name="revision" value={revision} />
      {profile && <input type="hidden" name="id" value={profile.id} />}
      <div
        className="rounded-xl border overflow-hidden"
        style={
          {
            '--company': clean?.colour ?? values.colour,
            '--brand-fill':
              'linear-gradient(115deg, color-mix(in srgb, var(--company), black 62%), color-mix(in srgb, var(--company), black 55%))',
          } as CSSProperties
        }
      >
        <CompanyProvider value={{ ...values, logo: clean?.logo ?? '' }}>
          <div className="brand-bar p-4 flex justify-between gap-2 items-center">
            <div className="min-w-0">
              <Wordmark />
            </div>
            <span className="text-xs">Preview</span>
          </div>
          <div className="grid gap-3 p-4 sm:grid-cols-3">
            {(['opex', 'hr', 'oaker'] as const).map((key) => (
              <div key={key} className="flex items-center gap-2 min-w-0 text-sm font-medium sm:flex-col">
                <Icon name={key} />
                <span className="break-words max-w-full">{values[key]}</span>
              </div>
            ))}
          </div>
        </CompanyProvider>
      </div>
      <details>
        <summary className="cursor-pointer font-semibold">Import or export branding</summary>
        <p className="my-2 text-sm">
          Transfer the name, logo, colour and workspace labels, staff ideas name and public website between
          portals.
        </p>
        <input
          aria-label="Import branding"
          type="file"
          accept=".json,application/json"
          className="block my-3 w-full text-sm"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void importBrand(file);
          }}
        />
        {clean && (
          <a
            className="hr-link"
            download={clean.name.replace(/[^a-z0-9-]+/gi, '-') + '-brand.json'}
            href={
              'data:application/json;charset=utf-8,' +
              encodeURIComponent(JSON.stringify({ version: 1, brand: clean }, null, 2))
            }
          >
            Download branding JSON
          </a>
        )}
      </details>
      {!values.applicantPrivacyUrl && (
        <p className="text-sm text-amber-900">
          No applicant privacy link is configured. Add your own notice before advertising vacancies.
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {(Object.keys(labels) as (keyof Company)[]).map((key) => (
        <div key={key}>
          {key === 'opex' && <h2 className="mb-3 text-lg font-semibold">Workspace names</h2>}
          <label className="grid gap-1 font-medium">
            {labels[key]}
            <input
              name={key}
              type={
                key === 'colour'
                  ? 'color'
                  : key === 'logo' && values.logo.startsWith('data:')
                    ? 'hidden'
                    : 'text'
              }
              required={!['logo', 'website', 'trainingUrl', 'applicantPrivacyUrl'].includes(key)}
              className="h-11 w-full min-w-0 rounded-lg border px-3 font-normal"
              maxLength={
                key === 'logo'
                  ? 160000
                  : ['website', 'trainingUrl', 'applicantPrivacyUrl'].includes(key)
                    ? 1024
                    : 40
              }
              value={values[key]}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
            />
          </label>
          {key === 'logo' && (
            <p className="mt-1 text-sm text-slate-600">
              {values.logo.startsWith('data:') && (
                <button
                  type="button"
                  className="underline mr-2"
                  onClick={() => setValues({ ...values, logo: '' })}
                >
                  Remove uploaded logo
                </button>
              )}{' '}
              Use a light logo for dark headers. Clear to display the company name.
            </p>
          )}
        </div>
      ))}
      {profile && (
        <label className="grid gap-1 font-medium">
          Portal address (optional)
          <input
            name="origin"
            type="url"
            defaultValue={profile.origin}
            placeholder="https://portal.example.com"
            className="h-11 w-full min-w-0 rounded-lg border px-3 font-normal"
          />
        </label>
      )}
      <button
        disabled={revision < 0 || !clean}
        name="action"
        value="save"
        className="brand-bar rounded-xl p-3 font-semibold disabled:opacity-50"
      >
        {profile ? 'Save private profile' : 'Save settings for ' + initial.name}
      </button>
      {!profile && (
        <button
          type="button"
          disabled={revision < 0}
          onClick={() => {
            setValues(resetBrand);
            setNotice('Defaults loaded for review. Save to apply.');
          }}
          className="py-2"
        >
          Load default branding
        </button>
      )}
    </form>
  );
}
