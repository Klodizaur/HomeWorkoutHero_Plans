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

   Then the plan's at-a-glance facts, shown as badges on its card and used
   as filters in the app and on the website:

   ```json
   {
     "level": "beginner",
     "focus": ["core", "back"],
     "light": true,
     "noEquipment": true,
     "noJumping": true,
     "languages": ["en"],
     "collections": ["kids-family"],
     "order": 1
   }
   ```

   - **level**: `beginner`, `intermediate` or `advanced`. Who it's for.
   - **focus**: the one or two body parts the plan works most, or
     `["full_body"]` when it works everything. Not every part it touches.
   - **light**: a light plan (stretching, mobility, walks). The app offers
     these first when someone picks **Take it easy** for a few lighter days.
   - **noEquipment**: nothing needed but a mat.
   - **noJumping**: quiet and easy on the joints. Set automatically when
     every video is tagged No Jumping.
   - **languages**: the language(s) the videos are in, as codes: `["en"]`,
     `["pl"]`, `["en", "pl"]`. People can filter by it on the website.
   - **collections**: website collections with a page of their own. Only
     `"kids-family"` for now (`homeworkouthero.com/plans/kids/`).
   - **order**: where it sits in its collection, lowest first.
   - **categories**: its main categories, one to three, from `reduction`,
     `strength`, `cardio`, `dance`, `low-impact`, `stretching`, `yoga`, `balance`,
     `balanced` and `kids`, e.g.
     `["reduction", "low-impact"]`. It shows under each. The kinds of
     workout inside (Yoga, Pilates, HIIT…) come from the videos' tags and
     are a filter of their own, so they don't go here.

   Themes (Christmas, Halloween, a film or game the workouts are built
   around) need nothing here either: tag the videos with a **Theme** in the
   app before exporting, and the plan shows under that theme in the filters.

   Leave out what doesn't apply. Without a level or focus the check still
   passes, but it prints a suggestion worked out from the videos' tags.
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
