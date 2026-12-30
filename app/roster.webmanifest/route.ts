import { getCompany } from '@/lib/companyServer';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { company } = await getCompany();
  return Response.json(
    {
      name: company.name + ' roster',
      short_name: company.name,
      start_url: '/hr/roster',
      scope: '/hr/roster',
      display: 'standalone',
      theme_color: company.colour,
    },
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
}
