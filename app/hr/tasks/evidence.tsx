'use client';
import { useState, type ReactNode } from 'react';
import { compressPhoto } from '@/lib/photoUpload';

export function Completion({
  children,
  required,
  submit,
}: {
  children: ReactNode;
  required: boolean;
  submit: (data: FormData) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(data: FormData) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const photo = data.get('photo');
      if (photo instanceof File && photo.size) {
        if (photo.size > 10 * 1024 * 1024) throw new Error('Choose a photo under 10 MB.');
        data.set('photo', await compressPhoto(photo), 'evidence.jpg');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try another image.');
      setBusy(false);
      return;
    }
    try {
      await submit(data);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="grid gap-3 mt-3" action={save}>
      {children}
      <label>
        Completion note (optional)
        <textarea className="block border rounded-lg p-2 w-full" name="note" maxLength={500} rows={2} />
      </label>
      <label>
        Photo {required ? 'required' : '(optional)'} · up to 10 MB
        <input
          className="block w-full text-sm py-2"
          type="file"
          accept="image/*"
          name="photo"
          required={required}
        />
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <button disabled={busy} className="hr-button justify-center">
        {busy ? 'Saving…' : 'Mark complete'}
      </button>
    </form>
  );
}
