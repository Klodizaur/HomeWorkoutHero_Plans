# Home Workout Hero — free plans

Ready-made workout plans built from free YouTube videos, for
[Home Workout Hero](https://homeworkouthero.com). The app's **Free plans**
library and the website's [/plans](https://homeworkouthero.com/plans/) page
both read this repository directly, so a plan added here shows up in both
without rebuilding anything.

## How it fits together

```
plans/<slug>/plan.json    the plan, exactly as the app exports it
plans/<slug>/info.json    summary, creator credits, date added
plans/<slug>/cover.jpg    optional cover image
index.json                the list of plans, generated — don't edit by hand
scripts/build-index.mjs   checks the plans and writes index.json
```

The website proxies `homeworkouthero.com/plans-feed/*` to this repository's
files, and the app reads from there too. Everything shown about a plan — its
days, videos, length and tags — is read from `plan.json` itself.

## Adding a plan

1. In the app, open the plan and **Export** it. Every video must be a YouTube
   video; plans with videos from your own computer can't be shared.
2. Make a folder `plans/<slug>/` (lowercase words with hyphens, e.g.
   `take-it-easy`) and put the exported file in it as `plan.json`.
3. Add `info.json` next to it:

   ```json
   {
     "summary": {
       "en": "One or two sentences for the card.",
       "pl": "To samo po polsku (optional)."
     },
     "credits": [
       { "name": "FitnessBlender", "url": "https://www.youtube.com/@fitnessblender" }
     ],
     "author": "Home Workout Hero",
     "added": "2026-11-24"
   }
   ```

   **Credit every channel whose videos the plan uses.** The videos stay on
   their creators' channels; the plan only links to them.

   Add `"easy": true` to a gentle plan (stretching, mobility, walks). The
   app offers those first when someone picks **Take it easy** for a few
   lighter days.
4. Covers: a plan you exported with a cover brings it along inside
   `plan.json`, and it's saved as `cover.<ext>` for you. Or add your own
   `cover.jpg` (or `.png` / `.webp`, under 1.5 MB). With neither, the plan's
   first four videos are shown as a collage.
5. Commit and push. The **Build plan index** action checks the plan and
   updates `index.json`. If it fails, its log says exactly what to fix.

To check locally before pushing: `node scripts/build-index.mjs` (Node 18+, no
install needed).

## Health note

These plans are general guidance, not medical or professional advice. If you
have a health condition or injury, are pregnant, or aren't sure whether it's
safe for you to exercise, check with your doctor first.
