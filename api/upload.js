// POST   /api/upload            add an exercise with a GIF (from the OhMyBody app)
// DELETE /api/upload?id=my-...  remove one of those exercises
// Both need "Authorization: Bearer <ADMIN_TOKEN>".
const { PREFIX, EXERCISE_PREFIX, blobEnabled, clearCache } = require('../lib/custom');

const MAX_GIF_BYTES = 3.2 * 1024 * 1024;   // request bodies on Vercel stop at 4.5 MB
const MAX_IMAGE_BYTES = 400 * 1024;

const BODY_PART_TO_REGION = {
  'back': 'Upper Body', 'chest': 'Upper Body', 'shoulders': 'Upper Body',
  'upper arms': 'Upper Body', 'lower arms': 'Upper Body', 'neck': 'Upper Body',
  'upper legs': 'Lower Body', 'lower legs': 'Lower Body',
  'waist': 'Core', 'cardio': 'Full Body',
};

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

const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const decode = b64 => Buffer.from(String(b64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!checkAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
  if (!blobEnabled()) return res.status(503).json({ error: 'Blob storage is not connected to this project' });

  const { put, del, list } = require('@vercel/blob');

  try {
    if (req.method === 'DELETE') {
      const url = new URL(req.url, `http://${req.headers.host}`);
      const id = text(url.searchParams.get('id'), 60);
      if (!/^my-[a-z0-9]+$/.test(id)) return res.status(400).json({ error: 'A valid id is required' });
      const paths = [`${EXERCISE_PREFIX}${id}.json`, `${PREFIX}gifs/${id}.gif`, `${PREFIX}images/${id}.jpg`];
      const found = [];
      for (const pathname of paths) {
        const page = await list({ prefix: pathname, limit: 1 });
        const hit = page.blobs.find(b => b.pathname === pathname);
        if (hit) found.push(hit.url);
      }
      if (!found.length) return res.status(404).json({ error: 'Not found', id });
      await del(found);
      clearCache();
      return res.status(200).json({ deleted: id });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const body = await readBody(req);
    const name = text(body.name, 120);
    if (!name) return res.status(400).json({ error: 'name is required' });
    if (!body.gif) return res.status(400).json({ error: 'gif (base64) is required' });

    const gif = decode(body.gif);
    if (gif.length < 6 || gif.subarray(0, 3).toString('latin1') !== 'GIF') {
      return res.status(400).json({ error: 'gif is not a GIF file' });
    }
    if (gif.length > MAX_GIF_BYTES) return res.status(413).json({ error: 'GIF is too large', max_bytes: MAX_GIF_BYTES });

    const id = `my-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const options = { access: 'public', addRandomSuffix: false, cacheControlMaxAge: 31536000 };

    const gifBlob = await put(`${PREFIX}gifs/${id}.gif`, gif, { ...options, contentType: 'image/gif' });

    let imageUrl = '';
    if (body.image) {
      const image = decode(body.image);
      if (image.length > 0 && image.length <= MAX_IMAGE_BYTES) {
        const imageBlob = await put(`${PREFIX}images/${id}.jpg`, image, { ...options, contentType: 'image/jpeg' });
        imageUrl = imageBlob.url;
      }
    }

    const bodyPart = text(body.body_part, 40).toLowerCase();
    const instructions = text(body.instructions, 2000);
    const sourceUrl = /^https?:\/\//i.test(String(body.source_url || '')) ? text(body.source_url, 500) : '';
    const item = {
      id,
      name: name.toLowerCase(),
      category: bodyPart,
      body_part: bodyPart,
      body_region: BODY_PART_TO_REGION[bodyPart] || 'Full Body',
      equipment: text(body.equipment, 40).toLowerCase() || 'body weight',
      target: text(body.target, 60).toLowerCase(),
      muscle_group: '',
      secondary_muscles: [],
      instructions,
      instruction_steps: instructions ? instructions.split(/\n+/).map(s => s.trim()).filter(Boolean) : [],
      media_id: id,
      image: imageUrl,
      gif_url: gifBlob.url,
      video_url: '',
      explanation_url: '',
      attribution: sourceUrl ? `Source: ${sourceUrl}` : '© katya.nownow',
      source_url: sourceUrl,
      has_media: true,
      has_video: false,
      classification: 'Custom',
      difficulty: text(body.difficulty, 30),
      mechanics: '',
      custom: true,
      created_at: new Date().toISOString(),
    };

    await put(`${EXERCISE_PREFIX}${id}.json`, JSON.stringify(item), {
      access: 'public', addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60,
    });
    clearCache();
    return res.status(201).json(item);
  } catch (err) {
    console.error('[upload]', err);
    return res.status(500).json({ error: err.message });
  }
};
