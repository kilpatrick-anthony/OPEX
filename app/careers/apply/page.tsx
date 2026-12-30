import { getCompany } from '@/lib/companyServer';
import { publicVacancies } from '@/lib/hrRecruitment';
import { StaffInputShell } from '@/app/staff/shell';
import { ApplicationForm } from './form';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Apply | ' + company.name };
}

export default async function Apply({ searchParams }: { searchParams: { job?: string } }) {
  const role = (await publicVacancies()).find(job => job.id === searchParams.job && !job.apply_url);
  return <StaffInputShell publicForm customTitle title={role?.title ?? 'Applications closed'}
    description={role ? role.employer + ' · ' + role.location : 'This vacancy is unavailable.'}>
    {role && <ApplicationForm job={role.id}/>}
    <a className="hr-link block" href="/careers">View all vacancies</a>
  </StaffInputShell>;
}
