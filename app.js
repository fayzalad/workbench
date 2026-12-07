/* Workbench core: DOM helpers, storage, router, search, home and tool pages. Tools live in tools.js. */
(function () {
  'use strict';

  // ---------- tiny helpers ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c.nodeType ? c : String(c));
    }
    return el;
  }
  const $ = (s, r = document) => r.querySelector(s);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('workbench_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('workbench_' + k, JSON.stringify(v)); } catch (e) {} },
  };
  function fmtBytes(n) {
    if (n < 1024) return n + ' B';
    const u = ['KB', 'MB', 'GB']; let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return n.toFixed(n < 10 ? 2 : 1) + ' ' + u[i];
  }
  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); }
    catch (e) {
      const ta = h('textarea', { style: 'position:fixed;opacity:0' }); ta.value = text; document.body.append(ta);
      ta.select(); document.execCommand('copy'); ta.remove(); toast('Copied');
    }
  }
  // Hosted on claude.ai the page runs in a sandbox: files are saved through the `downloads` capability.
  const hosted = !!(window.claude && typeof window.claude.use === 'function');
  let saver = null;
  if (hosted) claude.use('downloads').then((d) => { saver = d; }).catch(() => {});
  function download(blob, name) {
    if (hosted) {
      if (!saver) { toast('Saving files is not available in this view'); return; }
      saver.save({ filename: name, data: blob }).then(() => toast('Saved')).catch((e) => {
        if (e && e.code === 'declined') return;
        toast(e && e.code === 'rejected_extension' ? 'This file type cannot be saved here' : 'Could not save the file');
      });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function debounce(fn, ms = 150) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  function baseName(name) { return name.replace(/\.[^.]+$/, ''); }

  // ---------- UI building blocks used by tools ----------
  const ui = {
    field(label, control, extra) { return h('label', { class: 'f' }, label, control, extra); },
    check(label, checked, onchange) {
      const i = h('input', { type: 'checkbox', checked, onchange });
      return Object.assign(h('label', { class: 'chk' }, i, label), { input: i });
    },
    btn(label, onclick, cls = '') { return h('button', { type: 'button', class: 'btn ' + cls, onclick }, label); },
    textarea(props = {}) { return h('textarea', Object.assign({ spellcheck: 'false' }, props)); },
    // read-only output with a Copy button
    output(props = {}) {
      const ta = h('textarea', Object.assign({ readonly: true, spellcheck: 'false' }, props));
      const wrap = h('div', { class: 'out-wrap' }, ta, h('button', { type: 'button', class: 'btn sm copy', onclick: () => copy(ta.value) }, 'Copy'));
      wrap.ta = ta; return wrap;
    },
    // segmented control; returns element with .value
    seg(options, value, onchange) {
      const el = h('div', { class: 'seg', role: 'group' });
      el.value = value;
      for (const [v, label] of options) {
        el.append(h('button', {
          type: 'button', 'aria-pressed': String(v === value), onclick: (e) => {
            el.value = v; for (const b of el.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
            onchange && onchange(v);
          },
        }, label));
      }
      return el;
    },
    select(options, value, onchange) {
      const s = h('select', { onchange: () => onchange && onchange(s.value) },
        options.map(([v, l]) => h('option', { value: v }, l)));
      s.value = value; return s;
    },
    // file drop zone. onFiles(FileList as array)
    drop({ accept = '', multiple = false, label = 'Drop a file here', hint = 'or click to choose', onFiles, compact = false }) {
      const input = h('input', { type: 'file', accept, multiple, hidden: true, onchange: () => { if (input.files.length) onFiles([...input.files]); input.value = ''; } });
      const zone = h('div', { class: 'drop' + (compact ? ' compact' : ''), tabindex: '0', role: 'button' },
        h('strong', {}, label), h('small', {}, hint), input);
      zone.addEventListener('click', () => input.click());
      zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('over'));
      zone.addEventListener('drop', (e) => {
        e.preventDefault(); zone.classList.remove('over');
        let files = [...e.dataTransfer.files];
        if (accept) files = files.filter((f) => accepts(accept, f));
        if (!multiple) files = files.slice(0, 1);
        if (files.length) onFiles(files); else toast('That file type does not fit this tool');
      });
      return zone;
    },
    stat(label, value) { return h('div', { class: 'stat' }, h('b', {}, value), h('span', {}, label)); },
  };
  function accepts(accept, file) {
    return accept.split(',').map((s) => s.trim()).some((a) =>
      a.endsWith('/*') ? file.type.startsWith(a.slice(0, -1)) : a.startsWith('.') ? file.name.toLowerCase().endsWith(a) : file.type === a);
  }

  // ---------- registry ----------
  const CATS = [
    { id: 'images', name: 'Images', color: '#0ea5e9', blurb: 'Compress, convert, resize, edit and clean up photos.' },
    { id: 'pdf', name: 'PDF', color: '#ef4444', blurb: 'Merge, split, organize, sign and number PDFs.' },
    { id: 'text', name: 'Text', color: '#a855f7', blurb: 'Write, count, clean, compare and transform text.' },
    { id: 'data', name: 'Data', color: '#14b8a6', blurb: 'View, clean, chart and convert CSV, JSON, YAML and XML.' },
    { id: 'dev', name: 'Developer', color: '#f97316', blurb: 'Formatters, encoders, hashes, decoders and references.' },
    { id: 'design', name: 'Design', color: '#ec4899', blurb: 'Colors, palettes, shadows, gradients and type.' },
    { id: 'files', name: 'Files', color: '#64748b', blurb: 'ZIP, rename, compare and inspect files.' },
    { id: 'media', name: 'Media', color: '#8b5cf6', blurb: 'Trim audio, grab video frames, make GIFs, record.' },
    { id: 'social', name: 'Social', color: '#f43f5e', blurb: 'Post sizes, character limits, captions and hashtags.' },
    { id: 'business', name: 'Business', color: '#0284c7', blurb: 'Invoices, receipts, quotes and money maths.' },
    { id: 'utils', name: 'Utilities', color: '#22c55e', blurb: 'Calculators, converters, dates, timers and QR codes.' },
    { id: 'security', name: 'Security', color: '#eab308', blurb: 'Passwords, 2FA codes, encryption and redaction.' },
  ];
  const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));
  const TOOLS = [];
  const TOOL = {};
  function register(t) { TOOLS.push(t); TOOL[t.id] = t; }

  // ---------- theme ----------
  const THEMES = ['auto', 'light', 'dark'];
  const THEME_ICON = {
    auto: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    dark: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  };
  function paintThemeBtn() {
    const t = document.documentElement.getAttribute('data-theme') || 'auto';
    const b = $('#theme');
    b.innerHTML = THEME_ICON[t] + '<span class="lbl">' + t[0].toUpperCase() + t.slice(1) + '</span>';
    b.title = 'Theme: ' + t + ' (click to change)';
  }
  function cycleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'auto';
    const next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('workbench_theme', next); } catch (e) {}
    paintThemeBtn();
  }

  // ---------- favorites / recents ----------
  const favs = () => store.get('favs', []);
  function toggleFav(id) {
    const f = favs(); const i = f.indexOf(id);
    if (i >= 0) f.splice(i, 1); else f.unshift(id);
    store.set('favs', f); return i < 0;
  }
  function pushRecent(id) {
    const r = store.get('recent', []).filter((x) => x !== id); r.unshift(id); store.set('recent', r.slice(0, 8));
  }

  // ---------- nav ----------
  function renderNav(active) {
    const nav = $('#nav'); nav.innerHTML = '';
    const link = (href, label, key, dot, n) => h('a', { href, 'aria-current': active === key ? 'page' : null },
      dot ? h('span', { class: 'dot', style: 'background:' + dot }) : null, label, n != null ? h('span', { class: 'n' }, n) : null);
    nav.append(link('#', 'Home', 'home'));
    nav.append(h('h2', {}, 'Categories'));
    for (const c of CATS) nav.append(link('#cat-' + c.id, c.name, c.id, c.color, TOOLS.filter((t) => t.cat === c.id).length));
  }

  // ---------- cards ----------
  function card(t) {
    const c = CAT[t.cat];
    return h('a', { class: 'card', href: '#' + t.id },
      h('span', { class: 'ic', style: `background:color-mix(in srgb, ${c.color} 18%, transparent);color:${c.color}` }, t.abbr || t.name.slice(0, 2)),
      h('div', {}, h('b', {}, t.name), h('span', {}, t.desc)));
  }

  // ---------- universal drop (home) ----------
  function suggestFor(file) {
    const ty = file.type || '';
    const n = file.name.toLowerCase();
    const ids = (() => {
      if (ty.startsWith('image/')) return ['img-compress', 'img-convert', 'img-resize', 'img-crop', 'img-adjust', 'img-strip', 'exif', 'img-pdf', 'social-resize', 'img-watermark', 'favicon', 'img-colors'];
      if (ty === 'application/pdf' || n.endsWith('.pdf')) return ['pdf-merge', 'pdf-split', 'pdf-organize', 'pdf-extract', 'pdf-numbers', 'pdf-watermark', 'pdf-sign', 'pdf-meta'];
      if (/\.(csv|tsv)$/.test(n) || ty === 'text/csv') return ['csv-view', 'csv-clean', 'csv-chart', 'csv-json'];
      if (ty === 'application/json' || n.endsWith('.json')) return ['json', 'csv-json', 'yaml', 'json-ts'];
      if (/\.(ya?ml)$/.test(n)) return ['yaml', 'json'];
      if (/\.xml$/.test(n)) return ['xml'];
      if (/\.zip$/.test(n) || /zip/.test(ty)) return ['unzip', 'file-info'];
      if (/\.md$/.test(n)) return ['markdown', 'word-count'];
      if (ty.startsWith('audio/')) return ['audio-trim', 'audio-volume', 'audio-info'];
      if (ty.startsWith('video/')) return ['video-frames', 'video-gif', 'video-audio', 'video-sheet'];
      if (ty.startsWith('text/') || /\.(txt|log|js|ts|css|html)$/.test(n)) return ['word-count', 'text-clean', 'find-replace', 'case', 'file-info'];
      return ['file-info', 'hash', 'zip', 'base64'];
    })();
    return ids.filter((id) => TOOL[id]);
  }
  let pending = null; // files handed from the home drop to the next tool opened
  function universalDrop() {
    const box = h('div', { class: 'stack' });
    const out = h('div');
    const handle = (files) => {
      const f = files[0];
      out.innerHTML = '';
      out.append(h('p', { class: 'muted' }, `${f.name} · ${fmtBytes(f.size)}. Open it in:`),
        h('div', { class: 'grid' }, suggestFor(f).map((id) => {
          const a = card(TOOL[id]); a.addEventListener('click', () => { pending = files; }); return a;
        })));
    };
    box.append(ui.drop({ label: 'Drop any file', hint: 'or click to choose, or paste with Ctrl V. It never leaves this device.', multiple: true, onFiles: handle }), out);
    box.handle = handle;
    return box;
  }

  // ---------- pages ----------
  const main = () => $('#main');
  let pasteHandler = null;
  function setPage(title, active, ...kids) {
    document.title = title ? title + ' · Workbench' : 'Workbench: everyday tools that run on your device';
    renderNav(active);
    const m = main(); m.innerHTML = ''; m.append(h('div', { class: 'wrap' }, kids));
    window.scrollTo(0, 0);
  }

  function renderHome() {
    const drop = universalDrop();
    pasteHandler = (files) => drop.handle(files);
    const fav = favs().map((id) => TOOL[id]).filter(Boolean);
    const rec = store.get('recent', []).map((id) => TOOL[id]).filter(Boolean);
    const sections = CATS.map((c) => {
      const ts = TOOLS.filter((t) => t.cat === c.id);
      return [h('div', { class: 'section', id: 'sec-' + c.id }, h('h2', {}, c.name), h('span', { class: 'sub' }, c.blurb), h('a', { href: '#cat-' + c.id }, `All ${ts.length}`)),
        h('div', { class: 'grid' }, ts.slice(0, 6).map(card))];
    });
    setPage('', 'home',
      h('section', { class: 'hero' },
        h('div', { class: 'stack' },
          h('h1', {}, 'Your everyday tools, on your own device.'),
          h('p', {}, `${TOOLS.length} tools for images, text, code and more. No uploads, no account, works offline.`),
          h('div', { class: 'badges' }, h('span', { class: 'badge' }, 'Nothing leaves this device'), h('span', { class: 'badge' }, 'No sign-up'), h('span', { class: 'badge' }, 'Works offline'))),
        drop),
      h('div', { class: 'section' }, h('h2', {}, 'Favorites'), h('span', { class: 'sub' }, 'Star a tool to pin it here')),
      fav.length ? h('div', { class: 'grid' }, fav.map(card)) : h('div', { class: 'empty' }, 'No favorites yet. Open a tool and tap the star.'),
      rec.length ? [h('div', { class: 'section' }, h('h2', {}, 'Recent')), h('div', { class: 'grid' }, rec.slice(0, 6).map(card))] : null,
      sections,
      h('div', { class: 'privacy' },
        h('div', {}, h('b', {}, 'No uploads'), 'Files are read by this page and processed with built-in browser features.'),
        h('div', {}, h('b', {}, 'No account'), 'Favorites and recents are kept in this browser only.'),
        h('div', {}, h('b', {}, 'No outside libraries'), 'Every tool is plain code in this app, so it works offline.')));
  }

  function renderCat(id) {
    const c = CAT[id]; if (!c) return renderHome();
    pasteHandler = null;
    setPage(c.name, id,
      h('div', { class: 'crumbs' }, h('a', { href: '#' }, 'Home'), ' / ', c.name),
      h('div', { class: 'tool-head' }, h('div', {}, h('h1', {}, c.name), h('p', {}, c.blurb))),
      h('div', { class: 'grid' }, TOOLS.filter((t) => t.cat === id).map(card)));
  }

  function renderTool(t) {
    pushRecent(t.id);
    pasteHandler = null;
    const starBtn = h('button', { type: 'button', class: 'btn star', 'aria-pressed': String(favs().includes(t.id)), onclick: () => {
      const on = toggleFav(t.id); starBtn.setAttribute('aria-pressed', String(on)); starBtn.textContent = on ? '★ Starred' : '☆ Star';
      toast(on ? 'Added to favorites' : 'Removed from favorites');
    } }, favs().includes(t.id) ? '★ Starred' : '☆ Star');
    const body = h('div', { class: 'stack' });
    setPage(t.name, t.cat,
      h('div', { class: 'crumbs' }, h('a', { href: '#' }, 'Home'), ' / ', h('a', { href: '#cat-' + t.cat }, CAT[t.cat].name)),
      h('div', { class: 'tool-head' }, h('div', {}, h('h1', {}, t.name), h('p', {}, t.desc)), starBtn),
      body);
    const files = pending; pending = null;
    try { t.render(body, { files }); }
    catch (e) { body.append(h('p', { class: 'err' }, 'This tool failed to start: ' + e.message)); console.error(e); }
  }

  function route() {
    const id = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    if (!id) renderHome();
    else if (/^cat[-/]/.test(id)) renderCat(id.slice(4));
    else if (TOOL[id]) renderTool(TOOL[id]);
    else renderHome();
    main().focus({ preventScroll: true });
  }

  // ---------- search ----------
  function initSearch() {
    const q = $('#q'), list = $('#results');
    let sel = 0, hits = [];
    const score = (t, s) => {
      const n = t.name.toLowerCase(), d = (t.desc + ' ' + (t.keys || '') + ' ' + CAT[t.cat].name).toLowerCase();
      if (n.startsWith(s)) return 3; if (n.includes(s)) return 2;
      return s.split(/\s+/).every((w) => n.includes(w) || d.includes(w)) ? 1 : 0;
    };
    const paint = () => {
      list.innerHTML = '';
      hits.forEach((t, i) => list.append(h('li', { role: 'option', 'aria-selected': String(i === sel), onmousedown: (e) => { e.preventDefault(); go(t); } },
        h('b', {}, t.name), h('span', { class: 'muted' }, t.desc.length > 40 ? '' : t.desc), h('small', {}, CAT[t.cat].name))));
      list.hidden = !hits.length;
    };
    const go = (t) => { q.value = ''; hits = []; paint(); q.blur(); location.hash = '#' + t.id; };
    q.addEventListener('input', () => {
      const s = q.value.trim().toLowerCase(); sel = 0;
      hits = s ? TOOLS.map((t) => [score(t, s), t]).filter((x) => x[0]).sort((a, b) => b[0] - a[0]).map((x) => x[1]).slice(0, 10) : [];
      paint();
    });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, hits.length - 1); paint(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); paint(); e.preventDefault(); }
      else if (e.key === 'Enter' && hits[sel]) go(hits[sel]);
      else if (e.key === 'Escape') { q.value = ''; hits = []; paint(); q.blur(); }
    });
    q.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 100));
    q.addEventListener('focus', () => { if (hits.length) list.hidden = false; });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); q.focus(); q.select(); }
      else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); }
    });
  }

  function start() {
    paintThemeBtn();
    $('#theme').addEventListener('click', cycleTheme);
    initSearch();
    document.addEventListener('paste', (e) => {
      if (!pasteHandler || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
      const files = [...(e.clipboardData?.files || [])];
      if (files.length) { e.preventDefault(); pasteHandler(files); }
    });
    window.addEventListener('hashchange', route);
    route();
    try {
      if (!hosted && location.protocol.startsWith('http') && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch (e) { /* sandboxed: no offline cache */ }
  }

  window.Workbench = { hosted, h, $, ui, store, fmtBytes, toast, copy, download, debounce, baseName, register, start, CAT };
})();
