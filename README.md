# DevLog

A personal developer journal. It is display-only: you edit one JSON file, and the site turns it into streaks, a monthly calendar, a this-week strip and a searchable timeline.

**Live:** https://devlog.ayushrathour.site

Built with HTML, CSS, vanilla JavaScript and JSON. No frameworks and no build step. Light theme only. The only external request is Google Fonts (Bricolage Grotesque and Inter); remove the two `<link>` tags in `index.html` to go fully offline, and the system font fallbacks take over.

```text
DevLog/
├── index.html
├── style.css
├── script.js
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
  "learned": "Pointers click once I draw the memory layout."
}
```

Rules of thumb:

- Add `#tags` anywhere in a line. They become tag chips and are removed from the displayed text. New tags need no setup.
- `title`, `learned` and `tags` are optional. You can also add `"tags": "C, Learning"` explicitly.
- One entry per date. Put commas between days, and none after the last one.
- Order does not matter; the site sorts newest first.
- Calendar shading by number of things done: 1, 2-3, 4-5, 6 or more.
- The older `"entries": [ { "date": ... } ]` format still works.

`profile` is optional: `name`, `title`, and `github` (a full `https://` repo URL that adds a header link).

## Features that need no setup

- **Last 26 weeks:** a heatmap of your recent activity next to the this-week strip. Click any square to jump to that day.
- **Streak** (header): consecutive logged days up to today. It stays alive until you miss a full day. Hover for your longest streak.
- **Where your time went:** donut and ranking of your `#tags` for all time, this year or this month. Click a tag to filter the timeline.
- **Shareable links:** hover an entry and press _Copy link_, or click any calendar day. Links look like `https://devlog.ayushrathour.site/#2026-11-29` and open straight to that day.
- **Export PDF:** header button. Choose the month shown, the year, or everything, then pick _Save as PDF_ in the print dialog. Uses the browser, no libraries.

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
