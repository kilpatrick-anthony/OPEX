'use server';

import { redirect } from 'next/navigation';
import { getHrActor, getHrPerson, manages } from '@/lib/hrAccess';
import { formId, isDate, textField } from '@/lib/peopleDevelopmentDb';
import { canOwnComplianceItem, listComplianceOwners, workflowsDatabase } from '@/lib/hrWorkflowsDb';
import { complianceExceptions, type ComplianceRecord } from '@/lib/hrWorkflows';
import { dublinDate } from '@/lib/hrTypes';

export async function saveComplianceFollowup(form: FormData) {
  const actor = await getHrActor();
  const personId = formId(textField(form, 'person'));
  const key = textField(form, 'item');
  const due = textField(form, 'due');
  const ownerId = formId(textField(form, 'owner'));
  const location = formId(textField(form, 'location'));
  const path = `/hr/compliance?${location ? `location=${location}&` : ''}${form.get('test') === '1' ? 'test=1&' : ''}result=`;
  if (!actor || !personId || !ownerId || !isDate(due)) redirect(path + 'error');
  const person = await getHrPerson(actor, personId);
  if (!person || person.archived_at || !manages(actor, person)) redirect(path + 'error');

  const sql = await workflowsDatabase();
  const [records, owners] = await Promise.all([
    sql`SELECT id,kind,title,status,due_date::text FROM hr_records WHERE person_id=${personId}
      AND kind IN ('requirement','training','permit')`,
    listComplianceOwners(sql, actor),
  ]);
  if (!complianceExceptions(records as ComplianceRecord[], dublinDate()).some((item) => item.key === key) ||
      !owners.some((owner) => owner.id === ownerId && canOwnComplianceItem(owner, person.store_id))) redirect(path + 'error');

  await sql`
    WITH saved AS (
      INSERT INTO hr_compliance_followups (person_id,item_key,owner_id,due)
      VALUES (${personId},${key},${ownerId},${due})
      ON CONFLICT (person_id,item_key) DO UPDATE SET owner_id=excluded.owner_id,due=excluded.due
      RETURNING person_id
    )
    INSERT INTO hr_events (person_id,actor,event)
    SELECT person_id,${actor.id},'Compliance follow-up assigned' FROM saved
  `;
  redirect(path + 'saved');
}
