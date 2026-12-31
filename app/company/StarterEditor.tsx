'use client';
import { useState } from 'react';
import { parseStarterPolicy, starterItems, type StarterPolicy, type StarterRole } from '@/lib/starterPolicy';

const lines = (text: string) =>
  text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
const presets = {
  'Food service': {
    training: ['Food Safety & HACCP Level 1', 'Food Safety & HACCP Level 2', 'Allergen Awareness'],
    team: 'Team Member',
    lead: 'Store Lead',
  },
  Retail: {
    training: ['Customer service', 'Returns and refunds', 'Stock handling'],
    team: 'Sales Assistant',
    lead: 'Shop Manager',
  },
  Office: {
    training: ['Data handling', 'Systems induction'],
    team: 'Administrator',
    lead: 'Department Manager',
  },
};
export function StarterEditor({
  policy,
  revision,
  save,
}: {
  policy: StarterPolicy;
  revision: number;
  save: (data: FormData) => Promise<void>;
}) {
  const [requirements, setRequirements] = useState(policy.requirements.join('\n'));
  const [training, setTraining] = useState(policy.training.join('\n'));
  const [days, setDays] = useState(String(policy.reviewDays ?? ''));
  const [roles, setRoles] = useState(policy.roles.map((r) => ({ ...r, training: r.training.join('\n') })));
  const [sample, setSample] = useState('');
  const [preset, setPreset] = useState<keyof typeof presets>('Food service');
  const parsed = parseStarterPolicy({
    requirements: lines(requirements),
    training: lines(training),
    reviewDays: days ? Number(days) : null,
    roles: roles.map((r) => ({ ...r, training: lines(r.training) })),
  });
  function update(index: number, patch: Partial<(typeof roles)[number]>) {
    setRoles(roles.map((role, i) => (i === index ? { ...role, ...patch } : role)));
  }
  function apply() {
    if (
      !window.confirm(
        'Replace the training list and roles in this draft? Shared requirements and review timing will stay the same.',
      )
    )
      return;
    const p = presets[preset];
    setTraining(p.training.join('\n'));
    setRoles([
      { title: p.team, pack: 'team', training: '' },
      { title: p.lead, pack: 'lead', training: '' },
    ]);
    setSample(p.team);
  }
  return (
    <details className="workspace-card mt-4 p-5">
      <summary className="font-semibold cursor-pointer text-lg">Employee roles and onboarding</summary>
      <p className="text-sm text-slate-600 mt-3">
        These settings apply when adding staff with the checklist selected, including CSV imports. Existing
        employee records and access permissions stay unchanged.
      </p>
      <form action={save} className="hr-form">
        <input type="hidden" name="revision" value={revision} />
        <input type="hidden" name="policy" value={JSON.stringify(parsed)} />
        <label>
          Example training and roles
          <select value={preset} onChange={(e) => setPreset(e.target.value as keyof typeof presets)}>
            {Object.keys(presets).map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <button type="button" className="hr-link self-end py-3" onClick={apply}>
          Load example into draft
        </button>
        <label>
          Shared requirements
          <textarea rows={5} value={requirements} onChange={(e) => setRequirements(e.target.value)} />
        </label>
        <label>
          Shared training
          <textarea rows={5} value={training} onChange={(e) => setTraining(e.target.value)} />
        </label>
        <p className="sm:col-span-2 text-sm">
          One item per line, up to 30 per list. Keep at least one shared item.
        </p>
        <label className="sm:col-span-2">
          Probation review · days after start date
          <input
            type="number"
            min="1"
            max="730"
            placeholder="Leave blank to skip"
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
        </label>
        <p className="sm:col-span-2 text-sm">
          Without a start date the review is created without a due date. Set it manually on the review.
        </p>
        <h3 className="sm:col-span-2 font-semibold">Job titles</h3>
        <p className="sm:col-span-2 text-sm">
          Matching titles add training and suggest a first-five-shifts pack. Unlisted titles still work.
          Managers can change the pack before assignment.
        </p>
        {roles.map((r, i) => (
          <fieldset key={i} className="sm:col-span-2 space-y-3 rounded-xl border p-3 min-w-0">
            <legend>Role {i + 1}</legend>
            <label>
              Job title
              <input
                required
                maxLength={100}
                value={r.title}
                onChange={(e) => update(i, { title: e.target.value })}
              />
            </label>
            <label>
              Suggested pack
              <select
                value={r.pack}
                onChange={(e) => update(i, { pack: e.target.value as StarterRole['pack'] })}
              >
                <option value="team">Team member</option>
                <option value="lead">Team or store lead</option>
              </select>
            </label>
            <label>
              Extra training · up to 15 lines
              <textarea
                rows={2}
                value={r.training}
                onChange={(e) => update(i, { training: e.target.value })}
              />
            </label>
            <button
              type="button"
              className="underline text-sm"
              onClick={() => setRoles(roles.filter((_, idx) => idx !== i))}
            >
              Remove role
            </button>
          </fieldset>
        ))}
        <button
          type="button"
          className="hr-link py-2"
          disabled={roles.length >= 50}
          onClick={() => setRoles([...roles, { title: '', pack: 'team', training: '' }])}
        >
          + Add job title
        </button>
        {parsed ? (
          <div className="sm:col-span-2 rounded-xl bg-slate-50 p-4">
            <label>
              Preview checklist
              <select value={sample} onChange={(e) => setSample(e.target.value)}>
                <option value="">Shared items</option>
                {parsed.roles.map((r) => (
                  <option key={r.title}>{r.title}</option>
                ))}
              </select>
            </label>
            <ul className="mt-3 list-disc pl-5 text-sm break-words">
              {starterItems(parsed, parsed.roles.some((r) => r.title === sample) ? sample : '').map(
                ([kind, label, offset]) => (
                  <li key={kind + label}>
                    {label}
                    {offset ? ' · day +' + offset : ''}
                  </li>
                ),
              )}
            </ul>
          </div>
        ) : (
          <p role="alert" className="sm:col-span-2 text-red-800">
            Check for missing or duplicate titles, repeated lines, items over 120 characters, list limits or a
            review interval outside 1–730 days.
          </p>
        )}
        <button
          disabled={!parsed}
          className="brand-bar rounded-xl p-3 font-semibold sm:col-span-2 disabled:opacity-50"
        >
          Save onboarding settings
        </button>
      </form>
    </details>
  );
}
