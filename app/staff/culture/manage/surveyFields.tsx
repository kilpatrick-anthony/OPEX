import { getCompany } from '@/lib/companyServer';
import { staffPrompt } from '@/lib/staffBrand';
import { culturePrompts, cultureQuestions } from '@/lib/peopleDevelopment';
import { listCultureBank } from '@/lib/cultureQuestionBankDb';
import { SurveyQuestionPicker } from './SurveyQuestionPicker';
import { saveSurvey } from '../actions';

export async function SurveyFields({ survey }: { survey?: { id: number; title: string; intro: string; opens: string; closes: string; questions: [string,string][]; prompts: string[] } }) {
  const {company}=await getCompany();
  const bank = await listCultureBank();
  return <form action={saveSurvey} className="hr-form">
    {survey && <input type="hidden" name="survey" value={survey.id}/>}
    <label className="sm:col-span-2">Title<input name="title" defaultValue={survey?.title ?? company.name + ' Workplace Culture Survey'} maxLength={120} required /></label>
    <label>First day<input name="opens" type="date" defaultValue={survey?.opens} required /></label>
    <label>Last day (inclusive)<input name="closes" type="date" defaultValue={survey?.closes} required /></label>
    <label className="sm:col-span-2">Introduction<textarea name="intro" rows={3} maxLength={2000}
      defaultValue={staffPrompt(survey?.intro ?? 'Tell us how it feels to work at OAKBERRY and what would make the biggest difference to your team.',company.name)}/></label>
    <SurveyQuestionPicker bank={bank} initialQuestions={(survey?.questions ?? cultureQuestions).map((question) => [question[0],staffPrompt(question[1],company.name)].join(' | ')).join('\n')}
      initialPrompts={(survey?.prompts ?? culturePrompts).join('\n')}/>
    <div><button className="hr-button">Save draft</button></div>
  </form>;
}
