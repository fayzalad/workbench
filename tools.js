/* Workbench tools. Each register() call adds one tool: { id, cat, name, abbr, desc, keys, render(root, ctx) }.
   ctx.files holds files dropped on the home page, if any. Everything here uses built-in browser APIs only. */
(function () {
  'use strict';
  const { hosted, h, ui, fmtBytes, toast, copy, download, debounce, baseName, register } = Workbench;

  // ======================= shared image helpers =======================
  const IMG_ACCEPT = 'image/*';
  const canEncode = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 1;
    const ok = (t) => c.toDataURL(t).startsWith('data:' + t);
    return { 'image/webp': ok('image/webp'), 'image/avif': ok('image/avif') };
  })();
  const FORMATS = [['image/jpeg', 'JPEG'], ['image/png', 'PNG'], ['image/webp', 'WebP']].concat(canEncode['image/avif'] && !hosted ? [['image/avif', 'AVIF']] : [])
    .filter(([t]) => t !== 'image/webp' || canEncode['image/webp']);
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };

  async function loadBitmap(file) { return await createImageBitmap(file); }
  function drawCanvas(src, w, h2, opts = {}) {
    const c = document.createElement('canvas'); c.width = w; c.height = h2;
    const g = c.getContext('2d');
    if (opts.opaque) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h2); }
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, w, h2);
    return c;
  }
  const toBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));
  const lossy = (t) => t !== 'image/png';
  function thumb(file) { const u = URL.createObjectURL(file); return h('img', { src: u, alt: '', onload: () => URL.revokeObjectURL(u) }); }
  function imgFromBlob(blob) { const u = URL.createObjectURL(blob); return h('img', { class: 'preview-img', src: u, alt: 'Result preview' }); }
  function pct(a, b) { const d = Math.round((1 - b / a) * 100); return d >= 0 ? `${d}% smaller` : `${-d}% larger`; }

  // ======================= IMAGES =======================
  register({
    id: 'img-compress', cat: 'images', name: 'Image Compressor', abbr: 'Cx', keys: 'shrink reduce size jpeg webp quality optimize',
    desc: 'Make images smaller with a live quality preview',
    render(root, ctx) {
      let file, bmp;
      const fmt = ui.seg(FORMATS.filter(([t]) => lossy(t)), canEncode['image/webp'] ? 'image/webp' : 'image/jpeg', () => run());
      const q = h('input', { type: 'range', min: 10, max: 100, value: 75, oninput: () => { ql.textContent = q.value + '%'; run(); } });
      const ql = h('b', {}, '75%');
      const maxW = h('input', { type: 'number', min: 16, placeholder: 'Original', oninput: () => run() });
      const before = h('div'), after = h('div');
      const settings = h('div', { class: 'panel stack', hidden: true },
        h('div', { class: 'row' }, fmt),
        ui.field(h('span', {}, 'Quality ', ql), q),
        ui.field('Max width (px, optional)', maxW));
      const result = h('div', { class: 'split', hidden: true },
        h('div', { class: 'panel stack' }, h('b', {}, 'Original'), before),
        h('div', { class: 'panel stack' }, h('b', {}, 'Compressed'), after));
      const run = debounce(async () => {
        if (!bmp) return;
        let w = bmp.width, hh = bmp.height;
        const mw = +maxW.value; if (mw && mw < w) { hh = Math.round(hh * mw / w); w = mw; }
        const c = drawCanvas(bmp, w, hh, { opaque: fmt.value === 'image/jpeg' });
        const blob = await toBlob(c, fmt.value, q.value / 100);
        after.innerHTML = '';
        after.append(imgFromBlob(blob),
          h('p', {}, h('b', {}, fmtBytes(blob.size)), ` · ${w}×${hh} · `, h('span', { class: blob.size <= file.size ? 'okc' : 'err' }, pct(file.size, blob.size))),
          ui.btn('Download', () => download(blob, baseName(file.name) + '-small.' + EXT[fmt.value]), 'primary'));
      }, 200);
      const load = async (files) => {
        file = files[0];
        try { bmp = await loadBitmap(file); } catch (e) { toast('Could not read that image'); return; }
        before.innerHTML = '';
        before.append(imgFromBlob(file), h('p', {}, h('b', {}, fmtBytes(file.size)), ` · ${bmp.width}×${bmp.height} · ${file.type || 'image'}`));
        settings.hidden = result.hidden = false; run();
      };
      root.append(ui.drop({ accept: IMG_ACCEPT, label: 'Drop an image', onFiles: load, compact: true }), settings, result);
      if (ctx.files) load(ctx.files);
    },
  });

  // Generic batch image processor used by the converter and the metadata remover.
  function batchImages(root, ctx, { controls, process, buttonLabel }) {
    let files = [];
    const list = h('div', { class: 'filelist' });
    const go = ui.btn(buttonLabel, async () => {
      go.disabled = true;
      for (const item of [...list.children]) {
        const st = item.querySelector('.st');
        st.textContent = 'Working…';
        try {
          const { blob, name } = await process(item.file);
          st.innerHTML = '';
          st.append(`${fmtBytes(item.file.size)} → ${fmtBytes(blob.size)} `, h('a', { href: '#', onclick: (e) => { e.preventDefault(); download(blob, name); } }, 'Download'));
          item.result = { blob, name };
        } catch (e) { st.textContent = 'Failed: ' + e.message; }
      }
      go.disabled = false; all.disabled = false;
    }, 'primary');
    const all = ui.btn('Download all', async () => {
      for (const it of list.children) if (it.result) { download(it.result.blob, it.result.name); await new Promise((r) => setTimeout(r, 250)); }
    });
    all.disabled = true;
    const panel = h('div', { class: 'panel stack', hidden: true }, controls, list, h('div', { class: 'row' }, go, all));
    const add = (fs) => {
      files = files.concat(fs);
      for (const f of fs) {
        const item = h('div', { class: 'fileitem' }, thumb(f), h('div', { class: 'meta' }, h('b', {}, f.name), h('span', { class: 'st muted' }, fmtBytes(f.size))));
        item.file = f; list.append(item);
      }
      panel.hidden = false;
    };
    root.append(ui.drop({ accept: IMG_ACCEPT, multiple: true, label: 'Drop images', hint: 'several at once is fine', onFiles: add, compact: true }), panel);
    if (ctx.files) add(ctx.files.filter((f) => f.type.startsWith('image/')));
  }

  register({
    id: 'img-convert', cat: 'images', name: 'Image Converter', abbr: 'Cv', keys: 'png jpg jpeg webp avif heic convert format',
    desc: 'Convert between PNG, JPEG, WebP' + (canEncode['image/avif'] && !hosted ? ' and AVIF' : ''),
    render(root, ctx) {
      const fmt = ui.seg(FORMATS, 'image/png');
      const q = h('input', { type: 'range', min: 10, max: 100, value: 90, oninput: () => { ql.textContent = q.value + '%'; } });
      const ql = h('b', {}, '90%');
      batchImages(root, ctx, {
        buttonLabel: 'Convert',
        controls: h('div', { class: 'stack' }, h('div', { class: 'row' }, h('span', { class: 'muted' }, 'To'), fmt), ui.field(h('span', {}, 'Quality (JPEG, WebP, AVIF) ', ql), q)),
        async process(f) {
          const b = await loadBitmap(f);
          const blob = await toBlob(drawCanvas(b, b.width, b.height, { opaque: fmt.value === 'image/jpeg' }), fmt.value, q.value / 100);
          return { blob, name: baseName(f.name) + '.' + EXT[fmt.value] };
        },
      });
    },
  });

  register({
    id: 'img-resize', cat: 'images', name: 'Image Resizer', abbr: 'Rs', keys: 'scale dimensions width height smaller bigger',
    desc: 'Resize by pixels or percentage with aspect lock',
    render(root, ctx) {
      let file, bmp;
      const w = h('input', { type: 'number', min: 1, oninput: () => { if (lock.input.checked) hh.value = Math.max(1, Math.round(w.value * bmp.height / bmp.width)); } });
      const hh = h('input', { type: 'number', min: 1, oninput: () => { if (lock.input.checked) w.value = Math.max(1, Math.round(hh.value * bmp.width / bmp.height)); } });
      const lock = ui.check('Keep aspect ratio', true);
      const fmt = ui.seg([['same', 'Same format']].concat(FORMATS), 'same');
      const out = h('div');
      const scale = (p) => { w.value = Math.max(1, Math.round(bmp.width * p)); hh.value = Math.max(1, Math.round(bmp.height * p)); };
      const panel = h('div', { class: 'panel stack', hidden: true },
        h('div', { class: 'row' }, h('div', { class: 'grow' }, ui.field('Width (px)', w)), h('div', { class: 'grow' }, ui.field('Height (px)', hh))),
        h('div', { class: 'row' }, lock, [0.25, 0.5, 0.75, 2].map((p) => ui.btn(p * 100 + '%', () => scale(p), 'sm'))),
        fmt,
        ui.btn('Resize', async () => {
          const W = +w.value, H = +hh.value; if (!W || !H) return toast('Enter a width and height');
          const type = fmt.value === 'same' ? (EXT[file.type] ? file.type : 'image/png') : fmt.value;
          const blob = await toBlob(drawCanvas(bmp, W, H, { opaque: type === 'image/jpeg' }), type, 0.92);
          out.innerHTML = '';
          out.append(imgFromBlob(blob), h('p', {}, `${W}×${H} · ${fmtBytes(blob.size)}`),
            ui.btn('Download', () => download(blob, `${baseName(file.name)}-${W}x${H}.${EXT[type]}`), 'primary'));
        }, 'primary'),
        out);
      const load = async (fs) => {
        file = fs[0]; bmp = await loadBitmap(file);
        w.value = bmp.width; hh.value = bmp.height; panel.hidden = false; out.innerHTML = '';
        out.append(h('p', { class: 'muted' }, `Original: ${bmp.width}×${bmp.height}, ${fmtBytes(file.size)}`));
      };
      root.append(ui.drop({ accept: IMG_ACCEPT, label: 'Drop an image', onFiles: load, compact: true }), panel);
      if (ctx.files) load(ctx.files);
    },
  });

  register({
    id: 'img-rotate', cat: 'images', name: 'Rotate & Flip', abbr: 'Ro', keys: 'rotate flip mirror turn',
    desc: 'Rotate in 90° steps and mirror images',
    render(root, ctx) {
      let file, bmp, rot = 0, fx = 1, fy = 1;
      const canvas = h('canvas', { class: 'preview-img' });
      const draw = () => {
        const swap = rot % 180 !== 0;
        canvas.width = swap ? bmp.height : bmp.width; canvas.height = swap ? bmp.width : bmp.height;
        const g = canvas.getContext('2d');
        g.translate(canvas.width / 2, canvas.height / 2); g.rotate(rot * Math.PI / 180); g.scale(fx, fy);
        g.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
      };
      const panel = h('div', { class: 'panel stack', hidden: true },
        h('div', { class: 'row' },
          ui.btn('⟲ Left', () => { rot = (rot + 270) % 360; draw(); }), ui.btn('⟳ Right', () => { rot = (rot + 90) % 360; draw(); }),
          ui.btn('⇋ Flip horizontal', () => { fx *= -1; draw(); }), ui.btn('⇵ Flip vertical', () => { fy *= -1; draw(); })),
        canvas,
        ui.btn('Download', async () => {
          const type = EXT[file.type] ? file.type : 'image/png';
          download(await toBlob(canvas, type, 0.95), baseName(file.name) + '-rotated.' + EXT[type]);
        }, 'primary'));
      const load = async (fs) => { file = fs[0]; bmp = await loadBitmap(file); rot = 0; fx = fy = 1; draw(); panel.hidden = false; };
      root.append(ui.drop({ accept: IMG_ACCEPT, label: 'Drop an image', onFiles: load, compact: true }), panel);
      if (ctx.files) load(ctx.files);
    },
  });

  register({
    id: 'img-strip', cat: 'images', name: 'Remove Photo Metadata', abbr: 'Ex', keys: 'exif gps location privacy strip metadata',
    desc: 'Strip EXIF, GPS and camera data before sharing',
    render(root, ctx) {
      root.append(h('p', { class: 'muted' }, 'Each image is redrawn and saved again, which drops all hidden data (location, camera, date). JPEGs are saved at 95% quality.'));
      batchImages(root, ctx, {
        buttonLabel: 'Remove metadata',
        controls: h('div'),
        async process(f) {
          const type = EXT[f.type] ? f.type : 'image/png';
          const b = await loadBitmap(f);
          const blob = await toBlob(drawCanvas(b, b.width, b.height, { opaque: type === 'image/jpeg' }), type, 0.95);
          return { blob, name: baseName(f.name) + '-clean.' + EXT[type] };
        },
      });
    },
  });

  // Minimal PDF writer: one JPEG per page (DCTDecode), no libraries.
  function imagesToPdf(pages) {
    const enc = new TextEncoder();
    const parts = []; const offsets = []; let pos = 0;
    const put = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); pos += b.length; };
    const obj = (n, ...body) => { offsets[n] = pos; put(`${n} 0 obj\n`); body.forEach(put); put('\nendobj\n'); };
    const f = (x) => (Math.round(x * 100) / 100).toString();
    put('%PDF-1.4\n%âãÏÓ\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`);
    pages.forEach((p, i) => {
      const P = 3 + 3 * i, I = P + 1, C = P + 2;
      const content = `q ${f(p.dw)} 0 0 ${f(p.dh)} ${f(p.x)} ${f(p.y)} cm /Im0 Do Q`;
      obj(P, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(p.pw)} ${f(p.ph)}] /Resources << /XObject << /Im0 ${I} 0 R >> >> /Contents ${C} 0 R >>`);
      obj(I, `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, '\nendstream');
      obj(C, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    });
    const total = 3 + 3 * pages.length;
    const xref = pos;
    put(`xref\n0 ${total}\n0000000000 65535 f \n`);
    for (let n = 1; n < total; n++) put(String(offsets[n]).padStart(10, '0') + ' 00000 n \n');
    put(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  register({
    id: 'img-pdf', cat: 'images', name: 'Images to PDF', abbr: 'PDF', keys: 'pdf combine photos scan document jpg to pdf',
    desc: 'Combine images into one PDF, in any order',
    render(root, ctx) {
      const items = [];
      const list = h('div', { class: 'filelist' });
      const size = ui.seg([['fit', 'Page fits image'], ['a4', 'A4'], ['letter', 'Letter']], 'a4');
      const paint = () => {
        list.innerHTML = '';
        items.forEach((f, i) => list.append(h('div', { class: 'fileitem' }, thumb(f),
          h('div', { class: 'meta' }, h('b', {}, `${i + 1}. ${f.name}`), h('span', { class: 'muted' }, fmtBytes(f.size))),
          ui.btn('↑', () => { if (i) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; paint(); } }, 'sm'),
          ui.btn('↓', () => { if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; paint(); } }, 'sm'),
          ui.btn('✕', () => { items.splice(i, 1); paint(); }, 'sm'))));
        panel.hidden = !items.length;
      };
      const make = ui.btn('Make PDF', async () => {
        make.disabled = true; make.textContent = 'Working…';
        try {
          const pages = [];
          for (const file of items) {
            const b = await loadBitmap(file);
            const jpeg = new Uint8Array(await (await toBlob(drawCanvas(b, b.width, b.height, { opaque: true }), 'image/jpeg', 0.9)).arrayBuffer());
            let pw, ph, m;
            if (size.value === 'fit') { pw = b.width * 0.75; ph = b.height * 0.75; m = 0; }
            else {
              [pw, ph] = size.value === 'a4' ? [595.28, 841.89] : [612, 792];
              if (b.width > b.height) [pw, ph] = [ph, pw];
              m = 36;
            }
            const s = Math.min((pw - 2 * m) / b.width, (ph - 2 * m) / b.height);
            const dw = b.width * s, dh = b.height * s;
            pages.push({ jpeg, w: b.width, h: b.height, pw, ph, dw, dh, x: (pw - dw) / 2, y: (ph - dh) / 2 });
          }
          const pdf = imagesToPdf(pages);
          download(pdf, (items.length === 1 ? baseName(items[0].name) : 'images') + '.pdf');
          toast(`PDF made: ${pages.length} page${pages.length > 1 ? 's' : ''}, ${fmtBytes(pdf.size)}`);
        } catch (e) { toast('Failed: ' + e.message); }
        make.disabled = false; make.textContent = 'Make PDF';
      }, 'primary');
      const panel = h('div', { class: 'panel stack', hidden: true }, h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Page size'), size), list, h('div', { class: 'row' }, make));
      const add = (fs) => { items.push(...fs); paint(); };
      root.append(ui.drop({ accept: IMG_ACCEPT, multiple: true, label: 'Drop images', hint: 'each image becomes a page', onFiles: add, compact: true }), panel);
      if (ctx.files) add(ctx.files.filter((f) => f.type.startsWith('image/')));
    },
  });

  // ======================= TEXT =======================
  async function preloadText(ta, ctx, after) {
    if (ctx.files && ctx.files[0]) { ta.value = await ctx.files[0].text(); after && after(); }
  }
  function loadTextBtn(ta, after) {
    const input = h('input', { type: 'file', hidden: true, onchange: async () => { if (input.files[0]) { ta.value = await input.files[0].text(); after && after(); } } });
    return h('span', {}, input, ui.btn('Open file', () => input.click(), 'sm'));
  }

  register({
    id: 'word-count', cat: 'text', name: 'Word Counter', abbr: 'Wc', keys: 'characters count words sentences reading time',
    desc: 'Words, characters, sentences and reading time',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: 'Type or paste text…', style: 'min-height:300px;font-family:inherit;font-size:1rem' });
      const stats = h('div', { class: 'stats' });
      const run = () => {
        const t = ta.value;
        const words = (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
        const sentences = t.trim() ? (t.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || []).filter((s) => s.trim()).length : 0;
        const paras = t.split(/\n\s*\n/).filter((p) => p.trim()).length;
        const mins = words / 230;
        stats.innerHTML = '';
        stats.append(ui.stat('Words', words.toLocaleString()), ui.stat('Characters', [...t].length.toLocaleString()),
          ui.stat('No spaces', [...t.replace(/\s/g, '')].length.toLocaleString()), ui.stat('Sentences', sentences.toLocaleString()),
          ui.stat('Paragraphs', paras.toLocaleString()), ui.stat('Lines', (t ? t.split('\n').length : 0).toLocaleString()),
          ui.stat('Reading time', mins < 1 ? `${Math.ceil(mins * 60)} s` : `${Math.round(mins)} min`),
          ui.stat('Bytes (UTF-8)', new TextEncoder().encode(t).length.toLocaleString()));
      };
      ta.addEventListener('input', run);
      root.append(h('div', { class: 'split' }, h('div', { class: 'stack' }, ta, h('div', { class: 'row' }, loadTextBtn(ta, run), ui.btn('Clear', () => { ta.value = ''; run(); }, 'sm'))), h('div', { class: 'panel' }, stats)));
      run(); preloadText(ta, ctx, run);
    },
  });

  register({
    id: 'case', cat: 'text', name: 'Case Converter', abbr: 'Aa', keys: 'uppercase lowercase title camel snake kebab',
    desc: 'UPPER, lower, Title, camelCase, snake_case and more',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: 'Paste text…', class: 'short' });
      const out = ui.output({ class: 'short' });
      const words = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      const modes = {
        'UPPER': (s) => s.toUpperCase(), 'lower': (s) => s.toLowerCase(),
        'Title Case': (s) => s.toLowerCase().replace(/(^|[\s\-–—(["'])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()),
        'Sentence case': (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()),
        'camelCase': (s) => words(s).map((w, i) => i ? cap(w) : w.toLowerCase()).join(''),
        'PascalCase': (s) => words(s).map(cap).join(''),
        'snake_case': (s) => words(s).map((w) => w.toLowerCase()).join('_'),
        'kebab-case': (s) => words(s).map((w) => w.toLowerCase()).join('-'),
        'CONSTANT_CASE': (s) => words(s).map((w) => w.toUpperCase()).join('_'),
        'aLtErNaTiNg': (s) => [...s].map((c, i) => i % 2 ? c.toUpperCase() : c.toLowerCase()).join(''),
      };
      let mode = 'Title Case';
      const run = () => {
        // per-line for the identifier styles so lists convert line by line
        const f = modes[mode];
        out.ta.value = /case|Case/.test(mode) && !/Title|Sentence/.test(mode) ? ta.value.split('\n').map(f).join('\n') : f(ta.value);
      };
      const seg = ui.seg(Object.keys(modes).map((k) => [k, k]), mode, (v) => { mode = v; run(); });
      ta.addEventListener('input', run);
      root.append(seg, h('div', { class: 'split' }, ta, out));
      preloadText(ta, ctx, run);
    },
  });

  register({
    id: 'text-clean', cat: 'text', name: 'Text Cleaner', abbr: 'Tc', keys: 'remove duplicate lines sort trim empty lines dedupe reverse',
    desc: 'Trim, dedupe, sort and tidy lines of text',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: 'Paste messy text, one item per line…' });
      const out = ui.output();
      const info = h('p', { class: 'muted' });
      const opts = {
        trim: ui.check('Trim each line', true, () => run()),
        spaces: ui.check('Collapse repeated spaces', true, () => run()),
        empty: ui.check('Remove empty lines', true, () => run()),
        dedupe: ui.check('Remove duplicates', false, () => run()),
        ci: ui.check('Ignore case when deduping', false, () => run()),
        sort: ui.check('Sort A→Z', false, () => run()),
        reverse: ui.check('Reverse order', false, () => run()),
      };
      const run = () => {
        let lines = ta.value.split(/\r?\n/);
        const before = lines.length;
        if (opts.trim.input.checked) lines = lines.map((l) => l.trim());
        if (opts.spaces.input.checked) lines = lines.map((l) => l.replace(/[ \t]{2,}/g, ' '));
        if (opts.empty.input.checked) lines = lines.filter((l) => l.trim());
        if (opts.dedupe.input.checked) {
          const seen = new Set();
          lines = lines.filter((l) => { const k = opts.ci.input.checked ? l.toLowerCase() : l; if (seen.has(k)) return false; seen.add(k); return true; });
        }
        if (opts.sort.input.checked) lines.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
        if (opts.reverse.input.checked) lines.reverse();
        out.ta.value = lines.join('\n');
        info.textContent = ta.value ? `${before} lines in → ${lines.length} lines out` : '';
      };
      ta.addEventListener('input', run);
      root.append(h('div', { class: 'panel row' }, Object.values(opts)), h('div', { class: 'split' }, ta, out), info);
      preloadText(ta, ctx, run);
    },
  });

  register({
    id: 'diff', cat: 'text', name: 'Diff Checker', abbr: '±', keys: 'compare difference text code changes',
    desc: 'Compare two texts line by line',
    render(root) {
      const a = ui.textarea({ placeholder: 'Original text' });
      const b = ui.textarea({ placeholder: 'Changed text' });
      const out = h('div', { class: 'diff' });
      const sum = h('p', { class: 'muted' });
      const run = debounce(() => {
        const A = a.value.split('\n'), B = b.value.split('\n');
        out.innerHTML = '';
        if (A.length * B.length > 6e6) { sum.textContent = 'Texts are too long to compare here (limit is about 2,400 lines each).'; return; }
        // LCS table from the end
        const n = A.length, m = B.length, W = m + 1;
        const T = new Uint32Array((n + 1) * W);
        for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
          T[i * W + j] = A[i] === B[j] ? T[(i + 1) * W + j + 1] + 1 : Math.max(T[(i + 1) * W + j], T[i * W + j + 1]);
        let i = 0, j = 0, add = 0, del = 0;
        const frag = document.createDocumentFragment();
        const line = (cls, t) => frag.append(h('div', { class: cls }, t || ' '));
        while (i < n && j < m) {
          if (A[i] === B[j]) { line('', A[i]); i++; j++; }
          else if (T[(i + 1) * W + j] >= T[i * W + j + 1]) { line('del', A[i++]); del++; }
          else { line('add', B[j++]); add++; }
        }
        while (i < n) { line('del', A[i++]); del++; }
        while (j < m) { line('add', B[j++]); add++; }
        out.append(frag);
        sum.innerHTML = '';
        sum.append(add || del ? h('span', {}, h('span', { class: 'okc' }, `+${add} added`), '  ', h('span', { class: 'err' }, `−${del} removed`)) : 'No differences.');
      }, 250);
      a.addEventListener('input', run); b.addEventListener('input', run);
      root.append(h('div', { class: 'split' }, a, b), sum, out);
    },
  });

  // ======================= DEVELOPER =======================
  register({
    id: 'json', cat: 'dev', name: 'JSON Formatter', abbr: '{ }', keys: 'json validate prettify minify beautify sort keys',
    desc: 'Format, validate, minify and sort JSON',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: '{"paste": "your JSON here"}', style: 'min-height:340px' });
      const out = ui.output({ style: 'min-height:340px' });
      const msg = h('p', { class: 'muted' }, 'Paste JSON to check it.');
      let indent = 2, sortKeys = false, minify = false;
      const sortDeep = (v) => Array.isArray(v) ? v.map(sortDeep) : v && typeof v === 'object'
        ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])])) : v;
      const run = () => {
        const s = ta.value;
        if (!s.trim()) { out.ta.value = ''; msg.className = 'muted'; msg.textContent = 'Paste JSON to check it.'; return; }
        try {
          let v = JSON.parse(s); if (sortKeys) v = sortDeep(v);
          out.ta.value = minify ? JSON.stringify(v) : JSON.stringify(v, null, indent === 't' ? '\t' : indent);
          msg.className = 'okc'; msg.textContent = `Valid JSON · ${fmtBytes(new TextEncoder().encode(out.ta.value).length)}`;
        } catch (e) {
          const m = /position (\d+)/.exec(e.message);
          let where = '';
          if (m) { const before = s.slice(0, +m[1]).split('\n'); where = ` (line ${before.length}, column ${before[before.length - 1].length + 1})`; }
          msg.className = 'err'; msg.textContent = 'Invalid JSON' + where + ': ' + e.message;
        }
      };
      ta.addEventListener('input', debounce(run, 120));
      root.append(
        h('div', { class: 'row' },
          ui.seg([['2', '2 spaces'], ['4', '4 spaces'], ['t', 'Tabs'], ['min', 'Minify']], '2', (v) => { minify = v === 'min'; indent = v === 't' ? 't' : +v; run(); }),
          ui.check('Sort keys', false, (e) => { sortKeys = e.target.checked; run(); }), loadTextBtn(ta, run)),
        msg, h('div', { class: 'split' }, ta, out));
      preloadText(ta, ctx, run);
    },
  });

  // UTF-8 safe base64
  const b64enc = (str) => { const b = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
  const b64dec = (b64) => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '').padEnd(Math.ceil(b64.replace(/\s/g, '').length / 4) * 4, '=')); return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, (c) => c.charCodeAt(0))); };

  register({
    id: 'base64', cat: 'dev', name: 'Base64 Encode / Decode', abbr: 'B64', keys: 'base64 encode decode data url',
    desc: 'Text to Base64 and back, or a file as a data URL',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: 'Text or Base64…', class: 'short' });
      const out = ui.output({ class: 'short' });
      const msg = h('p', { class: 'muted' });
      let mode = 'enc', urlSafe = false;
      const run = () => {
        msg.textContent = ''; msg.className = 'muted';
        try {
          if (mode === 'enc') { let r = b64enc(ta.value); if (urlSafe) r = r.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); out.ta.value = r; }
          else out.ta.value = ta.value.trim() ? b64dec(ta.value.trim()) : '';
        } catch (e) { out.ta.value = ''; msg.className = 'err'; msg.textContent = 'That is not valid Base64 text.'; }
      };
      ta.addEventListener('input', run);
      const fileOut = h('div', { class: 'stack' });
      const toDataUrl = (f) => {
        const r = new FileReader();
        r.onload = () => {
          fileOut.innerHTML = '';
          const o = ui.output({ class: 'short' }); o.ta.value = r.result;
          fileOut.append(h('p', { class: 'muted' }, `${f.name} · ${fmtBytes(f.size)} → ${fmtBytes(r.result.length)} of text`), o);
        };
        r.readAsDataURL(f);
      };
      root.append(
        h('div', { class: 'row' }, ui.seg([['enc', 'Encode'], ['dec', 'Decode']], 'enc', (v) => { mode = v; run(); }), ui.check('URL-safe', false, (e) => { urlSafe = e.target.checked; run(); })),
        h('div', { class: 'split' }, ta, out), msg,
        h('h3', {}, 'File to data URL'), ui.drop({ label: 'Drop a file', onFiles: (fs) => toDataUrl(fs[0]), compact: true }), fileOut);
      if (ctx.files) toDataUrl(ctx.files[0]);
    },
  });

  register({
    id: 'url', cat: 'dev', name: 'URL Encode / Decode', abbr: '%', keys: 'url encode decode percent query string params',
    desc: 'Percent-encode text and read query strings',
    render(root) {
      const ta = ui.textarea({ placeholder: 'https://example.com/?q=hello world&lang=en', class: 'short' });
      const out = ui.output({ class: 'short' });
      const params = h('div');
      let mode = 'enc';
      const run = () => {
        try { out.ta.value = mode === 'enc' ? encodeURIComponent(ta.value) : decodeURIComponent(ta.value.replace(/\+/g, ' ')); }
        catch (e) { out.ta.value = 'Could not decode: ' + e.message; }
        params.innerHTML = '';
        try {
          const u = new URL(ta.value.trim());
          const rows = [['Protocol', u.protocol], ['Host', u.host], ['Path', decodeURIComponent(u.pathname)]].concat([...u.searchParams].map(([k, v]) => ['?' + k, v]));
          if (u.hash) rows.push(['Hash', u.hash]);
          params.append(h('div', { class: 'panel' }, h('table', { class: 'kv' }, rows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', { class: 'mono' }, v))))));
        } catch (e) { /* not a full URL */ }
      };
      ta.addEventListener('input', run);
      root.append(ui.seg([['enc', 'Encode'], ['dec', 'Decode']], 'enc', (v) => { mode = v; run(); }), h('div', { class: 'split' }, ta, out), params);
    },
  });

  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  register({
    id: 'hash', cat: 'dev', name: 'Hash Generator', abbr: '#', keys: 'sha256 sha1 sha512 checksum hmac file hash verify',
    desc: 'SHA-1, SHA-256, SHA-384, SHA-512 and HMAC for text or files',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: 'Text to hash…', class: 'short' });
      const key = h('input', { type: 'text', placeholder: 'Optional HMAC key' });
      const cmp = h('input', { type: 'text', placeholder: 'Paste a hash to compare (optional)' });
      const out = h('div', { class: 'panel' });
      let bytes = null, label = '';
      const run = debounce(async () => {
        const data = bytes || new TextEncoder().encode(ta.value);
        const rows = [];
        for (const alg of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) {
          let d;
          if (key.value) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key.value), { name: 'HMAC', hash: alg }, false, ['sign']); d = hex(await crypto.subtle.sign('HMAC', k, data)); }
          else d = hex(await crypto.subtle.digest(alg, data));
          rows.push([key.value ? 'HMAC-' + alg : alg, d]);
        }
        const c = cmp.value.trim().toLowerCase();
        out.innerHTML = '';
        out.append(label ? h('p', { class: 'muted' }, label) : null,
          h('table', { class: 'kv' }, rows.map(([a, d]) => h('tr', {}, h('th', {}, a, c && d === c ? h('span', { class: 'okc' }, ' ✓ match') : null),
            h('td', { class: 'mono' }, d, ' ', ui.btn('Copy', () => copy(d), 'sm'))))),
          c && !rows.some(([, d]) => d === c) ? h('p', { class: 'err' }, 'The pasted hash does not match any of these.') : null);
      }, 150);
      const useFile = async (f) => { bytes = new Uint8Array(await f.arrayBuffer()); label = `File: ${f.name} (${fmtBytes(f.size)})`; ta.value = ''; run(); };
      ta.addEventListener('input', () => { bytes = null; label = ''; run(); });
      key.addEventListener('input', run); cmp.addEventListener('input', run);
      root.append(h('div', { class: 'split' }, h('div', { class: 'stack' }, ta, ui.drop({ label: 'Or drop a file to hash', onFiles: (fs) => useFile(fs[0]), compact: true }), key, cmp), out));
      if (ctx.files) useFile(ctx.files[0]); else run();
    },
  });

  function uuid4() { return crypto.randomUUID ? crypto.randomUUID() : uuidFromBytes(rand16(), 4); }
  function rand16() { return crypto.getRandomValues(new Uint8Array(16)); }
  function uuidFromBytes(b, v) { b[6] = (b[6] & 0x0f) | (v << 4); b[8] = (b[8] & 0x3f) | 0x80; const x = hex(b); return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`; }
  function uuid7() { const b = rand16(); let t = Date.now(); for (let i = 5; i >= 0; i--) { b[i] = t % 256; t = Math.floor(t / 256); } return uuidFromBytes(b, 7); }
  register({
    id: 'uuid', cat: 'dev', name: 'UUID Generator', abbr: 'ID', keys: 'uuid guid v4 v7 random id',
    desc: 'Random v4 or time-ordered v7 UUIDs, in bulk',
    render(root) {
      const n = h('input', { type: 'number', min: 1, max: 1000, value: 5 });
      let v = '4', upper = false, plain = false;
      const out = ui.output({ style: 'min-height:260px' });
      const gen = () => {
        const k = Math.min(1000, Math.max(1, +n.value || 1));
        out.ta.value = Array.from({ length: k }, () => { let u = v === '4' ? uuid4() : uuid7(); if (plain) u = u.replace(/-/g, ''); return upper ? u.toUpperCase() : u; }).join('\n');
      };
      root.append(h('div', { class: 'panel row' }, ui.seg([['4', 'v4 random'], ['7', 'v7 time-ordered']], '4', (x) => { v = x; gen(); }),
        h('div', { style: 'width:110px' }, ui.field('How many', n)), ui.check('Uppercase', false, (e) => { upper = e.target.checked; gen(); }),
        ui.check('No hyphens', false, (e) => { plain = e.target.checked; gen(); }), ui.btn('Generate', gen, 'primary')), out);
      gen();
    },
  });

  register({
    id: 'jwt', cat: 'dev', name: 'JWT Decoder', abbr: 'JWT', keys: 'jwt token decode claims expiry bearer',
    desc: 'Read a token’s header, claims and expiry',
    render(root) {
      const ta = ui.textarea({ placeholder: 'eyJhbGciOi…', class: 'short' });
      const out = h('div', { class: 'stack' });
      root.append(h('p', { class: 'muted' }, 'Decoding only: the signature is not checked. The token stays on this device.'), ta, out);
      ta.addEventListener('input', () => {
        out.innerHTML = '';
        const parts = ta.value.trim().replace(/^Bearer\s+/i, '').split('.');
        if (!ta.value.trim()) return;
        if (parts.length < 2) return out.append(h('p', { class: 'err' }, 'A JWT has three parts separated by dots.'));
        try {
          const head = JSON.parse(b64dec(parts[0])), body = JSON.parse(b64dec(parts[1]));
          const times = ['iat', 'nbf', 'exp'].filter((k) => typeof body[k] === 'number').map((k) => [k, new Date(body[k] * 1000)]);
          const exp = body.exp ? body.exp * 1000 < Date.now() : null;
          out.append(
            exp == null ? null : h('p', { class: exp ? 'err' : 'okc' }, exp ? 'Expired ' + new Date(body.exp * 1000).toLocaleString() : 'Valid until ' + new Date(body.exp * 1000).toLocaleString()),
            times.length ? h('div', { class: 'panel' }, h('table', { class: 'kv' }, times.map(([k, d]) => h('tr', {}, h('th', {}, { iat: 'Issued (iat)', nbf: 'Not before (nbf)', exp: 'Expires (exp)' }[k]), h('td', {}, d.toLocaleString()))))) : null,
            h('div', { class: 'split' },
              h('div', { class: 'stack' }, h('b', {}, 'Header'), (() => { const o = ui.output({ class: 'short' }); o.ta.value = JSON.stringify(head, null, 2); return o; })()),
              h('div', { class: 'stack' }, h('b', {}, 'Payload'), (() => { const o = ui.output(); o.ta.value = JSON.stringify(body, null, 2); return o; })())));
        } catch (e) { out.append(h('p', { class: 'err' }, 'Could not decode this token: ' + e.message)); }
      });
    },
  });

  register({
    id: 'regex', cat: 'dev', name: 'Regex Tester', abbr: '.*', keys: 'regular expression match replace pattern groups',
    desc: 'Live matches, groups and replace',
    render(root) {
      const pat = h('input', { type: 'text', placeholder: 'Pattern, e.g. (\\d{4})-(\\d{2})', class: 'mono', value: '\\b(\\w+)@(\\w+\\.\\w+)\\b' });
      const flags = h('input', { type: 'text', value: 'g', style: 'width:90px', class: 'mono', 'aria-label': 'Flags' });
      const text = ui.textarea({ class: 'short', value: 'Write to ada@example.com or lin@test.org for details.' });
      const rep = h('input', { type: 'text', placeholder: 'Replace with, e.g. $2 / $1', class: 'mono' });
      const hl = h('div', { class: 'hl' }), list = h('div'), repOut = ui.output({ class: 'short' }), msg = h('p', { class: 'muted' });
      const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
      const run = () => {
        let re;
        try { re = new RegExp(pat.value, flags.value); } catch (e) { msg.className = 'err'; msg.textContent = e.message; hl.textContent = text.value; list.innerHTML = ''; return; }
        const s = text.value;
        const ms = re.global || re.sticky ? [...s.matchAll(re)].slice(0, 2000) : (() => { const m = re.exec(s); return m ? [m] : []; })();
        msg.className = ms.length ? 'okc' : 'muted'; msg.textContent = ms.length ? `${ms.length} match${ms.length > 1 ? 'es' : ''}` : 'No matches';
        let html = '', last = 0;
        for (const m of ms) { if (!m[0].length) continue; html += esc(s.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>'; last = m.index + m[0].length; }
        hl.innerHTML = html + esc(s.slice(last));
        list.innerHTML = '';
        if (ms.length) list.append(h('div', { class: 'panel' }, h('table', { class: 'kv' },
          h('tr', {}, h('th', {}, '#'), h('th', {}, 'Match'), h('th', {}, 'Groups')),
          ms.slice(0, 200).map((m, i) => h('tr', {}, h('td', {}, i + 1), h('td', { class: 'mono' }, m[0]), h('td', { class: 'mono' }, m.slice(1).map((g, j) => `$${j + 1}: ${g ?? '—'}`).join('   ') || '—'))))));
        try { repOut.ta.value = rep.value ? s.replace(re, rep.value) : ''; } catch (e) { repOut.ta.value = ''; }
      };
      [pat, flags, text, rep].forEach((el) => el.addEventListener('input', run));
      root.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, ui.field('Pattern', pat)), ui.field('Flags', flags)), text, msg, hl, list,
        ui.field('Replace', rep), repOut);
      run();
    },
  });

  register({
    id: 'timestamp', cat: 'dev', name: 'Timestamp Converter', abbr: 'ts', keys: 'unix epoch time date iso 8601 convert',
    desc: 'Unix time, ISO 8601 and local time, both ways',
    render(root) {
      const now = h('div', { class: 'stats' });
      const tick = () => { if (!now.isConnected) return clearInterval(iv); const t = Date.now(); now.innerHTML = ''; now.append(ui.stat('Unix seconds', Math.floor(t / 1000)), ui.stat('Unix ms', t)); };
      const iv = setInterval(tick, 1000);
      const inp = h('input', { type: 'text', placeholder: '1733600000, 1733600000000 or 2026-12-07T12:00:00Z', class: 'mono' });
      const out = h('div', { class: 'panel' });
      const run = () => {
        const s = inp.value.trim(); out.innerHTML = ''; if (!s) return;
        let d;
        if (/^-?\d+(\.\d+)?$/.test(s)) { const n = +s; d = new Date(Math.abs(n) < 1e11 ? n * 1000 : n); }
        else d = new Date(s);
        if (isNaN(d)) return out.append(h('p', { class: 'err' }, 'Could not read that as a date or timestamp.'));
        const rel = (() => { const sec = Math.round((d - Date.now()) / 1000); const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
          for (const [u, n] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(sec) >= n) return rtf.format(Math.round(sec / n), u);
          return rtf.format(sec, 'second'); })();
        const rows = [['Local', d.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'long' })], ['UTC', d.toUTCString()], ['ISO 8601', d.toISOString()],
          ['Unix seconds', String(Math.floor(d / 1000))], ['Unix ms', String(+d)], ['Relative', rel]];
        out.append(h('table', { class: 'kv' }, rows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', { class: 'mono' }, v, ' ', ui.btn('Copy', () => copy(v), 'sm'))))));
      };
      inp.addEventListener('input', run);
      root.append(now, h('div', { class: 'row' }, h('div', { class: 'grow' }, inp), ui.btn('Now', () => { inp.value = String(Math.floor(Date.now() / 1000)); run(); })), out);
      tick();
    },
  });

  register({
    id: 'base-convert', cat: 'dev', name: 'Number Base Converter', abbr: '0x', keys: 'binary hex octal decimal base convert',
    desc: 'Binary, octal, decimal and hex, any size',
    render(root) {
      const bases = [[2, 'Binary', '0b'], [8, 'Octal', '0o'], [10, 'Decimal', ''], [16, 'Hex', '0x']];
      const inputs = {};
      const msg = h('p', { class: 'err' });
      const parse = (s, b) => {
        s = s.trim().replace(/[_\s]/g, '').toLowerCase(); let neg = false;
        if (s.startsWith('-')) { neg = true; s = s.slice(1); }
        s = s.replace(/^0[box]/, '');
        if (!s) return null;
        const digits = '0123456789abcdef'.slice(0, b);
        let v = 0n; for (const c of s) { const d = digits.indexOf(c); if (d < 0) throw new Error(`"${c}" is not a base-${b} digit`); v = v * BigInt(b) + BigInt(d); }
        return neg ? -v : v;
      };
      const update = (from) => {
        msg.textContent = '';
        try {
          const v = parse(inputs[from].value, from);
          for (const [b] of bases) if (b !== from) inputs[b].value = v == null ? '' : v.toString(b);
        } catch (e) { msg.textContent = e.message; }
      };
      root.append(h('div', { class: 'panel stack' }, bases.map(([b, name]) => {
        inputs[b] = h('input', { type: 'text', class: 'mono', inputmode: b === 10 ? 'numeric' : 'text', oninput: () => update(b) });
        return ui.field(`${name} (base ${b})`, h('div', { class: 'row' }, h('div', { class: 'grow' }, inputs[b]), ui.btn('Copy', () => copy(inputs[b].value), 'sm')));
      }), msg));
      inputs[10].value = '255'; update(10);
    },
  });

  // ======================= DESIGN =======================
  const parseColor = (() => {
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    return (s) => {
      g.fillStyle = '#010203'; g.fillStyle = s; const a = g.fillStyle;
      g.fillStyle = '#030201'; g.fillStyle = s; if (g.fillStyle !== a) return null;
      g.clearRect(0, 0, 1, 1); g.fillRect(0, 0, 1, 1);
      const [r, gg, b, al] = g.getImageData(0, 0, 1, 1).data; return { r, g: gg, b, a: al / 255 };
    };
  })();
  const toHex = ({ r, g, b }) => '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
  function toHsl({ r, g, b }) {
    r /= 255; g /= 255; b /= 255; const max = Math.max(r, g, b), min = Math.min(r, g, b); let hh = 0, s = 0; const l = (max + min) / 2;
    if (max !== min) { const d = max - min; s = l > .5 ? d / (2 - max - min) : d / (max + min);
      hh = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; }
    return [Math.round(hh), Math.round(s * 100), Math.round(l * 100)];
  }
  const lum = ({ r, g, b }) => { const f = (c) => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };

  register({
    id: 'color', cat: 'design', name: 'Color Converter', abbr: '◐', keys: 'color picker hex rgb hsl convert css',
    desc: 'Pick a color and get HEX, RGB and HSL',
    render(root) {
      const txt = h('input', { type: 'text', value: '#0f766e', class: 'mono' });
      const pick = h('input', { type: 'color', value: '#0f766e', 'aria-label': 'Color picker' });
      const sw = h('div', { class: 'swatch' }), out = h('div', { class: 'panel' }), shades = h('div', { class: 'row' });
      const run = (src) => {
        const c = parseColor(src === 'pick' ? pick.value : txt.value);
        if (!c) return;
        if (src === 'pick') txt.value = pick.value; else pick.value = toHex(c);
        sw.style.background = txt.value;
        const [H, S, L] = toHsl(c);
        const rows = [['HEX', toHex(c)], ['RGB', `rgb(${c.r} ${c.g} ${c.b})`], ['HSL', `hsl(${H} ${S}% ${L}%)`], ['On white', (1.05 / (lum(c) + .05)).toFixed(2) + ':1 contrast'], ['On black', ((lum(c) + .05) / .05).toFixed(2) + ':1 contrast']];
        out.innerHTML = ''; out.append(h('table', { class: 'kv' }, rows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', { class: 'mono' }, v, ' ', ui.btn('Copy', () => copy(v), 'sm'))))));
        shades.innerHTML = '';
        [90, 75, 60, 45, 30, 15].forEach((l) => { const col = `hsl(${H} ${S}% ${l}%)`; const hx = toHex(parseColor(col));
          shades.append(h('button', { type: 'button', class: 'btn sm', style: `background:${hx};color:${l > 55 ? '#111' : '#fff'};border-color:transparent`, onclick: () => { txt.value = hx; run(); } }, hx)); });
      };
      txt.addEventListener('input', () => run()); pick.addEventListener('input', () => run('pick'));
      root.append(h('div', { class: 'split' }, h('div', { class: 'stack' }, h('div', { class: 'row' }, pick, h('div', { class: 'grow' }, txt)), sw, h('b', {}, 'Shades'), shades), out));
      run();
    },
  });

  register({
    id: 'contrast', cat: 'design', name: 'Contrast Checker', abbr: 'AA', keys: 'wcag accessibility contrast ratio text color',
    desc: 'WCAG contrast ratio for text and background',
    render(root) {
      const mk = (v) => ({ t: h('input', { type: 'text', value: v, class: 'mono' }), p: h('input', { type: 'color', value: v }) });
      const fg = mk('#1d1d1b'), bg = mk('#f6f4ef');
      const sample = h('div', { class: 'panel', style: 'font-size:1.15rem' }, h('p', { style: 'font-size:1.6rem;font-weight:700;margin:0' }, 'Large heading text'), h('p', {}, 'Normal body text. The quick brown fox jumps over the lazy dog.'));
      const res = h('div', { class: 'stack' });
      const run = () => {
        const a = parseColor(fg.t.value), b = parseColor(bg.t.value); if (!a || !b) return;
        fg.p.value = toHex(a); bg.p.value = toHex(b);
        sample.style.color = fg.t.value; sample.style.background = bg.t.value;
        const L1 = lum(a), L2 = lum(b), r = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
        const pass = (x) => r >= x ? h('b', { class: 'okc' }, 'Pass') : h('b', { class: 'err' }, 'Fail');
        res.innerHTML = '';
        res.append(h('div', { class: 'stats' }, ui.stat('Contrast ratio', r.toFixed(2) + ':1')),
          h('table', { class: 'kv' }, [['AA normal text (4.5)', 4.5], ['AA large text (3)', 3], ['AAA normal text (7)', 7], ['AAA large text (4.5)', 4.5], ['UI parts (3)', 3]]
            .map(([k, x]) => h('tr', {}, h('th', {}, k), h('td', {}, pass(x))))));
      };
      for (const c of [fg, bg]) { c.t.addEventListener('input', run); c.p.addEventListener('input', () => { c.t.value = c.p.value; run(); }); }
      root.append(h('div', { class: 'split' },
        h('div', { class: 'stack' }, ui.field('Text color', h('div', { class: 'row' }, fg.p, h('div', { class: 'grow' }, fg.t))),
          ui.field('Background', h('div', { class: 'row' }, bg.p, h('div', { class: 'grow' }, bg.t))),
          ui.btn('Swap', () => { [fg.t.value, bg.t.value] = [bg.t.value, fg.t.value]; run(); }), sample),
        h('div', { class: 'panel' }, res)));
      run();
    },
  });

  register({
    id: 'gradient', cat: 'design', name: 'Gradient Generator', abbr: '▤', keys: 'css gradient linear radial conic background',
    desc: 'Linear, radial and conic CSS gradients',
    render(root) {
      let type = 'linear';
      const angle = h('input', { type: 'range', min: 0, max: 360, value: 135 });
      const stops = [['#0ea5e9', 0], ['#a855f7', 50], ['#f97316', 100]].map(([c, p]) => ({ c: h('input', { type: 'color', value: c }), p: h('input', { type: 'range', min: 0, max: 100, value: p }) }));
      const prev = h('div', { class: 'swatch', style: 'height:260px' });
      const out = ui.output({ class: 'short', style: 'min-height:90px' });
      const run = () => {
        const s = stops.map((x) => `${x.c.value} ${x.p.value}%`).join(', ');
        const css = type === 'linear' ? `linear-gradient(${angle.value}deg, ${s})` : type === 'radial' ? `radial-gradient(circle, ${s})` : `conic-gradient(from ${angle.value}deg, ${s})`;
        prev.style.background = css; out.ta.value = `background: ${css};`;
      };
      [angle, ...stops.flatMap((x) => [x.c, x.p])].forEach((el) => el.addEventListener('input', run));
      root.append(h('div', { class: 'split' },
        h('div', { class: 'panel stack' }, ui.seg([['linear', 'Linear'], ['radial', 'Radial'], ['conic', 'Conic']], 'linear', (v) => { type = v; run(); }),
          ui.field('Angle', angle), stops.map((x, i) => ui.field(`Color ${i + 1}`, h('div', { class: 'row' }, x.c, h('div', { class: 'grow' }, x.p))))),
        h('div', { class: 'stack' }, prev, out)));
      run();
    },
  });

  // ======================= UTILITIES =======================
  const UNITS = {
    Length: { m: 1, km: 1000, cm: .01, mm: .001, mi: 1609.344, yd: .9144, ft: .3048, in: .0254, nmi: 1852 },
    Mass: { kg: 1, g: .001, mg: 1e-6, t: 1000, lb: .45359237, oz: .028349523125, st: 6.35029318 },
    Temperature: { '°C': 'c', '°F': 'f', K: 'k' },
    Data: { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 1024, MiB: 1048576, GiB: 1073741824, TiB: 1099511627776, bit: .125 },
    Speed: { 'km/h': 1 / 3.6, 'm/s': 1, mph: .44704, knot: .514444, 'ft/s': .3048 },
    Area: { 'm²': 1, 'km²': 1e6, 'cm²': 1e-4, ha: 1e4, acre: 4046.8564224, 'ft²': .09290304, 'mi²': 2589988.110336 },
    Volume: { L: 1, mL: .001, 'm³': 1000, 'gal (US)': 3.785411784, 'qt (US)': .946352946, 'cup (US)': .2365882365, 'fl oz (US)': .0295735295625, 'gal (UK)': 4.54609 },
    Time: { s: 1, ms: .001, min: 60, h: 3600, day: 86400, week: 604800, year: 31557600 },
  };
  const toK = (v, u) => u === '°C' ? v + 273.15 : u === '°F' ? (v - 32) * 5 / 9 + 273.15 : v;
  const fromK = (v, u) => u === '°C' ? v - 273.15 : u === '°F' ? (v - 273.15) * 9 / 5 + 32 : v;
  const nice = (x) => !isFinite(x) ? '—' : Math.abs(x) >= 1e15 || (x !== 0 && Math.abs(x) < 1e-6) ? x.toExponential(6) : (+x.toPrecision(12)).toLocaleString(undefined, { maximumFractionDigits: 10 });

  register({
    id: 'units', cat: 'utils', name: 'Unit Converter', abbr: 'u', keys: 'convert length weight temperature data speed area volume time',
    desc: 'Length, mass, temperature, data, speed and more',
    render(root) {
      let cat = 'Length';
      const val = h('input', { type: 'number', value: 1, step: 'any', inputmode: 'decimal' });
      let unit;
      const unitSel = h('div', { class: 'grow' });
      const table = h('div', { class: 'panel' });
      const run = () => {
        const u = unit.value, v = +val.value, units = UNITS[cat];
        const rows = Object.keys(units).filter((k) => k !== u).map((k) => {
          const r = cat === 'Temperature' ? fromK(toK(v, u), k) : v * units[u] / units[k];
          return [k, nice(r)];
        });
        table.innerHTML = ''; table.append(h('table', { class: 'kv' }, rows.map(([k, r]) => h('tr', {}, h('th', {}, k), h('td', { class: 'mono' }, r, ' ', ui.btn('Copy', () => copy(r.replace(/,/g, '')), 'sm'))))));
      };
      const setCat = (c) => { cat = c; unit = ui.select(Object.keys(UNITS[c]).map((k) => [k, k]), Object.keys(UNITS[c])[0], run); unitSel.innerHTML = ''; unitSel.append(unit); run(); };
      val.addEventListener('input', run);
      root.append(ui.seg(Object.keys(UNITS).map((k) => [k, k]), cat, setCat),
        h('div', { class: 'split' }, h('div', { class: 'panel row' }, h('div', { class: 'grow' }, ui.field('Value', val)), ui.field('From', unitSel)), table));
      setCat(cat);
    },
  });

  register({
    id: 'percent', cat: 'utils', name: 'Percentage Calculator', abbr: '%', keys: 'percent percentage change discount tip increase decrease',
    desc: 'Percent of, percent change and what percent',
    render(root) {
      const num = (v) => h('input', { type: 'number', step: 'any', value: v, inputmode: 'decimal', style: 'width:120px' });
      const card = (parts, calc) => {
        const out = h('b', { style: 'font-size:1.3rem' });
        const run = () => { out.textContent = calc(); };
        parts.filter((p) => p.tagName === 'INPUT').forEach((p) => p.addEventListener('input', run));
        run(); return h('div', { class: 'panel stack' }, h('div', { class: 'row' }, parts), out);
      };
      const a1 = num(15), b1 = num(80), a2 = num(30), b2 = num(120), a3 = num(50), b3 = num(65);
      root.append(h('div', { class: 'grid' },
        card(['What is', a1, '% of', b1, '?'], () => '= ' + nice(a1.value * b1.value / 100)),
        card([a2, 'is what % of', b2, '?'], () => '= ' + nice(a2.value / b2.value * 100) + '%'),
        card(['From', a3, 'to', b3], () => { const c = (b3.value - a3.value) / Math.abs(a3.value) * 100; return (c >= 0 ? '+' : '') + nice(c) + '% ' + (c >= 0 ? 'increase' : 'decrease'); })));
    },
  });

  // ---- QR code encoder (byte mode, versions 1-40, after the public ISO 18004 algorithm) ----
  const QR = (() => {
    const ECC_LEN = [
      [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
      [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
      [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
      [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    ];
    const BLOCKS = [
      [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
      [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
      [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
      [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
    ];
    const FORMAT_BITS = [1, 0, 3, 2]; // L M Q H
    const rawModules = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
    const dataCodewords = (v, e) => Math.floor(rawModules(v) / 8) - ECC_LEN[e][v] * BLOCKS[e][v];
    const gmul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; };
    const rsDivisor = (deg) => { const r = new Array(deg).fill(0); r[deg - 1] = 1; let root = 1;
      for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { r[j] = gmul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; } root = gmul(root, 2); } return r; };
    const rsRemainder = (data, div) => { const r = div.map(() => 0);
      for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= gmul(c, f); }); } return r; };
    const bit = (x, i) => ((x >>> i) & 1) !== 0;

    function encode(text, ecl) {
      const bytes = [...new TextEncoder().encode(text)];
      let ver = 1;
      for (; ver <= 40; ver++) { const cc = ver <= 9 ? 8 : 16; if (4 + cc + bytes.length * 8 <= dataCodewords(ver, ecl) * 8) break; }
      if (ver > 40) throw new Error('Text is too long for a QR code');
      // boost error correction if it still fits
      for (let e = 3; e > ecl; e--) { const cc = ver <= 9 ? 8 : 16; if (4 + cc + bytes.length * 8 <= dataCodewords(ver, e) * 8) { ecl = e; break; } }
      const bits = [];
      const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
      push(4, 4); push(bytes.length, ver <= 9 ? 8 : 16); bytes.forEach((b) => push(b, 8));
      const cap = dataCodewords(ver, ecl) * 8;
      push(0, Math.min(4, cap - bits.length)); push(0, (8 - bits.length % 8) % 8);
      for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) push(p, 8);
      const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
      // split into blocks, add ECC, interleave
      const nb = BLOCKS[ecl][ver], el = ECC_LEN[ecl][ver], raw = Math.floor(rawModules(ver) / 8);
      const nShort = nb - raw % nb, shortLen = Math.floor(raw / nb);
      const div = rsDivisor(el), blocks = [];
      for (let i = 0, k = 0; i < nb; i++) {
        const dat = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1)); k += dat.length;
        const ecc = rsRemainder(dat, div); if (i < nShort) dat.push(0); blocks.push(dat.concat(ecc));
      }
      const cw = [];
      for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - el || j >= nShort) cw.push(b[i]); });
      // matrix
      const size = ver * 4 + 17;
      const M = Array.from({ length: size }, () => new Array(size).fill(false));
      const F = Array.from({ length: size }, () => new Array(size).fill(false));
      const set = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
      for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
      const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4); } };
      finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
      if (ver > 1) {
        const n = Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
        const pos = [6]; for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
        pos.forEach((a, i) => pos.forEach((b, j) => {
          if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }));
      }
      const drawFormat = (mask) => {
        const d = FORMAT_BITS[ecl] << 3 | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
        const b = (d << 10 | r) ^ 0x5412;
        for (let i = 0; i <= 5; i++) set(8, i, bit(b, i));
        set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8));
        for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i));
        for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(b, i));
        for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(b, i));
        set(8, size - 8, true);
      };
      drawFormat(0);
      if (ver >= 7) {
        let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
        const b = ver << 12 | r;
        for (let i = 0; i < 18; i++) { const d = bit(b, i), a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, d); set(c, a, d); }
      }
      // place codewords in the zigzag
      let i = 0;
      for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
          const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - v : v;
          if (!F[y][x] && i < cw.length * 8) { M[y][x] = bit(cw[i >>> 3], 7 - (i & 7)); i++; }
        }
      }
      const maskFn = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
        (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
        (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
      const applyMask = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && maskFn[m](x, y)) M[y][x] = !M[y][x]; };
      const penalty = () => {
        let p = 0, dark = 0;
        const lineScore = (get) => {
          for (let a = 0; a < size; a++) {
            let run = 1, s = '';
            for (let b = 0; b < size; b++) {
              const c = get(a, b); s += c ? '1' : '0';
              if (b > 0) { if (c === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; }
            }
            const w = '0000' + s + '0000';
            for (let k = w.indexOf('1011101'); k >= 0; k = w.indexOf('1011101', k + 1))
              if (w.slice(k - 4, k) === '0000' || w.slice(k + 7, k + 11) === '0000') p += 40;
          }
        };
        lineScore((y, x) => M[y][x]); lineScore((x, y) => M[y][x]);
        for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
        M.forEach((r) => r.forEach((c) => { if (c) dark++; }));
        const total = size * size; p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
        return p;
      };
      let best = 0, bestP = Infinity;
      for (let m = 0; m < 8; m++) { applyMask(m); drawFormat(m); const p = penalty(); if (p < bestP) { bestP = p; best = m; } applyMask(m); }
      applyMask(best); drawFormat(best);
      return { size, modules: M, version: ver, ecl };
    }
    return { encode };
  })();
  window.__QR = QR; // exposed for the self-test
  Workbench.qr = QR;

  register({
    id: 'qr', cat: 'utils', name: 'QR Code Generator', abbr: 'QR', keys: 'qr code link wifi barcode generate',
    desc: 'Links, text or Wi-Fi as a QR code, PNG or SVG',
    render(root) {
      let kind = 'text';
      const txt = ui.textarea({ class: 'short', value: 'https://example.com', style: 'font-family:inherit' });
      const ssid = h('input', { type: 'text', placeholder: 'Network name' }), pass = h('input', { type: 'text', placeholder: 'Password' });
      const sec = ui.select([['WPA', 'WPA/WPA2/WPA3'], ['WEP', 'WEP'], ['nopass', 'Open']], 'WPA', () => run());
      const wifi = h('div', { class: 'stack', hidden: true }, ui.field('Network name (SSID)', ssid), ui.field('Password', pass), ui.field('Security', sec));
      const eclSel = ui.select([['0', 'Low (7%)'], ['1', 'Medium (15%)'], ['2', 'Quartile (25%)'], ['3', 'High (30%)']], '1', () => run());
      const fg = h('input', { type: 'color', value: '#000000' }), bg = h('input', { type: 'color', value: '#ffffff' });
      const canvas = h('canvas', { class: 'qr', width: 1, height: 1 }); const info = h('p', { class: 'muted' }); let last = null;
      const esc = (s) => s.replace(/([\\;,:"])/g, '\\$1');
      const content = () => kind === 'wifi' ? `WIFI:T:${sec.value};S:${esc(ssid.value)};${sec.value === 'nopass' ? '' : 'P:' + esc(pass.value) + ';'};` : txt.value;
      const run = debounce(() => {
        try {
          const q = QR.encode(content() || ' ', +eclSel.value); last = q;
          const border = 4, scale = Math.max(4, Math.floor(512 / (q.size + border * 2)));
          canvas.width = canvas.height = (q.size + border * 2) * scale;
          const g = canvas.getContext('2d'); g.fillStyle = bg.value; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = fg.value;
          q.modules.forEach((row, y) => row.forEach((d, x) => { if (d) g.fillRect((x + border) * scale, (y + border) * scale, scale, scale); }));
          info.className = 'muted'; info.textContent = `Version ${q.version}, ${q.size}×${q.size} modules`;
        } catch (e) { info.className = 'err'; info.textContent = e.message; }
      }, 120);
      [txt, ssid, pass, fg, bg].forEach((el) => el.addEventListener('input', run));
      const svg = () => {
        const q = last, b = 4, n = q.size + b * 2; let p = '';
        q.modules.forEach((row, y) => row.forEach((d, x) => { if (d) p += `M${x + b},${y + b}h1v1h-1z`; }));
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${bg.value}"/><path d="${p}" fill="${fg.value}"/></svg>`;
      };
      root.append(h('div', { class: 'split' },
        h('div', { class: 'panel stack' }, ui.seg([['text', 'Link or text'], ['wifi', 'Wi-Fi']], 'text', (v) => { kind = v; txt.hidden = v === 'wifi'; wifi.hidden = v !== 'wifi'; run(); }),
          txt, wifi, ui.field('Error correction', eclSel), h('div', { class: 'row' }, ui.field('Dots', fg), ui.field('Background', bg))),
        h('div', { class: 'panel stack' }, canvas, info,
          h('div', { class: 'row' }, ui.btn('Download PNG', () => canvas.toBlob((b) => download(b, 'qr-code.png')), 'primary'),
            ui.btn('Download SVG', () => last && download(new Blob([svg()], { type: 'image/svg+xml' }), 'qr-code.svg'))))));
      run();
    },
  });

  // ======================= SECURITY =======================
  function randInt(n) { // unbiased 0..n-1
    const lim = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1);
    do crypto.getRandomValues(a); while (a[0] >= lim);
    return a[0] % n;
  }
  register({
    id: 'password', cat: 'security', name: 'Password Generator', abbr: '***', keys: 'password random strong secure generate',
    desc: 'Strong random passwords with a strength estimate',
    render(root) {
      const len = h('input', { type: 'range', min: 6, max: 64, value: 20 }); const lenL = h('b', {}, '20');
      const sets = { upper: ui.check('A–Z', true, () => gen()), lower: ui.check('a–z', true, () => gen()), digits: ui.check('0–9', true, () => gen()), symbols: ui.check('!@#$', true, () => gen()), amb: ui.check('Avoid look-alikes (Il1O0)', false, () => gen()) };
      const list = h('div', { class: 'stack' }); const ent = h('p', { class: 'muted' });
      const gen = () => {
        const pools = [];
        if (sets.upper.input.checked) pools.push('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
        if (sets.lower.input.checked) pools.push('abcdefghijklmnopqrstuvwxyz');
        if (sets.digits.input.checked) pools.push('0123456789');
        if (sets.symbols.input.checked) pools.push('!@#$%^&*()-_=+[]{};:,.?/');
        let all = pools.join('');
        if (sets.amb.input.checked) { all = all.replace(/[Il1O0o]/g, ''); for (let i = 0; i < pools.length; i++) pools[i] = pools[i].replace(/[Il1O0o]/g, ''); }
        list.innerHTML = '';
        if (!all) { ent.textContent = 'Pick at least one character set.'; return; }
        const n = +len.value;
        for (let k = 0; k < 5; k++) {
          // one from each set, rest random, then shuffle
          const chars = pools.map((p) => p[randInt(p.length)]).slice(0, n);
          while (chars.length < n) chars.push(all[randInt(all.length)]);
          for (let i = chars.length - 1; i > 0; i--) { const j = randInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
          const pw = chars.join('');
          list.append(h('div', { class: 'pw' }, h('code', {}, pw), ui.btn('Copy', () => copy(pw), 'sm')));
        }
        const bits = Math.round(n * Math.log2(all.length));
        const label = bits < 40 ? 'weak' : bits < 64 ? 'fair' : bits < 90 ? 'strong' : 'very strong';
        ent.innerHTML = ''; ent.append(`About ${bits} bits of randomness: `, h('b', { class: bits < 64 ? 'err' : 'okc' }, label), '.');
      };
      len.addEventListener('input', () => { lenL.textContent = len.value; gen(); });
      root.append(h('div', { class: 'split' }, h('div', { class: 'panel stack' }, ui.field(h('span', {}, 'Length ', lenL), len), h('div', { class: 'row' }, Object.values(sets)), ui.btn('New passwords', () => gen(), 'primary')),
        h('div', { class: 'stack' }, list, ent)));
      gen();
    },
  });

  const MAGIC = [
    ['89504e47', 'PNG image'], ['ffd8ff', 'JPEG image'], ['47494638', 'GIF image'], ['25504446', 'PDF document'], ['504b0304', 'ZIP archive (also DOCX, XLSX, PPTX, APK, JAR)'],
    ['52617221', 'RAR archive'], ['377abcaf271c', '7-Zip archive'], ['1f8b', 'GZIP archive'], ['4d5a', 'Windows program (EXE/DLL)'], ['7f454c46', 'Linux program (ELF)'],
    ['494433', 'MP3 audio (ID3)'], ['fffb', 'MP3 audio'], ['4f676753', 'OGG media'], ['664c6143', 'FLAC audio'], ['1a45dfa3', 'Matroska/WebM video'],
    ['00000100', 'Icon (ICO)'], ['424d', 'Bitmap image (BMP)'], ['49492a00', 'TIFF image'], ['4d4d002a', 'TIFF image'], ['d0cf11e0a1b11ae1', 'Old Office document (DOC/XLS/PPT)'],
    ['53514c69746520666f726d6174', 'SQLite database'], ['7b', 'Probably JSON or text'], ['3c3f786d6c', 'XML document'], ['3c21444f4354595045', 'HTML document'], ['efbbbf', 'Text (UTF-8 with BOM)'],
  ];
  function detect(head) {
    const x = hex(head);
    if (x.slice(0, 8) === '52494646') { const sub = String.fromCharCode(...head.slice(8, 12)); return { WEBP: 'WebP image', WAVE: 'WAV audio', 'AVI ': 'AVI video' }[sub] || 'RIFF container'; }
    if (x.slice(8, 16) === '66747970') { const brand = String.fromCharCode(...head.slice(8, 12)); return /heic|heix|mif1/.test(brand) ? 'HEIC/HEIF image' : /avif/.test(brand) ? 'AVIF image' : 'MP4/MOV video (' + brand.trim() + ')'; }
    for (const [m, n] of MAGIC) if (x.startsWith(m)) return n;
    const printable = [...head.slice(0, 512)].every((b) => b === 9 || b === 10 || b === 13 || (b >= 32 && b < 127) || b >= 128);
    return printable ? 'Plain text' : 'Unknown binary';
  }
  register({
    id: 'file-info', cat: 'security', name: 'File Inspector', abbr: 'Fi', keys: 'file type detect magic bytes hex size what is this file extension',
    desc: 'What a file really is, its size, hash and first bytes',
    render(root, ctx) {
      const out = h('div', { class: 'stack' });
      const inspect = async (f) => {
        const buf = new Uint8Array(await f.arrayBuffer()), head = buf.slice(0, 64);
        const kind = detect(buf.slice(0, 600));
        const sha = hex(await crypto.subtle.digest('SHA-256', buf));
        const hexdump = [];
        for (let o = 0; o < Math.min(256, buf.length); o += 16) {
          const row = buf.slice(o, o + 16);
          hexdump.push(o.toString(16).padStart(6, '0') + '  ' + [...row].map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(48) + '  ' + [...row].map((b) => b >= 32 && b < 127 ? String.fromCharCode(b) : '.').join(''));
        }
        const ext = (f.name.match(/\.([^.]+)$/) || [])[1] || '(none)';
        out.innerHTML = '';
        const hd = ui.output({ style: 'min-height:200px' }); hd.ta.value = hexdump.join('\n');
        out.append(h('div', { class: 'panel' }, h('table', { class: 'kv' }, [['Name', f.name], ['Detected type', kind], ['Extension', ext], ['Browser says', f.type || '(unknown)'],
          ['Size', `${fmtBytes(f.size)} (${f.size.toLocaleString()} bytes)`], ['Last modified', new Date(f.lastModified).toLocaleString()], ['SHA-256', sha]]
          .map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', { class: k === 'SHA-256' ? 'mono' : '' }, v))))),
        h('b', {}, 'First 256 bytes'), hd);
        void head;
      };
      root.append(ui.drop({ label: 'Drop any file', hint: 'it is read here and never uploaded', onFiles: (fs) => inspect(fs[0]), compact: true }), out);
      if (ctx.files) inspect(ctx.files[0]);
    },
  });

  // shared with the other tool files
  Object.assign(Workbench, { IMG_ACCEPT, FORMATS, EXT, canEncode, loadBitmap, drawCanvas, toBlob, imgFromBlob, thumb, b64enc, b64dec, hex,
    parseColor, toHex, toHsl, lum, randInt, nice, imagesToPdf, preloadText, loadTextBtn, batchImages, detect });
})();
