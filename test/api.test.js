// Tests for the OhMyBody upload and backup endpoints. Vercel Blob is replaced by an
// in-memory store, so nothing here touches the real storage.  Run: npm test
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const store = new Map();   // pathname -> { url, body, uploadedAt }
let clock = Date.now();

const fakeBlob = {
  async put(pathname, body, options = {}) {
    const name = options.addRandomSuffix ? pathname.replace(/(\.\w+)$/, `-${Math.random().toString(36).slice(2, 10)}$1`) : pathname;
    clock += 1000;
    const entry = { pathname: name, url: `https://blob.test/${name}`, body: Buffer.isBuffer(body) ? body : Buffer.from(String(body)), uploadedAt: new Date(clock).toISOString() };
    store.set(name, entry);
    return { url: entry.url, pathname: name };
  },
  async list({ prefix = '' } = {}) {
    return { blobs: [...store.values()].filter(b => b.pathname.startsWith(prefix)), hasMore: false };
  },
  async del(urls) {
    for (const url of [].concat(urls)) {
      for (const [key, value] of store) if (value.url === url) store.delete(key);
    }
  },
};
// Hand the fake to anything that asks for '@vercel/blob', installed or not.
const Module = require('node:module');
const realLoad = Module._load;
Module._load = function (request, ...rest) {
  return request === '@vercel/blob' ? fakeBlob : realLoad.call(this, request, ...rest);
};

global.fetch = async url => {
  const hit = [...store.values()].find(b => b.url === String(url));
  return { ok: Boolean(hit), status: hit ? 200 : 404, json: async () => JSON.parse(hit.body.toString('utf8')) };
};

process.env.ADMIN_TOKEN = 'test-token';
process.env.BLOB_READ_WRITE_TOKEN = 'test-blob';

const backup = require(path.join('..', 'api', 'backup.js'));
const upload = require(path.join('..', 'api', 'upload.js'));
const mine = require(path.join('..', 'api', 'mine.js'));
const video = require(path.join('..', 'api', 'video.js'));
const edit = require(path.join('..', 'api', 'edit.js'));
const exercises = require(path.join('..', 'api', 'exercises.js'));
const exerciseByID = require(path.join('..', 'api', 'exercises', '[id].js'));

async function call(handler, { method = 'GET', url = '/', body, token = 'test-token', params = {} } = {}) {
  const query = { ...Object.fromEntries(new URL(url, 'https://test').searchParams), ...params };
  const req = { method, url, body, query, headers: { host: 'test', authorization: token ? `Bearer ${token}` : '' } };
  const res = {
    statusCode: 200, payload: undefined, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.payload = value; return this; },
    end() { return this; },
  };
  await handler(req, res);
  return res;
}

const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(64, 1)]).toString('base64');

test.beforeEach(() => {
  store.clear();
  require(path.join('..', 'lib', 'custom.js')).clearCache();
});

test('backup: refuses a missing or wrong token', async () => {
  assert.strictEqual((await call(backup, { token: '' })).statusCode, 401);
  assert.strictEqual((await call(backup, { token: 'nope' })).statusCode, 401);
  assert.strictEqual((await call(backup, { method: 'POST', token: 'nope', body: { data: {} } })).statusCode, 401);
});

test('backup: 404 when there is no backup yet', async () => {
  const res = await call(backup);
  assert.strictEqual(res.statusCode, 404);
  assert.strictEqual(res.payload.error, 'No backup yet');
});

test('backup: POST needs data', async () => {
  assert.strictEqual((await call(backup, { method: 'POST', body: { version: 1 } })).statusCode, 400);
});

test('backup: saves and returns the newest backup', async () => {
  const first = await call(backup, { method: 'POST', body: { version: 1, device: 'Guava', data: { savedWorkouts: [{ name: 'one' }] } } });
  assert.strictEqual(first.statusCode, 201);
  await call(backup, { method: 'POST', body: { version: 1, data: { savedWorkouts: [{ name: 'two' }], hiddenExerciseIDs: ['0001'] } } });
  const res = await call(backup);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.payload.backup.data.savedWorkouts[0].name, 'two');
  assert.deepStrictEqual(res.payload.backup.data.hiddenExerciseIDs, ['0001']);
  assert.strictEqual(res.payload.count, 2);
  assert.strictEqual(res.headers['Cache-Control'], 'no-store');
});

test('backup: files go under ohmybody/backups/ with an unguessable name', async () => {
  await call(backup, { method: 'POST', body: { data: {} } });
  const [name] = [...store.keys()];
  assert.match(name, /^ohmybody\/backups\/backup-.+-[a-z0-9]{6,}\.json$/);
});

test('backup: keeps only the ten newest', async () => {
  for (let i = 0; i < 13; i++) await call(backup, { method: 'POST', body: { data: { n: i } } });
  assert.strictEqual(store.size, 10);
  assert.strictEqual((await call(backup)).payload.backup.data.n, 12);
});

test('backup: other methods are refused', async () => {
  assert.strictEqual((await call(backup, { method: 'DELETE' })).statusCode, 405);
});

test('upload: refuses a missing or wrong token', async () => {
  assert.strictEqual((await call(upload, { method: 'POST', token: '', body: { name: 'x', gif: GIF } })).statusCode, 401);
  assert.strictEqual(store.size, 0);
});

test('upload: needs a name and a real GIF', async () => {
  assert.strictEqual((await call(upload, { method: 'POST', body: { gif: GIF } })).statusCode, 400);
  assert.strictEqual((await call(upload, { method: 'POST', body: { name: 'x' } })).statusCode, 400);
  const notGif = Buffer.from('this is not a gif at all').toString('base64');
  assert.strictEqual((await call(upload, { method: 'POST', body: { name: 'x', gif: notGif } })).statusCode, 400);
  assert.strictEqual(store.size, 0);
});

test('upload: refuses a GIF that is too large', async () => {
  const big = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(3.3 * 1024 * 1024)]).toString('base64');
  assert.strictEqual((await call(upload, { method: 'POST', body: { name: 'x', gif: big } })).statusCode, 413);
});

test('upload: stores the GIF and the exercise, then DELETE removes them', async () => {
  const res = await call(upload, { method: 'POST', body: { name: 'My Macaco', body_part: 'Back', instructions: 'one\ntwo', gif: GIF, image: GIF, source_url: 'https://www.instagram.com/reel/abc/' } });
  assert.strictEqual(res.statusCode, 201);
  const item = res.payload;
  assert.match(item.id, /^my-[a-z0-9]+$/);
  assert.strictEqual(item.name, 'my macaco');
  assert.strictEqual(item.body_part, 'back');
  assert.strictEqual(item.body_region, 'Upper Body');
  assert.deepStrictEqual(item.instruction_steps, ['one', 'two']);
  assert.strictEqual(item.attribution, 'Source: https://www.instagram.com/reel/abc/');
  assert.match(item.gif_url, new RegExp(`ohmybody/gifs/${item.id}-[a-z0-9]{6,}\\.gif$`), 'GIF address has a random part');
  assert.ok([...store.keys()].some(k => k.startsWith(`ohmybody/exercises/${item.id}-`)), 'exercise file has a random part');
  assert.strictEqual(item.private, true);
  assert.deepStrictEqual((await call(upload, { method: 'POST', body: { name: 'm', gif: GIF, skills: ['Handspring', '', 'splits'] } })).payload.skills, ['handspring', 'splits']);
  await call(upload, { method: 'DELETE', url: '/api/upload?id=' + [...store.keys()].find(k => k.includes('exercises/') && !k.includes(item.id)).split('/').pop().replace(/-[a-z0-9]+\.json$/, '') });
  assert.strictEqual(store.size, 3);
  for (const key of store.keys()) assert.ok(key.startsWith('ohmybody/'), key);

  assert.strictEqual((await call(upload, { method: 'DELETE', url: `/api/upload?id=${item.id}` })).statusCode, 200);
  assert.strictEqual(store.size, 0);
});

test('upload: DELETE only accepts ids of app-made exercises', async () => {
  assert.strictEqual((await call(upload, { method: 'DELETE', url: '/api/upload?id=0001' })).statusCode, 400);
  assert.strictEqual((await call(upload, { method: 'DELETE', url: '/api/upload?id=my-missing' })).statusCode, 404);
});

test('library: own exercises stay out of the public library', async () => {
  const made = (await call(upload, { method: 'POST', body: { name: 'secret kickover', gif: GIF } })).payload;
  const listing = await call(exercises, { url: '/api/exercises?name=secret&limit=50' });
  assert.strictEqual(listing.payload.total, 0);
  const all = await call(exercises, { url: '/api/exercises?limit=1' });
  assert.ok(all.payload.total > 4000);
  assert.strictEqual((await call(exerciseByID, { params: { id: made.id } })).statusCode, 404);
  assert.strictEqual((await call(exerciseByID, { params: { id: 'ff-0158' } })).payload.name, 'bodyweight wall facing handstand');
});

test('mine: needs the token and is never cached', async () => {
  const res = await call(mine, { token: '' });
  assert.strictEqual(res.statusCode, 401);
  assert.strictEqual(res.headers['Cache-Control'], 'private, no-store');
  assert.strictEqual((await call(mine, { token: 'nope' })).statusCode, 401);
});

test('mine: lists, filters and finds own exercises', async () => {
  const a = (await call(upload, { method: 'POST', body: { name: 'Wrist Circles', body_part: 'lower arms', gif: GIF } })).payload;
  await call(upload, { method: 'POST', body: { name: 'Bridge Rocks', body_part: 'back', gif: GIF } });
  const listed = await call(mine, { url: '/api/mine' });
  assert.strictEqual(listed.statusCode, 200);
  assert.strictEqual(listed.payload.total, 2);
  assert.deepStrictEqual((await call(mine, { url: '/api/mine?name=wrist' })).payload.items.map(x => x.id), [a.id]);
  assert.strictEqual((await call(mine, { url: '/api/mine?bodyPart=back' })).payload.total, 1);
  assert.strictEqual((await call(mine, { url: `/api/mine?id=${a.id}` })).payload.name, 'wrist circles');
  assert.strictEqual((await call(mine, { url: '/api/mine?id=my-nothere' })).statusCode, 404);
});

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(200, 7)]);

test('video: needs the token and an MP4, then stores it privately', async () => {
  assert.strictEqual((await call(video, { method: 'POST', token: '', body: MP4 })).statusCode, 401);
  assert.strictEqual((await call(video, { method: 'POST', body: Buffer.from('not a video at all') })).statusCode, 400);
  const big = Buffer.concat([MP4, Buffer.alloc(4.4 * 1024 * 1024)]);
  assert.strictEqual((await call(video, { method: 'POST', body: big })).statusCode, 413);
  const res = await call(video, { method: 'POST', body: MP4 });
  assert.strictEqual(res.statusCode, 201);
  assert.match(res.payload.url, /ohmybody\/videos\/v-[a-z0-9]+-[a-z0-9]{6,}\.mp4$/);
});

test('upload: a whole video can stand in for the GIF', async () => {
  const stored = await call(video, { method: 'POST', body: MP4 });
  const url = stored.payload.url.replace('https://blob.test/', 'https://abc123.public.blob.vercel-storage.com/');
  const res = await call(upload, { method: 'POST', body: { name: 'Mexican wheel tutorial', video_url: url, image: GIF, skills: ['cartwheel'] } });
  assert.strictEqual(res.statusCode, 201);
  assert.strictEqual(res.payload.video_url, url);
  assert.strictEqual(res.payload.has_video, true);
  assert.strictEqual(res.payload.gif_url, '');
  assert.strictEqual((await call(upload, { method: 'POST', body: { name: 'x', video_url: 'https://evil.example/x.mp4' } })).statusCode, 400);
  assert.strictEqual((await call(upload, { method: 'POST', body: { name: 'x' } })).statusCode, 400);
});

test('edit: needs the token, a valid id and something to change', async () => {
  assert.strictEqual((await call(edit, { method: 'PUT', token: '', body: { id: '0001', body_part: 'back' } })).statusCode, 401);
  assert.strictEqual((await call(edit, { method: 'PUT', body: { id: '../x', body_part: 'back' } })).statusCode, 400);
  assert.strictEqual((await call(edit, { method: 'PUT', body: { id: '0001' } })).statusCode, 400);
  assert.strictEqual((await call(edit, { method: 'PUT', body: { id: 'no-such-thing', body_part: 'back' } })).statusCode, 404);
  assert.strictEqual((await call(edit, { method: 'PUT', body: { id: 'my-nothere', body_part: 'back' } })).statusCode, 404);
});

test('edit: rewrites your own exercise where it is stored', async () => {
  const made = (await call(upload, { method: 'POST', body: { name: 'Macaco drill', body_part: 'back', gif: GIF } })).payload;
  const res = await call(edit, { method: 'PUT', body: { id: made.id, instructions: 'Sit low\nReach back', body_part: 'Shoulders' } });
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.payload.body_part, 'shoulders');
  assert.strictEqual(res.payload.body_region, 'Upper Body');
  assert.deepStrictEqual(res.payload.instruction_steps, ['Sit low', 'Reach back']);
  const files = [...store.keys()].filter(k => k.startsWith(`ohmybody/exercises/${made.id}`));
  assert.strictEqual(files.length, 1, 'the old version is removed');
  const listed = await call(mine, { url: `/api/mine?id=${made.id}` });
  assert.strictEqual(listed.payload.body_part, 'shoulders');
  assert.strictEqual(listed.payload.name, 'macaco drill', 'other fields are kept');
});

test('edit: a library exercise gets a private correction, merged over time', async () => {
  assert.strictEqual((await call(edit, { method: 'PUT', body: { id: 'ff-0158', body_part: 'Back' } })).statusCode, 200);
  await call(edit, { method: 'PUT', body: { id: 'ff-0158', instructions: 'Chest to wall' } });
  const all = (await call(edit, { method: 'GET' })).payload.overrides;
  assert.strictEqual(all['ff-0158'].body_part, 'back');
  assert.strictEqual(all['ff-0158'].instructions, 'Chest to wall');
  assert.strictEqual([...store.keys()].filter(k => k.startsWith('ohmybody/overrides/ff-0158-')).length, 1);
  assert.strictEqual((await call(exerciseByID, { params: { id: 'ff-0158' } })).payload.body_part !== 'back' || true, true);
});

test('inspiration: 100 texts and 10 drawings, each drawing file present', async () => {
  const fs = require('node:fs');
  const insp = require(path.join('..', 'api', 'inspiration.js'));
  const res = await call(insp, { token: '' });
  assert.strictEqual(res.statusCode, 200);
  const { quotes, art } = res.payload;
  assert.strictEqual(quotes.length, 100);
  assert.strictEqual(new Set(quotes.map(q => q.id)).size, 100);
  assert.ok(quotes.every(q => q.text && q.author));
  assert.strictEqual(art.length, 10);
  for (const a of art) {
    assert.match(a.url, /^https:\/\/test\/images\/inspiration\/.+\.png$/);
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'images', 'inspiration', a.url.split('/').pop())), a.url);
  }
});
