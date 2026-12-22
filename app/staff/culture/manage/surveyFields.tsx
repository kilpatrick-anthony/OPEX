import { culturePrompts, cultureQuestions } from '@/lib/peopleDevelopment';
import { saveSurvey } from '../actions';

export function SurveyFields({ survey }: { survey?: { id: number; title: string; intro: string; opens: string; closes: string; questions: [string,string][]; prompts: string[] } }) {
  return <form action={saveSurvey} className="hr-form">
    {survey && <input type="hidden" name="survey" value={survey.id}/>}
    <label className="sm:col-span-2">Title<input name="title" defaultValue={survey?.title ?? 'OAKBERRY Workplace Culture Survey'} maxLength={120} required /></label>
    <label>First day<input name="opens" type="date" defaultValue={survey?.opens} required /></label>
    <label>Last day (inclusive)<input name="closes" type="date" defaultValue={survey?.closes} required /></label>
    <label className="sm:col-span-2">Introduction<textarea name="intro" rows={3} maxLength={2000}
      defaultValue={survey?.intro ?? 'Tell us how it feels to work at OAKBERRY and what would make the biggest difference to your team.'}/></label>
    <label className="sm:col-span-2">Rating questions · one “Topic | Question” per line
      <textarea name="questions" rows={9} required maxLength={10000} defaultValue={(survey?.questions ?? cultureQuestions).map(q=>q.join(' | ')).join('\n')}/>
    </label>
    <label className="sm:col-span-2">Optional comment prompts · one per line
      <textarea name="prompts" rows={4} maxLength={2000} defaultValue={(survey?.prompts ?? culturePrompts).join('\n')}/>
    </label>
    <div><button className="hr-button">Save draft</button></div>
  </form>;
}
