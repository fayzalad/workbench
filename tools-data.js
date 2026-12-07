/* Data (CSV, JSON, YAML, XML) and Files (ZIP, rename, compare) tools. */
(function () {
  'use strict';
  const W = Workbench, { h, ui, fmtBytes, toast, copy, download, debounce, baseName, register, lib } = W;
  const CSV_ACC = '.csv,.tsv,.txt,text/csv,text/plain';

  // CSV loader: drop or paste -> rows
  function csvInput(root, ctx, onRows) {
    const ta = ui.textarea({ class: 'short', placeholder: 'Paste CSV here, or drop a file below' });
    const delim = ui.select([['auto', 'Detect'], [',', 'Comma ,'], [';', 'Semicolon ;'], ['\t', 'Tab'], ['|', 'Pipe |']], 'auto', () => run());
    const header = ui.check('First row is a header', true, () => run());
    let name = 'data';
    const run = debounce(() => { const t = ta.value; if (!t.trim()) return onRows(null); const d = delim.value === 'auto' ? lib.csvDetect(t) : delim.value; const rows = lib.csvParse(t, d); onRows({ rows, header: header.input.checked, delim: d, name }); }, 200);
    ta.addEventListener('input', run);
    const load = async (fs) => { name = baseName(fs[0].name); ta.value = await fs[0].text(); run(); };
    root.append(h('div', { class: 'split' }, ta, h('div', { class: 'stack' }, ui.drop({ accept: CSV_ACC, label: 'Drop a CSV file', onFiles: load, compact: true }), h('div', { class: 'row' }, ui.field('Separator', delim), header))));
    if (ctx.files) load(ctx.files); else { ta.value = 'name,city,qty,price\nAda,Paris,12,4.50\nLin,Oslo,8,3.20\nMo,Rome,21,2.75\nAda,Paris,12,4.50\nZoe,,5,9.99'; run(); }
    return { get name() { return name; } };
  }
  const split = (d) => d.header ? { head: d.rows[0] || [], body: d.rows.slice(1) } : { head: (d.rows[0] || []).map((_, i) => 'Column ' + (i + 1)), body: d.rows };
  const isNum = (v) => v !== '' && !isNaN(+String(v).replace(/,/g, ''));
  const num = (v) => +String(v).replace(/,/g, '');
  function table(head, body, limit = 300) {
    const t = h('table', { class: 'kv grid-table' }, h('thead', {}, h('tr', {}, head.map((c) => h('th', {}, c)))),
      h('tbody', {}, body.slice(0, limit).map((r) => h('tr', {}, head.map((_, i) => h('td', {}, r[i] ?? ''))))));
    return h('div', { class: 'scroll-x' }, t, body.length > limit ? h('p', { class: 'muted' }, `Showing ${limit} of ${body.length.toLocaleString()} rows.`) : null);
  }

  register({
    id: 'csv-view', cat: 'data', name: 'CSV Viewer & Analyzer', abbr: 'CSV', keys: 'csv table spreadsheet view stats columns analyze profile',
    desc: 'See a CSV as a table, sort, search and get column stats',
    render(root, ctx) {
      const out = h('div', { class: 'stack' }); let data = null, sortCol = -1, sortDir = 1;
      const q = h('input', { type: 'search', placeholder: 'Filter rows…' });
      const paint = () => {
        out.innerHTML = ''; if (!data) return;
        const { head, body } = split(data);
        let rows = body;
        const s = q.value.trim().toLowerCase(); if (s) rows = rows.filter((r) => r.some((c) => String(c).toLowerCase().includes(s)));
        if (sortCol >= 0) rows = [...rows].sort((a, b) => { const x = a[sortCol] ?? '', y = b[sortCol] ?? ''; return (isNum(x) && isNum(y) ? num(x) - num(y) : String(x).localeCompare(String(y), undefined, { numeric: true })) * sortDir; });
        const stats = head.map((c, i) => {
          const col = body.map((r) => r[i] ?? ''), filled = col.filter((v) => String(v).trim() !== ''), nums = filled.filter(isNum).map(num);
          const numeric = filled.length && nums.length === filled.length;
          const sum = nums.reduce((a, b) => a + b, 0);
          return h('tr', {}, h('td', {}, c), h('td', {}, numeric ? 'Number' : 'Text'), h('td', {}, col.length - filled.length), h('td', {}, new Set(filled).size),
            h('td', {}, numeric ? W.nice(Math.min(...nums)) : ''), h('td', {}, numeric ? W.nice(Math.max(...nums)) : ''), h('td', {}, numeric ? W.nice(sum / nums.length) : ''), h('td', {}, numeric ? W.nice(sum) : ''));
        });
        const tbl = table(head, rows);
        tbl.querySelectorAll('th').forEach((th, i) => { th.style.cursor = 'pointer'; th.title = 'Sort'; if (i === sortCol) th.textContent += sortDir > 0 ? ' ▲' : ' ▼'; th.onclick = () => { sortDir = sortCol === i ? -sortDir : 1; sortCol = i; paint(); }; });
        out.append(h('div', { class: 'stats' }, ui.stat('Rows', body.length.toLocaleString()), ui.stat('Columns', head.length), ui.stat('Showing', rows.length.toLocaleString())),
          h('div', { class: 'row' }, h('div', { class: 'grow' }, q), ui.btn('Save filtered CSV', () => download(new Blob([lib.csvStringify([head, ...rows], data.delim)], { type: 'text/csv' }), 'filtered.csv'))),
          tbl, h('h3', {}, 'Column summary'),
          h('div', { class: 'scroll-x' }, h('table', { class: 'kv grid-table' }, h('thead', {}, h('tr', {}, ['Column', 'Type', 'Empty', 'Unique', 'Min', 'Max', 'Average', 'Sum'].map((x) => h('th', {}, x)))), h('tbody', {}, stats))));
      };
      q.addEventListener('input', debounce(paint, 150));
      csvInput(root, ctx, (d) => { data = d; sortCol = -1; paint(); });
      root.append(out);
    },
  });

  register({
    id: 'csv-clean', cat: 'data', name: 'CSV Cleaner', abbr: 'Cc', keys: 'csv dedupe duplicates trim empty rows remove columns clean',
    desc: 'Trim cells, drop empty or duplicate rows, remove columns',
    render(root, ctx) {
      const opts = { trim: ui.check('Trim spaces', true), empty: ui.check('Remove empty rows', true), dup: ui.check('Remove duplicate rows', true) };
      const outDelim = ui.select([[',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab']], ',');
      const cols = h('div', { class: 'row' }), res = h('div', { class: 'stack' }); let data = null, src;
      const build = () => {
        if (!data) return null;
        const { head, body } = split(data);
        const keep = [...cols.querySelectorAll('input')].map((c, i) => c.checked ? i : -1).filter((i) => i >= 0);
        let rows = body.map((r) => keep.map((i) => opts.trim.input.checked ? String(r[i] ?? '').trim() : r[i] ?? ''));
        const before = rows.length;
        if (opts.empty.input.checked) rows = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
        if (opts.dup.input.checked) { const seen = new Set(); rows = rows.filter((r) => { const k = JSON.stringify(r); if (seen.has(k)) return false; seen.add(k); return true; }); }
        return { head: keep.map((i) => head[i]), rows, removed: before - rows.length };
      };
      const paint = () => {
        res.innerHTML = ''; const b = build(); if (!b) return;
        res.append(h('p', { class: 'okc' }, `${b.rows.length.toLocaleString()} rows left, ${b.removed} removed.`), table(b.head, b.rows, 50),
          ui.btn('Download clean CSV', () => download(new Blob([lib.csvStringify(data.header ? [b.head, ...b.rows] : b.rows, outDelim.value)], { type: 'text/csv' }), src.name + '-clean.csv'), 'primary'));
      };
      Object.values(opts).forEach((o) => o.input.addEventListener('change', paint)); outDelim.addEventListener('change', paint);
      src = csvInput(root, ctx, (d) => {
        data = d; cols.innerHTML = '';
        if (d) split(d).head.forEach((c) => cols.append(ui.check(c || '(blank)', true, paint)));
        paint();
      });
      root.append(h('div', { class: 'panel stack' }, h('div', { class: 'row' }, Object.values(opts), ui.field('Save with', outDelim)), h('b', {}, 'Columns to keep'), cols), res);
    },
  });

  register({
    id: 'csv-chart', cat: 'data', name: 'CSV Charts', abbr: '▥', keys: 'chart graph plot csv bar line pie',
    desc: 'Bar, line and pie charts from a CSV',
    render(root, ctx) {
      let data = null, type = 'bar';
      const lab = h('select'), val = h('select'), agg = ui.select([['none', 'Use rows as they are'], ['sum', 'Sum by label'], ['count', 'Count by label'], ['avg', 'Average by label']], 'none', () => paint());
      const fig = h('div', { class: 'panel' }); let svg = '';
      const paint = () => {
        fig.innerHTML = ''; if (!data) return;
        const { body } = split(data), li = +lab.value, vi = +val.value;
        let labels = body.map((r) => r[li] ?? ''), values = body.map((r) => num(r[vi] ?? 0) || 0);
        if (agg.value !== 'none') {
          const m = new Map(); body.forEach((r, i) => { const k = labels[i]; const e = m.get(k) || [0, 0]; e[0] += values[i]; e[1]++; m.set(k, e); });
          labels = [...m.keys()]; values = [...m.values()].map(([s, c]) => agg.value === 'sum' ? s : agg.value === 'count' ? c : s / c);
        }
        labels = labels.slice(0, 500); values = values.slice(0, 500);
        svg = lib.chart(type, labels, values, { color: '#0f766e', ink: getComputedStyle(document.body).color });
        fig.innerHTML = svg;
        fig.append(h('div', { class: 'row' }, ui.btn('Download PNG', async () => download(await lib.svgToPng(svg.replace(/fill="rgb\([^)]*\)"/g, 'fill="#444"'), 1440, 720), 'chart.png'), 'primary'),
          ui.btn('Download SVG', () => download(new Blob([svg], { type: 'image/svg+xml' }), 'chart.svg'))));
      };
      lab.onchange = val.onchange = paint;
      csvInput(root, ctx, (d) => {
        data = d; if (!d) return paint();
        const { head, body } = split(d);
        lab.innerHTML = val.innerHTML = '';
        head.forEach((c, i) => { lab.append(h('option', { value: i }, c)); val.append(h('option', { value: i }, c)); });
        const numCol = head.findIndex((_, i) => body.slice(0, 20).every((r) => isNum(r[i] ?? '')));
        val.value = numCol >= 0 ? numCol : Math.min(1, head.length - 1); lab.value = 0; paint();
      });
      root.append(h('div', { class: 'panel row' }, ui.seg([['bar', 'Bar'], ['line', 'Line'], ['pie', 'Pie']], type, (v) => { type = v; paint(); }),
        ui.field('Labels', lab), ui.field('Values', val), ui.field('Group', agg)), fig);
    },
  });

  register({
    id: 'csv-json', cat: 'data', name: 'CSV ⇄ JSON', abbr: '⇄', keys: 'csv to json json to csv convert',
    desc: 'Convert CSV to JSON and JSON back to CSV',
    render(root, ctx) {
      const a = ui.textarea({ placeholder: 'CSV or JSON…' }), out = ui.output(), msg = h('p', { class: 'muted' });
      let mode = 'c2j', types = true;
      const run = () => {
        msg.className = 'muted'; msg.textContent = '';
        try {
          if (!a.value.trim()) { out.ta.value = ''; return; }
          if (mode === 'c2j') {
            const rows = lib.csvParse(a.value), head = rows[0] || [];
            const objs = rows.slice(1).filter((r) => r.some((c) => c !== '')).map((r) => Object.fromEntries(head.map((k, i) => { const v = r[i] ?? ''; return [k, types && v !== '' && !isNaN(+v) ? +v : types && /^(true|false)$/i.test(v) ? v.toLowerCase() === 'true' : v]; })));
            out.ta.value = JSON.stringify(objs, null, 2); msg.textContent = `${objs.length} records`;
          } else {
            let v = JSON.parse(a.value); if (!Array.isArray(v)) v = [v];
            const flat = (o, p = '', r = {}) => { for (const [k, x] of Object.entries(o || {})) { if (x && typeof x === 'object' && !Array.isArray(x)) flat(x, p + k + '.', r); else r[p + k] = Array.isArray(x) ? JSON.stringify(x) : x; } return r; };
            const rows = v.map((o) => (o && typeof o === 'object' ? flat(o) : { value: o })); const keys = [...new Set(rows.flatMap(Object.keys))];
            out.ta.value = lib.csvStringify([keys, ...rows.map((r) => keys.map((k) => r[k] ?? ''))]); msg.textContent = `${rows.length} rows, ${keys.length} columns (nested objects become dot.columns)`;
          }
        } catch (e) { msg.className = 'err'; msg.textContent = e.message; }
      };
      a.addEventListener('input', debounce(run, 150));
      root.append(h('div', { class: 'row' }, ui.seg([['c2j', 'CSV → JSON'], ['j2c', 'JSON → CSV']], mode, (v) => { mode = v; run(); }), ui.check('Detect numbers and true/false', true, (e) => { types = e.target.checked; run(); }), W.loadTextBtn(a, run),
        ui.btn('Download', () => download(new Blob([out.ta.value]), mode === 'c2j' ? 'data.json' : 'data.csv'), 'sm')), msg, h('div', { class: 'split' }, a, out));
      if (ctx.files) W.preloadText(a, ctx, () => { if (/\.json$/i.test(ctx.files[0].name)) mode = 'j2c'; run(); });
    },
  });

  register({
    id: 'yaml', cat: 'data', name: 'YAML ⇄ JSON', abbr: 'YML', keys: 'yaml yml json convert validate format config',
    desc: 'Convert and check YAML and JSON both ways',
    render(root, ctx) {
      const a = ui.textarea({ value: 'name: Workbench\nversion: 2\ntags: [offline, tools]\nowner:\n  name: Ada\n  active: true\nsteps:\n  - id: 1\n    run: build\n  - id: 2\n    run: test\n', style: 'min-height:320px' });
      const out = ui.output({ style: 'min-height:320px' }), msg = h('p', { class: 'muted' }); let mode = 'y2j';
      const run = () => {
        try {
          out.ta.value = mode === 'y2j' ? JSON.stringify(lib.yamlParse(a.value), null, 2) : lib.yamlStringify(JSON.parse(a.value));
          msg.className = 'okc'; msg.textContent = 'Valid ' + (mode === 'y2j' ? 'YAML' : 'JSON');
        } catch (e) { msg.className = 'err'; msg.textContent = e.message; }
      };
      a.addEventListener('input', debounce(run, 150));
      root.append(h('div', { class: 'row' }, ui.seg([['y2j', 'YAML → JSON'], ['j2y', 'JSON → YAML']], mode, (v) => { mode = v; if (out.ta.value) a.value = out.ta.value; run(); }), W.loadTextBtn(a, run)), msg,
        h('div', { class: 'split' }, a, out), h('p', { class: 'muted' }, 'Covers everyday YAML (maps, lists, quotes, inline [] and {}, | and > text blocks, comments). Anchors and tags are not supported.'));
      if (ctx.files) W.preloadText(a, ctx, () => { if (/\.json$/i.test(ctx.files[0].name)) mode = 'j2y'; run(); }); else run();
    },
  });

  register({
    id: 'xml', cat: 'data', name: 'XML Formatter', abbr: '</>', keys: 'xml format pretty validate minify',
    desc: 'Validate, indent or minify XML',
    render(root, ctx) {
      const a = ui.textarea({ placeholder: '<root><item id="1">Hello</item></root>', style: 'min-height:300px' }), out = ui.output({ style: 'min-height:300px' }), msg = h('p', { class: 'muted' });
      let min = false;
      const fmt = (node, d) => {
        const pad = '  '.repeat(d);
        if (node.nodeType === 3) { const t = node.nodeValue.trim(); return t ? pad + lib.esc(t) : ''; }
        if (node.nodeType === 8) return pad + `<!--${node.nodeValue}-->`;
        if (node.nodeType === 4) return pad + `<![CDATA[${node.nodeValue}]]>`;
        if (node.nodeType !== 1) return '';
        const attrs = [...node.attributes].map((x) => ` ${x.name}="${lib.esc(x.value)}"`).join('');
        const kids = [...node.childNodes].map((c) => fmt(c, d + 1)).filter(Boolean);
        if (!kids.length) return `${pad}<${node.nodeName}${attrs}/>`;
        if (kids.length === 1 && node.childNodes.length === 1 && node.firstChild.nodeType === 3) return `${pad}<${node.nodeName}${attrs}>${kids[0].trim()}</${node.nodeName}>`;
        return `${pad}<${node.nodeName}${attrs}>\n${kids.join('\n')}\n${pad}</${node.nodeName}>`;
      };
      const run = () => {
        if (!a.value.trim()) { out.ta.value = ''; return; }
        const doc = new DOMParser().parseFromString(a.value, 'application/xml'), err = doc.querySelector('parsererror');
        if (err) { msg.className = 'err'; msg.textContent = 'Invalid XML: ' + err.textContent.split('\n').slice(0, 2).join(' '); return; }
        const decl = /^\s*<\?xml[^>]*\?>/.exec(a.value);
        let s = (decl ? decl[0].trim() + '\n' : '') + fmt(doc.documentElement, 0);
        if (min) s = s.replace(/>\s+</g, '><').replace(/\n\s*/g, '');
        out.ta.value = s; msg.className = 'okc'; msg.textContent = 'Valid XML';
      };
      a.addEventListener('input', debounce(run, 150));
      root.append(h('div', { class: 'row' }, ui.seg([['f', 'Indent'], ['m', 'Minify']], 'f', (v) => { min = v === 'm'; run(); }), W.loadTextBtn(a, run)), msg, h('div', { class: 'split' }, a, out));
      W.preloadText(a, ctx, run);
    },
  });

  register({
    id: 'json-ts', cat: 'data', name: 'JSON to TypeScript', abbr: 'TS', keys: 'json typescript interface types generate',
    desc: 'Generate TypeScript interfaces from sample JSON',
    render(root, ctx) {
      const a = ui.textarea({ value: '{"id": 1, "name": "Ada", "tags": ["x"], "address": {"city": "Paris", "zip": null}, "orders": [{"sku": "A1", "qty": 2}]}', style: 'min-height:260px' });
      const out = ui.output({ style: 'min-height:260px' }), rootName = h('input', { type: 'text', value: 'Root' }), msg = h('p', { class: 'err' });
      const run = () => {
        msg.textContent = '';
        try {
          const v = JSON.parse(a.value), defs = [], seen = new Map();
          const cap = (s) => s.replace(/(^|[^a-zA-Z0-9]+)([a-zA-Z0-9])/g, (m, x, c) => c.toUpperCase()).replace(/^\d/, '_$&') || 'Item';
          const type = (x, name) => {
            if (x === null) return 'null';
            if (Array.isArray(x)) { const ts = [...new Set(x.map((it) => type(it, name.replace(/s$/, ''))))]; return ts.length ? (ts.length > 1 ? `(${ts.join(' | ')})[]` : ts[0] + '[]') : 'unknown[]'; }
            if (typeof x === 'object') {
              const body = Object.entries(x).map(([k, val]) => `  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}${val === null ? '?' : ''}: ${type(val, cap(k))};`).join('\n');
              if (seen.has(body)) return seen.get(body);
              let n = cap(name); while (defs.some((d) => d.n === n)) n += '2';
              seen.set(body, n); defs.push({ n, body }); return n;
            }
            return typeof x;
          };
          const top = type(v, rootName.value || 'Root');
          out.ta.value = defs.map((d) => `export interface ${d.n} {\n${d.body}\n}`).join('\n\n') + (defs.some((d) => d.n === top) ? '' : `\nexport type ${cap(rootName.value)} = ${top};`);
        } catch (e) { msg.textContent = e.message; }
      };
      [a, rootName].forEach((x) => x.addEventListener('input', debounce(run, 150)));
      root.append(ui.field('Root type name', rootName), msg, h('div', { class: 'split' }, a, out));
      if (ctx.files) W.preloadText(a, ctx, run); else run();
    },
  });

  // ======================= FILES =======================
  register({
    id: 'zip', cat: 'files', name: 'ZIP Creator', abbr: 'ZIP', keys: 'zip compress archive bundle files folder',
    desc: 'Bundle files into one ZIP',
    render(root, ctx) {
      const files = []; const list = h('div', { class: 'filelist' }), name = h('input', { type: 'text', value: 'archive' });
      const paint = () => {
        list.innerHTML = '';
        files.forEach((f, i) => list.append(h('div', { class: 'fileitem' }, h('div', { class: 'meta' }, h('b', {}, f.path || f.name), h('span', { class: 'muted' }, fmtBytes(f.size))), ui.btn('✕', () => { files.splice(i, 1); paint(); }, 'sm'))));
        panel.hidden = !files.length; tot.textContent = `${files.length} files, ${fmtBytes(files.reduce((s, f) => s + f.size, 0))}`;
      };
      const tot = h('p', { class: 'muted' });
      const go = ui.btn('Make ZIP', async () => {
        go.disabled = true;
        try { const z = await lib.zip(files.map((f) => ({ name: f.path || f.name, data: f, date: new Date(f.lastModified) }))); download(z, (name.value || 'archive') + '.zip'); toast(`ZIP made: ${fmtBytes(z.size)}`); }
        catch (e) { toast(e.message); }
        go.disabled = false;
      }, 'primary');
      const folder = h('input', { type: 'file', webkitdirectory: true, hidden: true, onchange: () => { for (const f of folder.files) { f.path = f.webkitRelativePath; files.push(f); } paint(); } });
      const panel = h('div', { class: 'panel stack', hidden: true }, tot, list, h('div', { class: 'row' }, h('div', { class: 'grow' }, ui.field('ZIP name', name)), go));
      root.append(ui.drop({ multiple: true, label: 'Drop files', hint: 'or click to choose several', onFiles: (fs) => { files.push(...fs); paint(); }, compact: true }),
        h('div', { class: 'row' }, folder, ui.btn('Add a whole folder', () => folder.click())), panel);
      if (ctx.files) { files.push(...ctx.files); paint(); }
    },
  });

  register({
    id: 'unzip', cat: 'files', name: 'ZIP Extractor', abbr: 'UNZ', keys: 'unzip extract open zip archive',
    desc: 'Look inside a ZIP and take out files',
    render(root, ctx) {
      const out = h('div', { class: 'stack' });
      const load = async (fs) => {
        out.innerHTML = '';
        try {
          const entries = lib.unzip(await fs[0].arrayBuffer()).filter((e) => !e.dir);
          const total = entries.reduce((s, e) => s + e.size, 0);
          out.append(h('p', { class: 'muted' }, `${entries.length} files, ${fmtBytes(total)} unpacked (${fmtBytes(fs[0].size)} packed)`),
            h('div', { class: 'filelist' }, entries.map((e) => h('div', { class: 'fileitem' }, h('div', { class: 'meta' }, h('b', {}, e.name), h('span', { class: 'muted' }, fmtBytes(e.size) + (e.encrypted ? ' · password-protected' : ''))),
              ui.btn('Save', async () => { try { download(new Blob([await e.read()]), e.name.split('/').pop()); } catch (er) { toast(er.message); } }, 'sm')))));
        } catch (e) { out.append(h('p', { class: 'err' }, e.message)); }
      };
      root.append(ui.drop({ accept: '.zip,application/zip', label: 'Drop a ZIP file', onFiles: load, compact: true }), out);
      if (ctx.files) load(ctx.files);
    },
  });

  register({
    id: 'rename', cat: 'files', name: 'Batch Rename', abbr: 'Rn', keys: 'rename files numbering sequence bulk',
    desc: 'Rename many files with a pattern, saved as a ZIP',
    render(root, ctx) {
      const files = [], pat = h('input', { type: 'text', value: 'photo-{n}' }), start = h('input', { type: 'number', value: 1 }), pad = h('input', { type: 'number', value: 2, min: 1, max: 6 });
      const sort = ui.select([['keep', 'Order added'], ['name', 'By name'], ['date', 'By date']], 'name', () => paint());
      const list = h('div', { class: 'filelist' }), panel = h('div', { class: 'panel stack', hidden: true });
      const names = () => {
        let fs = [...files];
        if (sort.value === 'name') fs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); else if (sort.value === 'date') fs.sort((a, b) => a.lastModified - b.lastModified);
        return fs.map((f, i) => { const ext = (f.name.match(/\.[^.]+$/) || [''])[0]; const n = String(+start.value + i).padStart(+pad.value, '0');
          return [f, pat.value.replace(/\{n\}/g, n).replace(/\{name\}/g, baseName(f.name)).replace(/\{date\}/g, new Date(f.lastModified).toISOString().slice(0, 10)) + ext]; });
      };
      const paint = () => { list.innerHTML = ''; names().slice(0, 100).forEach(([f, n]) => list.append(h('div', { class: 'fileitem' }, h('div', { class: 'meta' }, h('b', {}, n), h('span', { class: 'muted' }, 'was ' + f.name))))); panel.hidden = !files.length; };
      [pat, start, pad].forEach((x) => x.addEventListener('input', paint));
      panel.append(h('div', { class: 'grid' }, ui.field('Pattern ({n} number, {name} old name, {date})', pat), ui.field('Start at', start), ui.field('Digits', pad), ui.field('Order', sort)), list,
        ui.btn('Download renamed (ZIP)', async () => download(await lib.zip(names().map(([f, n]) => ({ name: n, data: f, date: new Date(f.lastModified) }))), 'renamed.zip'), 'primary'));
      root.append(ui.drop({ multiple: true, label: 'Drop files to rename', onFiles: (fs) => { files.push(...fs); paint(); }, compact: true }), panel);
      if (ctx.files) { files.push(...ctx.files); paint(); }
    },
  });

  register({
    id: 'file-compare', cat: 'files', name: 'File Compare', abbr: '=?', keys: 'compare files identical same checksum duplicate',
    desc: 'Check whether two files are exactly the same',
    render(root) {
      const slots = [null, null], out = h('div', { class: 'panel', hidden: true });
      const run = async () => {
        if (!slots[0] || !slots[1]) return;
        const [a, b] = await Promise.all(slots.map((f) => f.arrayBuffer()));
        const [ha, hb] = await Promise.all([a, b].map(async (x) => W.hex(await crypto.subtle.digest('SHA-256', x))));
        let firstDiff = -1; const ua = new Uint8Array(a), ub = new Uint8Array(b);
        if (ha !== hb) for (let i = 0; i < Math.min(ua.length, ub.length); i++) if (ua[i] !== ub[i]) { firstDiff = i; break; }
        out.hidden = false; out.innerHTML = '';
        out.append(h('p', { class: ha === hb ? 'okc' : 'err', style: 'font-size:1.3rem;font-weight:700' }, ha === hb ? 'Identical' : 'Different'),
          h('table', { class: 'kv' }, slots.map((f, i) => h('tr', {}, h('th', {}, f.name), h('td', { class: 'mono' }, `${fmtBytes(f.size)} · SHA-256 ${[ha, hb][i]}`)))),
          ha !== hb ? h('p', { class: 'muted' }, firstDiff >= 0 ? `First difference at byte ${firstDiff.toLocaleString()}.` : 'One file is a longer copy of the other.') : null);
      };
      root.append(h('div', { class: 'split' }, [0, 1].map((i) => ui.drop({ label: `File ${i ? 'B' : 'A'}`, onFiles: (fs) => { slots[i] = fs[0]; toast(fs[0].name); run(); }, compact: true }))), out);
    },
  });

  register({
    id: 'text-to-file', cat: 'files', name: 'Text to File', abbr: '⤓', keys: 'save text as file txt csv json md html download',
    desc: 'Save any text as a .txt, .md, .csv, .json or .html file',
    render(root) {
      const ta = ui.textarea({ placeholder: 'Type or paste…', style: 'min-height:300px' }), name = h('input', { type: 'text', value: 'note' });
      const ext = ui.select(['txt', 'md', 'csv', 'json', 'html', 'svg'].map((x) => [x, '.' + x]), 'txt');
      root.append(ta, h('div', { class: 'row' }, h('div', { class: 'grow' }, ui.field('File name', name)), ui.field('Type', ext),
        ui.btn('Save file', () => download(new Blob([ta.value], { type: 'text/plain' }), `${name.value || 'note'}.${ext.value}`), 'primary')));
    },
  });
})();
