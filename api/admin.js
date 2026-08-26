const fs = require('node:fs');
const path = require('node:path');

const DATA = path.join(process.cwd(), 'data');

const readJSON = f => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const writeJSON = (f, d) => fs.writeFileSync(path.join(DATA, f), JSON.stringify(d, null, 2));

function checkAuth(req) {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return false;
  return (req.headers.authorization || '').replace(/^Bearer\s+/, '') === token;
}

async function readBody(req) {
  if (['GET', 'DELETE', 'OPTIONS'].includes(req.method)) return {};
  return new Promise(resolve => {
    let buf = '';
    req.on('data', c => { buf += c; });
    req.on('end', () => { try { resolve(JSON.parse(buf || '{}')); } catch { resolve({}); } });
  });
}

function nextFfId(data) {
  const max = Math.max(0, ...data
    .map(e => e.id?.match(/^ff-(\d+)$/)?.[1])
    .filter(Boolean)
    .map(Number));
  return `ff-${String(max + 1).padStart(4, '0')}`;
}

const EXERCISE_DEFAULTS = {
  name: '', category: '', body_part: '', body_region: '', equipment: '',
  target: '', muscle_group: '', secondary_muscles: [], instructions: '',
  instruction_steps: [], media_id: '', image: '', gif_url: '', video_url: '',
  explanation_url: '', attribution: '', has_media: false, classification: '',
  difficulty: '', mechanics: '', laterality: '', force_type: '', posture: '',
  grip: '', movement_patterns: [], planes_of_motion: [],
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!checkAuth(req)) return res.status(401).json({ error: 'Unauthorized' });

  const url = new URL(req.url, `http://${req.headers.host}`);
  const resource = url.searchParams.get('resource') || '';
  const id = url.searchParams.get('id') || '';
  const body = await readBody(req);

  try {
    // ── EXERCISES ────────────────────────────────────────────────
    if (resource === 'exercises') {
      let data = readJSON('exercises-functional.json');

      if (req.method === 'GET') {
        if (id) {
          const item = data.find(e => e.id === id);
          return item ? res.json(item) : res.status(404).json({ error: 'Not found' });
        }
        const q = (url.searchParams.get('q') || '').toLowerCase();
        const bodyPart = url.searchParams.get('body_part') || '';
        const media = url.searchParams.get('media') || '';
        const limit = Math.min(+(url.searchParams.get('limit') || 50), 500);
        const offset = +(url.searchParams.get('offset') || 0);

        let items = data;
        if (q) items = items.filter(e => e.name?.toLowerCase().includes(q));
        if (bodyPart) items = items.filter(e => e.body_part === bodyPart);
        if (media === 'gif')     items = items.filter(e => e.gif_url);
        if (media === 'youtube') items = items.filter(e => !e.gif_url && e.video_url);
        if (media === 'none')    items = items.filter(e => !e.gif_url && !e.video_url);

        return res.json({ total: items.length, limit, offset, items: items.slice(offset, offset + limit) });
      }

      if (req.method === 'PUT' && id) {
        const idx = data.findIndex(e => e.id === id);
        if (idx < 0) return res.status(404).json({ error: 'Not found' });
        const updated = { ...data[idx], ...body, id };
        updated.has_media = Boolean(updated.gif_url);
        data[idx] = updated;
        writeJSON('exercises-functional.json', data);
        return res.json(updated);
      }

      if (req.method === 'POST') {
        const newId = nextFfId(data);
        const item = { ...EXERCISE_DEFAULTS, ...body, id: newId };
        item.has_media = Boolean(item.gif_url);
        data.push(item);
        writeJSON('exercises-functional.json', data);
        return res.status(201).json(item);
      }

      return res.status(405).json({ error: 'Method not allowed' });
    }

    // ── WORKOUTS ─────────────────────────────────────────────────
    if (resource === 'workouts') {
      let data = readJSON('workouts.json');

      if (req.method === 'GET') {
        if (id) {
          const item = data.find(w => w.id === id);
          return item ? res.json(item) : res.status(404).json({ error: 'Not found' });
        }
        // Filtering
        const type = url.searchParams.get('type') || '';
        const category = url.searchParams.get('category') || '';
        const q = (url.searchParams.get('q') || '').toLowerCase();
        let items = data;
        if (type) items = items.filter(w => w.type === type);
        if (category) items = items.filter(w => w.category === category);
        if (q) items = items.filter(w => w.name?.toLowerCase().includes(q));
        return res.json({ total: items.length, items });
      }

      if (req.method === 'PUT' && id) {
        const idx = data.findIndex(w => w.id === id);
        if (idx < 0) return res.status(404).json({ error: 'Not found' });
        data[idx] = { ...data[idx], ...body, id };
        writeJSON('workouts.json', data);
        return res.json(data[idx]);
      }

      if (req.method === 'POST') {
        if (!body.id) return res.status(400).json({ error: 'id is required' });
        if (data.find(w => w.id === body.id)) return res.status(409).json({ error: `Workout "${body.id}" already exists` });
        const item = {
          type: 'workout', category: '', description: '', video_url: '',
          work_seconds: 45, rest_seconds: 15, exercise_ids: [],
          ...body,
        };
        data.push(item);
        writeJSON('workouts.json', data);
        return res.status(201).json(item);
      }

      if (req.method === 'DELETE' && id) {
        const idx = data.findIndex(w => w.id === id);
        if (idx < 0) return res.status(404).json({ error: 'Not found' });
        const [removed] = data.splice(idx, 1);
        writeJSON('workouts.json', data);
        return res.json({ deleted: removed });
      }

      return res.status(405).json({ error: 'Method not allowed' });
    }

    // ── MAIN EXERCISES (read-only, for GIF matching) ──────────────
    if (resource === 'main-exercises' && req.method === 'GET') {
      const main = readJSON('exercises.json');
      const q = (url.searchParams.get('q') || '').toLowerCase();
      if (!q) return res.json({ items: [] });
      const items = main
        .filter(e => e.name?.toLowerCase().includes(q))
        .slice(0, 20)
        .map(({ id, name, gif_url, image, media_id, attribution }) =>
          ({ id, name, gif_url, image, media_id, attribution }));
      return res.json({ items });
    }

    // ── UPLOAD (base64 GIF or image) ──────────────────────────────
    if (resource === 'upload' && req.method === 'POST') {
      const { filename, data: b64, mediaType } = body;
      if (!filename || !b64) return res.status(400).json({ error: 'filename and data required' });

      const ext = path.extname(filename).toLowerCase();
      if (!['.gif', '.jpg', '.jpeg', '.png'].includes(ext)) {
        return res.status(400).json({ error: 'Unsupported file type' });
      }

      const dir = ext === '.gif' ? 'videos' : 'images';
      const safe = path.basename(filename);
      const destPath = path.join(process.cwd(), dir, safe);

      // Guard against path traversal
      if (!destPath.startsWith(path.join(process.cwd(), dir) + path.sep) &&
          destPath !== path.join(process.cwd(), dir, safe)) {
        return res.status(400).json({ error: 'Invalid filename' });
      }

      const base64Data = b64.replace(/^data:[^;]+;base64,/, '');
      fs.writeFileSync(destPath, Buffer.from(base64Data, 'base64'));

      return res.json({ path: `${dir}/${safe}` });
    }

    res.status(400).json({ error: 'Unknown resource. Use ?resource=exercises|workouts|main-exercises|upload' });
  } catch (err) {
    console.error('[admin]', err);
    res.status(500).json({ error: err.message });
  }
};
