// GET /api/mine            the owner's own exercises (added from the OhMyBody app)
// GET /api/mine?id=my-...  one of them
// Filters like /api/exercises: name, bodyPart, equipment. Needs "Authorization: Bearer <ADMIN_TOKEN>".
// Never cached, so the list is never handed to anyone else.
const { customExercises, findCustom, paginate, parseLimit, parseOffset, queryParams } = require('../lib/data');
const { checkAuth } = require('../lib/auth');
const { blobEnabled } = require('../lib/custom');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!checkAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!blobEnabled()) return res.status(200).json(paginate([], 50, 0));

  const params = queryParams(req);
  const id = params.get('id');
  if (id) {
    const item = await findCustom(id);
    return item ? res.status(200).json(item) : res.status(404).json({ error: 'not_found', id });
  }

  const name = (params.get('name') || params.get('q') || '').toLowerCase().trim();
  const bodyPart = (params.get('bodyPart') || params.get('body_part') || '').toLowerCase();
  const equipment = (params.get('equipment') || '').toLowerCase();
  let items = await customExercises();
  if (name) items = items.filter(ex => ex.name.toLowerCase().includes(name));
  if (bodyPart) items = items.filter(ex => ex.body_part === bodyPart);
  if (equipment) items = items.filter(ex => ex.equipment === equipment);
  return res.status(200).json(paginate(items, parseLimit(params.get('limit'), 200, 1000), parseOffset(params.get('offset'))));
};
