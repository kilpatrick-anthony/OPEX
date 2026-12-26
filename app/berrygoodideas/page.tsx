import { redirect } from 'next/navigation';
import { IdeasForm } from '@/app/staff/ideas/form';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export const metadata = { title: 'Berry Good Ideas | OAKBERRY' };

export default function PublicIdeasPage({ searchParams }: { searchParams: { sent?: string; error?: string } }) {
  if (process.env.BERRY_GOOD_IDEAS_PUBLIC !== 'true') redirect('https://oakberry.ie/berrygoodideas');
  return <IdeasForm sent={searchParams.sent} error={searchParams.error} publicForm />;
}
