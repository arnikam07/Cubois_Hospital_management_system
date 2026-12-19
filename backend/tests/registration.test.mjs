import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { registerUser, clinicalRoles, resourceRoles } from '../src/registration.mjs';

const data = { email: ' nurse@example.test ', password: 'TestPassword!123', full_name: ' Test Nurse ', role: 'TRIAGE_NURSE', zone_id: '2' };
test('registration saves a hashed password and matching staff profile', async () => {
  const writes = [];
  const q = async (sql, ...args) => {
    if (sql.startsWith('SELECT')) return [{id: 2}];
    writes.push({sql, args});
    return {insertId: 12};
  };
  assert.deepEqual(await registerUser(q, data, clinicalRoles, p => bcrypt.hash(p, 4)), {ok: true});
  assert.equal(writes[0].args[0], 'nurse@example.test');
  assert.equal(await bcrypt.compare(data.password, writes[0].args[1]), true);
  assert.equal(writes[0].args[2], 'TRIAGE_NURSE');
  assert.deepEqual(writes[1].args, [12, 'Test Nurse', 'NURSE', 2]);
});
test('registration rejects invalid roles, passwords, email and inactive zones before writes', async () => {
  const q = async sql => { assert.ok(sql.startsWith('SELECT')); return []; };
  for (const changes of [{role:'UNKNOWN'}, {role:'ADMIN'}, {password:'short'}, {password:'🙂'.repeat(30)}, {email:'invalid'}, {zone_id: '2'}]) {
    await assert.rejects(registerUser(q, {...data,...changes}, clinicalRoles, () => assert.fail('must not hash')), {status:400});
  }
});
test('duplicate email reports a conflict and never creates a staff record', async () => {
  let writes = 0;
  const q = async sql => {
    if (sql.startsWith('SELECT')) return [{id:2}];
    writes++;
    throw Object.assign(new Error('duplicate'), {code:'ER_DUP_ENTRY'});
  };
  await assert.rejects(registerUser(q, data, resourceRoles, async () => 'hash'), {status:409});
  assert.equal(writes, 1);
});
