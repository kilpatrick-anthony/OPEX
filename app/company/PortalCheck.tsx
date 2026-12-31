'use client';
import { useState, type FormEvent } from 'react';
import { comparePortal, type Company, type ModuleKey, type PortalReport } from '@/lib/company';

export function ExportCheck({ report }: { report: PortalReport }) {
  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(report)], { type: 'application/json' }));
    link.download = 'portal-check.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <section className="workspace-card mt-4 p-5">
      <h2 className="font-semibold">Portal configuration</h2>
      <p className="my-2 text-sm break-words">{report.origin}</p>
      <p className="text-sm text-slate-600">
        Refresh this page before downloading. The file contains the client ID, portal address, time and
        workspace settings. It excludes staff details and passwords.
      </p>
      <button type="button" className="hr-link py-3" onClick={download}>
        Download portal check
      </button>
    </section>
  );
}

type Props = { id: string; origin: string; assigned: ModuleKey[] | null; company: Company };
export function CheckPortal(profile: Props) {
  const [result, setResult] = useState<ReturnType<typeof comparePortal> | null>(null);
  const [busy, setBusy] = useState(false);
  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get('file');
    if (!(file instanceof File) || file.size > 8192) {
      setResult({ error: 'Choose the small portal-check.json file.' });
      return;
    }
    setBusy(true);
    try {
      setResult(comparePortal(JSON.parse(await file.text()), profile));
    } catch {
      setResult({ error: 'Unable to read the report. Download a new portal check.' });
    } finally {
      setBusy(false);
    }
  }
  const names = (keys: ModuleKey[]) => keys.map((key) => profile.company[key]).join(', ');
  return (
    <details className="mt-4 border-t pt-4 text-sm">
      <summary className="cursor-pointer font-semibold">Check an existing portal</summary>
      <p className="mt-3">
        Sign in as a super administrator at {profile.origin}, open Company settings and download a portal
        check. Choose it below within 24 hours.
      </p>
      <p className="mt-2 text-slate-600">
        This compares a file on your device. It cannot confirm who created the file or whether the portal is
        online. No settings change.
      </p>
      <form className="mt-3 flex flex-wrap items-center gap-3" onSubmit={check}>
        <input
          className="min-w-0 max-w-full"
          type="file"
          name="file"
          required
          accept=".json"
          aria-label="Portal check file"
          disabled={busy}
          onChange={() => setResult(null)}
        />
        <button className="brand-bar rounded-lg px-4 py-3" disabled={busy}>
          Compare settings
        </button>
      </form>
      <div role="status" className="mt-3">
        {result &&
          ('error' in result ? (
            <p className="text-red-800">{result.error}</p>
          ) : (
            <div className="space-y-2 bg-slate-50 rounded-xl p-4">
              <strong>
                {!profile.assigned
                  ? 'Client ID and address match. Save a package to compare workspaces.'
                  : result.extra.length || result.missing.length
                    ? 'The deployment package differs from the saved package.'
                    : 'Client ID, address and package match.'}
              </strong>
              <p>Report from {new Date(result.created).toLocaleString('en-IE')}</p>
              {result.missing.length > 0 && <p>Missing from deployment · {names(result.missing)}</p>}
              {result.extra.length > 0 && <p>Outside the saved package · {names(result.extra)}</p>}
              <p>Enabled · {names(result.enabled)}</p>
              {result.paused.length > 0 && <p>Disabled in Company settings · {names(result.paused)}</p>}
            </div>
          ))}
      </div>
    </details>
  );
}
