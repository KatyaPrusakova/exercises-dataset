const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const TRAINING_PROGRAMS = JSON.parse(readFileSync(join(process.cwd(), 'data/training-programs.json'), 'utf8'));
const BY_ID = new Map(TRAINING_PROGRAMS.map(p => [p.id, p]));

module.exports = (req, res) => {
  const id = String(req.query.id || '');
  const program = BY_ID.get(id);

  if (!program) {
    res.status(404).json({ error: 'not_found', id });
    return;
  }

  res.status(200).json(program);
};
