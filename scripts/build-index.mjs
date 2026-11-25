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
 *               and "easy": true for a gentle plan the app offers for Take it easy.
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

const errors = [];
const fail = (slug, message) => errors.push(`${slug}: ${message}`);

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
  if (info.easy !== undefined && typeof info.easy !== 'boolean') fail(slug, 'info.json easy must be true or false');
  return info;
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
      intensity: tally(videos.map(v => (v.intensity ? [v.intensity] : []))),
    },
  };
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

  entries.push({
    slug,
    name: plan.name.trim(),
    category: plan.category || null,
    description: plan.description || null,
    summary: { en: info.summary.en.trim(), ...(info.summary.pl ? { pl: info.summary.pl.trim() } : {}) },
    credits: info.credits.map(c => ({ name: c.name.trim(), url: c.url })),
    author: typeof info.author === 'string' && info.author.trim() ? info.author.trim() : null,
    added: info.added,
    // Gentle enough for the app's Take it easy days.
    easy: info.easy === true,
    file: `plans/${slug}/plan.json`,
    cover: cover ? `plans/${slug}/${cover}` : null,
    ...stats(plan),
  });
}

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
