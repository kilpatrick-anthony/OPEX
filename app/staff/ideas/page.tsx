import { getCompany } from '@/lib/companyServer';
import { redirect } from 'next/navigation';
import { getInternalUser } from '@/lib/internalUser';
import { IdeasForm } from './form';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: company.ideas + ' | ' + company.name };
}

export default async function StaffIdeasPage({ searchParams }: { searchParams: { sent?: string; error?: string } }) {
  const user = await getInternalUser();
  if (!user) redirect('/login?next=ideas');
  return <IdeasForm sent={searchParams.sent} error={searchParams.error} canReview={['director', 'super_admin'].includes(user.role)} />;
}

