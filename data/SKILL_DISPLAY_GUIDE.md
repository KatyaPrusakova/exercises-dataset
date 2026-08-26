# Skill Program — Front-End Display Guide

This document describes the `data/skills.json` data structure and how a front-end should render each level of a skill program. Use it as a spec when building the skill/program views.

---

## Data Shape (top-level)

```
skills.json  →  Skill[]
```

Each `Skill` has:

| Field | Type | Display use |
|---|---|---|
| `id` | string | route key (`/skills/:id`) |
| `name` | string | H1 / screen title |
| `type` | `"skill"` | distinguishes from `"program"` in unified lists |
| `description` | string | subtitle / about section |
| `goal` | string | highlight badge or hero callout ("Goal: …") |
| `difficulty` | string | colored pill (`Beginner` / `Intermediate` / `Advanced`) |
| `estimated_weeks` | number | "~26 weeks" below title |
| `sessions_per_week` | number | "3–4 sessions/week" |
| `session_duration_minutes` | number | "~35 min/session" |
| `equipment_needed` | string[] | icon chips in the overview card |
| `tags` | string[] | filter chips |
| `warm_up` | object | see Warm-Up section |
| `phases` | Phase[] | see Phase section |

---

## Screen 1 — Skill Overview Card

Shown in a list/grid of programs. Render one card per skill.

```
┌─────────────────────────────────────────┐
│  [difficulty pill]     [tag chips]       │
│                                          │
│  HANDSTAND PROGRESSION                   │
│  ~26 weeks · 4 sessions/week · 35 min   │
│                                          │
│  Goal: 10-second freestanding handstand  │
│                                          │
│  Equipment: body weight  wall  pull bar  │
│                                          │
│  [  Start Program  ]                     │
└─────────────────────────────────────────┘
```

Fields: `name`, `estimated_weeks`, `sessions_per_week`, `session_duration_minutes`, `goal`, `equipment_needed`, `difficulty`, `tags`.

---

## Screen 2 — Skill Detail / Phase List

Full-screen view of a single skill. Shows all phases as a vertical timeline.

```
← Back

HANDSTAND PROGRESSION                [Intermediate]
~26 weeks · 4 sessions/week · ~35 min/session

[description]

──────────────────────────
PHASE TIMELINE
──────────────────────────

  ● Phase 1  Foundation          Weeks 1–4   ›
  ○ Phase 2  Wall Handstand      Weeks 5–10  ›
  ○ Phase 3  Kick-Up & Balance   Weeks 11–18 ›
  ○ Phase 4  Freestanding        Weeks 19–26 ›

──────────────────────────
```

- Filled dot (●) = current/active phase; empty (○) = locked or future.
- Tapping a phase row opens Screen 3.
- Show the `checkpoint` text below each phase row as a light secondary line.

Data path: `skill.phases[].phase`, `skill.phases[].label`, `skill.phases[].weeks`, `skill.phases[].checkpoint`.

---

## Screen 3 — Phase Detail

Shows one phase: goal, checkpoint, weekly schedule, and session list.

```
← Handstand Progression

Phase 2 · Wall Handstand          Weeks 5–10

Goal:
  Develop correct overhead alignment and
  shoulder endurance through chest-to-wall holds.

Checkpoint to advance:
  ✦ Hold a chest-to-wall handstand for 60 seconds
    with straight body and active shoulders.

Weekly Schedule:
  Mon  →  Session A: Wall Handstand — Skill
  Tue  →  Session B: Wall Handstand — Strength
  Thu  →  Session A: Wall Handstand — Skill
  Fri  →  Session B: Wall Handstand — Strength
  (Wed / Sat / Sun = Rest)

Sessions:
  ┌─────────────────────────────┐
  │ Session A                   │
  │ Wall Handstand — Skill      │
  │ ~35 min   4 exercises       │
  └─────────────────────────────┘
  ┌─────────────────────────────┐
  │ Session B                   │
  │ Wall Handstand — Strength   │
  │ ~33 min   4 exercises       │
  └─────────────────────────────┘
```

Data path:
- `phase.goal` → Goal section
- `phase.checkpoint` → Checkpoint callout (style as a milestone badge)
- `phase.schedule[]` → render 7-day week grid, fill in `session_id` → look up `session.name` from `phase.sessions`; blank days = Rest
- `phase.sessions[]` → Session summary cards (name, estimated_minutes, exercise count = `exercises.length`)

**Schedule rendering logic:**

```js
const allDays = [1,2,3,4,5,6,7]; // Mon–Sun
const scheduled = new Map(phase.schedule.map(s => [s.day, s]));
allDays.map(day => ({
  label: dayLabel(day),         // "Mon", "Tue", …
  entry: scheduled.get(day),   // { day, label, session_id } or undefined
  session: entry
    ? phase.sessions.find(s => s.id === entry.session_id)
    : null,
  isRest: !scheduled.has(day)
}))
```

---

## Screen 4 — Session Detail

Full session view. Shown when the user taps a session card or a scheduled day.

```
← Phase 2

Session A · Wall Handstand — Skill
~35 min

─── WARM-UP  (5 min) ──────────────────────

 1. Wrist Circles                1 × 20 reps
    [gif]  Lift hands briefly at top of each circle.

 2. Side Wrist Pull Stretch      1 × 5 reps  each side
    [gif]  Hold 3 seconds per side.

 3. Rear Deltoid Stretch         1 × 30 sec  each side
    [gif]  Keep shoulder down.

 4. Chest & Front Shoulder Str.  1 × 30 sec
    [gif]  Interlace fingers behind back.

 5. Pike-to-Cobra Push-Up        2 × 8 reps  · rest 15 s
    [gif]  Slow transition, prime the shoulder complex.

─── MAIN WORK ─────────────────────────────

 1. Handstand (wall)             5 sets · 20 sec hold
    Rest 90 sec between sets.
    [gif]  Chest faces wall. Push floor away …
    Progress: +5 sec/week → target 45 sec by week 10

 2. Decline Push-Up              4 × 8 reps
    Rest 90 sec.
    [gif]  Feet elevated, pike position. …
    Progress: +1 rep/week

 3. Front Plank with Twist       3 × 10 reps
    Rest 60 sec.
    [gif]  Each side counts as one rep. …
    Progress: +2 reps/week
```

### Warm-up rendering

Source: `skill.warm_up.exercises[]` (shared across ALL sessions and phases).

Each warm-up exercise row:

| Field | Render |
|---|---|
| `exercise_id` | look up in `exercises.en.json`; show `name`, `gif_url`, `image` |
| `order` | row number |
| `sets` | "1 × " prefix |
| `reps` | "20 reps" |
| `duration_seconds` | "30 sec" (if present, use instead of reps) |
| `rest_seconds` | "rest Xs" only if > 0 |
| `each_side` | append "each side" to the prescription |
| `notes` | secondary text below the exercise name |

### Main-work exercise rendering

Source: `phase.sessions[i].exercises[]`.

Each exercise row:

| Field | Render |
|---|---|
| `exercise_id` | look up exercise; show `name`, `gif_url` |
| `order` | row number |
| `sets` | "N sets ·" |
| `reps` | "N reps" |
| `duration_seconds` | "N sec hold" (if present, use instead of reps) |
| `rest_seconds` | "Rest Xs between sets" shown below prescription |
| `notes` | coaching cue text |
| `weekly_progression` | small text in a tinted box: "Progress: …" |

**Type-checking `reps` vs `duration_seconds`:** Some exercises use one, some use the other, some have `reps: null`. Always prefer `duration_seconds` when it is a non-null number; fall back to `reps`.

```js
function prescription(ex) {
  if (ex.duration_seconds != null) return `${ex.duration_seconds} sec hold`;
  if (ex.reps != null)             return `${ex.reps} reps`;
  return 'max reps';
}
```

---

## Exercise Lookup

All `exercise_id` values in `skills.json` refer to the `id` field in `data/exercises.en.json`. Join on this field to get:

| Field | Use |
|---|---|
| `name` | display name |
| `gif_url` | animated demonstration (use as `<img>` or `<video>`) |
| `image` | static thumbnail fallback |
| `body_part` | color-code the exercise category chip |
| `equipment` | equipment icon |
| `difficulty` | optional badge |
| `instruction_steps.en[]` | detailed step-by-step instructions (expandable) |

**GIF/image URLs returned by the API are absolute** (the `/api/exercises/:id` endpoint rewrites them using the request host). If you are reading the JSON file directly (not via the API), the paths are relative to the repo root:
- `gif_url` → `videos/{id}-{media_id}.gif`
- `image` → `images/{id}-{media_id}.jpg`

---

## Timing / Duration Calculation

`estimated_minutes` on each session is pre-calculated. If you need to recalculate dynamically:

```js
function sessionMinutes(session, warmup) {
  const exerciseTime = (ex) => {
    const workSec = ex.duration_seconds ?? (ex.reps ?? 8) * 3;
    return ex.sets * (workSec + ex.rest_seconds);
  };
  const warmupSec = warmup.exercises.reduce((s, e) => s + exerciseTime(e), 0);
  const mainSec   = session.exercises.reduce((s, e) => s + exerciseTime(e), 0);
  // +15s transition between exercises
  const transitions = (warmup.exercises.length + session.exercises.length) * 15;
  return Math.round((warmupSec + mainSec + transitions) / 60);
}
```

---

## Key Identifiers Reference

| ID | Exercise name | Used in phases |
|---|---|---|
| `1428` | Wrist Circles | Warm-up (all) |
| `0721` | Side Wrist Pull Stretch | Warm-up (all) |
| `0669` | Rear Deltoid Stretch | Warm-up (all) |
| `1271` | Chest and Front of Shoulder Stretch | Warm-up (all) |
| `3662` | Pike-to-Cobra Push-Up | Warm-up (all) |
| `3665` | Power Point Plank | Phase 1 |
| `0276` | Dead Bug | Phase 1 |
| `0688` | Scapular Pull-Up | Phases 1, 2, 3, 4 |
| `0464` | Front Plank with Twist | Phases 1, 2 |
| `3011` | Incline Scapula Push-Up | Phases 1, 2 |
| `3302` | Handstand | Phases 2, 3, 4 (wall → freestanding) |
| `0279` | Decline Push-Up | Phase 2 |
| `0473` | Hanging Pike | Phases 2, 3, 4 |
| `0471` | Handstand Push-Up | Phases 3, 4 |
| `3301` | Frog Planche | Phases 3, 4 |

---

## State / Progress Tracking (for the app layer)

The JSON is static data — it does not track user progress. The app layer should store:

```js
{
  skill_id: "handstand-progression",
  current_phase_id: "phase-2-wall-handstand",
  phase_started_date: "2026-09-01",
  completed_phases: ["phase-1-foundation"],
  session_log: [
    {
      date: "2026-09-02",
      session_id: "p2-session-a",
      completed: true,
      notes: "Wall hold: 25s"
    }
  ]
}
```

Use `current_phase_id` to highlight the active phase on Screen 2 (●). Use `completed_phases` to lock/unlock phase rows. Use `session_log` to mark days on a calendar and show streak data.
