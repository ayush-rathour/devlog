# DevLog

A personal developer journal and timeline. It is display-only: you edit one JSON file, and the website turns it into a statistics overview, a yearly activity heatmap and a searchable timeline.

**Live:** https://devlog-ar.pages.dev and https://devlog.ayushrathour.site

## Technologies

HTML5, CSS3, vanilla JavaScript and JSON. No frameworks, no build step, no external requests.

## Project structure

```text
DevLog/
├── index.html        Page structure
├── style.css         All styling and responsive layout
├── script.js         Reads the JSON and renders everything
├── data/
│   └── data.json     The only file you edit
└── README.md
```

## Adding a new entry

1. Open `data/data.json`.
2. Add an object to the `entries` array (order does not matter; the site sorts newest first).
3. Save, commit and push.

```json
{
  "date": "2026-11-30",
  "title": "C Practice",
  "activities": [
    "Practiced pointers in C",
    "Wrote 3 small programs"
  ],
  "learning": "Pointers are easier once I draw the memory layout.",
  "tags": ["C", "Learning"]
}
```

Remember the comma between entries, and no trailing comma after the last one.

## JSON format

| Field | Required | Notes |
|---|---|---|
| `profile.name`, `profile.title`, `profile.description` | No | Shown in the hero line and footer |
| `profile.github` | No | Full `https://` repository URL; shows a GitHub link in the header. Leave `""` to hide it |
| `entries[].date` | **Yes** | `YYYY-MM-DD`. Entries with a missing or invalid date are skipped (see the browser console) |
| `entries[].title` | No | Short heading |
| `entries[].activities` | No | Array of strings, one bullet each. Heatmap intensity uses this count |
| `entries[].learning` | No | One note |
| `entries[].tags` | No | Array of strings. New tags work automatically |

Several entries on the same date are allowed; the heatmap adds their activities together. An entry with no activities still counts as one for that day.

Heatmap shades by activities per day: 1, 2-3, 4-5, 6 or more.

## Run locally

Browsers block `fetch` on `file://` pages, so use any static server from the project folder:

```bash
python -m http.server 8000
```

Then open http://localhost:8000. (Python is only a local convenience; the site itself does not use it.)

## Push updates

```bash
git add data/data.json
git commit -m "Add entry for 2026-11-30"
git push
```

## Cloudflare Pages deployment

1. In Cloudflare, go to **Workers & Pages → Create → Pages → Connect to Git** and choose this repository.
2. Framework preset: **None**.
3. Build command: leave empty.
4. Build output directory: `/` (the folder containing `index.html`).
5. Deploy. The site is available at `https://devlog-ar.pages.dev`.
6. Under **Custom domains**, add `devlog.ayushrathour.site` and create the DNS record Cloudflare suggests.

Every push to the connected branch redeploys automatically.
