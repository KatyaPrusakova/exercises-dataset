// PUT /api/edit  {id, instructions?, body_part?}  change an exercise's description or body part.
//   Your own exercises (my-...) are rewritten where they are stored. A library exercise is read-only,
//   so the change is kept as your private correction, which the app applies on top of it.
// GET /api/edit  all corrections, as {overrides: {id: {...}}}.
// Both need "Authorization: Bearer <ADMIN_TOKEN>".
const { PREFIX, EXERCISE_PREFIX, blobEnabled, clearCache } = require('../lib/custom');
const { checkAuth } = require('../lib/auth');
const { findExercise } = require('../lib/data');

const OVERRIDE_PREFIX = `${PREFIX}overrides/`;
const BODY_PART_TO_REGION = {
  'back': 'Upper Body', 'chest': 'Upper Body', 'shoulders': 'Upper Body',
  'upper arms': 'Upper Body', 'lower arms': 'Upper Body', 'neck': 'Upper Body',
  'upper legs': 'Lower Body', 'lower legs': 'Lower Body',
  'waist': 'Core', 'cardio': 'Full Body',
};
const text = (v, max) => String(v ?? '').trim().slice(0, max);

async function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  try { return JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString('utf8') : (req.body || '{}')); } catch { return {}; }
}

async function listAll(list, prefix) {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

// Only the fields that changed, ready to merge into the exercise.
function changes(body) {
  const out = {};
  if (body.instructions !== undefined) {
    out.instructions = text(body.instructions, 4000);
    out.instruction_steps = out.instructions ? out.instructions.split(/\n+/).map(s => s.trim()).filter(Boolean) : [];
  }
  if (body.body_part !== undefined) {
    out.body_part = text(body.body_part, 40).toLowerCase();
    out.body_region = BODY_PART_TO_REGION[out.body_part] || 'Full Body';
  }
  return out;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!checkAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
  if (!blobEnabled()) return res.status(503).json({ error: 'Blob storage is not connected to this project' });
  const { put, del, list } = require('@vercel/blob');

  try {
    if (req.method === 'GET') {
      const blobs = await listAll(list, OVERRIDE_PREFIX);
      const overrides = {};
      await Promise.all(blobs.map(async b => {
        const r = await fetch(b.url, { cache: 'no-store' });
        if (r.ok) {
          const item = await r.json();
          if (item && item.id) overrides[item.id] = item;
        }
      }));
      return res.status(200).json({ overrides });
    }
    if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' });

    const body = await readBody(req);
    const id = text(body.id, 60);
    if (!/^[A-Za-z0-9_-]+$/.test(id)) return res.status(400).json({ error: 'A valid id is required' });
    const change = changes(body);
    if (!Object.keys(change).length) return res.status(400).json({ error: 'Nothing to change: send instructions or body_part' });

    if (id.startsWith('my-')) {
      const blobs = (await listAll(list, `${EXERCISE_PREFIX}${id}`))
        .filter(b => /^(-[A-Za-z0-9]+)?\.json$/.test(b.pathname.slice(`${EXERCISE_PREFIX}${id}`.length)));
      if (!blobs.length) return res.status(404).json({ error: 'not_found', id });
      const current = await (await fetch(blobs[0].url, { cache: 'no-store' })).json();
      const item = { ...current, ...change, updated_at: new Date().toISOString() };
      await put(`${EXERCISE_PREFIX}${id}.json`, JSON.stringify(item), {
        access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
      });
      await del(blobs.map(b => b.url));
      clearCache();
      return res.status(200).json(item);
    }

    if (!(await findExercise(id))) return res.status(404).json({ error: 'not_found', id });
    const old = await listAll(list, `${OVERRIDE_PREFIX}${id}-`);
    let previous = {};
    if (old.length) {
      const r = await fetch(old[0].url, { cache: 'no-store' });
      if (r.ok) previous = await r.json();
    }
    const override = { ...previous, ...change, id, updated_at: new Date().toISOString() };
    await put(`${OVERRIDE_PREFIX}${id}-.json`, JSON.stringify(override), {
      access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
    });
    if (old.length) await del(old.map(b => b.url));
    return res.status(200).json(override);
  } catch (err) {
    console.error('[edit]', err);
    return res.status(500).json({ error: err.message });
  }
};
