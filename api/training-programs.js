const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const TRAINING_PROGRAMS = JSON.parse(readFileSync(join(process.cwd(), 'data/training-programs.json'), 'utf8'));

module.exports = (req, res) => {
  const type = req.query.type || '';
  const difficulty = req.query.difficulty || '';

  let items = TRAINING_PROGRAMS;
  if (type) items = items.filter(p => p.type === type);
  if (difficulty) items = items.filter(p => p.difficulty === difficulty);

  const summaries = items.map(p => ({
    id: p.id,
    name: p.name,
    type: p.type,
    description: p.description,
    goal: p.goal,
    difficulty: p.difficulty,
    duration_weeks: p.duration_weeks,
    frequency_per_week: p.frequency_per_week,
    session_duration_minutes: p.session_duration_minutes,
    equipment_needed: p.equipment_needed,
    tags: p.tags,
    phase_count: (p.phases?.length || 0),
    workout_count: (p.workouts?.length || 0),
    has_warm_up: !!p.warm_up,
    created_at: p.created_at,
  }));

  res.status(200).json({ count: summaries.length, training_programs: summaries });
};
