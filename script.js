/* DevLog: reads data/data.json and renders everything from it. */
(() => {
  'use strict';

  const DATA_URL = 'data/data.json';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const WEEKDAYS = ['', 'Mon', '', 'Wed', '', 'Fri', ''];
  const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

  const $ = (sel) => document.querySelector(sel);
  const state = { profile: {}, entries: [], counts: new Map(), heatmapYear: null };

  /* ---------- Helpers ---------- */

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === 'text') node.textContent = value;
      else node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.filter(Boolean));
    return node;
  }

  const clean = (v) => (typeof v === 'string' ? v.trim() : '');
  const toList = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map(clean).filter(Boolean);
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Returns a UTC Date for a valid YYYY-MM-DD string, otherwise null. */
  function parseDate(str) {
    const m = DATE_RE.exec(str || '');
    if (!m) return null;
    const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return date.toISOString().slice(0, 10) === str ? date : null;
  }

  const formatDate = (str, opts) =>
    parseDate(str).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', ...opts });

  const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

  /* ---------- Data loading and normalising ---------- */

  async function loadData() {
    const response = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not load ${DATA_URL} (HTTP ${response.status}).`);
    let raw;
    try {
      raw = await response.json();
    } catch {
      throw new Error(`${DATA_URL} is not valid JSON. Check for a missing comma, quote or bracket.`);
    }
    return normalise(raw);
  }

  function normalise(raw) {
    const root = raw && typeof raw === 'object' ? raw : {};
    const profile = root.profile && typeof root.profile === 'object' ? root.profile : {};
    const list = Array.isArray(root.entries) ? root.entries : [];
    const entries = [];

    list.forEach((item, index) => {
      if (!item || typeof item !== 'object' || !parseDate(item.date)) {
        console.warn(`DevLog: skipped entries[${index}] (missing or invalid "date", expected YYYY-MM-DD).`);
        return;
      }
      const entry = {
        date: item.date,
        title: clean(item.title),
        activities: toList(item.activities),
        learning: clean(item.learning),
        tags: toList(item.tags)
      };
      entry.haystack = [entry.title, entry.learning, ...entry.activities, ...entry.tags].join('\n').toLowerCase();
      entries.push(entry);
    });

    entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

    const counts = new Map();
    for (const e of entries) counts.set(e.date, (counts.get(e.date) || 0) + Math.max(1, e.activities.length));
    return { profile, entries, counts };
  }

  /* ---------- Statistics ---------- */

  function renderStats() {
    const { entries, counts } = state;
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const stats = [
      ['Total entries', entries.length],
      ['Days logged', counts.size],
      ['Activities recorded', entries.reduce((n, e) => n + e.activities.length, 0)],
      [`Entries in ${MONTHS[now.getMonth()]}`, entries.filter((e) => e.date.startsWith(monthKey)).length]
    ];
    $('#stats-grid').replaceChildren(
      ...stats.map(([label, value]) => el('div', { class: 'stat' }, el('dt', { text: label }), el('dd', { text: value.toLocaleString() })))
    );
  }

  /* ---------- Heatmap ---------- */

  const levelFor = (n) => (n <= 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4);

  function renderHeatmap(year) {
    state.heatmapYear = year;
    const start = Date.UTC(year, 0, 1);
    const offset = new Date(start).getUTCDay(); // Sunday-first columns, like GitHub
    const daysInYear = (Date.UTC(year + 1, 0, 1) - start) / 864e5;
    const weeks = Math.ceil((offset + daysInYear) / 7);
    const today = new Date().toISOString().slice(0, 10);

    const grid = el('div', { class: 'hm-grid', role: 'grid', 'aria-label': `Activity in ${year}` });
    for (let i = 0; i < offset; i++) grid.append(el('i', { class: 'cell spacer' }));

    let activeDays = 0, total = 0;
    const monthStartWeek = [];
    for (let i = 0; i < daysInYear; i++) {
      const date = new Date(start + i * 864e5);
      const iso = date.toISOString().slice(0, 10);
      if (date.getUTCDate() === 1) monthStartWeek[date.getUTCMonth()] = Math.floor((offset + i) / 7);
      const count = state.counts.get(iso) || 0;
      const cls = `cell l${levelFor(count)}${iso > today ? ' future' : ''}`;
      const label = `${plural(count, 'activity').replace(/^0 /, 'No ')} on ${formatDate(iso)}`;
      if (count) {
        activeDays++; total += count;
        grid.append(el('button', { class: cls, type: 'button', 'data-date': iso, 'data-count': count, 'aria-label': label }));
      } else {
        grid.append(el('i', { class: cls, 'data-date': iso, 'data-count': 0 }));
      }
    }

    const months = el('div', { class: 'hm-months', 'aria-hidden': 'true' });
    let lastWeek = -9;
    monthStartWeek.forEach((week, m) => {
      if (week - lastWeek < 3) return;
      lastWeek = week;
      const label = el('span', { text: MONTHS[m].slice(0, 3) });
      label.style.gridColumn = `${week + 1} / span 3`;
      months.append(label);
    });

    const days = el('div', { class: 'hm-days', 'aria-hidden': 'true' }, ...WEEKDAYS.map((d) => el('span', { text: d })));
    const map = $('#heatmap');
    map.style.setProperty('--weeks', weeks);
    map.replaceChildren(el('span'), months, days, grid);

    $('#heatmap-summary').textContent = activeDays
      ? `${plural(total, 'activity')} across ${plural(activeDays, 'day')} in ${year}`
      : `No activity logged in ${year}`;
  }

  function setupHeatmapYears(years) {
    const select = $('#heatmap-year');
    select.replaceChildren(...years.map((y) => el('option', { value: y, text: y })));
    select.value = state.heatmapYear;
    select.addEventListener('change', () => renderHeatmap(+select.value));
  }

  /* Tooltip: one element, delegated listeners. */
  function setupTooltip() {
    const tip = $('#tip');
    const map = $('#heatmap');
    const show = (target) => {
      const cell = target.closest('.cell[data-date]');
      if (!cell) return hide();
      const count = +cell.dataset.count;
      tip.replaceChildren(el('b', { text: count ? plural(count, 'activity') : 'No activity' }), ` on ${formatDate(cell.dataset.date)}`);
      tip.hidden = false;
      const r = cell.getBoundingClientRect();
      const half = tip.offsetWidth / 2;
      tip.style.left = `${Math.min(Math.max(r.left + r.width / 2, half + 8), innerWidth - half - 8)}px`;
      tip.style.top = `${r.top - 8}px`;
    };
    const hide = () => { tip.hidden = true; };
    map.addEventListener('mouseover', (e) => show(e.target));
    map.addEventListener('mouseleave', hide);
    map.addEventListener('focusin', (e) => show(e.target));
    map.addEventListener('focusout', hide);
    $('#heatmap-scroll').addEventListener('scroll', hide, { passive: true });
    addEventListener('scroll', hide, { passive: true });
    map.addEventListener('click', (e) => {
      const cell = e.target.closest('button.cell[data-date]');
      if (cell) goToDay(cell.dataset.date);
    });
  }

  /* ---------- Timeline, search and filters ---------- */

  const filters = () => ({
    q: $('#search').value.trim().toLowerCase(),
    year: $('#filter-year').value,
    month: $('#filter-month').value
  });

  function matches(entry, f) {
    if (f.year && !entry.date.startsWith(f.year)) return false;
    if (f.month && entry.date.slice(5, 7) !== f.month) return false;
    return !f.q || f.q.split(/\s+/).every((word) => entry.haystack.includes(word));
  }

  function entryCard(entry, isFirstOfDate) {
    const card = el('article', { class: 'entry', 'data-date': entry.date, id: isFirstOfDate ? `day-${entry.date}` : null, tabindex: '-1' });
    card.append(el('time', { datetime: entry.date, text: formatDate(entry.date, { weekday: 'long' }) }));
    if (entry.title) card.append(el('h3', { text: entry.title }));
    if (entry.activities.length) card.append(el('ul', { class: 'acts' }, ...entry.activities.map((a) => el('li', { text: a }))));
    if (entry.learning) card.append(el('p', { class: 'learning' }, el('b', { text: 'Learning' }), entry.learning));
    if (entry.tags.length) {
      card.append(el('div', { class: 'tags' }, ...entry.tags.map((t) => el('button', { class: 'tag', type: 'button', 'data-tag': t, 'aria-label': `Filter by tag ${t}`, text: t }))));
    }
    return card;
  }

  function renderTimeline() {
    const f = filters();
    const visible = state.entries.filter((e) => matches(e, f));
    const list = $('#timeline-list');
    $('#result-count').textContent = state.entries.length ? `${plural(visible.length, 'entry').replace('entrys', 'entries')}` : '';

    if (!visible.length) {
      const hasEntries = state.entries.length > 0;
      list.replaceChildren(el('div', { class: 'empty' },
        el('h3', { text: hasEntries ? 'No entries match' : 'No entries yet' }),
        el('p', { text: hasEntries ? 'Try a different search term or clear the year and month filters.' : 'Add an entry to data/data.json and it will appear here.' })));
      return;
    }

    const fragment = document.createDocumentFragment();
    const seenDates = new Set();
    let group = null, groupKey = '', groupList = null, groupCount = 0, countNode = null;
    for (const entry of visible) {
      const key = entry.date.slice(0, 7);
      if (key !== groupKey) {
        groupKey = key; groupCount = 0;
        countNode = el('span');
        groupList = el('div', { class: 'group-list' });
        group = el('section', { class: 'group', 'aria-label': `${MONTHS[+key.slice(5) - 1]} ${key.slice(0, 4)}` },
          el('h3', { class: 'group-title' }, `${MONTHS[+key.slice(5) - 1]} ${key.slice(0, 4)}`, countNode), groupList);
        fragment.append(group);
      }
      groupCount++;
      countNode.textContent = plural(groupCount, 'entry').replace('entrys', 'entries');
      groupList.append(entryCard(entry, !seenDates.has(entry.date)));
      seenDates.add(entry.date);
    }
    list.replaceChildren(fragment);
  }

  function setupFilters(years) {
    const yearSel = $('#filter-year');
    yearSel.replaceChildren(el('option', { value: '', text: 'All years' }), ...years.map((y) => el('option', { value: y, text: y })));
    const monthSel = $('#filter-month');
    monthSel.replaceChildren(el('option', { value: '', text: 'All months' }), ...MONTHS.map((m, i) => el('option', { value: String(i + 1).padStart(2, '0'), text: m })));

    let timer;
    $('#search').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(renderTimeline, 120); });
    yearSel.addEventListener('change', renderTimeline);
    monthSel.addEventListener('change', renderTimeline);

    $('#timeline-list').addEventListener('click', (e) => {
      const tag = e.target.closest('.tag');
      if (!tag) return;
      $('#search').value = tag.dataset.tag;
      renderTimeline();
      $('#search').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
    });
  }

  function goToDay(date) {
    const f = filters();
    if (f.q || f.year || f.month) {
      $('#search').value = ''; $('#filter-year').value = ''; $('#filter-month').value = '';
      renderTimeline();
    }
    const target = document.getElementById(`day-${date}`);
    if (!target) return;
    target.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
    target.focus({ preventScroll: true });
    document.querySelectorAll(`.entry[data-date="${date}"]`).forEach((n) => {
      n.classList.add('flash');
      setTimeout(() => n.classList.remove('flash'), 1800);
    });
  }

  /* ---------- Page chrome ---------- */

  function renderChrome() {
    const { profile, entries } = state;
    const name = clean(profile.name);
    $('#header-year').textContent = new Date().getFullYear();
    $('#foot-name').textContent = name ? `DevLog by ${name}` : 'DevLog';
    $('#hero-meta').textContent = entries.length
      ? `${[name, clean(profile.title)].filter(Boolean).join(', ') || 'Journal'} · last entry ${formatDate(entries[0].date)}`
      : [name, clean(profile.title)].filter(Boolean).join(', ') || 'No entries yet';
    const repo = clean(profile.github);
    if (/^https:\/\//.test(repo)) {
      const link = $('#repo-link');
      link.href = repo;
      link.hidden = false;
    }
  }

  function showError(error) {
    const isLocalFile = location.protocol === 'file:';
    $('#app').hidden = true;
    $('#hero-meta').textContent = 'Journal unavailable';
    const box = $('#status');
    box.className = 'wrap status error';
    box.replaceChildren(
      el('h2', { text: 'The journal could not be loaded' }),
      el('p', { text: error.message }),
      el('p', { class: 'small' }, isLocalFile
        ? 'Browsers block data loading from file:// pages. Run a local server instead, for example: python -m http.server'
        : 'Check that data/data.json exists, is valid JSON, and has been deployed.')
    );
  }

  /* ---------- Start ---------- */

  async function init() {
    try {
      Object.assign(state, await loadData());
    } catch (error) {
      console.error(error);
      return showError(error);
    }

    const years = [...new Set(state.entries.map((e) => +e.date.slice(0, 4)))].sort((a, b) => b - a);
    const thisYear = new Date().getFullYear();
    const defaultYear = years.length ? years[0] : thisYear;

    renderChrome();
    renderStats();
    setupHeatmapYears(years.length ? years : [thisYear]);
    state.heatmapYear = defaultYear;
    $('#heatmap-year').value = defaultYear;
    renderHeatmap(defaultYear);
    setupTooltip();
    setupFilters(years);
    renderTimeline();

    $('#status').hidden = true;
    $('#app').hidden = false;

    // Scroll the heatmap to the most recent activity on narrow screens.
    const scroller = $('#heatmap-scroll');
    scroller.scrollLeft = defaultYear === thisYear ? scroller.scrollWidth : 0;
  }

  init();
})();
