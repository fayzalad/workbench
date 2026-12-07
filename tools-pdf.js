/* PDF tools. pdf-lib (vendor/pdf-lib.min.js, MIT) is loaded on first use. */
(function () {
  'use strict';
  const W = Workbench, { h, ui, fmtBytes, toast, download, baseName, register, lib } = W;
  const ACC = 'application/pdf,.pdf';

  async function openPdf(file) {
    const { PDFDocument } = await lib.pdf();
    const bytes = new Uint8Array(await file.arrayBuffer());
    try { return await PDFDocument.load(bytes, { updateMetadata: false }); }
    catch (e) {
      if (/encrypt/i.test(e.message)) {
        const d = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
        toast('This PDF is password-protected; the result may not open correctly'); return d;
      }
      throw new Error('Could not read this PDF: ' + e.message);
    }
  }
  const save = async (doc, name) => download(new Blob([await doc.save()], { type: 'application/pdf' }), name);
  const busy = async (btn, fn) => { const t = btn.textContent; btn.disabled = true; btn.textContent = 'Working…'; try { await fn(); } catch (e) { toast(e.message); console.error(e); } btn.disabled = false; btn.textContent = t; };

  // one-PDF tool shell: drop -> info line -> controls
  function single(root, ctx, build) {
    const info = h('p', { class: 'muted' }), body = h('div', { class: 'stack' });
    const panel = h('div', { class: 'panel stack', hidden: true }, info, body);
    const load = async (fs) => {
      info.textContent = 'Reading…'; panel.hidden = false; body.innerHTML = '';
      try {
        const doc = await openPdf(fs[0]);
        info.textContent = `${fs[0].name} · ${doc.getPageCount()} page${doc.getPageCount() > 1 ? 's' : ''} · ${fmtBytes(fs[0].size)}`;
        build(body, doc, fs[0]);
      } catch (e) { info.textContent = ''; body.append(h('p', { class: 'err' }, e.message)); }
    };
    root.append(ui.drop({ accept: ACC, label: 'Drop a PDF', hint: 'it is processed on this device', onFiles: load, compact: true }), panel);
    if (ctx.files) { const f = ctx.files.filter((x) => /pdf/.test(x.type) || /\.pdf$/i.test(x.name)); if (f.length) load(f); }
  }
  async function copyPages(src, idxs) {
    const { PDFDocument } = await lib.pdf();
    const out = await PDFDocument.create();
    (await out.copyPages(src, idxs)).forEach((p) => out.addPage(p));
    return out;
  }

  register({
    id: 'pdf-merge', cat: 'pdf', name: 'Merge PDF', abbr: '⊕', keys: 'combine join pdf files together',
    desc: 'Combine several PDFs into one, in any order',
    render(root, ctx) {
      const items = []; const list = h('div', { class: 'filelist' });
      const paint = () => {
        list.innerHTML = '';
        items.forEach((f, i) => list.append(h('div', { class: 'fileitem' }, h('span', { class: 'badge' }, i + 1),
          h('div', { class: 'meta' }, h('b', {}, f.name), h('span', { class: 'muted' }, fmtBytes(f.size))),
          ui.btn('↑', () => { if (i) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; paint(); } }, 'sm'),
          ui.btn('↓', () => { if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; paint(); } }, 'sm'),
          ui.btn('✕', () => { items.splice(i, 1); paint(); }, 'sm'))));
        panel.hidden = !items.length;
      };
      const go = ui.btn('Merge PDFs', () => busy(go, async () => {
        if (items.length < 2) throw new Error('Add at least two PDFs');
        const { PDFDocument } = await lib.pdf(); const out = await PDFDocument.create();
        for (const f of items) { const d = await openPdf(f); (await out.copyPages(d, d.getPageIndices())).forEach((p) => out.addPage(p)); }
        await save(out, 'merged.pdf'); toast(`Merged ${items.length} files, ${out.getPageCount()} pages`);
      }), 'primary');
      const panel = h('div', { class: 'panel stack', hidden: true }, list, h('div', { class: 'row' }, go));
      root.append(ui.drop({ accept: ACC, multiple: true, label: 'Drop PDFs', hint: 'add as many as you like', onFiles: (fs) => { items.push(...fs); paint(); }, compact: true }), panel);
      if (ctx.files) { items.push(...ctx.files.filter((x) => /\.pdf$/i.test(x.name))); paint(); }
    },
  });

  register({
    id: 'pdf-split', cat: 'pdf', name: 'Split PDF', abbr: '⫽', keys: 'separate divide pdf pages ranges burst',
    desc: 'Split by ranges, every page, or every N pages',
    render(root, ctx) {
      single(root, ctx, (body, doc, file) => {
        const n = doc.getPageCount();
        let mode = 'ranges';
        const ranges = h('input', { type: 'text', value: n > 1 ? `1-${Math.ceil(n / 2)}, ${Math.ceil(n / 2) + 1}-${n}` : '1', placeholder: 'e.g. 1-3, 4, 5-' });
        const every = h('input', { type: 'number', min: 1, max: n, value: 2 });
        const rWrap = ui.field('Ranges (each becomes its own file)', ranges), eWrap = h('div', { hidden: true }, ui.field('Pages per file', every));
        const go = ui.btn('Split', () => busy(go, async () => {
          let groups;
          if (mode === 'ranges') groups = lib.parseRanges(ranges.value, n);
          else { const k = mode === 'each' ? 1 : Math.max(1, +every.value); groups = []; for (let a = 1; a <= n; a += k) groups.push(Array.from({ length: Math.min(k, n - a + 1) }, (_, j) => a + j)); }
          const outs = [];
          for (const g of groups) { const d = await copyPages(doc, g.map((x) => x - 1)); outs.push({ name: `${baseName(file.name)}-p${g[0]}${g.length > 1 ? '-' + g[g.length - 1] : ''}.pdf`, data: await d.save() }); }
          if (outs.length === 1) download(new Blob([outs[0].data], { type: 'application/pdf' }), outs[0].name);
          else download(await lib.zip(outs), baseName(file.name) + '-split.zip');
          toast(`${outs.length} file${outs.length > 1 ? 's' : ''} made`);
        }), 'primary');
        body.append(ui.seg([['ranges', 'By ranges'], ['each', 'Every page'], ['n', 'Every N pages']], mode, (v) => { mode = v; rWrap.hidden = v !== 'ranges'; eWrap.hidden = v !== 'n'; }),
          rWrap, eWrap, h('p', { class: 'muted' }, 'Several files are saved together as one ZIP.'), go);
      });
    },
  });

  register({
    id: 'pdf-extract', cat: 'pdf', name: 'Extract Pages', abbr: '⇱', keys: 'pick select pages save new pdf',
    desc: 'Pick pages and save them as a new PDF',
    render(root, ctx) {
      single(root, ctx, (body, doc, file) => {
        const pages = h('input', { type: 'text', placeholder: 'e.g. 1, 3-5, 9' });
        const go = ui.btn('Extract', () => busy(go, async () => {
          const idx = lib.parseRanges(pages.value, doc.getPageCount()).flat().map((x) => x - 1);
          if (!idx.length) throw new Error('Type the pages you want');
          await save(await copyPages(doc, idx), baseName(file.name) + '-extract.pdf');
        }), 'primary');
        body.append(ui.field('Pages to keep, in this order', pages), go);
      });
    },
  });

  register({
    id: 'pdf-delete', cat: 'pdf', name: 'Delete Pages', abbr: '✕', keys: 'remove pages pdf',
    desc: 'Remove unwanted pages from a PDF',
    render(root, ctx) {
      single(root, ctx, (body, doc, file) => {
        const pages = h('input', { type: 'text', placeholder: 'e.g. 2, 7-8' });
        const go = ui.btn('Delete pages', () => busy(go, async () => {
          const n = doc.getPageCount(), del = new Set(lib.parseRanges(pages.value, n).flat());
          if (!del.size) throw new Error('Type the pages to delete'); if (del.size >= n) throw new Error('That would delete every page');
          await save(await copyPages(doc, doc.getPageIndices().filter((i) => !del.has(i + 1))), baseName(file.name) + '-edited.pdf');
        }), 'primary');
        body.append(ui.field('Pages to delete', pages), go);
      });
    },
  });

  register({
    id: 'pdf-rotate', cat: 'pdf', name: 'Rotate PDF', abbr: '⟳', keys: 'turn rotate pdf pages landscape',
    desc: 'Turn all pages or just some of them',
    render(root, ctx) {
      single(root, ctx, (body, doc, file) => {
        const pages = h('input', { type: 'text', placeholder: 'All pages' });
        const ang = ui.seg([['90', '90° right'], ['180', '180°'], ['270', '90° left']], '90');
        const go = ui.btn('Rotate', () => busy(go, async () => {
          const { degrees } = await lib.pdf(); const n = doc.getPageCount();
          const sel = pages.value.trim() ? new Set(lib.parseRanges(pages.value, n).flat()) : null;
          doc.getPages().forEach((p, i) => { if (!sel || sel.has(i + 1)) p.setRotation(degrees((p.getRotation().angle + +ang.value) % 360)); });
          await save(doc, baseName(file.name) + '-rotated.pdf');
        }), 'primary');
        body.append(ang, ui.field('Which pages (blank = all)', pages), go);
      });
    },
  });

  register({
    id: 'pdf-organize', cat: 'pdf', name: 'Organize PDF', abbr: '☰', keys: 'reorder rearrange duplicate blank page sort pdf',
    desc: 'Reorder, rotate, duplicate, delete and add blank pages',
    render(root, ctx) {
      single(root, ctx, (body, doc, file) => {
        let pages = doc.getPages().map((p, i) => ({ src: i, rot: 0, w: p.getWidth(), h: p.getHeight() }));
        const list = h('div', { class: 'filelist' });
        const paint = () => {
          list.innerHTML = '';
          pages.forEach((p, i) => list.append(h('div', { class: 'fileitem' },
            h('span', { class: 'badge' }, i + 1),
            h('div', { class: 'meta' }, h('b', {}, p.src < 0 ? 'Blank page' : `Original page ${p.src + 1}`), h('span', { class: 'muted' }, `${Math.round(p.w)}×${Math.round(p.h)} pt${p.rot ? ` · turned ${p.rot}°` : ''}`)),
            ui.btn('↑', () => { if (i) { [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]]; paint(); } }, 'sm'),
            ui.btn('↓', () => { if (i < pages.length - 1) { [pages[i + 1], pages[i]] = [pages[i], pages[i + 1]]; paint(); } }, 'sm'),
            ui.btn('⟳', () => { p.rot = (p.rot + 90) % 360; paint(); }, 'sm'),
            ui.btn('⧉', () => { pages.splice(i + 1, 0, { ...p }); paint(); }, 'sm'),
            ui.btn('＋', () => { pages.splice(i + 1, 0, { src: -1, rot: 0, w: p.w, h: p.h }); paint(); }, 'sm'),
            ui.btn('✕', () => { if (pages.length > 1) { pages.splice(i, 1); paint(); } }, 'sm'))));
        };
        const go = ui.btn('Save PDF', () => busy(go, async () => {
          const { PDFDocument, degrees } = await lib.pdf(); const out = await PDFDocument.create();
          const srcIdx = [...new Set(pages.filter((p) => p.src >= 0).map((p) => p.src))];
          const copied = {}; (await out.copyPages(doc, srcIdx)).forEach((pg, k) => { copied[srcIdx[k]] = pg; });
          const used = new Set();
          for (const p of pages) {
            let pg;
            if (p.src < 0) pg = out.addPage([p.w, p.h]);
            else { pg = used.has(p.src) ? (await out.copyPages(doc, [p.src]))[0] : copied[p.src]; used.add(p.src); out.addPage(pg); }
            if (p.rot) pg.setRotation(degrees((pg.getRotation().angle + p.rot) % 360));
          }
          await save(out, baseName(file.name) + '-organized.pdf');
        }), 'primary');
        body.append(h('p', { class: 'muted' }, '↑↓ move · ⟳ turn · ⧉ duplicate · ＋ blank page after · ✕ delete'), list,
          h('div', { class: 'row' }, go, ui.btn('Reverse order', () => { pages.reverse(); paint(); }), ui.btn('Reset', () => { pages = doc.getPages().map((p, i) => ({ src: i, rot: 0, w: p.getWidth(), h: p.getHeight() })); paint(); })));
        paint();
      });
    },
  });

  const POS = [['bc', 'Bottom centre'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['tl', 'Top left']];
  register({
    id: 'pdf-numbers', cat: 'pdf', name: 'Add Page Numbers', abbr: '#1', keys: 'page numbers number pages footer pdf',
    desc: 'Stamp page numbers in any corner',
    render(root, ctx) {
      single(root, ctx, (body, doc, file) => {
        const fmt = ui.select([['{n}', '1'], ['Page {n}', 'Page 1'], ['{n} / {total}', '1 / 10'], ['Page {n} of {total}', 'Page 1 of 10'], ['- {n} -', '- 1 -']], 'Page {n} of {total}');
        const pos = ui.select(POS, 'bc'), size = h('input', { type: 'number', value: 10, min: 6, max: 40 }), start = h('input', { type: 'number', value: 1 });
        const skip = ui.check('Skip the first page', false);
        const go = ui.btn('Add numbers', () => busy(go, async () => {
          const { StandardFonts, rgb } = await lib.pdf(); const font = await doc.embedFont(StandardFonts.Helvetica);
          const ps = doc.getPages(), s = +size.value || 10, first = skip.input.checked ? 1 : 0, total = ps.length - first;
          ps.forEach((p, i) => {
            if (i < first) return;
            const t = fmt.value.replace('{n}', String(+start.value + i - first)).replace('{total}', String(total + +start.value - 1));
            const tw = font.widthOfTextAtSize(t, s), { width, height } = p.getSize(), m = 28;
            const x = pos.value[1] === 'c' ? (width - tw) / 2 : pos.value[1] === 'r' ? width - m - tw : m;
            const y = pos.value[0] === 'b' ? m - s / 2 : height - m;
            p.drawText(t, { x, y, size: s, font, color: rgb(0.2, 0.2, 0.2) });
          });
          await save(doc, baseName(file.name) + '-numbered.pdf');
        }), 'primary');
        body.append(h('div', { class: 'grid' }, ui.field('Format', fmt), ui.field('Position', pos), ui.field('Text size', size), ui.field('Start at', start)), skip, go);
      });
    },
  });

  register({
    id: 'pdf-watermark', cat: 'pdf', name: 'Watermark PDF', abbr: 'Wm', keys: 'stamp confidential draft watermark text pdf',
    desc: 'Stamp text like DRAFT or CONFIDENTIAL on every page',
    render(root, ctx) {
      single(root, ctx, (body, doc, file) => {
        const text = h('input', { type: 'text', value: 'CONFIDENTIAL' }), color = h('input', { type: 'color', value: '#c0392b' });
        const op = h('input', { type: 'range', min: 5, max: 100, value: 20 }), size = h('input', { type: 'number', value: 60, min: 8, max: 200 });
        const diag = ui.check('Diagonal', true);
        const go = ui.btn('Add watermark', () => busy(go, async () => {
          const { StandardFonts, rgb, degrees } = await lib.pdf(); const font = await doc.embedFont(StandardFonts.HelveticaBold);
          const c = W.parseColor(color.value), t = text.value.replace(/[^\x20-\x7e -ÿ]/g, '?');
          for (const p of doc.getPages()) {
            const { width, height } = p.getSize(); const s = +size.value, tw = font.widthOfTextAtSize(t, s);
            const a = diag.input.checked ? Math.atan2(height, width) : 0;
            const x = width / 2 - (tw / 2) * Math.cos(a) + (s / 3) * Math.sin(a), y = height / 2 - (tw / 2) * Math.sin(a) - (s / 3) * Math.cos(a);
            p.drawText(t, { x, y, size: s, font, color: rgb(c.r / 255, c.g / 255, c.b / 255), opacity: op.value / 100, rotate: degrees(a * 180 / Math.PI) });
          }
          await save(doc, baseName(file.name) + '-watermarked.pdf');
        }), 'primary');
        body.append(ui.field('Text', text), h('div', { class: 'row' }, ui.field('Colour', color), h('div', { class: 'grow' }, ui.field('Opacity', op)), ui.field('Size', size)), diag, go);
      });
    },
  });

  register({
    id: 'pdf-sign', cat: 'pdf', name: 'Sign PDF', abbr: '✍', keys: 'signature sign pdf draw initials',
    desc: 'Draw or type a signature and place it on a page',
    render(root, ctx) {
      single(root, ctx, (body, doc, file) => {
        const pad = h('canvas', { width: 600, height: 200, style: 'width:100%;max-width:600px;height:auto;aspect-ratio:3/1;background:#fff;border:1px solid var(--line);border-radius:10px;touch-action:none;cursor:crosshair' });
        const g = pad.getContext('2d'); g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1a2b6d';
        let drawing = false, inked = false;
        const pt = (e) => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
        pad.addEventListener('pointerdown', (e) => { drawing = true; inked = true; pad.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...pt(e)); });
        pad.addEventListener('pointermove', (e) => { if (drawing) { g.lineTo(...pt(e)); g.stroke(); } });
        pad.addEventListener('pointerup', () => { drawing = false; });
        const typed = h('input', { type: 'text', placeholder: 'Or type your name' });
        typed.addEventListener('input', () => { g.clearRect(0, 0, 600, 200); g.fillStyle = '#1a2b6d'; g.font = 'italic 72px "Segoe Script","Brush Script MT","Snell Roundhand",cursive'; g.textBaseline = 'middle'; g.fillText(typed.value, 20, 100); inked = !!typed.value; });
        const n = doc.getPageCount();
        const page = h('input', { type: 'number', min: 1, max: n, value: n }), pos = ui.select(POS.filter(([k]) => k[0] === 'b').concat(POS.filter(([k]) => k[0] === 't')), 'br');
        const width = h('input', { type: 'range', min: 10, max: 60, value: 30 }), date = ui.check("Add today's date under it", false);
        const go = ui.btn('Sign and save', () => busy(go, async () => {
          if (!inked) throw new Error('Draw or type a signature first');
          // crop to the inked area
          const d = g.getImageData(0, 0, 600, 200).data; let x0 = 600, y0 = 200, x1 = 0, y1 = 0;
          for (let y = 0; y < 200; y++) for (let x = 0; x < 600; x++) if (d[(y * 600 + x) * 4 + 3] > 10) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
          const c = document.createElement('canvas'); c.width = x1 - x0 + 8; c.height = y1 - y0 + 8; c.getContext('2d').drawImage(pad, x0 - 4, y0 - 4, c.width, c.height, 0, 0, c.width, c.height);
          const png = await doc.embedPng(new Uint8Array(await (await W.toBlob(c, 'image/png')).arrayBuffer()));
          const p = doc.getPage(Math.min(n, Math.max(1, +page.value)) - 1), { width: pw, height: ph } = p.getSize();
          const w = pw * width.value / 100, hh = w * c.height / c.width, m = 36;
          const x = pos.value[1] === 'c' ? (pw - w) / 2 : pos.value[1] === 'r' ? pw - m - w : m;
          const y = pos.value[0] === 'b' ? m + (date.input.checked ? 14 : 0) : ph - m - hh;
          p.drawImage(png, { x, y, width: w, height: hh });
          if (date.input.checked) { const { StandardFonts } = await lib.pdf(); const f = await doc.embedFont(StandardFonts.Helvetica); p.drawText(new Date().toLocaleDateString(), { x, y: y - 14, size: 10, font: f }); }
          await save(doc, baseName(file.name) + '-signed.pdf');
        }), 'primary');
        body.append(h('p', { class: 'muted' }, 'Draw with mouse or finger:'), pad, h('div', { class: 'row' }, h('div', { class: 'grow' }, typed), ui.btn('Clear', () => { g.clearRect(0, 0, 600, 200); typed.value = ''; inked = false; }, 'sm')),
          h('div', { class: 'grid' }, ui.field(`Page (1-${n})`, page), ui.field('Position', pos), ui.field('Width on page', width)), date, go);
      });
    },
  });

  register({
    id: 'pdf-meta', cat: 'pdf', name: 'PDF Info & Metadata', abbr: 'i', keys: 'pdf properties title author metadata remove edit info',
    desc: 'See and edit title, author and other hidden details',
    render(root, ctx) {
      single(root, ctx, (body, doc, file) => {
        const f = (label, get) => { const i = h('input', { type: 'text', value: (() => { try { return get() || ''; } catch (e) { return ''; } })() }); return [label, i]; };
        const fields = [f('Title', () => doc.getTitle()), f('Author', () => doc.getAuthor()), f('Subject', () => doc.getSubject()), f('Keywords', () => doc.getKeywords()), f('Creator app', () => doc.getCreator()), f('Producer', () => doc.getProducer())];
        const dates = [['Created', () => doc.getCreationDate()], ['Modified', () => doc.getModificationDate()]].map(([k, g]) => { let d; try { d = g(); } catch (e) { /* none */ } return h('tr', {}, h('th', {}, k), h('td', {}, d ? d.toLocaleString() : '—')); });
        const sizes = {}; doc.getPages().forEach((p) => { const k = `${Math.round(p.getWidth())}×${Math.round(p.getHeight())} pt`; sizes[k] = (sizes[k] || 0) + 1; });
        const go = ui.btn('Save with these details', () => busy(go, async () => {
          const [t, a, s, k, c, pr] = fields.map((x) => x[1].value);
          doc.setTitle(t); doc.setAuthor(a); doc.setSubject(s); doc.setKeywords(k ? k.split(/\s*,\s*/) : []); doc.setCreator(c); doc.setProducer(pr); doc.setModificationDate(new Date());
          await save(doc, baseName(file.name) + '-edited.pdf');
        }), 'primary');
        const wipe = ui.btn('Remove all details', () => { fields.forEach((x) => { x[1].value = ''; }); toast('Cleared. Now press Save.'); });
        body.append(h('table', { class: 'kv' }, h('tr', {}, h('th', {}, 'Pages'), h('td', {}, doc.getPageCount())),
          h('tr', {}, h('th', {}, 'Page sizes'), h('td', {}, Object.entries(sizes).map(([k, v]) => `${k} ×${v}`).join(', '))), dates),
          h('div', { class: 'grid' }, fields.map(([l, i]) => ui.field(l, i))), h('div', { class: 'row' }, go, wipe));
      });
    },
  });
})();
