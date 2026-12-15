// POST /api/video  the raw bytes of an .mp4 (Content-Type: video/mp4), at most 4.3 MB.
// Stores it under an unguessable name and returns its url, to pass as video_url to /api/upload.
// Needs "Authorization: Bearer <ADMIN_TOKEN>".
const { PREFIX, blobEnabled } = require('../lib/custom');
const { checkAuth } = require('../lib/auth');

const MAX_BYTES = 4.3 * 1024 * 1024;   // request bodies on Vercel stop at 4.5 MB

function readRaw(req) {
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BYTES) { reject(Object.assign(new Error('too large'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function isMP4(buf) {
  return buf.length > 12 && buf.subarray(4, 8).toString('latin1') === 'ftyp';
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!checkAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!blobEnabled()) return res.status(503).json({ error: 'Blob storage is not connected to this project' });
  let video;
  try {
    video = await readRaw(req);
  } catch (err) {
    if (err.code === 413) return res.status(413).json({ error: 'Video is too large', max_bytes: MAX_BYTES });
    throw err;
  }
  if (!isMP4(video)) return res.status(400).json({ error: 'Body is not an MP4 video' });
  if (video.length > MAX_BYTES) return res.status(413).json({ error: 'Video is too large', max_bytes: MAX_BYTES });
  const { put } = require('@vercel/blob');
  const blob = await put(`${PREFIX}videos/v-${Date.now().toString(36)}.mp4`, video, {
    access: 'public', addRandomSuffix: true, contentType: 'video/mp4', cacheControlMaxAge: 31536000,
  });
  return res.status(201).json({ url: blob.url, bytes: video.length });
};
