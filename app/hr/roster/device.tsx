'use client';
import { useEffect, useState } from 'react';

export function ClockIn() {
  const [message, setMessage] = useState('');
  return (
    <div>
      <input type="hidden" name="action" value="in" />
      {['lat', 'lng', 'accuracy'].map((name) => (
        <input type="hidden" name={name} key={name} />
      ))}
      <button
        type="button"
        className="hr-button"
        disabled={message === 'Checking location…'}
        onClick={(event) => {
          const form = event.currentTarget.form!;
          const fail = () =>
            setMessage('Location unavailable. Enable precise location or contact your store lead.');
          if (!navigator.geolocation) return fail();
          setMessage('Checking location…');
          navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
              const values = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
              for (const [name, value] of Object.entries(values)) {
                (form.elements.namedItem(name) as HTMLInputElement).value = String(value);
              }
              setMessage('');
              form.requestSubmit();
            },
            fail,
            { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
          );
        }}
      >
        Check location & clock in
      </button>
      <p role="status" className="mt-1 text-xs">
        {message || 'Your location is checked once at clock-in.'}
      </p>
    </div>
  );
}

async function device(action: string, sub: PushSubscription | null) {
  const res = await fetch('/hr/roster/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-roster-device': '1' },
    body: JSON.stringify({ action, ...sub?.toJSON() }),
  });
  if (!res.ok) throw new Error();
  return res.json();
}

export function Alerts() {
  const [state, setState] = useState<'loading' | 'unsupported' | 'off' | 'on' | 'error'>('loading');
  const [manager, setManager] = useState<PushManager>();
  const [key, setKey] = useState('');
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setState('unsupported');
      return;
    }
    async function load() {
      const registration = await navigator.serviceWorker.register('/roster-sw.js', { scope: '/hr/roster' });
      const worker = registration.installing ?? registration.waiting;
      if (!registration.active && worker) {
        await new Promise<void>((resolve, reject) => {
          const check = () => {
            if (worker.state === 'activated') resolve();
            if (worker.state === 'redundant') reject(new Error('Registration failed'));
          };
          worker.addEventListener('statechange', check);
          check();
        });
      }
      const pm = registration.pushManager;
      const current = await device('status', await pm.getSubscription());
      setManager(pm);
      setKey(current.publicKey);
      setState(current.enabled ? 'on' : 'off');
    }
    load().catch(() => setState('error'));
  }, []);
  async function toggle() {
    if (!manager) return;
    setState('loading');
    try {
      if (state === 'on') {
        const sub = await manager.getSubscription();
        if (sub) {
          await device('disable', sub);
          await sub.unsubscribe();
        }
        setState('off');
      } else {
        if ((await Notification.requestPermission()) !== 'granted') throw new Error();
        const sub = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        await device('enable', sub);
        setState('on');
      }
    } catch {
      setState('error');
    }
  }
  return (
    <div className="text-sm">
      {state === 'unsupported' ? (
        <p>Push alerts need a supported browser. On iPhone, open the app from your Home Screen.</p>
      ) : state === 'error' ? (
        <p role="alert">Check notification permissions and refresh to retry.</p>
      ) : (
        <button className="hr-link py-3" disabled={state === 'loading'} onClick={toggle}>
          {state === 'loading'
            ? 'Checking notifications…'
            : state === 'on'
              ? 'Disable shift alerts on this device'
              : 'Enable shift alerts on this device'}
        </button>
      )}
    </div>
  );
}
