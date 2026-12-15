const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const EXERCISES = JSON.parse(readFileSync(join(process.cwd(), 'data/exercises.en.json'), 'utf8'));
const BY_ID = new Map(EXERCISES.map(ex => [ex.id, ex]));

function getOrigin(req) {
  const host = req.headers.host || 'localhost:3000';
  return process.env.PUBLIC_BASE_URL || `https://${host}`;
}

// Relative media paths (the bundled library) get the request origin;
// absolute URLs (exercises stored in Vercel Blob) pass through unchanged.
function absoluteMedia(value, origin) {
  if (!value) return '';
  return /^https?:\/\//i.test(value) ? value : `${origin}/${value}`;
}

function withAbsoluteMedia(ex, origin) {
  return {
    ...ex,
    image: absoluteMedia(ex.image, origin),
    gif_url: absoluteMedia(ex.gif_url, origin),
  };
}

// The public library: only the bundled exercises. Exercises added from the OhMyBody app
// are private and are served by /api/mine to the owner only.
async function allExercises() {
  return EXERCISES;
}

async function findExercise(id) {
  return BY_ID.get(id) || null;
}

// The owner's own exercises (newest first). Only call this after checking the token.
async function customExercises() {
  const { loadCustom } = require('./custom');
  return loadCustom();
}

async function findCustom(id) {
  if (!String(id).startsWith('my-')) return null;
  return (await customExercises()).find(item => item.id === id) || null;
}

function paginate(items, limit, offset) {
  return {
    total: items.length,
    limit,
    offset,
    count: Math.min(limit, Math.max(items.length - offset, 0)),
    items: items.slice(offset, offset + limit),
  };
}

function parseLimit(v, def = 50, max = 200) {
  const n = parseInt(v || '', 10);
  return Math.min(Math.max(Number.isFinite(n) ? n : def, 1), max);
}

function parseOffset(v) {
  const n = parseInt(v || '', 10);
  return Math.max(Number.isFinite(n) ? n : 0, 0);
}

function parseBool(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return null;
}

function queryParams(req) {
  const host = req.headers.host || 'localhost:3000';
  return new URL(req.url || '/', `https://${host}`).searchParams;
}

function pathParam(req, key) {
  const raw = req.query[key];
  const val = Array.isArray(raw) ? raw[0] : raw;
  return decodeURIComponent(String(val || '')).toLowerCase().trim();
}

module.exports = {
  EXERCISES,
  BY_ID,
  allExercises,
  findExercise,
  customExercises,
  findCustom,
  getOrigin,
  withAbsoluteMedia,
  paginate,
  parseLimit,
  parseOffset,
  parseBool,
  queryParams,
  pathParam,
};
