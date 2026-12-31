'use client';
import { useState, useEffect } from 'react';
export function KioskSettings({ store }: { store: number | null }) {
  const [message, setMessage] = useState('');
  const [url, setUrl] = useState('/clock');
  useEffect(() => setUrl(window.location.origin + '/clock'), []);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), store ? 300000 : 30000);
    return () => clearTimeout(timer);
  }, [message, store]);
  async function create(action: string) {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/hr/roster/kiosk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-clock': '1' },
        body: JSON.stringify({ store, action }),
      });
      if (!res.ok) throw Error();
      const { code } = await res.json();
      setMessage(code || 'Disconnected');
    } catch {
      setMessage('Unable to update. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="hr-panel"
      onToggle={(e) => {
        if (!e.currentTarget.open) setMessage('');
      }}
    >
      <summary className="cursor-pointer font-semibold">
        {store ? 'Shared store clock' : 'My store clock PIN'}
      </summary>
      <p className="my-3 break-words text-sm">
        {store
          ? 'Open ' +
            url +
            ' on a separate signed-out tablet. Enter the code within 5 minutes. Pairing replaces the previous device for this store and lasts 12 hours.'
          : 'Generate a private 8-digit PIN for the shared clock. A new PIN replaces the previous one. It is shown for 30 seconds.'}
      </p>
      <button disabled={busy} className="hr-button" onClick={() => create(store ? 'pair' : 'pin')}>
        {store ? 'Create pairing code' : 'Generate new PIN'}
      </button>
      {store && (
        <button disabled={busy} className="hr-link py-3 px-2" onClick={() => create('disconnect')}>
          Disconnect tablet
        </button>
      )}
      <p role="status" className="mt-2 font-mono font-semibold break-all">
        {message}
      </p>
    </details>
  );
}
