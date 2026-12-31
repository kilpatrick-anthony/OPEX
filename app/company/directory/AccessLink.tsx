'use client';
import { useState } from 'react';

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export function AccessLink({
  id,
  revision,
  linked,
  save,
}: {
  id: string;
  revision: number;
  linked: boolean;
  save: (data: FormData) => Promise<void>;
}) {
  const [key, setKey] = useState<{ token: string; digest: string; control: string } | null>(null);
  const [error, setError] = useState(false);
  async function generate() {
    try {
      const token = hex(crypto.getRandomValues(new Uint8Array(32)));
      const digest = hex(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
      );
      setKey({ token, digest, control: window.location.origin });
      setError(false);
    } catch {
      setError(true);
    }
  }
  return (
    <details
      className="mt-4 border-t pt-4 text-sm"
      onToggle={(event) => {
        if (!event.currentTarget.open) setKey(null);
      }}
    >
      <summary className="cursor-pointer font-semibold">
        Portal access · {linked ? 'Key registered' : 'Manual'}
      </summary>
      <p className="mt-3">
        Optional for dedicated portals. Only Active accounts and trials through their end date can use a
        connected portal. Pausing, cancelling or archiving blocks new requests. Restoring access keeps
        existing records.
      </p>
      <p className="mt-2">
        Use a stable HTTPS dashboard address reachable from the client server. If this dashboard is
        unreachable or the key is incorrect, the connected portal will be unavailable.
      </p>
      {!key ? (
        <button type="button" className="hr-link py-3" onClick={generate}>
          {linked ? 'Prepare replacement key' : 'Prepare connection'}
        </button>
      ) : (
        <form action={save} className="mt-3 space-y-3">
          <p>
            Copy these private server settings into the dedicated deployment before registering. The key
            disappears on save or close. Keep it out of setup files and source control.
          </p>
          <pre className="rounded-lg p-3 whitespace-pre-wrap break-all bg-slate-100">
            {'CLIENT_CONTROL_URL=' + key.control + '\nCLIENT_ACCESS_TOKEN=' + key.token}
          </pre>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="revision" value={revision} />
          <input type="hidden" name="digest" value={key.digest} />
          <label className="flex items-start gap-2">
            <input required type="checkbox" name="confirm" value="yes" />I saved the key. Registering it
            immediately replaces any previous key.
          </label>
          <button className="brand-bar rounded-lg px-4 py-3" name="action" value="link">
            Register key
          </button>
          <button type="button" className="ml-4 underline" onClick={() => setKey(null)}>
            Discard
          </button>
        </form>
      )}
      {error && <p role="alert">Open the dashboard over HTTPS to create a key.</p>}
    </details>
  );
}
