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
  const PROJ_RE = /(^|\s)@([\w+-]+)/g;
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
    const projects = [];
    const did = toList(o.did ?? o.activities)
      .map((line) => {
        let project = "";
        const text = line
          .replace(TAG_RE, (_, lead, t) => {
            addTag(t);
            return lead;
          })
          .replace(PROJ_RE, (_, lead, p) => {
            project = p.replace(/-/g, " ");
            projects.push(project);
            return lead;
          })
          .replace(/\s+/g, " ")
          .trim();
        return text ? { text, project } : null;
      })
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
    entry.haystack = [
      entry.title,
      entry.learned,
      ...did.map((d) => d.text),
      ...projects,
      ...entry.tags,
    ]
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
        const stagger = `--i:${i}`;
        const label = `${formatDate(date)}: ${e ? plural(e.count, "activity") : "nothing logged"}`;
        return e
          ? el(
              "button",
              {
                type: "button",
                class: cls,
                "data-date": date,
                "aria-label": label,
                style: stagger,
              },
              wd,
              ring,
            )
          : el(
              "div",
              { class: cls, role: "img", "aria-label": label, style: stagger },
              wd,
              ring,
            );
      }),
    );
    renderHeat(today);
    $("#week-card").classList.remove("pending");
    week.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-date]");
      if (b) goToDay(b.dataset.date);
    });
  }

  /* ---------- Motion ---------- */

  // One orchestrated moment on load (week dots, then the heatmap wave, then a ping on today).
  // `onReveal` replays the same fill once when the calendar and tag web first scroll into view.
  const MOTION = { onLoad: true, onReveal: true };

  /** Runs `play` the first time `node` is on screen. Returns true if it took over. */
  const canReveal = () =>
    MOTION.onReveal && !reduceMotion() && "IntersectionObserver" in window;

  function onFirstView(node, play, threshold = 0.2) {
    if (!canReveal()) return false;
    node.classList.add("wait");
    const io = new IntersectionObserver(
      (hits) => {
        if (!hits.some((h) => h.isIntersecting)) return;
        io.disconnect();
        node.classList.remove("wait");
        node.classList.add("play");
        play?.();
        setTimeout(() => node.classList.remove("play"), 2400);
      },
      { threshold },
    );
    io.observe(node);
    return true;
  }

  /* ---------- Tooltip ---------- */

  function tipContent(node) {
    const date = node.dataset.date;
    if (!date)
      return node.dataset.tipText
        ? [el("b", { text: node.dataset.tipText })]
        : null;
    const head = el("b", {
      text: formatDate(date, {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
    });
    const e = state.byDate.get(date);
    if (!e) return [head, el("span", { text: "Nothing logged" })];
    const line = [plural(e.count, "thing"), e.title]
      .filter(Boolean)
      .join(" · ");
    return [
      head,
      el("span", { text: line }),
      e.tags.length
        ? el("span", {
            class: "tg",
            text: e.tags.map((t) => `#${t}`).join(" "),
          })
        : null,
    ].filter(Boolean);
  }

  function setupTip() {
    const tip = $("#tip");
    let current = null;
    const hide = () => {
      current = null;
      tip.classList.remove("on");
    };
    const show = (target) => {
      const content = tipContent(target);
      if (!content) return hide();
      current = target;
      tip.replaceChildren(...content);
      const r = target.getBoundingClientRect();
      const w = tip.offsetWidth,
        h = tip.offsetHeight;
      const x = Math.max(
        8,
        Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8),
      );
      const y = r.top - h - 10 < 8 ? r.bottom + 10 : r.top - h - 10;
      tip.style.left = `${x}px`;
      tip.style.top = `${y}px`;
      tip.classList.add("on");
    };
    document.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      const t = e.target.closest(".tp");
      if (t && t !== current) show(t);
      else if (!t) hide();
    });
    document.addEventListener("focusin", (e) => {
      const t = e.target.closest?.(".tp");
      if (t && e.target.matches(":focus-visible")) show(t);
    });
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide);
    addEventListener("scroll", hide, { passive: true });
  }

  /* ---------- 26-week heatmap (hero) ---------- */

  const levelFor = (n) => (n <= 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4);

  function renderHeat(today) {
    const weekday = (toUtc(today).getUTCDay() + 6) % 7;
    const start = addDays(today, -(weekday + 25 * 7));
    const months = [];
    let last = -1;
    for (let c = 0; c < 26; c++) {
      const mo = +addDays(start, c * 7).slice(5, 7) - 1;
      if (mo !== last) {
        months.push(
          el("span", {
            text: MONTHS[mo].slice(0, 3),
            style: `grid-column:${c + 1}`,
          }),
        );
        last = mo;
      }
    }
    const cells = Array.from({ length: 26 * 7 }, (_, i) => {
      const date = addDays(start, i);
      if (date > today) return el("span", { class: "gap" });
      const e = state.byDate.get(date);
      const pos = `--c:${Math.floor(i / 7)};--r:${i % 7}`;
      const now = date === today ? " now" : "";
      if (!e)
        return el("span", { class: `tp${now}`, "data-date": date, style: pos });
      return el("button", {
        type: "button",
        class: `tp fill l${levelFor(e.count)}${now}`,
        "data-date": date,
        "aria-label": `${formatDate(date)}: ${plural(e.count, "activity")}`,
        style: pos,
      });
    });
    $("#heat-months").replaceChildren(...months);
    const heat = $("#heat");
    heat.replaceChildren(...cells);
    heat.classList.toggle("play", MOTION.onLoad);
    heat.onclick = (ev) => {
      const b = ev.target.closest("button[data-date]");
      if (b) goToDay(b.dataset.date);
    };
  }

  /* ---------- Calendar: month rings + year in pixels ---------- */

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

  // Progress ring for a calendar day (pathLength 100 so --p maps straight to the arc).
  const SVGNS = "http://www.w3.org/2000/svg";
  function ringSvg() {
    const svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("viewBox", "0 0 44 44");
    svg.setAttribute("class", "dr");
    svg.setAttribute("aria-hidden", "true");
    for (const cls of ["dt", "da"]) {
      const c = document.createElementNS(SVGNS, "circle");
      c.setAttribute("class", cls);
      c.setAttribute("cx", "22");
      c.setAttribute("cy", "22");
      c.setAttribute("r", "19");
      c.setAttribute("pathLength", "100");
      c.setAttribute("transform", "rotate(-90 22 22)"); // start at 12 o'clock
      svg.append(c);
    }
    return svg;
  }

  const firstOffset = (y, m) =>
    (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7; // Monday first
  const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

  function renderCalendar() {
    const { y, m } = state.view;
    const today = todayISO();
    const { min, max } = monthBounds();
    const index = y * 12 + m;

    document.querySelectorAll(".ring-key .rk").forEach((k) => {
      if (!k.firstChild) k.append(ringSvg());
    });
    $("#cal-title").textContent = `${MONTHS[m]} ${y}`;
    $("#prev").disabled = index <= min;
    $("#next").disabled = index >= max;
    $("#cal-year").value = y;

    // Always 42 cells (6 weeks) so the card never changes height between months.
    const offset = firstOffset(y, m);
    const total = daysIn(y, m);
    let logged = 0,
      things = 0;
    const cells = Array.from({ length: 42 }, (_, k) => {
      const d = k - offset + 1;
      if (d < 1 || d > total)
        return el("div", { class: "day pad", "aria-hidden": "true" });
      const date = `${monthKey(y, m)}-${pad(d)}`;
      const e = state.byDate.get(date);
      const cls = `day${date === today ? " today" : ""}${date > today ? " future" : ""}`;
      const wave = `--i:${(k % 7) + Math.floor(k / 7)}`;
      if (!e)
        return el("div", { class: cls, style: wave }, el("span", { text: d }));
      logged++;
      things += e.count;
      return el(
        "button",
        {
          type: "button",
          class: `${cls} tp fill l${levelFor(e.count)}`,
          "data-date": date,
          "aria-label": `${formatDate(date)}: ${plural(e.count, "activity")}`,
          style: wave,
        },
        ringSvg(),
        el("span", { text: d }),
      );
    });
    $("#cal-days").replaceChildren(...cells);
    $("#cal-summary").textContent = logged
      ? `${plural(logged, "day")} logged · ${plural(things, "thing")}`
      : "Nothing logged this month";

    renderYear();
    renderFacts();
  }

  function renderYear() {
    const { y, m } = state.view;
    const { min, max } = monthBounds();
    let yearDays = 0;
    const tiles = Array.from({ length: 12 }, (_, i) => {
      const prefix = monthKey(y, i);
      const offset = firstOffset(y, i);
      const total = daysIn(y, i);
      let days = 0,
        things = 0;
      const cells = Array.from({ length: 42 }, (_, k) => {
        const d = k - offset + 1;
        if (d < 1 || d > total) return el("i", { class: "e" });
        const e = state.byDate.get(`${prefix}-${pad(d)}`);
        if (!e) return el("i");
        days++;
        things += e.count;
        return el("i", {
          class: `fill l${levelFor(e.count)}`,
          style: `--w:${Math.floor(k / 7)}`,
        });
      });
      yearDays += days;
      const idx = y * 12 + i;
      const summary = `${MONTHS[i]} ${y}: ${plural(days, "day")}, ${plural(things, "thing")}`;
      return el(
        "button",
        {
          type: "button",
          class: "mt tp",
          "data-month": i,
          "data-tip-text": summary,
          "aria-label": summary,
          "aria-current": i === m ? "true" : null,
          disabled: idx < min || idx > max,
          style: `--t:${i}`,
        },
        el(
          "span",
          { class: "mt-top" },
          el("b", { text: MONTHS[i].slice(0, 3) }),
          el("em", { text: things || "" }),
        ),
        el("span", { class: "mt-grid" }, ...cells),
      );
    });
    $("#months").replaceChildren(...tiles);
    $("#year-sum").textContent = yearDays
      ? `${plural(yearDays, "day")} logged in ${y}`
      : `Nothing logged in ${y}`;
  }

  function renderFacts() {
    const { y, m } = state.view;
    const list = state.entries
      .filter((e) => e.date.startsWith(monthKey(y, m)))
      .reverse(); // oldest first
    const fact = (label, value, sub, props = {}) => {
      const link = Boolean(props["data-date"]);
      return el(
        link ? "button" : "div",
        { class: "fact", type: link ? "button" : null, ...props },
        el("span", { class: "k", text: label }),
        el(
          "span",
          { class: "val" },
          el("b", { class: value ? "" : "none", text: value || "None yet" }),
          value && sub ? el("small", { text: sub }) : null,
        ),
      );
    };

    let best = null,
      run = 0,
      bestRun = 0,
      prev = null;
    const tags = new Map();
    for (const e of list) {
      if (!best || e.count >= best.count) best = e;
      run = prev && addDays(prev, 1) === e.date ? run + 1 : 1;
      bestRun = Math.max(bestRun, run);
      prev = e.date;
      for (const t of e.tags) {
        const k = t.toLowerCase();
        tags.set(k, {
          name: tags.get(k)?.name || t,
          n: (tags.get(k)?.n || 0) + 1,
        });
      }
    }
    const top = [...tags.values()].sort(
      (a, b) => b.n - a.n || a.name.localeCompare(b.name),
    )[0];
    const dayName = (d) =>
      formatDate(d, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: undefined,
      });
    $("#facts").replaceChildren(
      fact(
        "Best day",
        best && dayName(best.date),
        best && plural(best.count, "thing"),
        best ? { "data-date": best.date } : {},
      ),
      fact("Top tag", top && `#${top.name}`, top && plural(top.n, "day")),
      fact("Longest run", bestRun && plural(bestRun, "day"), "in a row"),
    );
  }

  function setupCalendar(years) {
    const sel = $("#cal-year");
    sel.replaceChildren(
      ...years.map((yr) => el("option", { value: yr, text: yr })),
    );
    const clamp = (idx) =>
      Math.min(Math.max(idx, monthBounds().min), monthBounds().max);
    const go = (idx) => {
      idx = clamp(idx);
      state.view = { y: Math.floor(idx / 12), m: idx % 12 };
      renderCalendar();
    };
    $("#prev").addEventListener("click", () =>
      go(state.view.y * 12 + state.view.m - 1),
    );
    $("#next").addEventListener("click", () =>
      go(state.view.y * 12 + state.view.m + 1),
    );
    sel.addEventListener("change", () => go(+sel.value * 12 + state.view.m));
    $("#months").addEventListener("click", (e) => {
      const b = e.target.closest(".mt");
      if (b && !b.disabled) go(state.view.y * 12 + +b.dataset.month);
    });
    $("#cal-days").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-date]");
      if (b) goToDay(b.dataset.date);
    });
    $("#facts").addEventListener("click", (e) => {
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
          ...e.did.map((item) =>
            el(
              "li",
              {},
              item.text,
              item.project
                ? el("span", { class: "proj", text: item.project })
                : null,
            ),
          ),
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

  /* ---------- Tag web ---------- */

  // Tags sit on an orbit, ranked clockwise from the top. Bubble size is days logged;
  // a line joins two tags that were used on the same day, and gets heavier the more days they share.
  const MAX_NODES = 8;
  const MIN_NODES = 2;
  const RING = 31; // orbit radius, in % of the square box
  let tagRange = "all";
  const web = { nodes: [], links: [], notes: [], idle: "" };
  const svgEl = (tag, attrs) => {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const spot = (i, n) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; // first tag sits straight up
    return [50 + Math.cos(a) * RING, 50 + Math.sin(a) * RING];
  };
  const shade = (r) => (r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1); // same 4 steps as the heatmaps

  function hotNode(i, on) {
    $("#web").classList.toggle("focus", on);
    web.nodes.forEach((node, j) => {
      const near = web.links.some(
        (l) => (l.a === i && l.b === j) || (l.b === i && l.a === j),
      );
      node.classList.toggle("hot", on && j === i);
      node.classList.toggle("near", on && near);
    });
    web.links.forEach((l) =>
      l.path.classList.toggle("on", on && (l.a === i || l.b === i)),
    );
    $("#tag-list")
      .querySelector(`.tag-row[data-i="${i}"]`)
      ?.classList.toggle("hot", on);
    $("#web-note").textContent = (on && web.notes[i]) || web.idle;
  }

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
        const c = counts.get(k) || { name: t, key: k, n: 0, last: "" };
        c.n++;
        if (e.date > c.last) c.last = e.date;
        counts.set(k, c);
      }
    }
    const sorted = [...counts.values()].sort(
      (a, b) => b.n - a.n || a.name.localeCompare(b.name),
    );
    const top = sorted.slice(0, MAX_NODES);
    const box = $("#web-box"),
      host = $("#web"),
      list = $("#tag-list");
    const showWeb = top.length >= MIN_NODES;
    box.hidden = !showWeb;
    $(".ins-wrap").classList.toggle("solo", !showWeb);
    web.nodes = [];
    web.links = [];

    if (!sorted.length) {
      list.replaceChildren(
        el("li", {
          class: "muted",
          text: "No tags in this range yet. Add #tags to the lines you log.",
        }),
      );
      return;
    }

    if (showWeb) {
      const n = top.length;
      const ref = Math.max(4, top[0].n); // bubbles keep a sensible scale on a young log
      const weekAgo = addDays(now, -6);

      // Count the days each pair of visible tags shared.
      const slot = new Map(top.map((t, i) => [t.key, i]));
      const pairs = new Map();
      for (const e of state.entries) {
        if (!e.date.startsWith(prefix)) continue;
        const ix = [...new Set(e.tags.map((t) => slot.get(t.toLowerCase())))]
          .filter((i) => i !== undefined)
          .sort((a, b) => a - b);
        for (let x = 0; x < ix.length; x++)
          for (let y = x + 1; y < ix.length; y++) {
            const k = `${ix[x]}-${ix[y]}`;
            pairs.set(k, (pairs.get(k) || 0) + 1);
          }
      }
      const links = [...pairs]
        .map(([k, shared]) => {
          const [a, b] = k.split("-").map(Number);
          return { a, b, shared };
        })
        .sort((p, q) => p.shared - q.shared); // heaviest drawn last, on top
      const heaviest = links.length ? links[links.length - 1].shared : 1;

      const svg = svgEl("svg", {
        viewBox: "0 0 100 100",
        "aria-hidden": "true",
      });
      svg.append(svgEl("circle", { class: "orbit", cx: 50, cy: 50, r: RING }));
      links.forEach((l, k) => {
        const [ax, ay] = spot(l.a, n);
        const [bx, by] = spot(l.b, n);
        const cx = (ax + bx) / 2 + (50 - (ax + bx) / 2) * 0.6; // bow each line toward the middle
        const cy = (ay + by) / 2 + (50 - (ay + by) / 2) * 0.6;
        l.path = svgEl("path", {
          class: "wl",
          d: `M${ax.toFixed(2)} ${ay.toFixed(2)}Q${cx.toFixed(2)} ${cy.toFixed(2)} ${bx.toFixed(2)} ${by.toFixed(2)}`,
          pathLength: 1,
          "stroke-width": (0.3 + 1.2 * (l.shared / heaviest)).toFixed(2),
          style: `--k:${k};--o:${(0.1 + 0.26 * (l.shared / heaviest)).toFixed(2)}`,
        });
        svg.append(l.path);
      });
      web.links = links;

      // Each tag's closest partner, for the caption.
      web.notes = top.map((t, i) => {
        const mine = links
          .filter((l) => l.a === i || l.b === i)
          .sort((p, q) => q.shared - p.shared || p.a + p.b - (q.a + q.b))[0];
        if (!mine) return `${t.name} has not shared a day with another tag yet`;
        const other = top[mine.a === i ? mine.b : mine.a];
        return `${t.name} goes with ${other.name} most: ${plural(mine.shared, "day")}`;
      });
      const best = links[links.length - 1];
      web.idle = best
        ? `Most often together: ${top[best.a].name} + ${top[best.b].name}, ${plural(best.shared, "day")}`
        : "No two tags have shared a day yet";
      $("#web-note").textContent = web.idle;

      web.nodes = top.map((t, i) => {
        const [x, y] = spot(i, n);
        const d = 8 + 10 * Math.sqrt(t.n / ref);
        const active = t.last >= weekAgo;
        const label = `${t.name}: ${plural(t.n, "day")}${active ? ", used this week" : ""}`;
        return el(
          "button",
          {
            type: "button",
            class: `wn tp s${shade(t.n / top[0].n)}${y < 50 - RING * 0.35 ? " up" : ""}`,
            "data-tag": t.key,
            "data-i": i,
            "data-tip-text": label,
            "aria-label": `${label}. Show entries`,
            style: `--x:${x.toFixed(2)}%;--y:${y.toFixed(2)}%;--d:${d.toFixed(2)};--k:${i}`,
          },
          el("b", { text: t.n }),
          el("span", { class: "wt", text: t.name }),
          active ? el("i", { class: "live" }) : null,
        );
      });
      host.classList.remove("focus");
      host.replaceChildren(svg, ...web.nodes);
    }

    const rows = top.map((t, i) => {
      const bar = el("u");
      bar.style.width = `${(t.n / top[0].n) * 100}%`;
      return el(
        "li",
        {},
        el(
          "button",
          {
            type: "button",
            class: "tag-row",
            "data-tag": t.key,
            "data-i": showWeb ? i : null,
          },
          el("span", { text: `#${t.name}` }),
          el("span", {
            class: "meta",
            text: `${plural(t.n, "day")} · ${Math.round((t.n / days) * 100)}%`,
          }),
          el("span", { class: "bar" }, bar),
        ),
      );
    });
    if (sorted.length > top.length)
      rows.push(
        el("li", {
          class: "more muted",
          text: `+ ${plural(sorted.length - top.length, "more tag")}`,
        }),
      );
    list.replaceChildren(...rows);
  }

  function setupTags() {
    const jump = (tag) => {
      setTag(tag);
      $("#timeline").scrollIntoView({
        behavior: reduceMotion() ? "auto" : "smooth",
      });
    };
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
      if (r?.dataset.tag) jump(r.dataset.tag);
    });
    $("#web").addEventListener("click", (e) => {
      const c = e.target.closest(".wn");
      if (c) jump(c.dataset.tag);
    });
    // Hovering a bubble or a list row lights up the tag and the lines it shares with others.
    const lit = (on) => (e) => {
      const t = e.target.closest("[data-i]");
      if (t) hotNode(+t.dataset.i, on);
    };
    for (const root of [$("#web"), $("#tag-list")]) {
      root.addEventListener("pointerover", lit(true));
      root.addEventListener("pointerout", lit(false));
      root.addEventListener("focusin", lit(true));
      root.addEventListener("focusout", lit(false));
    }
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
            ? el(
                "ul",
                {},
                ...e.did.map((l) =>
                  el("li", {
                    text: l.project ? `${l.text} (${l.project})` : l.text,
                  }),
                ),
              )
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
      const a = $("#github-link");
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
    setupTip();

    $("#status").hidden = true;
    $("#app").hidden = false;
    // Below the fold: hold the fill until each card is actually seen.
    onFirstView($("#calendar"));
    onFirstView($("#insights"));
    routeHash();
    addEventListener("hashchange", routeHash);
  }

  init();
})();
