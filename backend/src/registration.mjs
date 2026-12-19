export const clinicalRoles = ['TRIAGE_NURSE', 'CHARGE_NURSE', 'DOCTOR'];
export const resourceRoles = [...clinicalRoles, 'COORDINATOR', 'ADMIN'];

function requireValue(valid, message, status = 400) {
  if (!valid) throw Object.assign(new Error(message), { status });
}

export async function registrationOptions(q, roles) {
  return { roles, zones: await q('SELECT id,name FROM zones WHERE is_active=1 ORDER BY name') };
}

// The caller supplies a transaction so users and staff are created together.
export async function registerUser(q, data, roles, hashPassword) {
  const { email, password, full_name, role, zone_id } = data || {};
  requireValue(typeof email === 'string' && email.trim().length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()), 'Enter a valid email address.');
  requireValue(typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password) <= 72, 'Password must be at least 8 characters and no more than 72 bytes.');
  requireValue(typeof full_name === 'string' && full_name.trim().length > 0 && full_name.trim().length <= 150, 'Enter your full name (up to 150 characters).');
  requireValue(roles.includes(role), 'Choose a supported role.');
  requireValue(/^[1-9]\d*$/.test(String(zone_id)), 'Choose an active zone.');
  const [zone] = await q('SELECT id FROM zones WHERE id=? AND is_active=1', zone_id);
  requireValue(zone, 'Choose an active zone.');
  const hash = await hashPassword(password);
  try {
    const result = await q('INSERT INTO users(email,password_hash,role,is_active,created_at) VALUES(?,?,?,1,NOW())', email.trim(), hash, role);
    await q('INSERT INTO staff(user_id,full_name,staff_type,zone_id) VALUES(?,?,?,?)', result.insertId, full_name.trim(), role === 'DOCTOR' ? 'DOCTOR' : 'NURSE', zone.id);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw Object.assign(new Error('This email is already registered. Please sign in.'), { status: 409 });
    throw error;
  }
  return { ok: true };
}
