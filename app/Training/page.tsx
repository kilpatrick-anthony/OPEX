import { getCompany } from '@/lib/companyServer';

export async function generateMetadata(){
 const {company}=await getCompany();
 return {title:'Training | '+company.name,description:'Open training for '+company.name+'.'};
}

export default async function TrainingPage(){
 const {company}=await getCompany();
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <section className="w-full max-w-xl rounded-3xl bg-white p-8 text-center shadow-card sm:p-12">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-slate-700">
          {company.name}
        </p>
        <h1 className="text-3xl font-bold text-slate-900">Training</h1>
        <p className="mx-auto mt-4 max-w-md text-slate-600">
          Open the training resource using the link below. It will open in a new tab.
        </p>
        <a
          href={company.trainingUrl || '/hr/academy'}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-8 inline-flex rounded-full brand-bar px-7 py-3 font-semibold text-white transition-colors hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-800"
        >
          {company.trainingUrl ? 'Open training resource' : 'Open Training Academy'}
        </a>
      </section>
    </main>
  );
}

