'use client';
import { useState } from 'react';
import { parseShiftPlan, type ShiftLesson } from '@/lib/shiftPlan';
import { retailLessons, officeLessons } from '@/lib/shiftExamples';

export function ShiftEditor({
  initial,
  food,
  revision,
  save,
}: {
  initial: ShiftLesson[];
  food: ShiftLesson[];
  revision: number;
  save: (form: FormData) => Promise<void>;
}) {
  const [draft, setDraft] = useState(initial);
  const [index, select] = useState(0);
  const [preset, setPreset] = useState('retail');
  const item = draft[index];
  const valid = parseShiftPlan(draft);
  const phase = (i: number) => (i < 4 ? 'Shift ' + (i + 1) : i === 4 ? 'Shift 5 · Team' : 'Shift 5 · Lead');
  function patch(change: Partial<ShiftLesson>) {
    setDraft(draft.map((row, i) => (i === index ? { ...row, ...change } : row)));
  }
  function load() {
    if (!window.confirm('Replace all six draft lessons? Saved assignments will stay as they are.')) return;
    setDraft(preset === 'retail' ? retailLessons : preset === 'office' ? officeLessons : food);
    select(0);
  }
  return (
    <details className="workspace-card mt-4 p-5">
      <summary className="cursor-pointer font-semibold text-lg">
        First five shifts · Skills and quizzes
      </summary>
      <p className="mt-3 text-sm">
        Both packs share the first four shifts. Each has a different final task. These lessons are separate
        from the new employee checklist.
      </p>
      <form action={save} className="hr-form">
        <input type="hidden" name="revision" value={revision} />
        <input type="hidden" name="lessons" value={JSON.stringify(valid)} />
        <label>
          Example pack
          <select value={preset} onChange={(e) => setPreset(e.target.value)}>
            <option value="retail">Retail</option>
            <option value="office">Office</option>
            <option value="food">Food service</option>
          </select>
        </label>
        <button type="button" className="hr-link py-3 self-end" onClick={load}>
          Load example into draft
        </button>
        <label className="sm:col-span-2">
          Edit a lesson
          <select value={index} onChange={(e) => select(Number(e.target.value))}>
            {draft.map((s, i) => (
              <option key={i} value={i}>
                {phase(i)} · {s.title}
              </option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          Skill name
          <input
            required
            maxLength={80}
            value={item.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <label className="sm:col-span-2 hr-check">
          <input type="checkbox" checked={item.local} onChange={(e) => patch({ local: e.target.checked })} />
          Require separate sign-off at each location
        </label>
        <label className="sm:col-span-2">
          Practical task
          <input
            required
            maxLength={160}
            value={item.task}
            onChange={(e) => patch({ task: e.target.value })}
          />
        </label>
        <label className="sm:col-span-2">
          Lesson
          <textarea
            rows={4}
            required
            maxLength={1500}
            value={item.text}
            onChange={(e) => patch({ text: e.target.value })}
          />
        </label>
        <label className="sm:col-span-2">
          Knowledge check
          <input
            required
            maxLength={240}
            value={item.question}
            onChange={(e) => patch({ question: e.target.value })}
          />
        </label>
        {item.options.map((option, i) => (
          <label className="sm:col-span-2" key={i}>
            Option {i + 1}
            <input
              required
              maxLength={200}
              value={option}
              onChange={(e) => patch({ options: item.options.map((v, j) => (j === i ? e.target.value : v)) })}
            />
          </label>
        ))}
        <label className="sm:col-span-2">
          Correct answer
          <select value={item.answer} onChange={(e) => patch({ answer: Number(e.target.value) })}>
            {item.options.map((v, i) => (
              <option key={i} value={i}>
                Option {i + 1} · {v}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm sm:col-span-2">
          Changes apply to future assignments. Edited skills require fresh sign-off. Existing tasks, quizzes
          and sign-offs keep their original versions.
        </p>
        {!valid && (
          <p role="alert" className="text-red-800 sm:col-span-2">
            Complete all six lessons with distinct skill names and three different answers per question.
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            setDraft(initial);
            select(0);
          }}
          className="hr-link"
        >
          Discard edits
        </button>
        <button disabled={!valid} className="brand-bar p-3 rounded-xl font-semibold disabled:opacity-50">
          Save both packs
        </button>
      </form>
    </details>
  );
}
