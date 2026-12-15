// GET /api/inspiration  the texts and drawings shown after a finished training ("reveal the secret").
// Public: the texts are public domain or written for OhMyBody, and the drawings are original.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { getOrigin } = require('../lib/data');

const DATA = JSON.parse(readFileSync(join(process.cwd(), 'data/inspiration.json'), 'utf8'));

module.exports = (req, res) => {
  const origin = getOrigin(req);
  res.status(200).json({
    version: DATA.version,
    quotes: DATA.quotes,
    art: DATA.art.map(a => ({ id: a.id, title: a.title, url: `${origin}/images/inspiration/${a.file}` })),
  });
};
