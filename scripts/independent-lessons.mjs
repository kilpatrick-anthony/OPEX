// Each row contains an assignment, a short lesson, a question and three choices.
// Language order follows TranslationRow. Answer indexes are zero-based.
const units = [
  [
    'contacts',
    'Finding support',
    true,
    1,
    [
      'Find your support contact|Ask your trainer who covers their role when they are away.|Who should you contact if your trainer is away?|Any visitor|The nominated colleague|Nobody',
      'Aimsigh do theagmhálaí tacaíochta|Fiafraigh de d’oiliúnóir cé a dhéanann a gcuid oibre nuair atá siad as láthair.|Cé leis ar cheart duit teagmháil a dhéanamh má tá d’oiliúnóir as láthair?|Cuairteoir ar bith|An comhghleacaí ainmnithe|Duine ar bith',
      'Identifique a sua pessoa de apoio|Pergunte ao formador quem o substitui quando está ausente.|Quem deve contactar na ausência do formador?|Qualquer visitante|O colega designado|Ninguém',
      'Identifiez votre contact|Demandez à votre formateur qui le remplace en son absence.|Qui contacter en son absence ?|Un visiteur|Le collègue désigné|Personne',
      'Identifica a tu persona de apoyo|Pregunta a tu formador quién le sustituye cuando está ausente.|¿A quién debes contactar si falta tu formador?|A cualquier visitante|Al compañero designado|A nadie',
      'Finde deine Ansprechperson|Frage deine Betreuungsperson, wer sie bei Abwesenheit vertritt.|An wen wendest du dich bei ihrer Abwesenheit?|An beliebige Gäste|An die benannte Vertretung|An niemanden',
    ],
  ],
  [
    'brief',
    'Clarifying a task',
    false,
    2,
    [
      'Confirm a task with a colleague|Repeat the expected result and deadline in your own words.|What should you confirm before starting?|Only the task name|Who finished first last time|The result and deadline',
      'Deimhnigh tasc le comhghleacaí|Abair arís i d’fhocail féin an toradh atá ag teastáil agus an spriocdháta.|Cad ba cheart a dheimhniú sula dtosaíonn tú?|Ainm an taisc amháin|Cé a chríochnaigh ar dtús an uair dheireanach|An toradh agus an spriocdháta',
      'Confirme uma tarefa com um colega|Repita por palavras suas o resultado esperado e o prazo.|O que deve confirmar antes de começar?|Apenas o nome da tarefa|Quem acabou primeiro da última vez|O resultado e o prazo',
      'Confirmez une tâche avec un collègue|Reformulez le résultat attendu et le délai.|Que faut-il confirmer avant de commencer ?|Uniquement le nom de la tâche|Qui a fini en premier la dernière fois|Le résultat et le délai',
      'Confirma una tarea con un compañero|Repite con tus palabras el resultado previsto y el plazo.|¿Qué debes confirmar antes de empezar?|Solo el nombre de la tarea|Quién terminó primero la última vez|El resultado y el plazo',
      'Kläre eine Aufgabe im Team|Beschreibe das erwartete Ergebnis und die Frist in eigenen Worten.|Was klärst du vor Beginn?|Nur den Aufgabennamen|Wer zuletzt zuerst fertig war|Ergebnis und Frist',
    ],
  ],
  [
    'instructions',
    'Current instructions',
    true,
    0,
    [
      'Locate the current instructions|Ask where approved instructions are kept and check the version before use.|Which version should you use?|The current approved version|An old printout|A draft',
      'Aimsigh na treoracha reatha|Fiafraigh cá bhfuil na treoracha ceadaithe agus seiceáil an leagan roimh úsáid.|Cén leagan ba cheart duit a úsáid?|An leagan reatha ceadaithe|Seanchóip phriontáilte|Dréacht',
      'Localize as instruções atuais|Pergunte onde se encontram as instruções aprovadas e verifique a versão antes de as usar.|Que versão deve usar?|A versão atual aprovada|Uma impressão antiga|Um rascunho',
      'Trouvez les consignes à jour|Demandez où se trouvent les consignes approuvées et vérifiez la version avant utilisation.|Quelle version utiliser ?|La version approuvée en vigueur|Une ancienne impression|Un brouillon',
      'Localiza las instrucciones vigentes|Pregunta dónde se guardan las instrucciones aprobadas y comprueba la versión antes de usarlas.|¿Qué versión debes utilizar?|La versión vigente aprobada|Una copia impresa antigua|Un borrador',
      'Finde die aktuelle Anleitung|Frage nach dem Ablageort und prüfe vor Gebrauch die Version.|Welche Version verwendest du?|Die aktuelle freigegebene Version|Einen alten Ausdruck|Einen Entwurf',
    ],
  ],
  [
    'feedback',
    'Using feedback',
    false,
    1,
    [
      'Practise a change after feedback|Try the suggested change and ask your trainer to check the result.|How do you check that the change worked?|Assume it worked|Review the result together|Wait for a complaint',
      'Bain triail as athrú tar éis aiseolais|Bain triail as an athrú molta agus iarr ar d’oiliúnóir an toradh a sheiceáil.|Conas a sheiceálann tú ar éirigh leis an athrú?|Glac leis gur éirigh leis|Scrúdaigh an toradh le chéile|Fan le gearán',
      'Pratique uma alteração após receber feedback|Experimente a alteração sugerida e peça ao formador para verificar o resultado.|Como verifica se a alteração funcionou?|Presumindo que funcionou|Analisando o resultado em conjunto|Esperando por uma reclamação',
      'Appliquez un conseil reçu|Testez le changement suggéré et demandez à votre formateur de vérifier le résultat.|Comment vérifier son efficacité ?|Supposer que cela marche|Examiner ensemble le résultat|Attendre une réclamation',
      'Aplica una sugerencia recibida|Prueba el cambio sugerido y pide a tu formador que compruebe el resultado.|¿Cómo compruebas si funcionó?|Dándolo por hecho|Revisando juntos el resultado|Esperando una queja',
      'Setze einen Verbesserungsvorschlag um|Probiere die Änderung aus und bitte deine Betreuungsperson um eine Prüfung.|Wie prüfst du den Erfolg?|Erfolg voraussetzen|Das Ergebnis gemeinsam prüfen|Auf eine Beschwerde warten',
    ],
  ],
  [
    'update',
    'Progress updates',
    false,
    2,
    [
      'Give a progress update|Describe what is done, what remains and any help needed.|What belongs in an update?|Only successes|Only the time spent|Progress and remaining work',
      'Tabhair tuairisc ar dhul chun cinn|Déan cur síos ar a bhfuil déanta, ar a bhfuil fágtha agus ar an gcabhair atá ag teastáil.|Cad a bhíonn i dtuairisc?|Éachtaí amháin|An t-am a caitheadh amháin|Dul chun cinn agus obair atá fágtha',
      'Comunique o progresso|Descreva o que fez, o que falta e a ajuda necessária.|O que deve comunicar?|Só os sucessos|Só o tempo gasto|O progresso e o trabalho restante',
      'Faites un point sur votre travail|Décrivez le travail effectué, ce qui reste et le soutien nécessaire.|Que faut-il communiquer ?|Uniquement les réussites|Uniquement le temps passé|Les progrès et le travail restant',
      'Informa de tus avances|Describe lo que has hecho, lo que falta y la ayuda necesaria.|¿Qué debes comunicar?|Solo los éxitos|Solo el tiempo empleado|Los avances y el trabajo pendiente',
      'Berichte über den Fortschritt|Beschreibe Erledigtes, offene Aufgaben und benötigte Hilfe.|Was gehört in den Bericht?|Nur Erfolge|Nur der Zeitaufwand|Fortschritt und offene Arbeit',
    ],
  ],
  [
    'coordination',
    'Leading a handover',
    true,
    0,
    [
      'Lead a practice handover|Agree who will take each open task and when they will report back.|What should you agree for each task?|A person and a follow-up time|A colour|A longer task name',
      'Stiúir aistriú freagrachta mar chleachtadh|Aontaigh cé a ghlacfaidh gach tasc oscailte agus cathain a thabharfaidh siad tuairisc.|Cad ba cheart a aontú do gach tasc?|Duine agus am le tuairisciú|Dath|Ainm níos faide don tasc',
      'Conduza uma passagem de tarefas simulada|Defina quem assume cada tarefa pendente e quando dará notícias.|O que deve definir para cada tarefa?|Um responsável e uma hora para dar notícias|Uma cor|Um nome mais longo',
      'Entraînez-vous à diriger une passation|Convenez de la personne chargée de chaque tâche et du moment où elle fera le point.|Que préciser pour chaque tâche ?|Un responsable et un moment de suivi|Une couleur|Un nom plus long',
      'Dirige un relevo de práctica|Acordad quién asumirá cada tarea pendiente y cuándo informará de los avances.|¿Qué debéis acordar para cada tarea?|Un responsable y un momento de seguimiento|Un color|Un nombre más largo',
      'Leite eine Übergabe zur Übung|Vereinbart, wer jede offene Aufgabe übernimmt und wann die Rückmeldung erfolgt.|Was vereinbart ihr für jede Aufgabe?|Zuständigkeit und Rückmeldezeit|Eine Farbe|Einen längeren Namen',
    ],
  ],
];

export const lessons = units.map(([key, title, local, answer, rows]) => {
  const languages = rows.map((row) => row.split('|'));
  if (
    languages.length !== 6 ||
    languages.some((r) => r.length !== 6 || r.some((v) => !v.trim()) || new Set(r.slice(3)).size !== 3)
  )
    throw Error('Incomplete lesson translation');
  const [task, text, question, ...options] = languages[0];
  return { key, title, local, task, text, question, options, answer, languages };
});

export function trainingSource(path, source) {
  const json = (v) => JSON.stringify(v, null, 2);
  const tasks = lessons.map(({ key, task }, i) => ({ shift: Math.min(i + 1, 5), skill: key, title: task }));
  if (path === 'lib/peopleDevelopment.ts') {
    if (
      !source.startsWith('export const standardSkills = [') ||
      !source.includes('export const cultureQuestions = [')
    )
      throw Error('Review skill definitions');
    return (
      'export const standardSkills = ' +
      json(lessons.map(({ key, title, local }) => ({ key, title, local }))) +
      ' as const;\nexport const firstShifts = ' +
      json(tasks.slice(0, 5)) +
      ' as const;\n\n' +
      source.slice(source.indexOf('export const cultureQuestions = ['))
    );
  }
  if (path === 'lib/hrLessonMessages.ts') {
    if (!source.includes('export const hrLessonMessages = [')) throw Error('Review message format');
    const translations = lessons.flatMap(({ languages }) =>
      languages[0].map((_, i) => languages.map((row) => row[i])),
    );
    return (
      "import type { TranslationRow } from './hrLocale';\nexport const hrLessonMessages = " +
      json(translations) +
      ' as const satisfies readonly TranslationRow[];\n'
    );
  }
  if (path === 'lib/onboardingLessons.ts') {
    if (
      !source.includes('export const onboardingLessons = {') ||
      !source.includes('export function getOnboardingLesson(')
    )
      throw Error('Review onboarding format');
    const bank = Object.fromEntries(
      lessons.map(({ key, text, question, options, answer }) => [key, { text, question, options, answer }]),
    );
    return `import 'server-only';
import { firstShifts } from '@/lib/peopleDevelopment';
export const onboardingPacks = { team: 'Team member', lead: 'Team lead' } as const;
export function onboardingTasks(pack: keyof typeof onboardingPacks) {
  return pack === 'lead' ? [...firstShifts.slice(0,4), ${json(tasks[5])} as const] : firstShifts;
}
export const onboardingLessons = ${json(bank)} as const;
export function getOnboardingLesson(key: string) {
  return Object.hasOwn(onboardingLessons,key) ? onboardingLessons[key as keyof typeof onboardingLessons] : undefined;
}
`;
  }
  return source;
}
