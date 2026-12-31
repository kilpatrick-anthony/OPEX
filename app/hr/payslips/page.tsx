import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getHrActor } from '@/lib/hrAccess';
import { payslips } from '@/lib/payRuns';
import { StaffInputShell } from '@/app/staff/shell';
export default async function Payslips() {
  const actor = await getHrActor();
  if (!actor?.personId) redirect('/hr');
  const list = await payslips(actor);
  return (
    <StaffInputShell title="My payslips" description="Download your weekly payslips as PDFs.">
      <Link href="/hr/inbox#ask" className="hr-link">
        Pay queries →
      </Link>
      <section className="hr-panel grid gap-4">
        {list.length === 0 && <p>No payslips published yet.</p>}
        {list.map((p) => (
          <div key={p.id} className="flex flex-wrap gap-3 justify-between">
            <a className="hr-link" href={'/hr/payslips/file?id=' + p.id}>
              {p.week_start} – {p.ending} · {p.company} · PDF #{p.id}
            </a>
            <Link href={'/hr/inbox?date=' + p.week_start + '#ask'} className="hr-link">
              Ask about this week
            </Link>
          </div>
        ))}
      </section>
    </StaffInputShell>
  );
}
