/* DevLog: reads data/data.json and renders everything from it. */
(() => {
  "use strict";

  const DATA_URL = "data/data.json";
  const MONTHS = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  const TAG_RE = /(^|\s)#([\w+-]+)/g;
  const DAY = 864e5;

  const $ = (sel) => document.querySelector(sel);
  const state = {
    profile: {},
    entries: [],
    byDate: new Map(),
    view: { y: 0, m: 0 },
    tag: "",
  };

  /* ---------- Helpers ---------- */

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === "text") node.textContent = value;
      else node.setAttribute(key, value === true ? "" : value);
    }
    node.append(...children.filter((c) => c != null && c !== false));
    return node;
  }

  const pad = (n) => String(n).padStart(2, "0");
  const clean = (v) => (typeof v === "string" ? v.trim() : "");
  const toList = (v) =>
    (Array.isArray(v) ? v : typeof v === "string" ? [v] : [])
      .map(clean)
      .filter(Boolean);
  const plural = (n, word) =>
    `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
  const entriesWord = (n) =>
    `${n.toLocaleString()} ${n === 1 ? "entry" : "entries"}`;
  const icon = (name) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "ic");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `#i-${name}`);
    svg.append(use);
    return svg;
  };
  const reduceMotion = () =>
    matchMedia("(prefers-reduced-motion: reduce)").matches;

  const toUtc = (str) =>
    new Date(
      Date.UTC(+str.slice(0, 4), +str.slice(5, 7) - 1, +str.slice(8, 10)),
    );
  const iso = (date) => date.toISOString().slice(0, 10);
  const addDays = (str, n) => iso(new Date(toUtc(str).getTime() + n * DAY));
  const monthKey = (y, m) => `${y}-${pad(m + 1)}`;
  const todayISO = () => {
    const n = new Date();
    return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
  };

  function parseDate(str) {
    if (!DATE_RE.test(str || "")) return null;
    const date = toUtc(str);
    return iso(date) === str ? date : null;
  }
  const formatDate = (str, opts) =>
    toUtc(str).toLocaleDateString("en-GB", {
      timeZone: "UTC",
      day: "numeric",
      month: "long",
      year: "numeric",
      ...opts,
    });

  /* ---------- Data loading and normalising ---------- */

  async function loadData() {
    const response = await fetch(DATA_URL, { cache: "no-cache" });
    if (!response.ok)
      throw new Error(
        `Could not load ${DATA_URL} (HTTP ${response.status}). The file is missing from the deployed site.`,
      );
    const text = (await response.text()).replace(/^\uFEFF/, "").trim();
    if (/^<(!doctype|html)/i.test(text)) {
      throw new Error(
        `${DATA_URL} was not found on the server (it returned a web page instead of JSON). Make sure the data folder sits next to index.html in your repository and has been pushed.`,
      );
    }
    let raw;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      throw new Error(`${DATA_URL} is not valid JSON: ${err.message}`);
    }
    return normalise(raw);
  }

  /** Accepts a list of lines, a single line, or an object { title, did, learned, tags }. */
  function toEntry(date, value) {
    if (!parseDate(date)) {
      console.warn(`DevLog: skipped "${date}" (dates must be YYYY-MM-DD).`);
      return null;
    }
    const o =
      Array.isArray(value) || typeof value === "string"
        ? { did: value }
        : value && typeof value === "object"
          ? value
          : null;
    if (!o) return null;

    const tags = new Map();
    const addTag = (t) => {
      t = clean(t).replace(/^#/, "");
      if (t && !tags.has(t.toLowerCase())) tags.set(t.toLowerCase(), t);
    };
    const did = toList(o.did ?? o.activities)
      .map((line) =>
        line
          .replace(TAG_RE, (_, lead, t) => {
            addTag(t);
            return lead;
          })
          .replace(/\s+/g, " ")
          .trim(),
      )
      .filter(Boolean);
    (Array.isArray(o.tags) ? o.tags : String(o.tags || "").split(",")).forEach(
      addTag,
    );

    const entry = {
      date,
      title: clean(o.title),
      did,
      learned: clean(o.learned ?? o.learning),
      tags: [...tags.values()],
    };
    entry.count = Math.max(1, did.length);
    entry.haystack = [entry.title, entry.learned, ...did, ...entry.tags]
      .join("\n")
      .toLowerCase();
    return entry;
  }

  function normalise(raw) {
    const root = raw && typeof raw === "object" ? raw : {};
    const byDate = new Map();
    const days =
      root.days && typeof root.days === "object" && !Array.isArray(root.days)
        ? root.days
        : {};
    for (const [date, value] of Object.entries(days)) {
      const e = toEntry(date, value);
      if (e) byDate.set(date, e);
    }
    // Older format: "entries": [{ date, ... }]
    if (Array.isArray(root.entries)) {
      for (const item of root.entries) {
        const e = item && toEntry(item.date, item);
        if (e && !byDate.has(e.date)) byDate.set(e.date, e);
      }
    }
    const entries = [...byDate.values()].sort((a, b) =>
      a.date < b.date ? 1 : -1,
    );
    return {
      profile:
        root.profile && typeof root.profile === "object" ? root.profile : {},
      entries,
      byDate,
    };
  }

  /* ---------- Streaks and stats ---------- */

  function streaks() {
    const asc = [...state.byDate.keys()].sort();
    let best = 0,
      run = 0,
      prev = null;
    for (const d of asc) {
      run = prev && addDays(prev, 1) === d ? run + 1 : 1;
      best = Math.max(best, run);
      prev = d;
    }
    const today = todayISO();
    let cursor = state.byDate.has(today) ? today : addDays(today, -1);
    let current = 0;
    while (state.byDate.has(cursor)) {
      current++;
      cursor = addDays(cursor, -1);
    }
    return { current, best };
  }

  function renderStats() {
    const { current, best } = streaks();
    const activities = state.entries.reduce((n, e) => n + e.did.length, 0);
    const stat = (label, value, unit, hot, ico) =>
      el(
        "div",
        { class: `stat${hot ? " hot" : ""}` },
        icon(ico),
        el("dt", { text: label }),
        el(
          "dd",
          {},
          value.toLocaleString(),
          unit ? el("small", { text: unit }) : null,
        ),
      );
    $("#stats-grid").replaceChildren(
      stat("Days logged", state.byDate.size, "", false, "calendar"),
      stat("Things done", activities, "", false, "list"),
      stat(
        "Entries this month",
        state.entries.filter((e) => e.date.startsWith(todayISO().slice(0, 7)))
          .length,
        "",
        false,
        "book",
      ),
      stat("Longest streak", best, best === 1 ? "day" : "days", true, "trophy"),
    );
    const pill = $("#streak");
    $("#streak-n").textContent = current;
    pill.classList.toggle("off", current === 0);
    pill.title = current
      ? `Longest streak: ${best} ${best === 1 ? "day" : "days"}`
      : "Log something today to start a streak";
    pill.hidden = false;
  }

  /* ---------- Hero: today status and this week ---------- */

  function renderHero() {
    const today = todayISO();
    const entry = state.byDate.get(today);
    const pill = $("#today-status");
    pill.className = `pill${entry ? " on" : ""}`;
    pill.textContent = entry
      ? `Logged today · ${plural(entry.did.length || 1, "thing")}`
      : "Nothing logged today yet";

    const week = $("#week");
    week.replaceChildren(
      ...Array.from({ length: 7 }, (_, i) => {
        const date = addDays(today, i - 6);
        const e = state.byDate.get(date);
        const wd = toUtc(date).toLocaleDateString("en-GB", {
          timeZone: "UTC",
          weekday: "short",
        });
        const ring = el("span", {
          class: "ring",
          text: e ? e.count : toUtc(date).getUTCDate(),
        });
        const cls = `wd${e ? " on" : ""}${date === today ? " today" : ""}`;
        const label = `${formatDate(date)}: ${e ? plural(e.count, "activity") : "nothing logged"}`;
        return e
          ? el(
              "button",
              {
                type: "button",
                class: cls,
                "data-date": date,
                "aria-label": label,
              },
              wd,
              ring,
            )
          : el(
              "div",
              { class: cls, role: "img", "aria-label": label },
              wd,
              ring,
            );
      }),
    );
    $("#week-card").hidden = false;
    renderHeat(today);
    week.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-date]");
      if (b) goToDay(b.dataset.date);
    });
  }

  /* ---------- 26-week heatmap ---------- */

  function renderHeat(today) {
    const weekday = (toUtc(today).getUTCDay() + 6) % 7;
    const start = addDays(today, -(weekday + 25 * 7));
    const cells = Array.from({ length: 26 * 7 }, (_, i) => {
      const date = addDays(start, i);
      if (date > today) return el("span", { class: "gap" });
      const e = state.byDate.get(date);
      if (!e) return el("span", { title: formatDate(date) });
      const label = `${formatDate(date)}: ${plural(e.count, "activity")}`;
      return el("button", {
        type: "button",
        class: `l${Math.min(4, levelFor(e.count))}`,
        "data-date": date,
        title: label,
        "aria-label": label,
      });
    });
    const heat = $("#heat");
    heat.replaceChildren(...cells);
    heat.onclick = (ev) => {
      const b = ev.target.closest("button[data-date]");
      if (b) goToDay(b.dataset.date);
    };
  }

  /* ---------- Calendar ---------- */

  const levelFor = (n) => (n <= 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4);

  function monthBounds() {
    const now = new Date();
    const first = state.entries.length
      ? state.entries[state.entries.length - 1].date
      : todayISO();
    const last = state.entries.length ? state.entries[0].date : todayISO();
    const min = +first.slice(0, 4) * 12 + (+first.slice(5, 7) - 1);
    const max = Math.max(
      +last.slice(0, 4) * 12 + (+last.slice(5, 7) - 1),
      now.getFullYear() * 12 + now.getMonth(),
    );
    return { min, max };
  }

  function renderCalendar() {
    const { y, m } = state.view;
    const today = todayISO();
    const { min, max } = monthBounds();
    const index = y * 12 + m;

    $("#cal-title").textContent = `${MONTHS[m]} ${y}`;
    $("#prev").disabled = index <= min;
    $("#next").disabled = index >= max;
    $("#cal-year").value = y;

    const offset = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7; // weeks start on Monday
    const total = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const cells = Array.from({ length: offset }, () =>
      el("div", { class: "day pad" }),
    );
    let logged = 0,
      things = 0;

    for (let d = 1; d <= total; d++) {
      const date = `${monthKey(y, m)}-${pad(d)}`;
      const e = state.byDate.get(date);
      const cls = `day${date === today ? " today" : ""}${date > today ? " future" : ""}`;
      if (e) {
        logged++;
        things += e.did.length;
        const label = `${formatDate(date)}: ${plural(e.count, "activity")}`;
        cells.push(
          el(
            "button",
            {
              type: "button",
              class: `${cls} l${levelFor(e.count)}`,
              "data-date": date,
              title: label,
              "aria-label": label,
            },
            el("b", { text: d }),
            el("span", { class: "n", text: e.count }),
          ),
        );
      } else {
        cells.push(el("div", { class: cls }, el("b", { text: d })));
      }
    }
    $("#cal-days").replaceChildren(...cells);
    $("#cal-summary").textContent = logged
      ? `${plural(logged, "day")} logged, ${plural(things, "thing")} done`
      : "Nothing logged this month";

    // Year strip: one bar per month, scaled to the busiest month of the year.
    const sums = Array.from({ length: 12 }, (_, i) =>
      state.entries
        .filter((e) => e.date.startsWith(monthKey(y, i)))
        .reduce((n, e) => n + e.count, 0),
    );
    const peak = Math.max(1, ...sums);
    $("#year-strip").replaceChildren(
      ...sums.map((sum, i) => {
        const bar = el("i");
        bar.style.height = `${Math.max(6, (sum / peak) * 40)}px`;
        return el(
          "button",
          {
            type: "button",
            class: "mbar",
            "data-month": i,
            "aria-current": i === m ? "true" : null,
            "aria-label": `${MONTHS[i]} ${y}: ${plural(sum, "activity")}`,
          },
          bar,
          MONTHS[i].slice(0, 3),
        );
      }),
    );
  }

  function setupCalendar(years) {
    const sel = $("#cal-year");
    sel.replaceChildren(
      ...years.map((yr) => el("option", { value: yr, text: yr })),
    );
    const shift = (delta) => {
      const idx = Math.min(
        Math.max(state.view.y * 12 + state.view.m + delta, monthBounds().min),
        monthBounds().max,
      );
      state.view = { y: Math.floor(idx / 12), m: idx % 12 };
      renderCalendar();
    };
    $("#prev").addEventListener("click", () => shift(-1));
    $("#next").addEventListener("click", () => shift(1));
    sel.addEventListener("change", () => {
      state.view.y = +sel.value;
      renderCalendar();
    });
    $("#year-strip").addEventListener("click", (e) => {
      const b = e.target.closest(".mbar");
      if (b) {
        state.view.m = +b.dataset.month;
        renderCalendar();
      }
    });
    $("#cal-days").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-date]");
      if (b) goToDay(b.dataset.date);
    });
    $("#cal-weekdays").replaceChildren(
      ...["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) =>
        el("span", { text: d }),
      ),
    );
  }

  /* ---------- Timeline, search and filters ---------- */

  const filters = () => ({
    q: $("#search").value.trim().toLowerCase(),
    year: $("#filter-year").value,
    month: $("#filter-month").value,
    tag: state.tag,
  });

  function matches(e, f) {
    if (f.year && !e.date.startsWith(f.year)) return false;
    if (f.month && e.date.slice(5, 7) !== f.month) return false;
    if (f.tag && !e.tags.some((t) => t.toLowerCase() === f.tag)) return false;
    return !f.q || f.q.split(/\s+/).every((w) => e.haystack.includes(w));
  }

  function entryCard(e) {
    const d = toUtc(e.date);
    const when = el(
      "div",
      { class: "when" },
      el("b", { text: d.getUTCDate() }),
      el("span", {
        text: d.toLocaleDateString("en-GB", {
          timeZone: "UTC",
          weekday: "short",
          month: "short",
        }),
      }),
    );
    const body = el("div", { class: "body" });
    if (e.title) body.append(el("h3", { text: e.title }));
    if (e.did.length)
      body.append(
        el(
          "ul",
          { class: "acts" },
          ...e.did.map((line) => el("li", { text: line })),
        ),
      );
    if (e.learned)
      body.append(
        el(
          "p",
          { class: "learning" },
          el("b", {}, icon("bulb"), "Learned"),
          e.learned,
        ),
      );
    if (e.tags.length) {
      body.append(
        el(
          "div",
          { class: "tags" },
          ...e.tags.map((t) =>
            el("button", {
              type: "button",
              class: "tag",
              "data-tag": t.toLowerCase(),
              "aria-label": `Show entries tagged ${t}`,
              text: `#${t}`,
            }),
          ),
        ),
      );
    }
    const copy = el(
      "button",
      {
        type: "button",
        class: "copy",
        "data-copy": e.date,
        "aria-label": `Copy link to ${formatDate(e.date)}`,
      },
      icon("copy"),
      el("span", { class: "lbl", text: "Copy link" }),
    );
    return el(
      "article",
      {
        class: "entry",
        id: `day-${e.date}`,
        "data-date": e.date,
        tabindex: "-1",
        "aria-label": formatDate(e.date, { weekday: "long" }),
      },
      when,
      body,
      copy,
    );
  }

  function renderTimeline() {
    const f = filters();
    const visible = state.entries.filter((e) => matches(e, f));
    const list = $("#timeline-list");
    $("#result-count").textContent = state.entries.length
      ? entriesWord(visible.length)
      : "";

    if (!visible.length) {
      const has = state.entries.length > 0;
      list.replaceChildren(
        el(
          "div",
          { class: "empty" },
          el("h3", { text: has ? "Nothing matches" : "No entries yet" }),
          el("p", {
            text: has
              ? "Try another search, or clear the year, month and tag filters."
              : "Add a day to data/data.json and it will show up here.",
          }),
        ),
      );
      return;
    }
    const frag = document.createDocumentFragment();
    let key = "",
      listNode,
      countNode,
      n = 0;
    for (const e of visible) {
      if (e.date.slice(0, 7) !== key) {
        key = e.date.slice(0, 7);
        n = 0;
        countNode = el("span");
        listNode = el("div", { class: "group-list" });
        frag.append(
          el(
            "section",
            { class: "group" },
            el(
              "h3",
              { class: "group-title" },
              `${MONTHS[+key.slice(5) - 1]} ${key.slice(0, 4)}`,
              countNode,
            ),
            listNode,
          ),
        );
      }
      countNode.textContent = entriesWord(++n);
      listNode.append(entryCard(e));
    }
    list.replaceChildren(frag);
  }

  function renderTagChips() {
    const counts = new Map();
    for (const e of state.entries)
      for (const t of e.tags) {
        const k = t.toLowerCase();
        counts.set(k, {
          name: counts.get(k)?.name || t,
          n: (counts.get(k)?.n || 0) + 1,
        });
      }
    const top = [...counts.entries()]
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 12);
    const box = $("#tag-chips");
    box.hidden = !top.length;
    box.replaceChildren(
      ...(top.length
        ? [
            { key: "", name: "All" },
            ...top.map(([key, v]) => ({ key, name: v.name })),
          ]
        : []
      ).map((t) =>
        el("button", {
          type: "button",
          class: "chip",
          "data-tag": t.key,
          "aria-pressed": String(state.tag === t.key),
          text: t.key ? `#${t.name}` : t.name,
        }),
      ),
    );
  }

  function setTag(tag) {
    state.tag = tag;
    renderTagChips();
    renderTimeline();
  }

  function setupFilters(years) {
    $("#filter-year").replaceChildren(
      el("option", { value: "", text: "All years" }),
      ...years.map((y) => el("option", { value: y, text: y })),
    );
    $("#filter-month").replaceChildren(
      el("option", { value: "", text: "All months" }),
      ...MONTHS.map((m, i) => el("option", { value: pad(i + 1), text: m })),
    );
    let timer;
    $("#search").addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(renderTimeline, 120);
    });
    $("#filter-year").addEventListener("change", renderTimeline);
    $("#filter-month").addEventListener("change", renderTimeline);
    $("#tag-chips").addEventListener("click", (e) => {
      const c = e.target.closest(".chip");
      if (c) setTag(c.dataset.tag);
    });
    $("#timeline-list").addEventListener("click", (e) => {
      const c = e.target.closest(".copy");
      if (c) return copyLink(c);
      const t = e.target.closest(".tag");
      if (!t) return;
      setTag(state.tag === t.dataset.tag ? "" : t.dataset.tag);
      $("#tag-chips").scrollIntoView({
        behavior: reduceMotion() ? "auto" : "smooth",
        block: "center",
      });
    });
  }

  async function copyLink(btn) {
    const url = `${location.origin}${location.pathname}#${btn.dataset.copy}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const t = el("textarea", { readonly: true });
      t.value = url;
      document.body.append(t);
      t.select();
      try {
        document.execCommand("copy");
      } catch {
        /* ignore */
      }
      t.remove();
    }
    history.replaceState(null, "", `#${btn.dataset.copy}`);
    btn.querySelector(".lbl").textContent = "Copied";
    btn.classList.add("done");
    setTimeout(() => {
      btn.querySelector(".lbl").textContent = "Copy link";
      btn.classList.remove("done");
    }, 1500);
  }

  function routeHash() {
    const day = location.hash.slice(1);
    if (DATE_RE.test(day) && state.byDate.has(day)) goToDay(day, false);
  }

  function goToDay(date, updateHash = true) {
    if (updateHash) history.replaceState(null, "", `#${date}`);
    const view = { y: +date.slice(0, 4), m: +date.slice(5, 7) - 1 };
    if (view.y !== state.view.y || view.m !== state.view.m) {
      state.view = view;
      renderCalendar();
    }
    const f = filters();
    if (f.q || f.year || f.month || f.tag) {
      $("#search").value = "";
      $("#filter-year").value = "";
      $("#filter-month").value = "";
      state.tag = "";
      renderTagChips();
      renderTimeline();
    }
    const target = document.getElementById(`day-${date}`);
    if (!target) return;
    target.scrollIntoView({
      behavior: reduceMotion() ? "auto" : "smooth",
      block: "center",
    });
    target.focus({ preventScroll: true });
    target.classList.add("flash");
    setTimeout(() => target.classList.remove("flash"), 1800);
  }

  /* ---------- Tag breakdown ---------- */

  const PALETTE = [
    "#059669",
    "#6366f1",
    "#f59e0b",
    "#0ea5e9",
    "#ec4899",
    "#8b5cf6",
  ];
  const OTHER = "#98a2b3";
  let tagRange = "all";
  const svgEl = (tag, attrs) => {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };

  function renderTags() {
    const now = todayISO();
    const prefix =
      tagRange === "month"
        ? now.slice(0, 7)
        : tagRange === "year"
          ? now.slice(0, 4)
          : "";
    const counts = new Map();
    let days = 0;
    for (const e of state.entries) {
      if (!e.date.startsWith(prefix) || !e.tags.length) continue;
      days++;
      for (const t of e.tags) {
        const k = t.toLowerCase();
        const c = counts.get(k) || { name: t, key: k, n: 0 };
        c.n++;
        counts.set(k, c);
      }
    }
    const sorted = [...counts.values()].sort(
      (a, b) => b.n - a.n || a.name.localeCompare(b.name),
    );
    const total = sorted.reduce((s, t) => s + t.n, 0);
    const donut = $("#donut"),
      list = $("#tag-list");

    if (!total) {
      donut.replaceChildren();
      list.replaceChildren(
        el("li", {
          class: "muted",
          text: "No tags in this range yet. Add #tags to the lines you log.",
        }),
      );
      return;
    }
    const top = sorted.slice(0, 6).map((t, i) => ({ ...t, color: PALETTE[i] }));
    const rest = sorted.slice(6).reduce((s, t) => s + t.n, 0);
    const slices = rest
      ? [...top, { name: "Other", key: "", n: rest, color: OTHER }]
      : top;

    const C = 2 * Math.PI * 40;
    const svg = svgEl("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
    svg.append(svgEl("circle", { cx: 50, cy: 50, r: 40, stroke: "#eef1f4" }));
    let offset = 0;
    for (const s of slices) {
      const len = (s.n / total) * C;
      svg.append(
        svgEl("circle", {
          cx: 50,
          cy: 50,
          r: 40,
          stroke: s.color,
          "stroke-dasharray": `${Math.max(0, len - 1.5)} ${C - Math.max(0, len - 1.5)}`,
          "stroke-dashoffset": -offset,
        }),
      );
      offset += len;
    }
    donut.replaceChildren(
      svg,
      el(
        "div",
        { class: "mid" },
        el("b", { text: sorted.length }),
        el("span", { text: sorted.length === 1 ? "tag" : "tags" }),
      ),
    );
    donut.setAttribute(
      "aria-label",
      `Tag breakdown across ${plural(days, "day")}`,
    );

    const max = slices[0].n;
    list.replaceChildren(
      ...slices.map((s) => {
        const bar = el("u");
        bar.style.width = `${(s.n / max) * 100}%`;
        bar.style.background = s.color;
        const dot = el("i");
        dot.style.background = s.color;
        const row = el(
          "button",
          {
            type: "button",
            class: "tag-row",
            "data-tag": s.key,
            disabled: s.key ? null : true,
          },
          dot,
          el("span", { text: s.key ? `#${s.name}` : "Other" }),
          el("span", {
            class: "meta",
            text: `${plural(s.n, "day")} · ${Math.round((s.n / total) * 100)}%`,
          }),
          el("span", { class: "bar" }, bar),
        );
        return el("li", {}, row);
      }),
    );
  }

  function setupTags() {
    $("#tag-range").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-range]");
      if (!b) return;
      tagRange = b.dataset.range;
      document
        .querySelectorAll("#tag-range button")
        .forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderTags();
    });
    $("#tag-list").addEventListener("click", (e) => {
      const r = e.target.closest(".tag-row[data-tag]");
      if (!r || !r.dataset.tag) return;
      setTag(r.dataset.tag);
      $("#timeline").scrollIntoView({
        behavior: reduceMotion() ? "auto" : "smooth",
      });
    });
  }

  /* ---------- PDF export (browser print, no libraries) ---------- */

  function buildPrintView(label, list) {
    const { profile } = state;
    const name = clean(profile.name);
    const root = $("#print-view");
    const things = list.reduce((n, e) => n + e.did.length, 0);
    const tagCounts = new Map();
    list.forEach((e) =>
      e.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)),
    );
    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([t]) => `#${t}`)
      .join("  ");
    const sum = (value, text) =>
      el("div", {}, el("b", { text: value }), el("span", { text }));
    const nodes = [
      el("h1", { text: `DevLog${name ? `: ${name}` : ""}` }),
      el("p", {
        class: "p-sub",
        text: `${label} · generated ${formatDate(todayISO())}`,
      }),
      el(
        "div",
        { class: "p-sum" },
        sum(list.length, "days logged"),
        sum(things, "things done"),
        sum(tagCounts.size, "tags"),
        topTags ? sum(topTags, "top tags") : null,
      ),
    ];
    let key = "";
    for (const e of list) {
      if (e.date.slice(0, 7) !== key) {
        key = e.date.slice(0, 7);
        nodes.push(
          el("h2", { text: `${MONTHS[+key.slice(5) - 1]} ${key.slice(0, 4)}` }),
        );
      }
      nodes.push(
        el(
          "div",
          { class: "p-entry" },
          el("div", {
            class: "p-date",
            text: formatDate(e.date, { weekday: "long" }),
          }),
          e.title ? el("h3", { text: e.title }) : null,
          e.did.length
            ? el("ul", {}, ...e.did.map((l) => el("li", { text: l })))
            : null,
          e.learned
            ? el("p", { class: "p-learn", text: `Learned: ${e.learned}` })
            : null,
          e.tags.length
            ? el("p", {
                class: "p-tags",
                text: e.tags.map((t) => `#${t}`).join("  "),
              })
            : null,
        ),
      );
    }
    if (!list.length)
      nodes.push(el("p", { text: "No entries in this range." }));
    root.replaceChildren(...nodes);
  }

  function exportPdf(scope) {
    const { y, m } = state.view;
    const prefix =
      scope === "month" ? monthKey(y, m) : scope === "year" ? String(y) : "";
    const label =
      scope === "month"
        ? `${MONTHS[m]} ${y}`
        : scope === "year"
          ? String(y)
          : "All entries";
    buildPrintView(
      label,
      state.entries.filter((e) => e.date.startsWith(prefix)),
    );
    const previous = document.title;
    document.title = `DevLog ${prefix || "all"}`;
    const restore = () => {
      document.title = previous;
      $("#print-view").replaceChildren();
      removeEventListener("afterprint", restore);
    };
    addEventListener("afterprint", restore);
    window.print();
  }

  function setupExport() {
    const btn = $("#export-btn"),
      menu = $("#export-menu");
    const close = () => {
      menu.hidden = true;
      btn.setAttribute("aria-expanded", "false");
    };
    btn.hidden = false;
    btn.addEventListener("click", () => {
      if (!menu.hidden) return close();
      const { y, m } = state.view;
      menu.replaceChildren(
        ...[
          ["month", `${MONTHS[m]} ${y}`, "Month shown in the calendar"],
          ["year", String(y), "Whole year"],
          ["all", "Everything", "Every entry"],
        ].map(([scope, title, sub]) =>
          el(
            "button",
            { type: "button", "data-scope": scope },
            title,
            el("small", { text: sub }),
          ),
        ),
      );
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    });
    menu.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-scope]");
      if (b) {
        close();
        exportPdf(b.dataset.scope);
      }
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".menu-wrap")) close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
      if (
        e.key === "/" &&
        !/^(input|textarea|select)$/i.test(e.target.tagName)
      ) {
        e.preventDefault();
        $("#search").focus();
      }
    });
  }

  /* ---------- Page chrome and start-up ---------- */

  function renderChrome() {
    const { profile, entries } = state;
    const name = clean(profile.name);
    const who = [name, clean(profile.title)].filter(Boolean).join(", ");
    $("#header-year").textContent = new Date().getFullYear();
    $("#foot-name").textContent = name ? `DevLog by ${name}` : "DevLog";
    $("#hero-meta").textContent = entries.length
      ? `${who || "Journal"} · last entry ${formatDate(entries[0].date)}`
      : who || "No entries yet";
    const repo = clean(profile.github);
    if (/^https:\/\//.test(repo)) {
      const a = $("#repo-link");
      a.href = repo;
      a.hidden = false;
    }
  }

  function showError(error) {
    $("#app").hidden = true;
    $("#week-card").hidden = true;
    $("#today-status").textContent = "Journal unavailable";
    $("#hero-meta").textContent = "";
    const box = $("#status");
    box.hidden = false;
    box.className = "status error";
    box.replaceChildren(
      el("h2", { text: "The journal could not be loaded" }),
      el("p", { text: error.message }),
      el(
        "p",
        { class: "small" },
        location.protocol === "file:"
          ? "Browsers block data loading from file:// pages. Run a local server instead, for example: python -m http.server"
          : `Open ${new URL(DATA_URL, location.href).href} directly to see what the server returns.`,
      ),
    );
  }

  async function init() {
    try {
      Object.assign(state, await loadData());
    } catch (error) {
      console.error(error);
      return showError(error);
    }

    const now = new Date();
    const years = [
      ...new Set([
        now.getFullYear(),
        ...state.entries.map((e) => +e.date.slice(0, 4)),
      ]),
    ].sort((a, b) => b - a);
    const latest = state.entries[0]?.date;
    // Open on the current month, or the latest logged month if that is further ahead.
    const current = now.getFullYear() * 12 + now.getMonth();
    const latestIdx = latest
      ? +latest.slice(0, 4) * 12 + (+latest.slice(5, 7) - 1)
      : current;
    const idx = Math.max(current, latestIdx);
    state.view = { y: Math.floor(idx / 12), m: idx % 12 };

    renderChrome();
    renderHero();
    renderStats();
    setupCalendar(years);
    renderCalendar();
    setupFilters(
      years.filter((y) =>
        state.entries.some((e) => e.date.startsWith(String(y))),
      ),
    );
    renderTagChips();
    renderTimeline();
    setupTags();
    renderTags();
    setupExport();

    $("#status").hidden = true;
    $("#app").hidden = false;
    routeHash();
    addEventListener("hashchange", routeHash);
  }

  init();
})();
