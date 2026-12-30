'use client';

import { useEffect, useRef, useState } from 'react';
import { rosterAction } from './actions';

type LiveRow = { id: number; name: string; status: string };
export function LiveTeam({ store }: { store: number }) {
  const [rows, setRows] = useState<LiveRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await fetch(`/hr/roster/live?store=${store}`, {
          signal: abort.signal,
          cache: 'no-store',
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error();
        setRows(data);
        setFailed(false);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      } finally {
        if (!abort.signal.aborted) timer = setTimeout(load, 30000);
      }
    }
    load();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [store]);
  return (
    <section className="hr-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">On shift now</h2>
        <span className="text-xs text-slate-500">Updates every 30 seconds</span>
      </div>
      {failed ? (
        <p role="alert">Live status unavailable. Retrying…</p>
      ) : !rows ? (
        <p>Checking clock records…</p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {['Working', 'On break', 'No clock-in', 'Check clock-out'].map((status) => {
            const list = rows.filter((row) => row.status === status);
            return (
              <div
                key={status}
                className={`rounded-xl p-3 ${list.length && status === 'Working' ? 'bg-emerald-50' : list.length && status !== 'On break' ? 'bg-amber-50' : 'bg-slate-50'}`}
              >
                <p className="text-xs font-medium">{status}</p>
                <p className="text-2xl font-semibold">{list.length}</p>
                {list.map((row) => (
                  <p className="text-sm" key={row.id}>
                    {row.name}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

type Card = {
  id: number;
  version: number;
  name: string;
  day: string;
  person: number;
  hours: string;
  published: boolean;
};
export function Board({
  store,
  week,
  days,
  people,
  cards,
}: {
  store: number;
  week: string;
  days: { day: string; label: string }[];
  people: { id: number; name: string }[];
  cards: Card[];
}) {
  const [selected, select] = useState<Card | null>(null);
  const [day, setDay] = useState('');
  const [employee, setEmployee] = useState(0);
  const editor = useRef<HTMLFormElement>(null);
  const dragging = useRef<Card | null>(null);
  function choose(card: Card, target = card.day) {
    select(card);
    setDay(target);
    setEmployee(card.person);
    requestAnimationFrame(() => editor.current?.scrollIntoView({block:'center'}));
  }
  return (
    <div className="mt-3 space-y-3">
      <p className="text-sm text-slate-600">
        Drag a draft onto another day, or tap it to change the day or employee. Confirm below.
      </p>
      <div className="grid gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {days.map((item) => (
          <div
            key={item.day}
            className="min-w-0 rounded-xl bg-slate-50 p-1.5 focus-within:ring-2"
            onDragOver={(e) => {
              if (dragging.current) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragging.current) choose(dragging.current, item.day);
              dragging.current = null;
            }}
          >
            <p className="p-1 text-xs font-semibold">{item.label}</p>
            {cards
              .filter((c) => c.day === item.day)
              .map((card) => (
                <button
                  type="button"
                  key={card.id}
                  disabled={card.published}
                  draggable={!card.published}
                  aria-pressed={selected?.id === card.id}
                  onClick={() => choose(card)}
                  onDragStart={(e) => {
                    dragging.current = card;
                    e.dataTransfer.setData('text/plain', String(card.id));
                  }}
                  onDragEnd={() => {
                    dragging.current = null;
                  }}
                  className={`mb-1 w-full rounded-lg border p-2 text-left text-xs ${card.published ? 'bg-white text-slate-500' : 'cursor-grab border-dashed border-slate-400 bg-white'} ${selected?.id === card.id ? 'ring-2 ring-violet-500' : ''}`}
                >
                  <strong className="block">{card.name}</strong>
                  {card.hours}
                  <span className="block">{card.published ? 'Published' : 'Draft'}</span>
                </button>
              ))}
          </div>
        ))}
      </div>
      {selected && (
        <form ref={editor} action={rosterAction} className="hr-form">
          <input type="hidden" name="week" value={week} />
          <input type="hidden" name="store" value={store} />
          <input type="hidden" name="version" value={selected.version} />
          <input type="hidden" name="id" value={selected.id} />
          <label>
            Move {selected.hours} to
            <select name="day" value={day} onChange={(e) => setDay(e.target.value)}>
              {days.map((d) => (
                <option key={d.day} value={d.day}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Employee
            <select name="person" value={employee} onChange={(e) => setEmployee(Number(e.target.value))}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="hr-button"
            name="action"
            value="move"
            disabled={day === selected.day && employee === selected.person}
          >
            Move draft and reset rate
          </button>
          <button type="button" onClick={() => select(null)}>
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}
