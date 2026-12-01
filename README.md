# DevLog

A personal developer journal. It is display-only: you edit one JSON file, and the site turns it into streaks, a monthly calendar, a this-week strip and a searchable timeline.

**Live:** https://devlog.ayushrathour.site

Built with HTML, CSS, vanilla JavaScript and JSON. No frameworks and no build step. Light theme only. The only external request is Google Fonts (Bricolage Grotesque and Inter); remove the two `<link>` tags in `index.html` to go fully offline, and the system font fallbacks take over.

```text
DevLog/
├── index.html
├── style.css
├── script.js
├── favicons/         <- site icons (SVG, ICO, PNG, manifest)
├── data/data.json    <- the only file you edit
└── README.md
```

## Logging a day

Open `data/data.json` and add one line under `"days"`. The key is the date (`YYYY-MM-DD`).

**Quickest form: just a list of things you did.**

```json
"2026-11-30": ["Practiced pointers in C #c", "Wrote 3 small programs #c"]
```

**Fuller form, when you want a title or a lesson:**

```json
"2026-11-30": {
  "title": "C Practice",
  "did": ["Practiced pointers in C #c", "Wrote 3 small programs #c"],
  "learned": "Pointers click once I draw the memory layout.",
  "tags": "C, Learning"
}
```

Rules of thumb:

- Add `#tags` anywhere in a line. They become tag chips and are removed from the displayed text. New tags need no setup.
- `title`, `learned` and `tags` are optional. You can also add `"tags": "C, Learning"` explicitly.
- One entry per date. Put commas between days, and none after the last one.
- Order does not matter; the site sorts newest first.
- Calendar rings fill by number of things done: 1 (a quarter), 2-3 (half), 4-5 (three quarters), 6 or more (solid). The heatmaps use the same four steps.
- The older `"entries": [ { "date": ... } ]` format still works.

`profile` is optional: `name`, `title`, and `github` (a full `https://` profile URL that adds a header link).

## Features that need no setup

- **Last 26 weeks:** a heatmap of your recent activity next to the this-week strip, with month labels. Click any square to jump to that day.
- **Calendar:** one compact card. The left side is the month as progress rings; the right side is the whole year as twelve mini-months (click one to open it) plus the month's best day, top tag and longest run. Hover any day for a quick summary.
- **Streak** (header): consecutive logged days up to today. It stays alive until you miss a full day. Hover for your longest streak.
- **Where your time went:** a tag web. Your top 8 `#tags` sit on an orbit as bubbles sized by days logged (shaded in the same four steps as the heatmaps). A line joins two tags used on the same day and gets heavier the more days they share, and a small dot marks tags used this week. Hover a bubble or a list row to light up what it pairs with; click to filter the timeline. It needs at least 2 tags, for all time, this year or this month.
- **Motion:** one sequence on load (this-week dots, the heatmap filling in, a ping on today). The calendar and tag web play the same fill once, the first time they scroll into view. Both are skipped when the visitor prefers reduced motion. To turn them off, set `onLoad` / `onReveal` to `false` in the `MOTION` object at the top of `script.js`.
- **Shareable links:** hover an entry and press _Copy link_, or click any calendar day. Links look like `https://devlog.ayushrathour.site/#2026-11-29` and open straight to that day.
- **Export PDF:** header button. Choose the month shown, the year, or everything, then pick _Save as PDF_ in the print dialog. Uses the browser, no libraries.

## Favicon

The icons live in `favicons/` and are linked from the `<head>` of `index.html`:

- `favicon.svg`: main icon for modern browsers.
- `favicon.ico`: 16, 32 and 48 px fallback for older browsers.
- `apple-touch-icon.png`: 180 px, for iOS home screen and bookmarks.
- `icon-192.png`, `icon-512.png`: Android and installed-app icons (maskable).
- `site.webmanifest`: app name, colors and the two icons above. Its icon paths start with `/`, so serve the site from the domain root.

To change the icon, edit `favicon.svg` and re-export the PNG and ICO files at the sizes above. Browsers cache favicons heavily, so hard refresh to see changes.

## Run locally

Browsers block data loading on `file://` pages, so serve the folder:

```bash
python -m http.server 8000
```

Open http://localhost:8000.

## Publish an update

```bash
git add data/data.json
git commit -m "Log 2026-11-30"
git push
```

## Cloudflare Pages

Connect the GitHub repo, framework preset **None**, build command empty, output directory `/` (the folder containing `index.html`). Add `devlog.ayushrathour.site` under Custom domains. Every push redeploys automatically.
