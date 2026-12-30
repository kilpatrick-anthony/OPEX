'use client';
import { useState, useRef, useEffect } from 'react';
export function Terminal({ paired, restricted }: { paired: boolean; restricted: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [typing, setTyping] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const timer = setTimeout(
      () => {
        if (input.current) input.current.value = '';
        setMessage('');
      },
      paired ? 15000 : 60000,
    );
    return () => clearTimeout(timer);
  }, [message, busy, typing, paired]);
  async function submit(action: string) {
    const field = input.current!;
    if (!field.reportValidity() || busy) return;
    const code = field.value.trim().toLowerCase();
    field.value = '';
    setBusy(true);
    setMessage('');
    try {
      let point = {};
      if (action === 'in' && restricted) {
        const { coords } = await new Promise<GeolocationPosition>((ok, fail) =>
          navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 12000 }),
        );
        point = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
      }
      const res = await fetch('/clock/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-clock': '1' },
        body: JSON.stringify({ action, code, ...point }),
      });
      if (!res.ok) throw Error();
      if (!paired) {
        window.location.reload();
        return;
      }
      setMessage(action === 'in' ? 'Clocked in' : 'Clocked out');
    } catch {
      setMessage(
        paired
          ? 'Could not confirm. Check your PIN, shift and location with your lead.'
          : 'Check your pairing code and try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-4">
      <label className="min-w-0">
        {paired ? 'Personal PIN' : 'Pairing code from your store lead'}
        <input
          ref={input}
          onChange={() => {
            setTyping((x) => x + 1);
            setMessage('');
          }}
          type="password"
          autoComplete="off"
          disabled={busy}
          className="mt-2 w-full min-w-0 p-4 rounded-xl border text-2xl tracking-widest"
          inputMode={paired ? 'numeric' : 'text'}
          required
          pattern={paired ? '[0-9]{8}' : '[a-fA-F0-9]{16}'}
          maxLength={paired ? 8 : 16}
        />
      </label>
      {restricted && <p className="text-sm">Clock-in checks this device’s location.</p>}
      <button
        disabled={busy}
        className="brand-bar rounded-xl p-4 font-semibold"
        onClick={() => submit(paired ? 'in' : 'pair')}
      >
        {paired ? 'Clock in' : 'Pair device'}
      </button>
      {paired && (
        <>
          <button
            disabled={busy}
            className="rounded-xl border p-4 font-semibold"
            onClick={() => submit('out')}
          >
            Clock out
          </button>
          <button className="text-sm underline" onClick={() => window.location.reload()} disabled={busy}>
            Refresh pairing status
          </button>
        </>
      )}
      <p role="status">{busy ? 'Checking…' : message}</p>
    </div>
  );
}
