#!/usr/bin/env node
/**
 * Checks every plan under plans/ and writes index.json: the list the app's plan
 * library and the website's /plans page read.
 *
 *   node scripts/build-index.mjs           check and write index.json
 *   node scripts/build-index.mjs --check   check only; fail if index.json is stale
 *
 * No dependencies: runs on any Node 18+, here and in the GitHub Action.
 *
 * A plan is a folder, plans/<slug>/, holding:
 *   plan.json   the file the app exports (Plans → ⋯ → Export). Read as-is.
 *   info.json   what the file doesn't say: a short summary, creator credits, date,
 *               and the plan's at-a-glance facts:
 *                 level        "beginner" | "intermediate" | "advanced"
 *                 focus        1–2 body parts it works most, or ["full_body"]
 *                 light        true: a light plan, offered first for Take it easy
 *                              ("easy" is the older name and still works)
 *                 noEquipment  true: nothing needed but a mat
 *                 noJumping    true: quiet, joint-friendly (also true when every
 *                              video is tagged No Jumping)
 *                 languages    the language(s) its videos are in, as codes:
 *                              ["en"], ["pl"], ["en", "pl"]
 *                 collections  the website collections it's in, e.g.
 *                              ["kids-family"] (its own page at /plans/kids/)
 *                 order        its place in its collections, lowest first
 *                 categories   its main categories, one to three, from: reduction,
 *                              strength, cardio, dance, low-impact, stretching, yoga, balance,
 *                              balanced, kids,
 *                              e.g. ["reduction", "low-impact"]: it shows
 *                              under each. The kinds of workout inside (Yoga,
 *                              HIIT…) come from the videos' tags.
 *               Missing level or focus is a warning, with a suggestion, not an error.
 *   cover.jpg   optional cover image (.jpg, .jpeg, .png or .webp). A plan
 *               exported with a cover carries it inside plan.json; when there's
 *               no cover file, that one is saved here as cover.<ext>. Without
 *               either, the app and site show the plan's first videos as a collage.
 *
 * Everything shown about a plan (name, days, videos, length, tags) comes from
 * plan.json itself, so the index can never disagree with the file people get.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLANS_DIR = path.join(ROOT, 'plans');
const INDEX = path.join(ROOT, 'index.json');

const FORMATS = ['homeworkouthero.plan', 'myfitnessplan.plan'];
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const COVERS = ['cover.jpg', 'cover.jpeg', 'cover.png', 'cover.webp'];
// A plan file can carry its cover picture (up to 4 MB, as base64), so allow for it.
const MAX_PLAN_BYTES = 8 * 1024 * 1024;
const EMBEDDED_TYPES = { 'image/jpeg': 'cover.jpg', 'image/png': 'cover.png', 'image/webp': 'cover.webp' };
const MAX_COVER_BYTES = 1536 * 1024;
const LEVELS = ['beginner', 'intermediate', 'advanced'];
// The app's built-in body parts (server/src/tags.ts in the app).
const BODY_PARTS = ['full_body', 'upper_body', 'lower_body', 'core', 'back', 'legs', 'arms', 'shoulders', 'glutes', 'chest', 'hips', 'pelvic_floor', 'neck'];
const MAX_FOCUS = 2;
// Website collections a plan can be in (each has its own page on the site).
const COLLECTIONS = ['kids-family'];
const LANGUAGE = /^[a-z]{2}$/;

const errors = [];
const fail = (slug, message) => errors.push(`${slug}: ${message}`);
const warnings = [];
const warn = (slug, message) => warnings.push(`${slug}: ${message}`);

const readJson = (file, slug) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    fail(slug, `${path.basename(file)} is not valid JSON (${err.message})`);
    return null;
  }
};

const median = values => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Tag values across the plan's videos, most used first. */
/* The main categories a plan can be listed under: few, with plain names, so
   the website and the app can show them as one simple row. What kind of
   workouts are inside (Yoga, HIIT, Dance…) comes from the videos' tags and is
   a filter of its own. */
const CATEGORIES = ['reduction', 'strength', 'cardio', 'dance', 'low-impact', 'stretching', 'yoga', 'balance', 'balanced', 'kids'];
const MAX_CATEGORIES = 3;

const tally = lists => {
  const counts = new Map();
  for (const list of lists) for (const value of new Set(list || [])) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value]) => value);
};

function checkPlan(slug, file) {
  if (!file || typeof file !== 'object') return null;
  if (!FORMATS.includes(file.format)) fail(slug, `plan.json format must be one of ${FORMATS.join(', ')}`);
  if (file.version !== 1) fail(slug, 'plan.json version must be 1');
  if (!Array.isArray(file.plans) || file.plans.length !== 1) {
    fail(slug, 'plan.json must hold exactly one plan (export a single plan from the app)');
    return null;
  }
  const plan = file.plans[0];
  if (typeof plan.name !== 'string' || !plan.name.trim()) fail(slug, 'the plan has no name');
  if (!Array.isArray(plan.workouts) || plan.workouts.length === 0) {
    fail(slug, 'the plan has no workout days');
    return null;
  }
  plan.workouts.forEach((w, i) => {
    const day = `day ${i + 1}`;
    if (w.placeholder === true) {
      if (typeof w.name !== 'string' || !w.name.trim()) fail(slug, `${day} is a placeholder with no text`);
      return;
    }
    if (!Array.isArray(w.videos) || w.videos.length === 0) fail(slug, `${day} has no videos`);
    for (const v of w.videos || []) {
      // Only videos anyone can watch can be shared: a file on your own computer can't.
      if (v.source !== 'youtube') fail(slug, `${day}: "${v.title}" is a ${v.source} video; shared plans can only use YouTube videos`);
      else if (!YOUTUBE_ID.test(v.externalId || '')) fail(slug, `${day}: "${v.title}" has no valid YouTube video ID`);
    }
  });
  return plan;
}

function checkInfo(slug, info) {
  if (!info || typeof info !== 'object') return null;
  if (!info.summary || typeof info.summary.en !== 'string' || !info.summary.en.trim()) {
    fail(slug, 'info.json needs summary.en (a sentence or two shown on the card)');
  }
  if (info.summary?.pl !== undefined && typeof info.summary.pl !== 'string') fail(slug, 'info.json summary.pl must be text');
  if (!Array.isArray(info.credits) || info.credits.length === 0) {
    fail(slug, 'info.json needs credits: the channel behind every video, [{ "name", "url" }]');
  } else {
    for (const c of info.credits) {
      if (typeof c?.name !== 'string' || !c.name.trim()) fail(slug, 'every credit needs a name');
      if (typeof c?.url !== 'string' || !/^https:\/\//.test(c.url)) fail(slug, `credit "${c?.name}" needs an https:// url`);
    }
  }
  if (typeof info.added !== 'string' || !DATE.test(info.added)) fail(slug, 'info.json needs added: "YYYY-MM-DD"');
  for (const flag of ['easy', 'light', 'noEquipment', 'noJumping']) {
    if (info[flag] !== undefined && typeof info[flag] !== 'boolean') fail(slug, `info.json ${flag} must be true or false`);
  }
  if (info.level !== undefined && !LEVELS.includes(info.level)) fail(slug, `info.json level must be one of ${LEVELS.join(', ')}`);
  if (info.focus !== undefined) {
    if (!Array.isArray(info.focus) || info.focus.length === 0 || info.focus.length > MAX_FOCUS) {
      fail(slug, `info.json focus must list 1–${MAX_FOCUS} body parts, or ["full_body"]`);
    } else {
      for (const part of info.focus) if (!BODY_PARTS.includes(part)) fail(slug, `info.json focus: "${part}" isn't a body part (use one of ${BODY_PARTS.join(', ')})`);
      if (info.focus.includes('full_body') && info.focus.length > 1) fail(slug, 'info.json focus: "full_body" goes on its own');
    }
  }
  if (info.languages !== undefined && (!Array.isArray(info.languages) || info.languages.length === 0 || !info.languages.every(l => typeof l === 'string' && LANGUAGE.test(l)))) {
    fail(slug, 'info.json languages must list two-letter codes, e.g. ["en"] or ["en", "pl"]');
  }
  if (info.collections !== undefined && (!Array.isArray(info.collections) || !info.collections.every(c => COLLECTIONS.includes(c)))) {
    fail(slug, `info.json collections can only name ${COLLECTIONS.join(', ')}`);
  }
  if (info.order !== undefined && !Number.isInteger(info.order)) fail(slug, 'info.json order must be a whole number');
  if (info.categories !== undefined && (!Array.isArray(info.categories) || info.categories.length === 0 || info.categories.length > MAX_CATEGORIES
    || !info.categories.every(c => CATEGORIES.includes(c)))) {
    fail(slug, `info.json categories must list 1–${MAX_CATEGORIES} of ${CATEGORIES.join(', ')}, e.g. ["reduction", "low-impact"]`);
  }
  return info;
}

/** The at-a-glance facts shown on cards and used as filters. */
function facts(slug, plan, info) {
  const hint = suggestions(plan);
  if (!info.level) warn(slug, `no level in info.json${hint.level ? ` (its videos suggest "${hint.level}")` : ''}`);
  if (!info.focus) warn(slug, `no focus in info.json (its videos suggest ${JSON.stringify(hint.focus)})`);
  if (!info.languages) warn(slug, 'no languages in info.json (say what language its videos are in, e.g. ["en"])');
  const light = info.light === true || info.easy === true;
  return {
    level: info.level || hint.level || null,
    focus: info.focus || hint.focus,
    light,
    // The older name for light; apps before 2.4 read this one.
    easy: light,
    noEquipment: info.noEquipment === true,
    noJumping: info.noJumping === true || hint.allQuiet,
    languages: Array.isArray(info.languages) ? [...new Set(info.languages)] : [],
    collections: Array.isArray(info.collections) ? [...new Set(info.collections)] : [],
    ...(Number.isInteger(info.order) ? { order: info.order } : {}),
  };
}

function stats(plan) {
  const pattern = Array.isArray(plan.workoutPattern) ? plan.workoutPattern.map(d => (d ? 1 : 0)) : null;
  const onDays = pattern ? pattern.filter(Boolean).length : 0;
  const videoDays = plan.workouts.filter(w => w.placeholder !== true);
  const ids = new Set(videoDays.flatMap(w => w.videos.map(v => v.externalId)));
  const sessions = videoDays
    .map(w => w.videos.reduce((sum, v) => sum + (Number(v.durationSeconds) || 0), 0))
    .filter(s => s > 0);
  const session = median(sessions);
  // Calendar length: the workout days, spread over the plan's own rhythm.
  const days = pattern && onDays > 0 ? (plan.workouts.length / onDays) * pattern.length : null;
  const videos = videoDays.flatMap(w => w.videos);
  // The first few distinct videos, in plan order: enough for a cover collage
  // when the plan has no cover image of its own.
  const preview = [...new Set(videos.map(v => v.externalId))].slice(0, 4);
  return {
    preview,
    stats: {
      workouts: plan.workouts.length,
      videos: ids.size,
      sessionMinutes: session ? Math.round(session / 60) : null,
      weeks: days ? Math.max(1, Math.round(days / 7)) : null,
      rhythm: pattern,
    },
    tags: {
      trainingType: tally(videos.map(v => v.trainingType)),
      bodyParts: tally(videos.map(v => v.bodyParts)),
      equipment: tally(videos.map(v => v.equipment)),
      // Christmas, Halloween, a film or game it's built around: from the videos'
      // own Theme tags, when at least half the videos have it (one Halloween
      // video doesn't make a Disney walking plan a Halloween plan).
      themes: tally(videos.map(v => v.themes)).filter(theme => videos.filter(v => (v.themes || []).includes(theme)).length * 2 >= videos.length),
      intensity: tally(videos.map(v => (v.intensity ? [v.intensity] : []))),
    },
  };
}

/**
 * What the videos suggest, for plans that don't say: the commonest video level,
 * and the body parts most of its tagged videos work — or full body when nothing
 * stands out.
 */
function suggestions(plan) {
  const videos = plan.workouts.filter(w => w.placeholder !== true).flatMap(w => w.videos || []);
  const levels = tally(videos.map(v => (v.level ? [v.level] : [])));
  const tagged = videos.filter(v => Array.isArray(v.bodyParts) && v.bodyParts.length > 0);
  const counts = new Map();
  for (const v of tagged) for (const part of new Set(v.bodyParts)) counts.set(part, (counts.get(part) || 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  let focus = ['full_body'];
  if (ranked.length && ranked[0][0] !== 'full_body') {
    const strong = ranked.filter(([part, n]) => part !== 'full_body' && n >= tagged.length * 0.3).slice(0, MAX_FOCUS).map(([part]) => part);
    if (strong.length) focus = strong;
  }
  const allQuiet = videos.length > 0 && videos.every(v => (v.trainingType || []).includes('No Jumping'));
  return { level: levels[0] || null, focus, allQuiet };
}

const entries = [];
const slugs = fs.existsSync(PLANS_DIR)
  ? fs.readdirSync(PLANS_DIR, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort()
  : [];

for (const slug of slugs) {
  const dir = path.join(PLANS_DIR, slug);
  if (!SLUG.test(slug)) {
    fail(slug, 'folder name must be lowercase words joined by hyphens, e.g. take-it-easy');
    continue;
  }
  const planFile = path.join(dir, 'plan.json');
  const infoFile = path.join(dir, 'info.json');
  if (!fs.existsSync(planFile)) { fail(slug, 'missing plan.json'); continue; }
  if (!fs.existsSync(infoFile)) { fail(slug, 'missing info.json'); continue; }
  if (fs.statSync(planFile).size > MAX_PLAN_BYTES) { fail(slug, 'plan.json is over 8 MB'); continue; }

  const plan = checkPlan(slug, readJson(planFile, slug));
  const info = checkInfo(slug, readJson(infoFile, slug));
  if (!plan || !info) continue;

  let cover = COVERS.find(name => fs.existsSync(path.join(dir, name))) || null;
  // Exported with a cover and none saved beside it yet: save the plan's own.
  const embedded = plan.cover;
  if (!cover && embedded && EMBEDDED_TYPES[embedded.type] && typeof embedded.data === 'string' && !process.argv.includes('--check')) {
    const bytes = Buffer.from(embedded.data, 'base64');
    if (bytes.length > 0 && bytes.length <= MAX_COVER_BYTES) {
      cover = EMBEDDED_TYPES[embedded.type];
      fs.writeFileSync(path.join(dir, cover), bytes);
    }
  }
  if (cover && fs.statSync(path.join(dir, cover)).size > MAX_COVER_BYTES) fail(slug, `${cover} is over 1.5 MB; please shrink it`);

  const numbers = stats(plan);
  entries.push({
    slug,
    name: plan.name.trim(),
    // Every category it's listed under; `category` (the first) is for apps from before there could be several.
    ...(() => {
      // The first is the plan's main one.
      const categories = Array.isArray(info.categories) ? [...new Set(info.categories)] : [];
      return { category: categories[0] ?? null, categories };
    })(),
    description: plan.description || null,
    summary: { en: info.summary.en.trim(), ...(info.summary.pl ? { pl: info.summary.pl.trim() } : {}) },
    credits: info.credits.map(c => ({ name: c.name.trim(), url: c.url })),
    author: typeof info.author === 'string' && info.author.trim() ? info.author.trim() : null,
    added: info.added,
    ...facts(slug, plan, info),
    file: `plans/${slug}/plan.json`,
    cover: cover ? `plans/${slug}/${cover}` : null,
    ...numbers,
  });
}

if (warnings.length > 0) console.warn(`! ${warnings.length} suggestion(s):\n  ${warnings.join('\n  ')}`);

if (errors.length > 0) {
  console.error(`✗ ${errors.length} problem(s) found:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}

// Newest first; same day by name. No timestamp, so an unchanged library
// produces a byte-identical file and nothing gets committed.
entries.sort((a, b) => b.added.localeCompare(a.added) || a.name.localeCompare(b.name));
const output = JSON.stringify({ version: 1, plans: entries }, null, 2) + '\n';

if (process.argv.includes('--check')) {
  const current = fs.existsSync(INDEX) ? fs.readFileSync(INDEX, 'utf8') : '';
  if (current !== output) {
    console.error('✗ index.json is out of date: run node scripts/build-index.mjs');
    process.exit(1);
  }
  console.log(`✓ ${entries.length} plan(s) OK, index.json up to date`);
} else {
  fs.writeFileSync(INDEX, output);
  console.log(`✓ ${entries.length} plan(s) OK, index.json written`);
}
