// Run from the repository root. Test-only dependencies can be isolated with
// npm install --prefix /tmp/oaker-test-deps esbuild@0.28.2 @electric-sql/pglite@0.6.4
// NODE_PATH=/tmp/oaker-test-deps/node_modules node scripts/test-action-plans.cjs
// This runs the actual schema, queries and route handlers in memory.
// The SMTP failure on the first reminder is intentional.
const es = require('esbuild'),
  { PGlite } = require('@electric-sql/pglite'),
  assert = require('assert/strict');
const db = new PGlite();
const sql = async (parts, ...params) =>
  sql.query(
    parts.reduce((a, b, i) => a + '$' + i + b),
    params,
  );
sql.query = async (q, p) => (await db.query(q, p)).rows;
global.sql = sql;
global.uid = 1;
global.messages = [];
process.env.DATABASE_URL = 'mock';
process.env.SMTP_USER = 'test@example.org';
(async () => {
  const bundle = await es.build({
    stdin: {
      contents:
        "export * from './lib/db';export * from './lib/actionMail';export * from './app/api/oaker/actions/route';export {GET as cron} from './app/api/reports/oaker-actions/route'",
      resolveDir: process.cwd(),
    },
    write: false,
    bundle: true,
    platform: 'node',
    packages: 'external',
    plugins: [
      {
        name: 'mock',
        setup(b) {
          b.onResolve(
            {
              filter:
                /^(next-auth\/next|@\/lib\/authOptions|@neondatabase\/serverless|@\/lib\/mailCompany|@\/lib\/oakerTransport)$/,
            },
            (args) => ({ path: args.path, namespace: 'mock' }),
          );
          b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
            contents: `export const mailCompany=async()=>({name:"Example",oaker:"Standards"});export const portalAddress=()=>"https://team.example.org";export const authOptions={};export const getServerSession=async()=>({user:{id:global.uid}});export const neon=()=>global.sql;export const getTransport=()=>({sendMail:async msg=>{if(global.fail===msg.to.address)throw Error('fake');global.messages.push(msg);return {accepted:[msg.to.address]}}})`,
          }));
        },
      },
    ],
  });
  const m = {};
  new Function('module', 'require', bundle.outputFiles[0].text)(
    {
      set exports(value) {
        Object.assign(m, value);
      },
    },
    require,
  );
  await m.actionDatabase();
  await db.exec(`insert into stores(id,name) values(101,'Cork'),(102,'Arnotts');
insert into users(id,name,email,password,role,storeid,isofficialoakerchecker) values
(1,'Director','director@example.org','x','director',null,false),
(2,'Store','cork@example.org','x','manager',101,false),
(3,'Other','arnotts@example.org','x','manager',102,false),
(4,'Checker','checker@example.org','x','employee',null,true);`);
  const get = async () => (await m.GET()).json();
  const post = async (body, status = 200) => {
    let res = await m.POST(new Request('http://local/', { method: 'POST', body: JSON.stringify(body) }));
    let data = await res.json();
    assert.equal(res.status, status, JSON.stringify(data));
    return data;
  };
  const create = {
    store: 101,
    title: 'Repair door',
    text: 'Check seal',
    priority: 'High',
    target: '2027-01-14',
    owner: 'Sam',
    photos: [],
  };
  const check = {
    storeId: 101,
    userId: 4,
    checkerName: 'Pat',
    mode: 'express',
    score: 2,
    maxScore: 4,
    percentage: 50,
    rating: 'Red',
    responses: ['no', 'capex', 'yes', 'not_applicable'].map((answer, i) => ({
      questionId: i + 1,
      section: 'Kitchen',
      standard: 'Test ' + i,
      weighting: 1,
      answer,
      comments: 'Feedback',
      photos: [],
    })),
  };
  const photo = async () =>
    '/api/oaker/photos?id=' + (await m.saveOakerPhoto(global.uid, Buffer.from('example')));
  // A check cannot attach another user's draft photo.
  check.responses[0].photos = [await photo()];
  assert.equal(await m.createOakerInspection(check), null);
  assert.equal((await get()).actions.length, 0);
  global.uid = 4;
  check.responses[0].photos = [await photo()];
  await m.createOakerInspection(check);
  const original = (await get()).actions;
  assert.equal(original.length, 2);
  assert.equal(original[0].history[0].photos.length, 1);
  assert.equal(original[0].history[0].by, 'Pat');
  assert.equal((await m.dispatchActions(101)).sent, 1);
  assert.equal(messages[0].to.address, 'cork@example.org');
  assert.match(messages[0].subject, /^Standards/);
  assert.ok(messages[0].text.includes('https://team.example.org/oaker/actions'));
  assert.match(messages[0].subject, /\(2\)/);
  assert.equal((await m.dispatchActions()).sent, 0);
  global.uid = 4;
  check.responses[0].photos = [await photo()];
  await m.createOakerInspection({ ...check, mode: 'experience' });
  let plan = await get();
  assert.equal(plan.actions.length, 2);
  assert.equal(plan.actions[0].failures, 2);
  assert.equal(plan.actions[0].created, original[0].created);
  global.uid = 3;
  assert.equal((await get()).actions.length, 0);
  await post(create, 403);
  global.uid = 2;
  await post(create, 403);
  const update = async (a, status, text = '', code = 200, photos = []) =>
    post({ ...a, status, text, photos }, code);
  const find = async (kind) => (await get()).actions.find((a) => a.kind === kind);
  const before = await find('capex');
  await update(before, 'investment', 'Need funds');
  await update(before, 'progress', 'stale revision', 409);
  await update(await find('no'), 'review', '', 400);
  await update(await find('no'), 'review', 'Fixed');
  await update(await find('no'), 'resolved', '', 403);
  global.uid = 4;
  await update(await find('no'), 'progress', '', 400);
  await update(await find('no'), 'progress', 'Please add a photo');
  global.uid = 2;
  let proof = await photo();
  await update(await find('no'), 'review', 'Fixed again', 200, [proof]);
  assert.equal(await m.getOakerPhoto(proof.split('=')[1], { userId: 3 }), null);
  assert.ok(await m.getOakerPhoto(proof.split('=')[1], { userId: 4 }));
  global.uid = 1;
  await update(await find('no'), 'resolved', 'Approved');
  await post({ ...create, photos: [await photo()] });
  assert.equal((await get()).actions.length, 3);
  assert.equal((await find('adhoc')).owner, 'Sam');
  await db.exec("update oaker_actions set created=now()-interval '13 days'");
  assert.equal((await m.dispatchActions()).sent, 0);
  await db.exec("update oaker_actions set created=now()-interval '14 days'");
  global.fail = 'director@example.org';
  assert.deepEqual(await m.dispatchActions(), { sent: 1, failed: 1 });
  global.fail = null;
  await db.exec("update oaker_action_mail set claimed=now()-interval '20 minutes'");
  assert.deepEqual(await m.dispatchActions(), { sent: 1, failed: 0 });
  assert.match(messages.at(-1).subject, /Two-week reminder \(2\)/);
  assert.equal((await m.dispatchActions()).sent, 0);
  await db.exec("update oaker_actions set created=now()-interval '28 days'");
  assert.equal((await m.dispatchActions()).sent, 2);
  assert.match(messages.at(-1).subject, /Final warning \(2\)/);
  assert.equal((await m.dispatchActions()).sent, 0);
  // A later failure after resolution starts a new escalation period.
  check.responses[0].photos = [];
  await m.createOakerInspection(check);
  assert.equal((await get()).actions.filter((a) => a.kind === 'no').length, 2);
  assert.equal((await find('no')).failures, 1);
  const remove = async ({ id, store, revision }, expected) => {
    const result = await m.DELETE(new Request('http://local/', {
      method: 'DELETE',
      body: JSON.stringify({ id, store, revision }),
    }));
    assert.equal(result.status, expected);
  };
  const adhoc = await find('adhoc');
  const resolved = (await get()).actions.find(a => a.resolved);
  for (global.uid of [2, 3, 4]) {
    assert.equal((await get()).canDelete, false);
    await remove(adhoc, 403);
  }
  global.uid = 1;
  assert.equal((await get()).canDelete, true);
  await remove({ ...adhoc, revision: adhoc.revision + 1 }, 409);
  await remove({ ...adhoc, store: 102 }, 409);
  await remove(adhoc, 200);
  assert.equal(await find('adhoc'), undefined);
  assert.equal((await sql.query('select * from oaker_action_mail where action=$1', [adhoc.id])).length, 0);
  assert.equal(await m.getOakerPhoto(adhoc.history[0].photos[0].split('=')[1], { userId: 1 }), null);
  assert.ok(await m.getOakerPhoto(proof.split('=')[1], { userId: 1 }));
  await db.exec(`insert into users(id,name,email,password,role)
    values (5,'Admin','admin@example.org','x','super_admin')`);
  global.uid = 5;
  assert.equal((await get()).canDelete, true);
  await remove(resolved, 200);
  assert.equal(await m.getOakerPhoto(proof.split('=')[1], { userId: 5 }), null);
  const source = resolved.history[0];
  assert.ok(await m.getOakerPhoto(source.photos[0].split('=')[1], { inspectionId: source.inspection }));
  assert.ok(await m.getOakerInspectionById(source.inspection));
  assert.equal((await get()).actions.length, 2);
  await db.exec('update stores set isactive=false where id=101');
  assert.equal((await m.dispatchActions()).sent, 0);
  assert.equal((await get()).actions.length, 0);
  assert.equal((await m.cron(new Request('http://local'))).status, 401);
  console.log('PASS full workflow, evidence, permissions, delays, mail retry, deletion, archived stores');
  await db.close();
})().catch((e) => {
  console.error(e.message, e.stack.slice(0, 600), e.query?.slice(0, 500));
  process.exit(1);
});
