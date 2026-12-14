// POST /api/backup   save a backup of the OhMyBody app's data (workouts, favourites, week plan, skills)
// GET  /api/backup   return the newest backup
// Both need "Authorization: Bearer <ADMIN_TOKEN>". The ten newest backups are kept.
const { PREFIX, blobEnabled } = require('../lib/custom');

const BACKUP_PREFIX = `${PREFIX}backups/`;
const MAX_BYTES = 4 * 1024 * 1024;   // request bodies on Vercel stop at 4.5 MB
const KEEP = 10;

function checkAuth(req) {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return false;
  return (req.headers.authorization || '').replace(/^Bearer\s+/, '') === token;
}

async function readBody(req) {
  try {
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString('utf8') || '{}');
  } catch {
    return {};
  }
  return new Promise(resolve => {
    let buf = '';
    req.on('data', c => { buf += c; });
    req.on('end', () => { try { resolve(JSON.parse(buf || '{}')); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

async function listBackups(list) {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: BACKUP_PREFIX, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!checkAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
  if (!blobEnabled()) return res.status(503).json({ error: 'Blob storage is not connected to this project' });

  const { put, del, list } = require('@vercel/blob');

  try {
    if (req.method === 'GET') {
      const backups = await listBackups(list);
      if (!backups.length) return res.status(404).json({ error: 'No backup yet' });
      const latest = backups[0];
      const response = await fetch(latest.url, { cache: 'no-store' });
      if (!response.ok) return res.status(502).json({ error: 'Could not read the backup' });
      const backup = await response.json();
      return res.status(200).json({ created_at: backup.created_at || latest.uploadedAt, count: backups.length, backup });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const body = await readBody(req);
    if (!body || typeof body.data !== 'object' || body.data === null) {
      return res.status(400).json({ error: 'data is required' });
    }
    const backup = {
      version: Number(body.version) || 1,
      created_at: new Date().toISOString(),
      device: String(body.device || '').slice(0, 80),
      data: body.data,
    };
    const json = JSON.stringify(backup);
    if (Buffer.byteLength(json) > MAX_BYTES) return res.status(413).json({ error: 'Backup is too large', max_bytes: MAX_BYTES });

    // The random suffix keeps the file's address unguessable: the store is public.
    const stamp = backup.created_at.replace(/[:.]/g, '-');
    const saved = await put(`${BACKUP_PREFIX}backup-${stamp}.json`, json, {
      access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60,
    });

    const backups = await listBackups(list);
    const old = backups.slice(KEEP).map(b => b.url);
    if (old.length) await del(old);

    return res.status(201).json({ saved: saved.pathname, created_at: backup.created_at, kept: Math.min(backups.length, KEEP) });
  } catch (err) {
    console.error('[backup]', err);
    return res.status(500).json({ error: err.message });
  }
};
