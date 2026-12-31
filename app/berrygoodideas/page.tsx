import { getCompany } from '@/lib/companyServer';
import { redirect } from 'next/navigation';
import { IdeasForm } from '@/app/staff/ideas/form';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: company.ideas + ' | ' + company.name };
}

export default function PublicIdeasPage({ searchParams }: { searchParams: { sent?: string; error?: string } }) {
  if (process.env.BERRY_GOOD_IDEAS_PUBLIC !== 'true') redirect('/staff/ideas');
  return <IdeasForm sent={searchParams.sent} error={searchParams.error} publicForm />;
}

