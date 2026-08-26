const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const WORKOUTS = JSON.parse(readFileSync(join(process.cwd(), 'data/workouts.json'), 'utf8'));

module.exports = (req, res) => {
  const type = req.query.type || '';
  const category = req.query.category || '';

  let items = WORKOUTS;
  if (type) items = items.filter(w => w.type === type);
  if (category) items = items.filter(w => w.category === category);

  const summaries = items.map(w => ({
    id: w.id,
    title: w.title || w.name,
    name: w.name,
    type: w.type || 'workout',
    category: w.category || '',
    body_part: w.body_part,
    durationMinutes: w.durationMinutes,
    work_seconds: w.work_seconds,
    rest_seconds: w.rest_seconds,
    exercise_count: (w.exercises?.length || w.exercise_ids?.length || 0),
    total_seconds: (w.exercise_ids?.length || 0) * ((w.work_seconds || 0) + (w.rest_seconds || 0)),
    videoUrl: w.videoUrl || '',
    notes: w.notes || '',
    color: w.color || '#F0F2F5',
    createdAt: w.createdAt,
  }));

  res.status(200).json({ count: summaries.length, workouts: summaries });
};
