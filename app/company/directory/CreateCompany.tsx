'use client';
import { useState, useRef } from 'react';
import {
  clientDefaults,
  parseCompany,
  portalOrigin,
  moduleKeys,
  parseModules,
  setupLocations,
  type Company,
} from '@/lib/company';
import { ModulePicker } from '../ModulePicker';

async function resize(file: File) {
  if (file.size > 5 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 360 / bitmap.width, 140 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error();
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL('image/png');
    if (result.length > 160000) throw Error();
    return result;
  } finally {
    bitmap.close();
  }
}
const steps = ['Company', 'Workspaces', 'People', 'Review'];
export function CreateCompany({
  id: initialId,
  create,
}: {
  id: string;
  create: (data: FormData) => Promise<string>;
}) {
  const [id] = useState(initialId);
  const [step, setStep] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [brand, setBrand] = useState<Company>({ ...clientDefaults, name: '' });
  const [address, setAddress] = useState(''),
    [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [locations, setLocations] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const [selected, setSelected] = useState([...moduleKeys] as (typeof moduleKeys)[number][]);
  const origin = portalOrigin(address),
    stores = setupLocations(locations);
  const kit = {
    version: 1,
    id,
    origin,
    brand: parseCompany(brand),
    modules: selected,
    adminName: name.trim(),
    email: email.trim().toLowerCase(),
    locations: stores?.join('\n'),
  };
  async function next() {
    setError('');
    if (!origin || !kit.brand)
      return setError(
        'Check the company and ideas names, optional HTTPS links and HTTPS portal address without a path.',
      );
    if (step === 1) {
      const modules = parseModules(new FormData(form.current!).getAll('module'));
      if (!modules) return setError('Select at least one workspace.');
      setSelected(modules);
    }
    if (
      step >= 2 &&
      (!stores ||
        !kit.adminName ||
        !/^\S+@[^\s@]+\.[^\s@]+$/.test(kit.email) ||
        kit.email.split('@').length !== 2)
    )
      return setError(
        'Check the administrator name, email and 1–100 unique locations. Each location can have up to 80 characters.',
      );
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      const data = new FormData();
      Object.entries({ ...kit.brand, id, origin, revision: '0', action: 'wizard' }).forEach(([k, v]) =>
        data.set(k, v),
      );
      selected.forEach((key) => data.append('module', key));
      const result = await create(data);
      if (result === 'saved') setStep(4);
      else
        setError(
          result === 'duplicate'
            ? 'This address or profile already exists. Check the directory before retrying.'
            : 'Check your company details and try again.',
        );
    } catch {
      setError('Could not confirm the save. Check the directory before retrying.');
    } finally {
      setBusy(false);
    }
  }
  if (step === 4)
    return (
      <section className="workspace-card p-5 space-y-4">
        <h2 className="text-xl font-semibold">Profile saved · Portal pending</h2>
        <p>
          Download your private setup file before leaving. Administrator details and locations are only in
          this browser until you provision the portal.
        </p>
        <button
          className="brand-bar p-3 rounded-xl"
          onClick={() => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([JSON.stringify(kit)], { type: 'application/json' }));
            a.download = 'client-setup.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1500);
          }}
        >
          Download setup file
        </button>
        <p>
          From a trusted checkout, validate the file with Node 24. Follow the preview provisioning
          instructions in scripts/PROVISIONING.md before creating resources.
        </p>
        <code className="block break-all">node scripts/provision-preview.mjs /path/to/client-setup.json</code>
        <a href="/company/directory" className="hr-link block">
          Return to dashboard
        </a>
      </section>
    );
  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void next();
      }}
      className="workspace-card space-y-5 p-5"
    >
      <p className="font-semibold" aria-live="polite">
        Step {step + 1} of 4 · {steps[step]}
      </p>
      <progress className="w-full" value={step + 1} max={4} />
      <fieldset disabled={busy} className="space-y-4">
        {step === 0 && (
          <div className="hr-form">
            <label>
              Company name
              <input
                required
                maxLength={40}
                value={brand.name}
                onChange={(e) => setBrand({ ...brand, name: e.target.value })}
              />
            </label>
            <label>
              Header colour
              <input
                type="color"
                value={brand.colour}
                onChange={(e) => setBrand({ ...brand, colour: e.target.value })}
              />
            </label>
            <label className="sm:col-span-2">
              Staff ideas name
              <input
                required
                maxLength={40}
                value={brand.ideas}
                onChange={(e) => setBrand({ ...brand, ideas: e.target.value })}
              />
            </label>
            <label className="sm:col-span-2">
              Public website (optional HTTPS link)
              <input
                type="url"
                maxLength={1024}
                value={brand.website}
                onChange={(e) => setBrand({ ...brand, website: e.target.value })}
              />
            </label>
            <label className="sm:col-span-2">
              Training resource (optional HTTPS link)
              <input
                type="url"
                maxLength={1024}
                value={brand.trainingUrl}
                onChange={(e) => setBrand({ ...brand, trainingUrl: e.target.value })}
              />
            </label>
            <label className="sm:col-span-2">
              Applicant privacy notice (optional HTTPS link)
              <input
                type="url"
                maxLength={1024}
                value={brand.applicantPrivacyUrl}
                onChange={(e) => setBrand({ ...brand, applicantPrivacyUrl: e.target.value })}
              />
            </label>
            <label className="sm:col-span-2">
              Portal address
              <input
                required
                type="url"
                placeholder="https://people.example.ie"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
            <label className="sm:col-span-2 min-w-0">
              Optional logo · PNG, JPEG or WebP, up to 5 MB
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setBusy(true);
                  setError('');
                  try {
                    const logo = await resize(file);
                    setBrand({ ...brand, logo });
                  } catch {
                    setError('Choose a smaller PNG, JPEG or WebP image.');
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </label>
            <div
              className="sm:col-span-2 p-4 text-white rounded-xl break-words"
              style={{ backgroundColor: brand.colour }}
            >
              {brand.logo ? (
                <img className="max-w-full max-h-16" alt={brand.name} src={brand.logo} />
              ) : (
                brand.name || 'Company preview'
              )}
            </div>
            {brand.logo && (
              <button type="button" className="underline" onClick={() => setBrand({ ...brand, logo: '' })}>
                Remove logo
              </button>
            )}
          </div>
        )}
        <div hidden={step !== 1}>
          <ModulePicker company={brand} available={[...moduleKeys]} enabled={selected} />
        </div>
        {step === 2 && (
          <div className="hr-form">
            <label>
              First administrator
              <input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Email
              <input
                type="email"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="sm:col-span-2">
              Locations, one per line
              <textarea
                required
                maxLength={8100}
                rows={5}
                value={locations}
                onChange={(e) => setLocations(e.target.value)}
              />
            </label>
          </div>
        )}
        {step === 3 && (
          <div className="space-y-3 break-words">
            <h2 className="font-bold text-lg">{brand.name}</h2>
            <p>{origin}</p>
            {selected.includes('hr') && (
              <>
                <p>Training · {brand.trainingUrl || 'Training Academy'}</p>
                <p>Applicant privacy notice · {brand.applicantPrivacyUrl || 'Not configured'}</p>
              </>
            )}
            {brand.website && <p>Website · {brand.website}</p>}
            {selected.includes('hr') && <p>Staff ideas · {brand.ideas}</p>}
            <p>{selected.map((k) => brand[k]).join(' · ')}</p>
            <p>
              {name} · {email}
            </p>
            <p>
              {stores?.length} locations · {stores?.join(', ')}
            </p>
            <p>
              Save the profile and prepare a setup file. Creating cloud resources requires a separate
              provisioning command.
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="text-red-800">
            {error}
          </p>
        )}
        <div className="flex justify-between gap-3">
          {step > 0 && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setStep(step - 1);
              }}
            >
              Back
            </button>
          )}
          <button className="brand-bar ml-auto rounded-lg p-3" type="submit">
            {busy ? 'Working…' : step === 3 ? 'Create company profile' : 'Continue'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
