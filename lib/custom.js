// Exercises added from the OhMyBody app. They live in Vercel Blob, one JSON
// file per exercise, because the deployed filesystem is read-only.
// Everything stays under the PREFIX: the Blob store is shared with other projects.
const PREFIX = 'ohmybody/';
const EXERCISE_PREFIX = `${PREFIX}exercises/`;
const CACHE_MS = 15000;

let cache = { at: 0, items: [] };

function blobEnabled() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

async function loadCustom({ force = false } = {}) {
  if (!blobEnabled()) return [];
  if (!force && Date.now() - cache.at < CACHE_MS) return cache.items;
  try {
    const { list } = require('@vercel/blob');
    const blobs = [];
    let cursor;
    do {
      const page = await list({ prefix: EXERCISE_PREFIX, limit: 1000, cursor });
      blobs.push(...page.blobs);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);

    const items = (await Promise.all(blobs.map(async blob => {
      try {
        const r = await fetch(blob.url, { cache: 'no-store' });
        return r.ok ? await r.json() : null;
      } catch {
        return null;
      }
    }))).filter(item => item && item.id && item.name);

    items.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    cache = { at: Date.now(), items };
    return items;
  } catch (err) {
    console.error('[custom] load failed', err);
    return cache.items;
  }
}

function clearCache() {
  cache = { at: 0, items: [] };
}

module.exports = { PREFIX, EXERCISE_PREFIX, blobEnabled, loadCustom, clearCache };
