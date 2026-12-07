/* More Images, Text, Developer, Design and Security tools. */
(function () {
  'use strict';
  const W = Workbench, { h, ui, fmtBytes, toast, copy, download, debounce, baseName, register, lib, store } = W;

  // ======================= IMAGE HELPERS =======================
  function oneImage(root, ctx, build, { label = 'Drop an image' } = {}) {
    const panel = h('div', { class: 'stack', hidden: true });
    const load = async (fs) => { let bmp; try { bmp = await W.loadBitmap(fs[0]); } catch (e) { toast('Could not read that image'); return; } panel.hidden = false; panel.innerHTML = ''; build(panel, bmp, fs[0]); };
    root.append(ui.drop({ accept: 'image/*', label, onFiles: load, compact: true }), panel);
    if (ctx.files) { const f = ctx.files.filter((x) => x.type.startsWith('image/')); if (f.length) load(f); }
  }
  const outType = (file) => (W.EXT[file.type] && file.type !== 'image/jpeg' ? file.type : file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
  const saveCanvas = async (c, file, suffix, type = 'image/png') => download(await W.toBlob(c, type, 0.92), `${baseName(file.name)}-${suffix}.${W.EXT[type]}`);
  // preview canvas with a draggable rectangle in image pixels
  function rectPicker(bmp, { ratio = 0, onChange } = {}) {
    const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)), cv = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k), class: 'preview-img', style: 'touch-action:none;cursor:crosshair' });
    const g = cv.getContext('2d'); let r = null, drag = null; const st = { ratio, extra: [] };
    const draw = () => {
      g.clearRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
      st.extra.forEach((x) => { g.strokeStyle = '#f43f5e'; g.lineWidth = 2; g.strokeRect(x.x * k, x.y * k, x.w * k, x.h * k); });
      if (r && r.w && r.h) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, cv.width, r.y * k); g.fillRect(0, (r.y + r.h) * k, cv.width, cv.height); g.fillRect(0, r.y * k, r.x * k, r.h * k); g.fillRect((r.x + r.w) * k, r.y * k, cv.width, r.h * k); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(r.x * k, r.y * k, r.w * k, r.h * k); }
    };
    const pt = (e) => { const b = cv.getBoundingClientRect(); return [Math.min(bmp.width, Math.max(0, (e.clientX - b.left) / b.width * bmp.width)), Math.min(bmp.height, Math.max(0, (e.clientY - b.top) / b.height * bmp.height))]; };
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); const [x, y] = pt(e); drag = r && x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h ? { move: true, x, y, r: { ...r } } : { x, y }; });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return; const [x, y] = pt(e);
      if (drag.move) { r.x = Math.min(bmp.width - r.w, Math.max(0, drag.r.x + x - drag.x)); r.y = Math.min(bmp.height - r.h, Math.max(0, drag.r.y + y - drag.y)); }
      else { let w = Math.abs(x - drag.x), hh = Math.abs(y - drag.y); if (st.ratio) { if (w / hh > st.ratio) w = hh * st.ratio; else hh = w / st.ratio; } r = { x: x < drag.x ? drag.x - w : drag.x, y: y < drag.y ? drag.y - hh : drag.y, w, h: hh }; }
      r = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }; draw(); onChange && onChange(r);
    });
    cv.addEventListener('pointerup', () => { drag = null; });
    draw();
    return { el: cv, get rect() { return r; }, set rect(v) { r = v; draw(); }, st, draw };
  }

  // ======================= IMAGES =======================
  register({
    id: 'img-crop', cat: 'images', name: 'Image Cropper', abbr: '⛶', keys: 'crop cut trim image aspect ratio square',
    desc: 'Crop to any shape or a fixed ratio',
    render(root, ctx) {
      oneImage(root, ctx, (p, bmp, file) => {
        const nums = ['x', 'y', 'w', 'h'].map((k) => h('input', { type: 'number', min: 0, 'aria-label': k }));
        const sync = (r) => { if (r) [r.x, r.y, r.w, r.h].forEach((v, i) => { nums[i].value = v; }); };
        const rp = rectPicker(bmp, { onChange: sync });
        nums.forEach((n) => n.addEventListener('input', () => { const [x, y, w, hh] = nums.map((i) => +i.value || 0); rp.rect = { x, y, w, h: hh }; }));
        const ratios = [['0', 'Free'], ['1', '1:1'], ['1.3333', '4:3'], ['1.5', '3:2'], ['1.7778', '16:9'], ['0.5625', '9:16'], ['0.8', '4:5']];
        const seg = ui.seg(ratios, '0', (v) => { rp.st.ratio = +v; if (+v) { const w = Math.min(bmp.width, bmp.height * v), hh = w / v; rp.rect = { x: Math.round((bmp.width - w) / 2), y: Math.round((bmp.height - hh) / 2), w: Math.round(w), h: Math.round(hh) }; sync(rp.rect); } });
        rp.rect = { x: 0, y: 0, w: bmp.width, h: bmp.height }; sync(rp.rect);
        p.append(h('div', { class: 'panel stack' }, seg, h('p', { class: 'muted' }, 'Drag on the picture to draw the crop; drag inside it to move.'), rp.el,
          h('div', { class: 'row' }, ['Left', 'Top', 'Width', 'Height'].map((l, i) => h('div', { style: 'width:100px' }, ui.field(l, nums[i])))),
          ui.btn('Crop and download', async () => { const r = rp.rect; if (!r || r.w < 1 || r.h < 1) return toast('Draw a crop area first'); const c = h('canvas', { width: r.w, height: r.h }); c.getContext('2d').drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); await saveCanvas(c, file, 'cropped', outType(file)); }, 'primary')));
      });
    },
  });

  const PRESETS = { None: {}, Vivid: { s: 140, c: 115 }, Mono: { gray: 100, c: 110 }, Vintage: { sepia: 60, c: 90, b: 105 }, Warm: { warm: 30 }, Cool: { warm: -30 }, Fade: { c: 80, b: 110, s: 80 }, Noir: { gray: 100, c: 150, b: 90 } };
  register({
    id: 'img-adjust', cat: 'images', name: 'Photo Adjust & Filters', abbr: '☀', keys: 'brightness contrast saturation filter black and white sepia warm blur photo editor',
    desc: 'Brightness, contrast, saturation, warmth, blur and filters',
    render(root, ctx) {
      oneImage(root, ctx, (p, bmp, file) => {
        const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height)), cv = h('canvas', { class: 'preview-img' });
        const def = { b: 100, c: 100, s: 100, warm: 0, gray: 0, sepia: 0, invert: 0, blur: 0 }, v = { ...def }, ins = {};
        const sl = (key, label, min, max) => { ins[key] = h('input', { type: 'range', min, max, value: v[key] }); ins[key].addEventListener('input', () => { v[key] = +ins[key].value; paint(); }); return ui.field(label, ins[key]); };
        const apply = (src, w, hh) => {
          const c = h('canvas', { width: w, height: hh }), g = c.getContext('2d');
          if (v.blur && 'filter' in g) g.filter = `blur(${v.blur * w / 1000}px)`; g.drawImage(src, 0, 0, w, hh); g.filter = 'none';
          const im = g.getImageData(0, 0, w, hh), d = im.data, B = v.b / 100, C = v.c / 100, S = v.s / 100, gr = v.gray / 100, se = v.sepia / 100, inv = v.invert / 100, wm = v.warm;
          for (let i = 0; i < d.length; i += 4) {
            let r = d[i] * B, gg = d[i + 1] * B, b = d[i + 2] * B;
            r = (r - 128) * C + 128; gg = (gg - 128) * C + 128; b = (b - 128) * C + 128;
            const l = 0.299 * r + 0.587 * gg + 0.114 * b; r = l + (r - l) * S * (1 - gr); gg = l + (gg - l) * S * (1 - gr); b = l + (b - l) * S * (1 - gr);
            if (se) { const sr = r * .393 + gg * .769 + b * .189, sg = r * .349 + gg * .686 + b * .168, sb = r * .272 + gg * .534 + b * .131; r += (sr - r) * se; gg += (sg - gg) * se; b += (sb - b) * se; }
            r += wm; b -= wm;
            if (inv) { r += (255 - 2 * r) * inv; gg += (255 - 2 * gg) * inv; b += (255 - 2 * b) * inv; }
            d[i] = r; d[i + 1] = gg; d[i + 2] = b;
          }
          g.putImageData(im, 0, 0); return c;
        };
        const paint = debounce(() => { const c = apply(bmp, Math.round(bmp.width * k), Math.round(bmp.height * k)); cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); }, 30);
        const setAll = (o) => { Object.assign(v, def, o); for (const key in ins) ins[key].value = v[key]; paint(); };
        p.append(h('div', { class: 'split' }, h('div', { class: 'panel' }, cv), h('div', { class: 'panel stack' },
          h('div', { class: 'row' }, Object.entries(PRESETS).map(([n, o]) => ui.btn(n, () => setAll(o), 'sm'))),
          sl('b', 'Brightness', 30, 200), sl('c', 'Contrast', 30, 200), sl('s', 'Saturation', 0, 250), sl('warm', 'Warmth', -60, 60), sl('gray', 'Black & white', 0, 100), sl('sepia', 'Sepia', 0, 100), sl('blur', 'Blur', 0, 30), sl('invert', 'Invert', 0, 100),
          h('div', { class: 'row' }, ui.btn('Download full size', async () => saveCanvas(apply(bmp, bmp.width, bmp.height), file, 'edited', outType(file)), 'primary'), ui.btn('Reset', () => setAll({}))))));
        paint();
      });
    },
  });

  register({
    id: 'img-watermark', cat: 'images', name: 'Watermark Image', abbr: '©', keys: 'watermark copyright text logo stamp photo',
    desc: 'Add a text or logo watermark, once or tiled',
    render(root, ctx) {
      oneImage(root, ctx, (p, bmp, file) => {
        const txt = h('input', { type: 'text', value: '© ' + new Date().getFullYear() + ' Your Name' }), col = h('input', { type: 'color', value: '#ffffff' });
        const op = h('input', { type: 'range', min: 5, max: 100, value: 55 }), size = h('input', { type: 'range', min: 2, max: 20, value: 5 }), pos = ui.select([['br', 'Bottom right'], ['bl', 'Bottom left'], ['tr', 'Top right'], ['tl', 'Top left'], ['c', 'Centre'], ['tile', 'Tiled across']], 'br');
        let logo = null; const cv = h('canvas', { class: 'preview-img' });
        const render = (w, hh) => {
          const c = h('canvas', { width: w, height: hh }), g = c.getContext('2d'); g.drawImage(bmp, 0, 0, w, hh); g.globalAlpha = op.value / 100;
          const fs = Math.max(8, Math.round(Math.min(w, hh) * size.value / 100)), m = fs;
          g.font = `600 ${fs}px system-ui, sans-serif`; g.fillStyle = col.value; g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = fs / 6;
          const lw = logo ? fs * 3 * logo.width / logo.height : g.measureText(txt.value).width, lh = logo ? fs * 3 : fs;
          const stamp = (x, y) => logo ? g.drawImage(logo, x, y - lh, lw, lh) : g.fillText(txt.value, x, y);
          if (pos.value === 'tile') { g.save(); g.translate(w / 2, hh / 2); g.rotate(-Math.PI / 6); for (let y = -hh; y < hh; y += lh * 4) for (let x = -w; x < w; x += lw + fs * 3) stamp(x + (Math.abs(y / (lh * 4)) % 2) * lw / 2, y); g.restore(); }
          else { const x = pos.value === 'c' ? (w - lw) / 2 : pos.value[1] === 'r' ? w - lw - m : m, y = pos.value === 'c' ? (hh + lh) / 2 : pos.value[0] === 'b' ? hh - m : m + lh; stamp(x, y); }
          return c;
        };
        const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
        const paint = () => { const c = render(Math.round(bmp.width * k), Math.round(bmp.height * k)); cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); };
        [txt, col, op, size, pos].forEach((x) => x.addEventListener('input', paint)); pos.addEventListener('change', paint);
        const logoIn = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { if (logoIn.files[0]) { logo = await W.loadBitmap(logoIn.files[0]); paint(); } } });
        p.append(h('div', { class: 'split' }, h('div', { class: 'panel' }, cv), h('div', { class: 'panel stack' }, ui.field('Text', txt), h('div', { class: 'row' }, logoIn, ui.btn('Use a logo image instead', () => logoIn.click(), 'sm'), ui.btn('Back to text', () => { logo = null; paint(); }, 'sm')),
          h('div', { class: 'row' }, ui.field('Colour', col), h('div', { class: 'grow' }, ui.field('Position', pos))), ui.field('Size', size), ui.field('Opacity', op),
          ui.btn('Download', () => saveCanvas(render(bmp.width, bmp.height), file, 'watermarked', outType(file)), 'primary'))));
        paint();
      });
    },
  });

  register({
    id: 'img-frame', cat: 'images', name: 'Border, Corners & Circle', abbr: '▢', keys: 'border frame rounded corners circle crop round image padding',
    desc: 'Add a border, round the corners or cut a circle',
    render(root, ctx) {
      oneImage(root, ctx, (p, bmp, file) => {
        const bw = h('input', { type: 'range', min: 0, max: 15, value: 3 }), bc = h('input', { type: 'color', value: '#ffffff' }), rad = h('input', { type: 'range', min: 0, max: 50, value: 8 });
        let shape = 'rect'; const cv = h('canvas', { class: 'preview-img' });
        const render = (s) => {
          const w = bmp.width * s, hh = bmp.height * s, b = Math.round(Math.min(w, hh) * bw.value / 100), W2 = shape === 'circle' ? Math.min(w, hh) + 2 * b : w + 2 * b, H2 = shape === 'circle' ? W2 : hh + 2 * b;
          const c = h('canvas', { width: Math.round(W2), height: Math.round(H2) }), g = c.getContext('2d'), R = shape === 'circle' ? W2 / 2 : Math.min(W2, H2) * rad.value / 100;
          const path = (x, y, ww, hh2, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, ww, hh2, r) : g.rect(x, y, ww, hh2); };
          path(0, 0, W2, H2, R); g.fillStyle = bc.value; if (b) g.fill(); g.save(); path(b, b, W2 - 2 * b, H2 - 2 * b, Math.max(0, R - b)); g.clip();
          if (shape === 'circle') { const sz = Math.min(w, hh); g.drawImage(bmp, (bmp.width - sz / s) / 2, (bmp.height - sz / s) / 2, sz / s, sz / s, b, b, sz, sz); } else g.drawImage(bmp, b, b, w, hh);
          g.restore(); return c;
        };
        const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
        const paint = () => { const c = render(k); cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); };
        [bw, bc, rad].forEach((x) => x.addEventListener('input', paint));
        p.append(h('div', { class: 'split' }, h('div', { class: 'panel' }, cv), h('div', { class: 'panel stack' }, ui.seg([['rect', 'Rectangle'], ['circle', 'Circle']], 'rect', (v) => { shape = v; paint(); }),
          ui.field('Border', bw), ui.field('Border colour', bc), ui.field('Corner rounding', rad), h('p', { class: 'muted' }, 'Saved as PNG so the corners stay see-through.'),
          ui.btn('Download PNG', () => saveCanvas(render(1), file, 'framed'), 'primary'))));
        paint();
      });
    },
  });

  register({
    id: 'screenshot', cat: 'images', name: 'Screenshot Beautifier', abbr: '▭', keys: 'screenshot mockup background shadow frame window pretty share',
    desc: 'Put a screenshot on a background with padding and shadow',
    render(root, ctx) {
      oneImage(root, ctx, (p, bmp, file) => {
        const BGS = { Ocean: ['#0ea5e9', '#6366f1'], Sunset: ['#f97316', '#ec4899'], Mint: ['#34d399', '#0ea5e9'], Night: ['#0f172a', '#334155'], Paper: ['#f5f5f4', '#e7e5e4'], Grape: ['#a855f7', '#6366f1'] };
        let bg = 'Ocean'; const pad = h('input', { type: 'range', min: 0, max: 20, value: 8 }), rad = h('input', { type: 'range', min: 0, max: 40, value: 12 }), sh = h('input', { type: 'range', min: 0, max: 100, value: 50 }), bar = ui.check('Window bar', true, () => paint());
        const cv = h('canvas', { class: 'preview-img' });
        const render = (s) => {
          const w = bmp.width * s, hh = bmp.height * s, P = Math.round(Math.max(w, hh) * pad.value / 100), tb = bar.input.checked ? Math.max(16, Math.round(w * 0.035)) : 0, R = Math.round(Math.min(w, hh) * rad.value / 400);
          const c = h('canvas', { width: Math.round(w + 2 * P), height: Math.round(hh + tb + 2 * P) }), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, c.width, c.height);
          gr.addColorStop(0, BGS[bg][0]); gr.addColorStop(1, BGS[bg][1]); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
          const rr = (x, y, ww, hh2, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, ww, hh2, r) : g.rect(x, y, ww, hh2); };
          g.save(); g.shadowColor = `rgba(0,0,0,${sh.value / 200})`; g.shadowBlur = P * 0.6; g.shadowOffsetY = P * 0.15; rr(P, P, w, hh + tb, R); g.fillStyle = '#fff'; g.fill(); g.restore();
          g.save(); rr(P, P, w, hh + tb, R); g.clip();
          if (tb) { g.fillStyle = '#e5e7eb'; g.fillRect(P, P, w, tb); ['#ef4444', '#f59e0b', '#22c55e'].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(P + tb * (0.7 + i * 0.6), P + tb / 2, tb * 0.18, 0, Math.PI * 2); g.fill(); }); }
          g.drawImage(bmp, P, P + tb, w, hh); g.restore(); return c;
        };
        const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
        const paint = () => { const c = render(k); cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); };
        [pad, rad, sh].forEach((x) => x.addEventListener('input', paint));
        p.append(h('div', { class: 'split' }, h('div', { class: 'panel' }, cv), h('div', { class: 'panel stack' }, ui.seg(Object.keys(BGS).map((k2) => [k2, k2]), bg, (v) => { bg = v; paint(); }),
          ui.field('Padding', pad), ui.field('Corner rounding', rad), ui.field('Shadow', sh), bar, ui.btn('Download PNG', () => saveCanvas(render(1), file, 'pretty'), 'primary'))));
        paint();
      }, { label: 'Drop a screenshot' });
    },
  });

  register({
    id: 'img-merge', cat: 'images', name: 'Merge Images', abbr: '⊞', keys: 'combine join images side by side stack collage before after',
    desc: 'Put images side by side or stacked',
    render(root, ctx) {
      const files = [], list = h('div', { class: 'filelist' }), gap = h('input', { type: 'number', value: 10, min: 0 }), bg = h('input', { type: 'color', value: '#ffffff' }); let dir = 'h';
      const res = h('div', { class: 'stack' });
      const paint = () => { list.innerHTML = ''; files.forEach((f, i) => list.append(h('div', { class: 'fileitem' }, W.thumb(f), h('div', { class: 'meta' }, h('b', {}, f.name)), ui.btn('↑', () => { if (i) { [files[i - 1], files[i]] = [files[i], files[i - 1]]; paint(); } }, 'sm'), ui.btn('✕', () => { files.splice(i, 1); paint(); }, 'sm')))); panel.hidden = !files.length; };
      const panel = h('div', { class: 'panel stack', hidden: true }, list, h('div', { class: 'row' }, ui.seg([['h', 'Side by side'], ['v', 'Stacked'], ['g', 'Grid']], dir, (v) => { dir = v; }), ui.field('Gap (px)', gap), ui.field('Background', bg)),
        ui.btn('Merge', async () => {
          const bs = await Promise.all(files.map(W.loadBitmap)), G = +gap.value;
          let c;
          if (dir === 'g') { const cols = Math.ceil(Math.sqrt(bs.length)), cell = Math.min(...bs.map((b) => Math.min(b.width, b.height)), 1200), rows = Math.ceil(bs.length / cols);
            c = h('canvas', { width: cols * cell + (cols + 1) * G, height: rows * cell + (rows + 1) * G }); const g = c.getContext('2d'); g.fillStyle = bg.value; g.fillRect(0, 0, c.width, c.height);
            bs.forEach((b, i) => { const s = Math.max(cell / b.width, cell / b.height), sw = cell / s, sh = cell / s; g.drawImage(b, (b.width - sw) / 2, (b.height - sh) / 2, sw, sh, G + (i % cols) * (cell + G), G + Math.floor(i / cols) * (cell + G), cell, cell); }); }
          else { const side = dir === 'h' ? Math.min(...bs.map((b) => b.height)) : Math.min(...bs.map((b) => b.width)), sz = bs.map((b) => dir === 'h' ? [b.width * side / b.height, side] : [side, b.height * side / b.width]);
            const total = sz.reduce((s, [w, hh]) => s + (dir === 'h' ? w : hh), 0) + G * (bs.length + 1);
            c = h('canvas', { width: Math.round(dir === 'h' ? total : side + 2 * G), height: Math.round(dir === 'h' ? side + 2 * G : total) }); const g = c.getContext('2d'); g.fillStyle = bg.value; g.fillRect(0, 0, c.width, c.height);
            let o = G; bs.forEach((b, i) => { const [w, hh] = sz[i]; g.drawImage(b, dir === 'h' ? o : G, dir === 'h' ? G : o, w, hh); o += (dir === 'h' ? w : hh) + G; }); }
          const blob = await W.toBlob(c, 'image/jpeg', 0.92); res.innerHTML = ''; res.append(W.imgFromBlob(blob), h('p', { class: 'muted' }, `${c.width}×${c.height}`), ui.btn('Download', () => download(blob, 'merged.jpg'), 'primary'));
        }, 'primary'), res);
      root.append(ui.drop({ accept: 'image/*', multiple: true, label: 'Drop two or more images', onFiles: (fs) => { files.push(...fs); paint(); }, compact: true }), panel);
      if (ctx.files) { files.push(...ctx.files.filter((f) => f.type.startsWith('image/'))); paint(); }
    },
  });

  register({
    id: 'img-colors', cat: 'images', name: 'Image Colour Picker & Palette', abbr: '◕', keys: 'eyedropper pick color from image palette extract dominant colors',
    desc: 'Click to pick colours, and get the main palette',
    render(root, ctx) {
      oneImage(root, ctx, (p, bmp) => {
        const k = Math.min(1, 900 / Math.max(bmp.width, bmp.height)), cv = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k), class: 'preview-img', style: 'cursor:crosshair' });
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, cv.width, cv.height);
        const picked = h('div', { class: 'row' }), pal = h('div', { class: 'row' });
        const chip = (hex) => h('button', { type: 'button', class: 'btn sm', style: `background:${hex};color:${W.lum(W.parseColor(hex)) > .4 ? '#111' : '#fff'};border-color:transparent`, onclick: () => copy(hex), title: 'Copy' }, hex);
        cv.addEventListener('click', (e) => { const r = cv.getBoundingClientRect(); const [R, G, B] = g.getImageData(Math.floor((e.clientX - r.left) / r.width * cv.width), Math.floor((e.clientY - r.top) / r.height * cv.height), 1, 1).data; picked.prepend(chip(W.toHex({ r: R, g: G, b: B }))); });
        // k-means on a sample
        const d = g.getImageData(0, 0, cv.width, cv.height).data, px = []; const step = Math.max(1, Math.floor(d.length / 4 / 6000));
        for (let i = 0; i < d.length; i += 4 * step) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]);
        let cents = Array.from({ length: 6 }, (_, i) => px[Math.floor(i * px.length / 6)] || [0, 0, 0]), groups;
        for (let it = 0; it < 10; it++) { groups = cents.map(() => []); for (const q of px) { let bi = 0, bd = 1e9; cents.forEach((c, j) => { const dd = (c[0] - q[0]) ** 2 + (c[1] - q[1]) ** 2 + (c[2] - q[2]) ** 2; if (dd < bd) { bd = dd; bi = j; } }); groups[bi].push(q); } cents = groups.map((gp, j) => gp.length ? [0, 1, 2].map((ch) => Math.round(gp.reduce((s, q) => s + q[ch], 0) / gp.length)) : cents[j]); }
        cents.map((c, i) => [c, groups[i].length]).sort((a, b) => b[1] - a[1]).forEach(([c, n]) => { if (n) pal.append(chip(W.toHex({ r: c[0], g: c[1], b: c[2] }))); });
        p.append(h('div', { class: 'split' }, h('div', { class: 'panel' }, cv), h('div', { class: 'panel stack' }, h('b', {}, 'Main colours (click to copy)'), pal, h('b', {}, 'Picked (click the picture)'), picked)));
      });
    },
  });

  register({
    id: 'favicon', cat: 'images', name: 'Favicon Generator', abbr: 'ICO', keys: 'favicon ico icon website apple touch icon app icon',
    desc: 'favicon.ico and app icons from one image, as a ZIP',
    render(root, ctx) {
      oneImage(root, ctx, (p, bmp) => {
        const bg = h('input', { type: 'color', value: '#ffffff' }), useBg = ui.check('Fill transparent areas', false), rad = h('input', { type: 'range', min: 0, max: 50, value: 0 });
        const make = (s) => { const c = h('canvas', { width: s, height: s }), g = c.getContext('2d'); if (+rad.value) { g.beginPath(); g.roundRect ? g.roundRect(0, 0, s, s, s * rad.value / 100) : g.rect(0, 0, s, s); g.clip(); } if (useBg.input.checked) { g.fillStyle = bg.value; g.fillRect(0, 0, s, s); } const m = Math.min(bmp.width, bmp.height); g.drawImage(bmp, (bmp.width - m) / 2, (bmp.height - m) / 2, m, m, 0, 0, s, s); return c; };
        const prev = h('div', { class: 'row' });
        const paint = () => { prev.innerHTML = ''; [16, 32, 48, 180].forEach((s) => { const c = make(s); c.style.width = c.style.height = Math.max(32, s / 2) + 'px'; c.style.imageRendering = s < 48 ? 'pixelated' : ''; prev.append(c); }); };
        [bg, rad].forEach((x) => x.addEventListener('input', paint)); useBg.input.addEventListener('change', paint);
        p.append(h('div', { class: 'panel stack' }, prev, h('div', { class: 'row' }, useBg, ui.field('Colour', bg), h('div', { class: 'grow' }, ui.field('Round corners', rad))),
          ui.btn('Download icon pack (ZIP)', async () => {
            const pngs = {}; for (const s of [16, 32, 48, 180, 192, 512]) pngs[s] = new Uint8Array(await (await W.toBlob(make(s), 'image/png')).arrayBuffer());
            const sizes = [16, 32, 48], head = new DataView(new ArrayBuffer(6 + 16 * sizes.length)); head.setUint16(2, 1, true); head.setUint16(4, sizes.length, true); let off = 6 + 16 * sizes.length;
            sizes.forEach((s, i) => { const o = 6 + 16 * i; head.setUint8(o, s); head.setUint8(o + 1, s); head.setUint16(o + 4, 1, true); head.setUint16(o + 6, 32, true); head.setUint32(o + 8, pngs[s].length, true); head.setUint32(o + 12, off, true); off += pngs[s].length; });
            const ico = new Blob([head.buffer, ...sizes.map((s) => pngs[s])]);
            const html = '<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n<link rel="manifest" href="/site.webmanifest">\n';
            const man = JSON.stringify({ name: '', short_name: '', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }], display: 'standalone' }, null, 2);
            download(await lib.zip([{ name: 'favicon.ico', data: ico }, { name: 'favicon-16x16.png', data: pngs[16] }, { name: 'favicon-32x32.png', data: pngs[32] }, { name: 'apple-touch-icon.png', data: pngs[180] }, { name: 'icon-192.png', data: pngs[192] }, { name: 'icon-512.png', data: pngs[512] }, { name: 'site.webmanifest', data: man }, { name: 'add-to-head.html', data: html }]), 'favicons.zip');
          }, 'primary'), h('p', { class: 'muted' }, 'Includes favicon.ico (16, 32, 48), PNGs, apple-touch-icon, a web manifest and the HTML to paste.')));
        paint();
      });
    },
  });

  // EXIF parser (JPEG/TIFF)
  function readExif(buf) {
    const dv = new DataView(buf); let tiff = -1;
    if (dv.getUint16(0) === 0xffd8) { let o = 2; while (o < dv.byteLength - 4) { const m = dv.getUint16(o), len = dv.getUint16(o + 2); if (m === 0xffe1 && dv.getUint32(o + 4) === 0x45786966) { tiff = o + 10; break; } if ((m & 0xff00) !== 0xff00 || m === 0xffda) break; o += 2 + len; } }
    else if (dv.getUint16(0) === 0x4949 || dv.getUint16(0) === 0x4d4d) tiff = 0;
    if (tiff < 0) return null;
    const le = dv.getUint16(tiff) === 0x4949, u16 = (o) => dv.getUint16(tiff + o, le), u32 = (o) => dv.getUint32(tiff + o, le), s32 = (o) => dv.getInt32(tiff + o, le);
    const SZ = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }, out = {};
    const ifd = (off, names) => {
      const n = u16(off);
      for (let i = 0; i < n; i++) {
        const e = off + 2 + i * 12, tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), size = (SZ[type] || 1) * cnt, vo = size > 4 ? u32(e + 8) : e + 8;
        let v;
        if (type === 2) { v = ''; for (let k = 0; k < cnt - 1; k++) v += String.fromCharCode(dv.getUint8(tiff + vo + k)); v = v.trim(); }
        else if (type === 3) v = cnt === 1 ? u16(vo) : Array.from({ length: cnt }, (_, k) => u16(vo + 2 * k));
        else if (type === 4 || type === 9) v = type === 4 ? u32(vo) : s32(vo);
        else if (type === 5 || type === 10) { const r = (k) => (type === 5 ? u32(vo + 8 * k) : s32(vo + 8 * k)) / ((type === 5 ? u32(vo + 8 * k + 4) : s32(vo + 8 * k + 4)) || 1); v = cnt === 1 ? r(0) : Array.from({ length: cnt }, (_, k) => r(k)); }
        else if (type === 1 || type === 7) v = cnt <= 4 ? Array.from({ length: cnt }, (_, k) => dv.getUint8(tiff + vo + k)) : `(${cnt} bytes)`;
        if (tag === 0x8769 || tag === 0x8825) ifd(v, tag === 0x8825 ? 'gps' : names); else out[(names === 'gps' ? 'g' : '') + tag] = v;
      }
    };
    ifd(u32(4), 'main'); return out;
  }
  register({
    id: 'exif', cat: 'images', name: 'Photo Metadata (EXIF) Viewer', abbr: 'EXIF', keys: 'exif metadata camera gps location date photo info',
    desc: 'See camera, date and GPS location hidden in a photo',
    render(root, ctx) {
      const out = h('div', { class: 'stack' });
      const load = async (fs) => {
        out.innerHTML = ''; const f = fs[0]; let e; try { e = readExif(await f.arrayBuffer()); } catch (er) { e = null; }
        if (!e) { out.append(h('p', { class: 'panel' }, 'No EXIF data found. (This viewer reads JPEG and TIFF; PNG and screenshots usually have none.)')); return; }
        const dms = (a, ref) => a && Array.isArray(a) ? (a[0] + a[1] / 60 + a[2] / 3600) * (/[SW]/.test(ref) ? -1 : 1) : null;
        const lat = dms(e.g2, e.g1), lon = dms(e.g4, e.g3);
        const rows = [['Camera', [e[271], e[272]].filter(Boolean).join(' ')], ['Lens', e[42036]], ['Taken', e[36867] || e[306]], ['Exposure', e[33434] ? (e[33434] < 1 ? '1/' + Math.round(1 / e[33434]) : e[33434]) + ' s' : ''],
          ['Aperture', e[33437] ? 'f/' + (+e[33437]).toFixed(1) : ''], ['ISO', e[34855]], ['Focal length', e[37386] ? (+e[37386]).toFixed(1) + ' mm' + (e[41989] ? ` (${e[41989]} mm full-frame)` : '') : ''],
          ['Flash', e[37385] != null ? (e[37385] & 1 ? 'Fired' : 'Did not fire') : ''], ['Size', e[40962] ? `${e[40962]}×${e[40963]}` : ''], ['Orientation', e[274]], ['Software', e[305]], ['Artist / Copyright', [e[315], e[33432]].filter(Boolean).join(' · ')],
          ['Altitude', e.g6 != null ? (+e.g6).toFixed(0) + ' m' : '']].filter(([, v]) => v !== undefined && v !== '' && v !== null);
        out.append(lat != null ? h('div', { class: 'panel stack' }, h('p', { class: 'err', style: 'margin:0;font-weight:600' }, '⚠ This photo contains its GPS location.'),
          h('p', { class: 'mono', style: 'margin:0' }, `${lat.toFixed(6)}, ${lon.toFixed(6)}`), h('a', { href: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`, target: '_blank', rel: 'noopener' }, 'Open in OpenStreetMap'),
          h('a', { href: '#img-strip' }, 'Remove it with Remove Photo Metadata')) : h('p', { class: 'okc' }, 'No GPS location in this photo.'),
        h('div', { class: 'panel' }, h('table', { class: 'kv' }, rows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, String(v)))))));
      };
      root.append(ui.drop({ accept: 'image/jpeg,image/tiff,.jpg,.jpeg,.tif,.tiff', label: 'Drop a photo (JPEG)', onFiles: load, compact: true }), out);
      if (ctx.files) load(ctx.files);
    },
  });

  register({
    id: 'svg-png', cat: 'images', name: 'SVG to PNG', abbr: 'SVG', keys: 'svg to png convert vector rasterize export',
    desc: 'Turn an SVG into a PNG at any size',
    render(root, ctx) {
      const ta = ui.textarea({ class: 'short', placeholder: '<svg …>…</svg>, or drop a .svg file' }), w = h('input', { type: 'number', value: 1024, min: 8, max: 8000 }), bgOn = ui.check('White background', false), res = h('div', { class: 'stack' });
      const go = ui.btn('Convert', async () => {
        try {
          let svg = ta.value.trim(); if (!/<svg[\s>]/i.test(svg)) throw new Error('That is not SVG code');
          if (!/xmlns=/.test(svg)) svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
          const img = new Image(); await new Promise((r, j) => { img.onload = r; img.onerror = () => j(new Error('This SVG could not be drawn')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
          const W2 = +w.value, ratio = (img.naturalHeight || 1) / (img.naturalWidth || 1), c = h('canvas', { width: W2, height: Math.round(W2 * ratio) }), g = c.getContext('2d');
          if (bgOn.input.checked) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(img, 0, 0, c.width, c.height);
          const b = await W.toBlob(c, 'image/png'); res.innerHTML = ''; res.append(W.imgFromBlob(b), h('p', { class: 'muted' }, `${c.width}×${c.height} · ${fmtBytes(b.size)}`), ui.btn('Download PNG', () => download(b, 'image.png'), 'primary'));
        } catch (e) { toast(e.message); }
      }, 'primary');
      root.append(h('div', { class: 'split' }, h('div', { class: 'stack' }, ta, ui.drop({ accept: '.svg,image/svg+xml', label: 'Drop an SVG', onFiles: async (fs) => { ta.value = await fs[0].text(); }, compact: true })),
        h('div', { class: 'panel stack' }, ui.field('Width (px)', w), bgOn, go, res)));
      if (ctx.files) W.preloadText(ta, ctx);
    },
  });

  register({
    id: 'img-redact', cat: 'images', name: 'Blur or Pixelate Areas', abbr: '▒', keys: 'blur pixelate censor hide face license plate redact screenshot privacy',
    desc: 'Hide faces, names or numbers in a picture',
    render(root, ctx) {
      oneImage(root, ctx, (p, bmp, file) => {
        const rp = rectPicker(bmp); let mode = 'pixel';
        const work = h('canvas', { width: bmp.width, height: bmp.height }); work.getContext('2d').drawImage(bmp, 0, 0);
        const apply = () => {
          const r = rp.rect; if (!r || r.w < 2 || r.h < 2) return toast('Drag over the area to hide first');
          const g = work.getContext('2d');
          if (mode === 'black') { g.fillStyle = '#000'; g.fillRect(r.x, r.y, r.w, r.h); }
          else { const bs = Math.max(6, Math.round(Math.max(r.w, r.h) / 12)), tmp = h('canvas', { width: Math.max(1, Math.round(r.w / bs)), height: Math.max(1, Math.round(r.h / bs)) });
            const tg = tmp.getContext('2d'); if (mode === 'blur' && 'filter' in tg) { const t2 = h('canvas', { width: r.w, height: r.h }), t2g = t2.getContext('2d'); t2g.filter = `blur(${bs}px)`; t2g.drawImage(work, r.x - bs * 2, r.y - bs * 2, r.w + bs * 4, r.h + bs * 4, -bs * 2, -bs * 2, r.w + bs * 4, r.h + bs * 4); g.drawImage(t2, r.x, r.y); }
            else { tg.drawImage(work, r.x, r.y, r.w, r.h, 0, 0, tmp.width, tmp.height); g.imageSmoothingEnabled = false; g.drawImage(tmp, 0, 0, tmp.width, tmp.height, r.x, r.y, r.w, r.h); g.imageSmoothingEnabled = true; } }
          // show the result in the picker
          const k = rp.el.width / bmp.width; rp.el.getContext('2d').drawImage(work, 0, 0, rp.el.width, rp.el.height); rp.rect = null; rp.el.getContext('2d').drawImage(work, 0, 0, bmp.width * k, bmp.height * k);
          bmpSwap();
        };
        // redraw the picker from the edited canvas from now on
        const bmpSwap = () => { const g = rp.el.getContext('2d'); g.drawImage(work, 0, 0, rp.el.width, rp.el.height); };
        const origDraw = rp.draw; rp.el.addEventListener('pointermove', () => { if (rp.rect) { const g = rp.el.getContext('2d'); g.drawImage(work, 0, 0, rp.el.width, rp.el.height); const k = rp.el.width / bmp.width, r = rp.rect; g.strokeStyle = '#f43f5e'; g.lineWidth = 3; g.strokeRect(r.x * k, r.y * k, r.w * k, r.h * k); } });
        void origDraw;
        p.append(h('div', { class: 'panel stack' }, h('div', { class: 'row' }, ui.seg([['pixel', 'Pixelate'], ['blur', 'Blur'], ['black', 'Black box']], mode, (v) => { mode = v; })), h('p', { class: 'muted' }, 'Drag over an area, press Hide it, repeat as needed.'), rp.el,
          h('div', { class: 'row' }, ui.btn('Hide it', apply, 'primary'), ui.btn('Download', () => saveCanvas(work, file, 'redacted', outType(file))), ui.btn('Start over', () => { work.getContext('2d').drawImage(bmp, 0, 0); rp.rect = null; bmpSwap(); }))));
        bmpSwap();
      });
    },
  });

  register({
    id: 'batch-resize', cat: 'images', name: 'Batch Resize', abbr: '⇲⇲', keys: 'resize many images bulk batch shrink zip',
    desc: 'Resize dozens of images at once, saved as a ZIP',
    render(root, ctx) {
      const files = [], max = h('input', { type: 'number', value: 1600, min: 16 }), fmt = ui.seg([['same', 'Same format']].concat(W.FORMATS.filter(([t]) => t !== 'image/avif')), 'image/jpeg'), q = h('input', { type: 'range', min: 40, max: 100, value: 85 }), info = h('p', { class: 'muted' });
      const panel = h('div', { class: 'panel stack', hidden: true }, info, h('div', { class: 'row' }, h('div', { style: 'width:170px' }, ui.field('Longest side (px)', max)), fmt), ui.field('Quality', q),
        ui.btn('Resize all and download ZIP', async (e) => {
          const btn = e.currentTarget; btn.disabled = true; const out = [];
          for (const [i, f] of files.entries()) {
            info.textContent = `Working ${i + 1} of ${files.length}…`;
            try { const b = await W.loadBitmap(f), s = Math.min(1, +max.value / Math.max(b.width, b.height)), type = fmt.value === 'same' ? (W.EXT[f.type] ? f.type : 'image/png') : fmt.value;
              out.push({ name: `${baseName(f.name)}.${W.EXT[type]}`, data: await W.toBlob(W.drawCanvas(b, Math.round(b.width * s), Math.round(b.height * s), { opaque: type === 'image/jpeg' }), type, q.value / 100) }); } catch (er) { /* skip */ }
          }
          const z = await lib.zip(out); download(z, 'resized.zip'); info.textContent = `${out.length} images, ${fmtBytes(files.reduce((s, f) => s + f.size, 0))} → ${fmtBytes(z.size)}`; btn.disabled = false;
        }, 'primary'));
      const add = (fs) => { files.push(...fs); info.textContent = `${files.length} images ready`; panel.hidden = false; };
      root.append(ui.drop({ accept: 'image/*', multiple: true, label: 'Drop many images', onFiles: add, compact: true }), panel);
      if (ctx.files) add(ctx.files.filter((f) => f.type.startsWith('image/')));
    },
  });

  // ======================= TEXT =======================
  register({
    id: 'markdown', cat: 'text', name: 'Markdown Editor', abbr: 'MD', keys: 'markdown editor preview md readme html notes',
    desc: 'Write Markdown with a live, safe preview; export HTML',
    render(root, ctx) {
      const ta = ui.textarea({ style: 'min-height:460px', value: store.get('md_draft', '# Hello\n\nWrite **Markdown** here. It is saved in this browser.\n\n- Lists\n- [x] Tasks\n- `code`\n\n> Quotes\n\n| Table | Works |\n|---|---|\n| yes | ✓ |\n') });
      const prev = h('div', { class: 'panel md', style: 'min-height:460px;overflow:auto' });
      const run = () => { prev.innerHTML = lib.markdown(ta.value); store.set('md_draft', ta.value); };
      ta.addEventListener('input', debounce(run, 100));
      const html = () => `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Document</title><style>body{font:17px/1.6 system-ui;max-width:760px;margin:2rem auto;padding:0 1rem}pre{background:#f4f4f4;padding:1rem;overflow:auto}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:.4rem .6rem}blockquote{border-left:4px solid #ddd;margin:0;padding-left:1rem;color:#555}</style></head><body>\n${lib.markdown(ta.value)}\n</body></html>`;
      root.append(h('div', { class: 'row' }, W.loadTextBtn(ta, run), ui.btn('Copy HTML', () => copy(lib.markdown(ta.value)), 'sm'), ui.btn('Download .md', () => download(new Blob([ta.value]), 'document.md'), 'sm'), ui.btn('Download .html', () => download(new Blob([html()]), 'document.html'), 'sm')),
        h('div', { class: 'split' }, ta, prev));
      if (ctx.files) W.preloadText(ta, ctx, run); else run();
    },
  });

  register({
    id: 'find-replace', cat: 'text', name: 'Find & Replace', abbr: 'F/R', keys: 'find replace search substitute bulk text regex',
    desc: 'Replace words or patterns everywhere at once',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: 'Paste text…' }), out = ui.output(), f = h('input', { type: 'text', placeholder: 'Find' }), r = h('input', { type: 'text', placeholder: 'Replace with' }), msg = h('p', { class: 'muted' });
      const o = { re: ui.check('Regex', false, () => run()), cs: ui.check('Match case', false, () => run()), ww: ui.check('Whole words', false, () => run()) };
      const run = () => {
        if (!f.value) { out.ta.value = ta.value; msg.textContent = ''; return; }
        try { let src = o.re.input.checked ? f.value : f.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (o.ww.input.checked) src = `\\b${src}\\b`;
          const re = new RegExp(src, 'g' + (o.cs.input.checked ? '' : 'i') + 'u'); const n = (ta.value.match(re) || []).length; out.ta.value = ta.value.replace(re, o.re.input.checked ? r.value : r.value.replace(/\$/g, '$$$$')); msg.className = 'muted'; msg.textContent = `${n} replacement${n === 1 ? '' : 's'}`; }
        catch (e) { msg.className = 'err'; msg.textContent = e.message; }
      };
      [ta, f, r].forEach((x) => x.addEventListener('input', debounce(run, 100)));
      root.append(h('div', { class: 'panel stack' }, h('div', { class: 'grid' }, f, r), h('div', { class: 'row' }, Object.values(o))), msg, h('div', { class: 'split' }, ta, out));
      W.preloadText(ta, ctx, run);
    },
  });

  const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ');
  register({
    id: 'lorem', cat: 'text', name: 'Lorem Ipsum Generator', abbr: 'Lo', keys: 'lorem ipsum placeholder dummy filler text',
    desc: 'Placeholder paragraphs, sentences or words',
    render(root) {
      const n = h('input', { type: 'number', value: 3, min: 1, max: 200 }), out = ui.output({ style: 'min-height:300px;font-family:inherit' }); let unit = 'p'; const start = ui.check('Start with “Lorem ipsum dolor sit amet”', true, () => gen()), html = ui.check('Wrap in <p> tags', false, () => gen());
      const R = W.randInt, sent = () => { const w = Array.from({ length: 6 + R(10) }, () => LOREM[R(LOREM.length)]); if (R(3) === 0) w[2 + R(w.length - 3)] += ','; const s = w.join(' '); return s[0].toUpperCase() + s.slice(1) + '.'; };
      const para = () => Array.from({ length: 4 + R(4) }, sent).join(' ');
      const gen = () => {
        const k = Math.max(1, Math.min(200, +n.value || 1)); let t;
        if (unit === 'w') t = Array.from({ length: k }, () => LOREM[R(LOREM.length)]).join(' '); else if (unit === 's') t = Array.from({ length: k }, sent).join(' '); else t = Array.from({ length: k }, para);
        if (start.input.checked) { const lead = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.'; if (Array.isArray(t)) t[0] = lead + ' ' + t[0]; else if (unit === 's') t = lead + ' ' + t; else t = 'lorem ipsum dolor sit amet ' + t.split(' ').slice(5).join(' '); }
        out.ta.value = Array.isArray(t) ? (html.input.checked ? t.map((x) => `<p>${x}</p>`).join('\n') : t.join('\n\n')) : t;
      };
      n.addEventListener('input', gen);
      root.append(h('div', { class: 'panel row' }, h('div', { style: 'width:100px' }, ui.field('How many', n)), ui.seg([['p', 'Paragraphs'], ['s', 'Sentences'], ['w', 'Words']], unit, (v) => { unit = v; gen(); }), start, html, ui.btn('Again', gen, 'sm')), out); gen();
    },
  });

  register({
    id: 'slug', cat: 'text', name: 'Slug Generator', abbr: '-/-', keys: 'slug url friendly permalink seo kebab',
    desc: 'Turn titles into clean URL slugs',
    render(root) {
      const ta = ui.textarea({ class: 'short', value: 'Hello World! Ça va? 10 Tips & Tricks for 2026', style: 'font-family:inherit' }), out = ui.output({ class: 'short' }), sep = ui.select([['-', 'Hyphen -'], ['_', 'Underscore _'], ['.', 'Dot .']], '-', () => run()), max = h('input', { type: 'number', value: 80, min: 10 });
      const run = () => { out.ta.value = ta.value.split('\n').map((l) => l.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, sep.value).replace(new RegExp(`^\\${sep.value}+|\\${sep.value}+$`, 'g'), '').slice(0, +max.value).replace(new RegExp(`\\${sep.value}+$`), '')).join('\n'); };
      [ta, max].forEach((x) => x.addEventListener('input', run));
      root.append(h('div', { class: 'row' }, ui.field('Separator', sep), h('div', { style: 'width:120px' }, ui.field('Max length', max))), h('div', { class: 'split' }, ta, out)); run();
    },
  });

  register({
    id: 'lines', cat: 'text', name: 'Line Tools', abbr: '≡', keys: 'join lines split prefix suffix number lines remove line breaks wrap text shuffle',
    desc: 'Join, split, number, wrap, prefix or shuffle lines',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: 'One item per line…', value: 'apple\nbanana\ncherry' }), out = ui.output(), a = h('input', { type: 'text', value: ', ' }), b = h('input', { type: 'text', value: '' });
      const OPS = { join: ['Join lines with', 'Text between items'], split: ['Split into lines at', 'Separator'], prefix: ['Add before / after each line', 'Before', 'After'], number: ['Number lines', 'Format ({n})'], unbreak: ['Remove line breaks'], wrap: ['Wrap at width', 'Characters per line'], shuffle: ['Shuffle lines'], quote: ['Quote each line', 'Quote mark'] };
      let op = 'join'; const la = h('span'), lb = h('span'), fa = ui.field(la, a), fb = ui.field(lb, b);
      const setup = () => { const d = OPS[op]; la.textContent = d[1] || ''; lb.textContent = d[2] || ''; fa.hidden = !d[1]; fb.hidden = !d[2]; a.value = { join: ', ', split: ',', number: '{n}. ', wrap: '60', quote: '"', prefix: '- ' }[op] ?? ''; run(); };
      const run = () => {
        const L = ta.value.split(/\r?\n/);
        out.ta.value = op === 'join' ? L.filter((x) => x !== '').join(a.value) : op === 'split' ? ta.value.split(a.value || ',').map((x) => x.trim()).join('\n') : op === 'prefix' ? L.map((x) => a.value + x + b.value).join('\n')
          : op === 'number' ? L.map((x, i) => (a.value || '{n}. ').replace('{n}', i + 1) + x).join('\n') : op === 'unbreak' ? ta.value.replace(/\s*\n\s*/g, ' ').trim()
            : op === 'wrap' ? ta.value.split('\n').map((p) => { const w = +a.value || 60, words = p.split(' '), out2 = []; let cur = ''; for (const x of words) { if ((cur + ' ' + x).trim().length > w && cur) { out2.push(cur); cur = x; } else cur = (cur ? cur + ' ' : '') + x; } out2.push(cur); return out2.join('\n'); }).join('\n')
              : op === 'shuffle' ? (() => { const c = [...L]; for (let i = c.length - 1; i > 0; i--) { const j = W.randInt(i + 1); [c[i], c[j]] = [c[j], c[i]]; } return c.join('\n'); })() : L.map((x) => a.value + x + a.value).join('\n');
      };
      [ta, a, b].forEach((x) => x.addEventListener('input', run));
      root.append(ui.seg(Object.entries(OPS).map(([k, v]) => [k, v[0].split(' ').slice(0, 3).join(' ')]), op, (v) => { op = v; setup(); }), h('div', { class: 'grid' }, fa, fb), h('div', { class: 'split' }, ta, out));
      W.preloadText(ta, ctx, run); setup();
    },
  });

  const EXTRACT = { 'Email addresses': /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, 'Links (URLs)': /https?:\/\/[^\s<>"')\]]+/g, 'Phone numbers': /(?:\+?\d[\d\s().-]{7,}\d)/g, 'Numbers': /-?\d+(?:[.,]\d+)*/g, 'Hashtags': /#[\p{L}\d_]+/gu, '@mentions': /@[\w.]+/g, 'IP addresses': /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, 'Dates (YYYY-MM-DD)': /\b\d{4}-\d{2}-\d{2}\b/g };
  register({
    id: 'extract', cat: 'text', name: 'Text Extractor', abbr: '@', keys: 'extract emails urls links phone numbers from text',
    desc: 'Pull out every email, link, phone number or number',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: 'Paste any text…' }), out = ui.output(), info = h('p', { class: 'muted' }); let kind = 'Email addresses'; const uniq = ui.check('Remove duplicates', true, () => run());
      const run = () => { let m = ta.value.match(EXTRACT[kind]) || []; if (uniq.input.checked) m = [...new Set(m)]; out.ta.value = m.join('\n'); info.textContent = `${m.length} found`; };
      ta.addEventListener('input', debounce(run, 120));
      root.append(h('div', { class: 'row' }, ui.select(Object.keys(EXTRACT).map((k) => [k, k]), kind, (v) => { kind = v; run(); }), uniq, info), h('div', { class: 'split' }, ta, out));
      W.preloadText(ta, ctx, run);
    },
  });

  register({
    id: 'word-freq', cat: 'text', name: 'Word Frequency', abbr: 'f', keys: 'word frequency count most common words keyword density',
    desc: 'The most used words and phrases in a text',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: 'Paste text…', style: 'min-height:300px;font-family:inherit' }), out = h('div', { class: 'panel' }), stop = ui.check('Ignore common words (the, and, of…)', true, () => run()); let n = 1;
      const STOP = new Set('a an and are as at be but by for from has have he her his i if in into is it its me my no not of on or our she so that the their them they this to was we were what when which who will with you your'.split(' '));
      const run = () => {
        const words = (ta.value.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) || []), m = new Map();
        for (let i = 0; i + n <= words.length; i++) { const g = words.slice(i, i + n); if (stop.input.checked && g.every((w) => STOP.has(w))) continue; if (stop.input.checked && n === 1 && STOP.has(g[0])) continue; const k = g.join(' '); m.set(k, (m.get(k) || 0) + 1); }
        const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 50); out.innerHTML = '';
        out.append(h('p', { class: 'muted' }, `${words.length} words, ${m.size} different`), h('table', { class: 'kv' }, top.map(([k, c]) => h('tr', {}, h('th', {}, k), h('td', {}, `${c} × · ${(c / Math.max(1, words.length) * 100).toFixed(1)}%`)))));
      };
      ta.addEventListener('input', debounce(run, 200));
      root.append(h('div', { class: 'row' }, ui.seg([['1', 'Words'], ['2', '2-word phrases'], ['3', '3-word phrases']], '1', (v) => { n = +v; run(); }), stop), h('div', { class: 'split' }, ta, out));
      W.preloadText(ta, ctx, run);
    },
  });

  const MORSE = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', '!': '-.-.--', '/': '-..-.', '@': '.--.-.', '&': '.-...', ':': '---...', '=': '-...-', '+': '.-.-.', '-': '-....-', "'": '.----.', '"': '.-..-.', '(': '-.--.', ')': '-.--.-' };
  const NATO = 'Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ');
  const FLIP = Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz.,?!\'"()[]{}<>_&'].map((c, i) => [c, [...'ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz˙\'¿¡,„)(][}{><‾⅋'][i]]));
  register({
    id: 'text-convert', cat: 'text', name: 'Text Converter', abbr: '01', keys: 'binary hex morse code rot13 nato phonetic reverse upside down ascii',
    desc: 'Binary, hex, Morse, ROT13, NATO alphabet, reverse and upside-down',
    render(root) {
      const ta = ui.textarea({ class: 'short', value: 'Hello World' }), out = ui.output({ class: 'short' }); let mode = 'bin', dir = 'enc';
      const enc8 = (s) => [...new TextEncoder().encode(s)];
      const M = {
        bin: [(s) => enc8(s).map((b) => b.toString(2).padStart(8, '0')).join(' '), (s) => new TextDecoder().decode(new Uint8Array(s.trim().split(/\s+/).map((b) => parseInt(b, 2))))],
        hex: [(s) => enc8(s).map((b) => b.toString(16).padStart(2, '0')).join(' '), (s) => new TextDecoder().decode(new Uint8Array((s.replace(/[^0-9a-f]/gi, '').match(/../g) || []).map((b) => parseInt(b, 16))))],
        dec: [(s) => [...s].map((c) => c.codePointAt(0)).join(' '), (s) => s.trim().split(/[\s,]+/).map((n) => String.fromCodePoint(+n)).join('')],
        morse: [(s) => s.toLowerCase().split(' ').map((w) => [...w].map((c) => MORSE[c] || '').filter(Boolean).join(' ')).join(' / '), (s) => { const R2 = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k])); return s.trim().split(/\s*\/\s*/).map((w) => w.split(/\s+/).map((c) => R2[c] || '').join('')).join(' '); }],
        rot13: [(s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26)), null],
        nato: [(s) => [...s.toUpperCase()].map((c) => /[A-Z]/.test(c) ? NATO[c.charCodeAt(0) - 65] : c === ' ' ? '(space)' : c).join(' '), null],
        reverse: [(s) => [...s].reverse().join(''), null],
        flip: [(s) => [...s.toLowerCase()].map((c) => FLIP[c] || c).reverse().join(''), null],
      };
      const run = () => { try { const f = M[mode][dir === 'dec' && M[mode][1] ? 1 : 0]; out.ta.value = f(ta.value); } catch (e) { out.ta.value = 'Could not convert: ' + e.message; } };
      ta.addEventListener('input', run);
      root.append(ui.seg([['bin', 'Binary'], ['hex', 'Hex'], ['dec', 'Char codes'], ['morse', 'Morse'], ['rot13', 'ROT13'], ['nato', 'NATO'], ['reverse', 'Reverse'], ['flip', 'Upside down']], mode, (v) => { mode = v; run(); }),
        ui.seg([['enc', 'Text → code'], ['dec', 'Code → text']], dir, (v) => { dir = v; run(); }), h('div', { class: 'split' }, ta, out)); run();
    },
  });

  register({
    id: 'readability', cat: 'text', name: 'Readability Checker', abbr: 'Rd', keys: 'readability flesch grade level reading ease plain english',
    desc: 'Reading ease, grade level and long sentences',
    render(root, ctx) {
      const ta = ui.textarea({ placeholder: 'Paste your writing…', style: 'min-height:300px;font-family:inherit;font-size:1rem' }), out = h('div', { class: 'panel stack' });
      const syl = (w) => { w = w.toLowerCase().replace(/[^a-z]/g, ''); if (w.length <= 3) return 1; w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, ''); return Math.max(1, (w.match(/[aeiouy]{1,2}/g) || []).length); };
      const run = () => {
        out.innerHTML = ''; const sents = (ta.value.match(/[^.!?]+[.!?]*/g) || []).map((s) => s.trim()).filter((s) => /\w/.test(s)), words = ta.value.match(/[A-Za-z’'-]+/g) || [];
        if (words.length < 5) { out.append(h('p', { class: 'muted' }, 'Paste at least a few sentences.')); return; }
        const sy = words.reduce((s, w) => s + syl(w), 0), wps = words.length / sents.length, spw = sy / words.length, ease = 206.835 - 1.015 * wps - 84.6 * spw, grade = 0.39 * wps + 11.8 * spw - 15.59;
        const label = ease >= 80 ? 'Easy' : ease >= 60 ? 'Plain English' : ease >= 50 ? 'Fairly hard' : ease >= 30 ? 'Hard' : 'Very hard';
        const longS = sents.filter((s) => s.split(/\s+/).length > 25);
        out.append(h('div', { class: 'stats' }, ui.stat('Reading ease', ease.toFixed(0)), ui.stat('Grade level', Math.max(0, grade).toFixed(1)), ui.stat('Words per sentence', wps.toFixed(1))), h('p', {}, h('b', {}, label), ' — 60 to 70 is plain English most adults read easily.'),
          longS.length ? h('div', {}, h('b', {}, `${longS.length} long sentence${longS.length > 1 ? 's' : ''} (over 25 words)`), h('ul', {}, longS.slice(0, 8).map((s) => h('li', {}, s.length > 160 ? s.slice(0, 160) + '…' : s)))) : h('p', { class: 'okc' }, 'No very long sentences.'));
      };
      ta.addEventListener('input', debounce(run, 250));
      root.append(h('div', { class: 'split' }, ta, out)); W.preloadText(ta, ctx, run); run();
    },
  });

  register({
    id: 'plain-text', cat: 'text', name: 'Plain Text Fixer', abbr: 'Tt', keys: 'smart quotes straight remove accents emoji invisible characters zero width non breaking spaces clean paste',
    desc: 'Straighten quotes, strip accents, emoji and invisible characters',
    render(root, ctx) {
      const ta = ui.textarea({ value: '“Smart quotes” — and café… with\u00a0hidden\u200bspaces 😀' }), out = ui.output(), info = h('p', { class: 'muted' });
      const o = { q: ui.check('Straight quotes & dashes', true), acc: ui.check('Remove accents (é → e)', false), emo: ui.check('Remove emoji', false), inv: ui.check('Remove invisible characters', true), sp: ui.check('Normal spaces', true), ascii: ui.check('Plain ASCII only', false) };
      const run = () => {
        let s = ta.value, hidden = (s.match(/[\u200b-\u200f\u2060\ufeff\u00ad]/g) || []).length;
        if (o.q.input.checked) s = s.replace(/[‘’‚‛′]/g, "'").replace(/[“”„‟″]/g, '"').replace(/[–—―]/g, '-').replace(/…/g, '...');
        if (o.inv.input.checked) s = s.replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '');
        if (o.sp.input.checked) s = s.replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, ' ');
        if (o.acc.input.checked) s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
        if (o.emo.input.checked) s = s.replace(/\p{Extended_Pictographic}(\u200d\p{Extended_Pictographic}|\ufe0f)*/gu, '');
        if (o.ascii.input.checked) s = s.normalize('NFKD').replace(/[^\x09\x0a\x0d\x20-\x7e]/g, '');
        out.ta.value = s; info.textContent = hidden ? `${hidden} invisible character${hidden > 1 ? 's' : ''} found in the original.` : '';
      };
      Object.values(o).forEach((c) => c.input.addEventListener('change', run)); ta.addEventListener('input', run);
      root.append(h('div', { class: 'panel row' }, Object.values(o)), info, h('div', { class: 'split' }, ta, out)); W.preloadText(ta, ctx, run); run();
    },
  });

  // ======================= DEVELOPER =======================
  register({
    id: 'html-entities', cat: 'dev', name: 'HTML Entities', abbr: '&;', keys: 'html encode decode escape entities amp lt gt',
    desc: 'Escape text as HTML entities and back',
    render(root) {
      const ta = ui.textarea({ class: 'short', value: '<a href="x">Tom & Jerry’s</a>' }), out = ui.output({ class: 'short' }); let mode = 'enc'; const all = ui.check('Also encode non-ASCII characters', false, () => run());
      const run = () => { if (mode === 'enc') { let s = lib.esc(ta.value); if (all.input.checked) s = s.replace(/[^\x00-\x7e]/gu, (c) => `&#${c.codePointAt(0)};`); out.ta.value = s; } else { const d = document.createElement('textarea'); d.innerHTML = ta.value; out.ta.value = d.value; } };
      ta.addEventListener('input', run);
      root.append(h('div', { class: 'row' }, ui.seg([['enc', 'Encode'], ['dec', 'Decode']], mode, (v) => { mode = v; run(); }), all), h('div', { class: 'split' }, ta, out)); run();
    },
  });

  register({
    id: 'escape', cat: 'dev', name: 'String Escaper', abbr: '\\n', keys: 'escape unescape json string javascript sql regex quotes backslash',
    desc: 'Escape or unescape text for JSON, JavaScript, SQL and regex',
    render(root) {
      const ta = ui.textarea({ class: 'short', value: 'He said "hi"\nIt\'s C:\\path' }), out = ui.output({ class: 'short' }), msg = h('p', { class: 'err' }); let kind = 'json', mode = 'esc';
      const F = { json: [(s) => JSON.stringify(s).slice(1, -1), (s) => JSON.parse('"' + s + '"')], js: [(s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t'), (s) => JSON.parse('"' + s.replace(/\\'/g, "'").replace(/"/g, '\\"').replace(/\\\\"/g, '\\"') + '"')],
        sql: [(s) => s.replace(/'/g, "''"), (s) => s.replace(/''/g, "'")], regex: [(s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'), (s) => s.replace(/\\(.)/g, '$1')], csv: [(s) => '"' + s.replace(/"/g, '""') + '"', (s) => s.replace(/^"|"$/g, '').replace(/""/g, '"')] };
      const run = () => { msg.textContent = ''; try { out.ta.value = F[kind][mode === 'esc' ? 0 : 1](ta.value); } catch (e) { msg.textContent = 'Could not unescape: ' + e.message; } };
      ta.addEventListener('input', run);
      root.append(h('div', { class: 'row' }, ui.seg([['json', 'JSON'], ['js', 'JavaScript'], ['sql', 'SQL'], ['regex', 'Regex'], ['csv', 'CSV field']], kind, (v) => { kind = v; run(); }), ui.seg([['esc', 'Escape'], ['un', 'Unescape']], mode, (v) => { mode = v; run(); })), msg, h('div', { class: 'split' }, ta, out)); run();
    },
  });

  register({
    id: 'css-min', cat: 'dev', name: 'CSS Minifier & Beautifier', abbr: '{;}', keys: 'css minify compress beautify format pretty',
    desc: 'Shrink CSS or lay it out neatly',
    render(root, ctx) {
      const ta = ui.textarea({ value: '/* card */\n.card {\n  color: red;\n  margin: 0 auto;\n}\n@media (min-width: 600px) { .card { padding: 2rem } }', style: 'min-height:300px' }), out = ui.output({ style: 'min-height:300px' }), info = h('p', { class: 'muted' }); let mode = 'min';
      const min = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{}:;,>+~])\s*/g, '$1').replace(/;}/g, '}').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/:(?=[^{}]*\{)/g, ':').trim();
      const pretty = (s) => { let d = 0, o = ''; for (const c of min(s).replace(/\)and\(/g, ') and (')) { if (c === '{') { o += ' {\n' + '  '.repeat(++d); } else if (c === '}') { o = o.replace(/\s*$/, ''); o += ';'.repeat(/[{;]$/.test(o) ? 0 : 1) + '\n' + '  '.repeat(--d) + '}\n' + '  '.repeat(d); } else if (c === ';') o += ';\n' + '  '.repeat(d); else o += c; } return o.replace(/:(?!\s)(?=[^;{}]*;)/g, ': ').replace(/\n\s*\n/g, '\n').trim(); };
      const run = () => { out.ta.value = mode === 'min' ? min(ta.value) : pretty(ta.value); info.textContent = `${ta.value.length} → ${out.ta.value.length} characters`; };
      ta.addEventListener('input', debounce(run, 150));
      root.append(h('div', { class: 'row' }, ui.seg([['min', 'Minify'], ['pretty', 'Beautify']], mode, (v) => { mode = v; run(); }), W.loadTextBtn(ta, run), info), h('div', { class: 'split' }, ta, out)); W.preloadText(ta, ctx, run); run();
    },
  });

  const SQLK = 'SELECT|FROM|WHERE|AND|OR|ORDER BY|GROUP BY|HAVING|LIMIT|OFFSET|INSERT INTO|VALUES|UPDATE|SET|DELETE FROM|LEFT JOIN|RIGHT JOIN|INNER JOIN|OUTER JOIN|FULL JOIN|CROSS JOIN|JOIN|ON|UNION ALL|UNION|AS|IN|NOT|NULL|IS|LIKE|BETWEEN|CASE|WHEN|THEN|ELSE|END|DISTINCT|COUNT|SUM|AVG|MIN|MAX|CREATE TABLE|ALTER TABLE|DROP TABLE|PRIMARY KEY|WITH|DESC|ASC|RETURNING|EXISTS';
  register({
    id: 'sql', cat: 'dev', name: 'SQL Formatter', abbr: 'SQL', keys: 'sql format beautify pretty query minify',
    desc: 'Lay out SQL queries neatly, or squash them to one line',
    render(root) {
      const ta = ui.textarea({ value: "select id, name, count(*) as n from users u left join orders o on o.user_id = u.id where u.active = 1 and o.created > '2026-01-01' group by id, name order by n desc limit 10;", style: 'min-height:260px' }), out = ui.output({ style: 'min-height:260px' }); let mode = 'f';
      const run = () => {
        const parts = ta.value.split(/('(?:[^']|'')*'|"[^"]*")/), re = new RegExp(`\\b(${SQLK.replace(/ /g, '\\s+')})\\b`, 'gi');
        let s = parts.map((p, i) => i % 2 ? p : p.replace(/\s+/g, ' ').replace(re, (m) => m.toUpperCase().replace(/\s+/g, ' '))).join('');
        if (mode === 'f') {
          const bk = /\b(SELECT|FROM|WHERE|GROUP BY|ORDER BY|HAVING|LIMIT|OFFSET|VALUES|SET|UNION ALL|UNION|(?:LEFT |RIGHT |INNER |OUTER |FULL |CROSS )?JOIN|INSERT INTO|UPDATE|DELETE FROM|RETURNING|WITH)\b/g;
          s = s.split(/('(?:[^']|'')*'|"[^"]*")/).map((p, i) => i % 2 ? p : p.replace(bk, '\n$1').replace(/\b(AND|OR)\b/g, '\n  $1').replace(/,\s*/g, ',\n    ').replace(/;\s*/g, ';\n\n')).join('');
          s = s.replace(/^\n/, '').replace(/(SELECT|GROUP BY|ORDER BY)\s+/g, '$1\n    ').replace(/\n(FROM|WHERE|JOIN|LEFT JOIN|ON)\b/g, '\n$1');
        }
        out.ta.value = s.trim();
      };
      ta.addEventListener('input', debounce(run, 150));
      root.append(ui.seg([['f', 'Format'], ['m', 'One line']], mode, (v) => { mode = v; run(); }), h('div', { class: 'split' }, ta, out)); run();
    },
  });

  // cron
  const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), DOWS = 'sun mon tue wed thu fri sat'.split(' ');
  function cronField(s, lo, hi, names) {
    const set = new Set();
    for (const part of s.toLowerCase().split(',')) {
      let [range, step] = part.split('/'); step = step ? +step : 1; if (!(step >= 1)) throw new Error(`Bad step in "${part}"`);
      const val = (x) => { const i = names ? names.indexOf(x) : -1; const v = i >= 0 ? i + (lo === 1 ? 1 : 0) : +x; if (!Number.isInteger(v) || v < lo || v > hi) throw new Error(`"${x}" is out of range ${lo}-${hi}`); return v; };
      let a, b; if (range === '*' || range === '?') { a = lo; b = hi; } else if (range.includes('-')) { [a, b] = range.split('-').map(val); } else { a = val(range); b = step > 1 ? hi : a; }
      for (let v = a; v <= b; v += step) set.add(v);
    }
    return set;
  }
  register({
    id: 'cron', cat: 'dev', name: 'Cron Expression Explainer', abbr: '⏲', keys: 'cron crontab schedule expression next run explain',
    desc: 'What a cron schedule means, and its next run times',
    render(root) {
      const inp = h('input', { type: 'text', class: 'mono', value: '30 9 * * 1-5', style: 'font-size:1.2rem' }), out = h('div', { class: 'panel stack' });
      const run = () => {
        out.innerHTML = '';
        try {
          let f = inp.value.trim().split(/\s+/); const alias = { '@hourly': '0 * * * *', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@weekly': '0 0 * * 0', '@monthly': '0 0 1 * *', '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *' };
          if (alias[f[0]]) f = alias[f[0]].split(' '); if (f.length !== 5) throw new Error('A cron expression has 5 parts: minute hour day month weekday');
          const [mi, ho, dm, mo, dw] = [cronField(f[0], 0, 59), cronField(f[1], 0, 23), cronField(f[2], 1, 31), cronField(f[3], 1, 12, MONTHS), cronField(f[4].replace(/7/g, '0'), 0, 6, DOWS)];
          const domAny = f[2] === '*' || f[2] === '?', dowAny = f[4] === '*' || f[4] === '?';
          const list = (s, fmt) => { const a = [...s].sort((x, y) => x - y); return a.length > 6 ? `${a.slice(0, 5).map(fmt).join(', ')}…` : a.map(fmt).join(', '); };
          const pad = (x) => String(x).padStart(2, '0');
          let when = mi.size === 1 && ho.size === 1 ? `At ${pad([...ho][0])}:${pad([...mi][0])}` : `${f[0] === '*' ? 'Every minute' : /^\*\/\d+$/.test(f[0]) ? `Every ${f[0].slice(2)} minutes` : `At minute ${list(mi, String)}`}${f[1] === '*' ? '' : /^\*\/\d+$/.test(f[1]) ? `, every ${f[1].slice(2)} hours` : `, during hour ${list(ho, (x) => pad(x) + ':00')}`}`;
          if (!domAny) when += `, on day ${list(dm, String)} of the month`;
          if (!dowAny) when += `${domAny ? ',' : ' or'} on ${list(dw, (x) => DOWS[x][0].toUpperCase() + DOWS[x].slice(1))}`;
          if (f[3] !== '*') when += `, in ${list(mo, (x) => MONTHS[x - 1][0].toUpperCase() + MONTHS[x - 1].slice(1))}`;
          const next = []; const d = new Date(); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 1);
          for (let guard = 0; next.length < 6 && guard < 600000; guard++) {
            if (!mo.has(d.getMonth() + 1)) { d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0); continue; }
            const dayOk = domAny && dowAny ? true : domAny ? dw.has(d.getDay()) : dowAny ? dm.has(d.getDate()) : dm.has(d.getDate()) || dw.has(d.getDay());
            if (!dayOk) { d.setDate(d.getDate() + 1); d.setHours(0, 0); continue; }
            if (!ho.has(d.getHours())) { d.setHours(d.getHours() + 1, 0); continue; }
            if (!mi.has(d.getMinutes())) { d.setMinutes(d.getMinutes() + 1); continue; }
            next.push(new Date(d)); d.setMinutes(d.getMinutes() + 1);
          }
          out.append(h('p', { style: 'font-size:1.2rem;font-weight:600;margin:0' }, when + '.'), h('b', {}, 'Next runs (your local time)'), h('ol', {}, next.map((x) => h('li', {}, x.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })))));
        } catch (e) { out.append(h('p', { class: 'err' }, e.message)); }
      };
      inp.addEventListener('input', run);
      root.append(inp, h('div', { class: 'row' }, [['*/15 * * * *', 'Every 15 min'], ['0 * * * *', 'Hourly'], ['0 0 * * *', 'Daily'], ['30 9 * * 1-5', 'Weekdays 9:30'], ['0 0 1 * *', 'Monthly'], ['0 12 * * sun', 'Sundays noon']].map(([e, l]) => ui.btn(l, () => { inp.value = e; run(); }, 'sm'))),
        h('p', { class: 'muted' }, 'minute (0-59) · hour (0-23) · day of month (1-31) · month (1-12) · weekday (0-6, Sunday = 0)'), out); run();
    },
  });

  const HTTP = [[100, 'Continue'], [101, 'Switching Protocols'], [200, 'OK', 'Success.'], [201, 'Created', 'A new resource was made.'], [202, 'Accepted', 'Queued for processing.'], [204, 'No Content', 'Success with an empty body.'], [206, 'Partial Content', 'Range request.'],
    [301, 'Moved Permanently', 'Use the new URL from now on.'], [302, 'Found', 'Temporary redirect.'], [303, 'See Other', 'Redirect after POST.'], [304, 'Not Modified', 'Use your cached copy.'], [307, 'Temporary Redirect', 'Same method.'], [308, 'Permanent Redirect', 'Same method.'],
    [400, 'Bad Request', 'The request is malformed.'], [401, 'Unauthorized', 'Log in first.'], [403, 'Forbidden', 'Logged in but not allowed.'], [404, 'Not Found'], [405, 'Method Not Allowed'], [408, 'Request Timeout'], [409, 'Conflict', 'Clashes with the current state.'], [410, 'Gone', 'Removed for good.'],
    [413, 'Payload Too Large'], [415, 'Unsupported Media Type'], [418, "I'm a teapot", 'A joke code.'], [422, 'Unprocessable Content', 'Valid format, invalid data.'], [425, 'Too Early'], [429, 'Too Many Requests', 'Rate limited; slow down.'], [451, 'Unavailable For Legal Reasons'],
    [500, 'Internal Server Error', 'The server crashed.'], [501, 'Not Implemented'], [502, 'Bad Gateway', 'A server behind this one failed.'], [503, 'Service Unavailable', 'Overloaded or down for maintenance.'], [504, 'Gateway Timeout', 'A server behind this one was too slow.']];
  register({
    id: 'http-status', cat: 'dev', name: 'HTTP Status Codes', abbr: '404', keys: 'http status codes error 404 500 301 reference meaning',
    desc: 'What every common HTTP status code means',
    render(root) {
      const q = h('input', { type: 'search', placeholder: 'Search 404, redirect, rate limit…' }), out = h('div', { class: 'panel' });
      const run = () => { const s = q.value.toLowerCase(); out.innerHTML = ''; out.append(h('table', { class: 'kv' }, HTTP.filter((r) => !s || r.join(' ').toLowerCase().includes(s)).map(([c, n, d]) => h('tr', {}, h('th', { style: 'width:70px' }, h('b', { class: c >= 500 ? 'err' : c >= 400 ? '' : 'okc' }, c)), h('td', {}, h('b', {}, n), d ? h('span', { class: 'muted' }, ' — ' + d) : null))))); };
      q.addEventListener('input', run); root.append(q, out); run();
    },
  });

  register({
    id: 'user-agent', cat: 'dev', name: 'User Agent Parser', abbr: 'UA', keys: 'user agent browser os device detect parse',
    desc: 'Which browser, system and device a user agent string means',
    render(root) {
      const ta = ui.textarea({ class: 'short', value: navigator.userAgent }), out = h('div', { class: 'panel' });
      const run = () => {
        const u = ta.value, m = (re) => (u.match(re) || [])[1];
        const browser = /Edg\//.test(u) ? ['Edge', m(/Edg\/([\d.]+)/)] : /OPR\//.test(u) ? ['Opera', m(/OPR\/([\d.]+)/)] : /SamsungBrowser/.test(u) ? ['Samsung Internet', m(/SamsungBrowser\/([\d.]+)/)] : /Firefox\//.test(u) ? ['Firefox', m(/Firefox\/([\d.]+)/)] : /CriOS/.test(u) ? ['Chrome (iOS)', m(/CriOS\/([\d.]+)/)] : /Chrome\//.test(u) ? ['Chrome', m(/Chrome\/([\d.]+)/)] : /Safari\//.test(u) ? ['Safari', m(/Version\/([\d.]+)/)] : ['Unknown', ''];
        const os = /Windows NT 10/.test(u) ? 'Windows 10 or 11' : /Windows NT/.test(u) ? 'Windows' : /iPhone|iPad|iPod/.test(u) ? 'iOS ' + (m(/OS (\d+[_\d]*)/) || '').replace(/_/g, '.') : /Mac OS X/.test(u) ? 'macOS' : /Android/.test(u) ? 'Android ' + (m(/Android ([\d.]+)/) || '') : /CrOS/.test(u) ? 'ChromeOS' : /Linux/.test(u) ? 'Linux' : 'Unknown';
        const dev = /iPad|Tablet/.test(u) || (/Android/.test(u) && !/Mobile/.test(u)) ? 'Tablet' : /Mobi|iPhone/.test(u) ? 'Phone' : /bot|crawl|spider/i.test(u) ? 'Bot / crawler' : 'Computer';
        const eng = /Gecko\/\d/.test(u) && /Firefox/.test(u) ? 'Gecko' : /AppleWebKit/.test(u) ? (/Chrome|Edg|OPR/.test(u) ? 'Blink' : 'WebKit') : 'Unknown';
        out.innerHTML = ''; out.append(h('table', { class: 'kv' }, [['Browser', browser.join(' ')], ['System', os], ['Device', dev], ['Engine', eng]].map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v)))));
      };
      ta.addEventListener('input', run);
      root.append(h('p', { class: 'muted' }, 'Filled in with this browser’s own user agent. Paste another to read it.'), ta, out); run();
    },
  });

  register({
    id: 'b64-image', cat: 'dev', name: 'Base64 to Image', abbr: 'B→▣', keys: 'base64 data url decode image preview',
    desc: 'See and save an image from Base64 or a data URL',
    render(root) {
      const ta = ui.textarea({ class: 'short', placeholder: 'data:image/png;base64,iVBOR… or just the Base64' }), out = h('div', { class: 'stack' });
      ta.addEventListener('input', debounce(() => {
        out.innerHTML = ''; let s = ta.value.trim().replace(/\s/g, ''); if (!s) return;
        let type = (/^data:([^;,]+)/.exec(s) || [])[1]; s = s.replace(/^data:[^,]*,/, '');
        try { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')), u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0)); type = type || ({ 89: 'image/png', 255: 'image/jpeg', 71: 'image/gif', 82: 'image/webp', 60: 'image/svg+xml' }[u8[0]] || 'application/octet-stream');
          const b = new Blob([u8], { type }); out.append(h('p', { class: 'muted' }, `${type} · ${fmtBytes(b.size)}`), W.imgFromBlob(b), ui.btn('Download', () => download(b, 'image.' + (type.split('/')[1] || 'bin').replace('svg+xml', 'svg').replace('jpeg', 'jpg')), 'primary')); }
        catch (e) { out.append(h('p', { class: 'err' }, 'That is not valid Base64.')); }
      }, 200));
      root.append(ta, out);
    },
  });

  register({
    id: 'chmod', cat: 'dev', name: 'Chmod Calculator', abbr: '755', keys: 'chmod unix linux file permissions octal rwx',
    desc: 'Unix file permissions: tick boxes, get 755 and rwxr-xr-x',
    render(root) {
      const boxes = [], out = h('div', { class: 'stats' }), oct = h('input', { type: 'text', value: '755', class: 'mono', maxlength: 4 });
      const read = () => { const v = [0, 1, 2].map((g) => [4, 2, 1].reduce((s, b, i) => s + (boxes[g * 3 + i].checked ? b : 0), 0)); const sym = boxes.map((b, i) => b.checked ? 'rwx'[i % 3] : '-').join(''); oct.value = v.join(''); out.innerHTML = ''; out.append(ui.stat('Octal', v.join('')), ui.stat('Symbolic', sym)); out.append(h('p', { class: 'mono', style: 'grid-column:1/-1' }, `chmod ${v.join('')} file`)); };
      const tbl = h('table', { class: 'kv' }, h('tr', {}, h('th'), ['Read', 'Write', 'Run'].map((x) => h('th', {}, x))), ['Owner', 'Group', 'Everyone'].map((who, g) => h('tr', {}, h('th', {}, who), [0, 1, 2].map((i) => { const c = h('input', { type: 'checkbox', style: 'width:22px;height:22px', onchange: read }); boxes[g * 3 + i] = c; return h('td', {}, c); }))));
      oct.addEventListener('input', () => { const d = oct.value.replace(/\D/g, '').slice(-3); if (d.length === 3 && /^[0-7]{3}$/.test(d)) { [...d].forEach((n, g) => [4, 2, 1].forEach((b, i) => { boxes[g * 3 + i].checked = !!(+n & b); })); read(); } });
      root.append(h('div', { class: 'split' }, h('div', { class: 'panel stack' }, tbl, ui.field('Or type the number', oct)), h('div', { class: 'panel' }, out)));
      oct.dispatchEvent(new Event('input'));
    },
  });

  register({
    id: 'subnet', cat: 'dev', name: 'IP Subnet Calculator', abbr: '/24', keys: 'subnet cidr ip ipv4 netmask network broadcast hosts range',
    desc: 'Network, mask, host range and count from an IPv4 CIDR',
    render(root) {
      const inp = h('input', { type: 'text', value: '192.168.1.10/24', class: 'mono' }), out = h('div', { class: 'panel' });
      const run = () => {
        out.innerHTML = '';
        const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/.exec(inp.value.trim()); if (!m || m.slice(1, 5).some((x) => +x > 255) || (m[5] && +m[5] > 32)) { out.append(h('p', { class: 'err' }, 'Type an IPv4 address like 10.0.0.5/16')); return; }
        const ip = m.slice(1, 5).reduce((a, x) => (a * 256) + +x, 0), bits = m[5] ? +m[5] : 32, mask = bits ? (0xffffffff << (32 - bits)) >>> 0 : 0, net = (ip & mask) >>> 0, bc = (net | (~mask >>> 0)) >>> 0;
        const s = (n) => [24, 16, 8, 0].map((k) => (n >>> k) & 255).join('.'), hosts = bits >= 31 ? (bits === 32 ? 1 : 2) : 2 ** (32 - bits) - 2;
        const cls = ((ip >>> 24) === 10 || ((ip >>> 20) === 0xac1) || ((ip >>> 16) === 0xc0a8)) ? 'Private' : (ip >>> 24) === 127 ? 'Loopback' : ((ip >>> 16) === 0xa9fe) ? 'Link-local' : 'Public';
        out.append(h('table', { class: 'kv' }, [['Network', `${s(net)}/${bits}`], ['Subnet mask', s(mask)], ['Wildcard', s(~mask >>> 0)], ['Broadcast', s(bc)], ['Usable hosts', bits >= 31 ? `${s(net)} – ${s(bc)}` : `${s(net + 1)} – ${s(bc - 1)}`], ['Host count', hosts.toLocaleString()], ['Type', cls]]
          .map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', { class: 'mono' }, v)))));
      };
      inp.addEventListener('input', run); root.append(inp, out); run();
    },
  });

  register({
    id: 'unicode', cat: 'dev', name: 'Unicode Inspector', abbr: 'U+', keys: 'unicode code point character utf-8 bytes emoji inspect',
    desc: 'Code points and UTF-8 bytes for every character',
    render(root) {
      const ta = h('input', { type: 'text', value: 'Hé😀\u200b!' }), out = h('div', { class: 'panel' });
      const cat = (c) => /\p{L}/u.test(c) ? 'Letter' : /\p{N}/u.test(c) ? 'Number' : /\p{Extended_Pictographic}/u.test(c) ? 'Emoji' : /\p{Z}/u.test(c) ? 'Space' : /\p{P}/u.test(c) ? 'Punctuation' : /\p{S}/u.test(c) ? 'Symbol' : /\p{Cf}/u.test(c) ? 'Invisible format character' : /\p{M}/u.test(c) ? 'Combining mark' : 'Control/other';
      const run = () => { out.innerHTML = ''; out.append(h('table', { class: 'kv' }, h('tr', {}, ['Char', 'Code point', 'UTF-8 bytes', 'Kind'].map((x) => h('th', {}, x))), [...ta.value].slice(0, 300).map((c) => h('tr', {}, h('td', { style: 'font-size:1.3rem' }, /\p{Cf}|\p{Z}|\p{Cc}/u.test(c) ? '·' : c), h('td', { class: 'mono' }, 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')), h('td', { class: 'mono' }, [...new TextEncoder().encode(c)].map((b) => b.toString(16).padStart(2, '0')).join(' ')), h('td', {}, cat(c)))))); };
      ta.addEventListener('input', run); root.append(ta, out); run();
    },
  });

  // ======================= DESIGN =======================
  register({
    id: 'palette', cat: 'design', name: 'Palette Generator', abbr: '◍', keys: 'color palette scheme harmony complementary analogous triadic random',
    desc: 'Colour harmonies from one colour, or random palettes',
    render(root) {
      const base = h('input', { type: 'color', value: '#0f766e' }), out = h('div', { class: 'stack' }); let kind = 'analogous';
      const hsl = (H, S, L) => W.toHex(W.parseColor(`hsl(${((H % 360) + 360) % 360} ${Math.max(0, Math.min(100, S))}% ${Math.max(0, Math.min(100, L))}%)`));
      const run = () => {
        const [H, S, L] = W.toHsl(W.parseColor(base.value));
        const sets = { analogous: [-30, -15, 0, 15, 30].map((d) => hsl(H + d, S, L)), complementary: [hsl(H, S, L - 15), hsl(H, S, L), hsl(H, S, L + 20), hsl(H + 180, S, L), hsl(H + 180, S, L + 20)], triadic: [0, 120, 240].map((d) => hsl(H + d, S, L)).concat([hsl(H, S, 92), hsl(H, S, 15)]),
          split: [hsl(H, S, L), hsl(H + 150, S, L), hsl(H + 210, S, L), hsl(H, S, 92), hsl(H, S, 15)], tetradic: [0, 90, 180, 270].map((d) => hsl(H + d, S, L)), mono: [92, 75, 55, 38, 20].map((l) => hsl(H, S, l)), random: Array.from({ length: 5 }, () => hsl(W.randInt(360), 45 + W.randInt(40), 35 + W.randInt(40))) };
        const cols = sets[kind]; out.innerHTML = '';
        out.append(h('div', { style: 'display:grid;grid-template-columns:repeat(5,1fr);height:200px;border-radius:12px;overflow:hidden' }, cols.map((c) => h('button', { type: 'button', style: `background:${c};border:0;cursor:pointer;color:${W.lum(W.parseColor(c)) > .4 ? '#111' : '#fff'};font:600 clamp(.62rem,2.4vw,.9rem) var(--mono);overflow:hidden`, onclick: () => copy(c) }, c))),
          h('div', { class: 'row' }, ui.btn('Copy as CSS', () => copy(':root {\n' + cols.map((c, i) => `  --color-${i + 1}: ${c};`).join('\n') + '\n}'), 'sm'), ui.btn('Copy list', () => copy(cols.join(', ')), 'sm')));
      };
      base.addEventListener('input', run);
      root.append(h('div', { class: 'panel row' }, ui.field('Base colour', base), ui.seg([['analogous', 'Analogous'], ['complementary', 'Complementary'], ['triadic', 'Triadic'], ['split', 'Split'], ['tetradic', 'Tetradic'], ['mono', 'Shades'], ['random', 'Random']], kind, (v) => { kind = v; run(); }), ui.btn('↻', run, 'sm')), out); run();
    },
  });

  function cssGen(root, controls, css, preview) {
    const out = ui.output({ class: 'short', style: 'min-height:90px' }), box = h('div', { style: 'display:grid;place-items:center;min-height:280px;background:var(--surface-2);border-radius:12px;padding:2rem' }, preview);
    const run = () => { const c = css(); out.ta.value = c; preview.setAttribute('style', preview.dataset.base + c); };
    root.append(h('div', { class: 'split' }, h('div', { class: 'panel stack' }, controls(run)), h('div', { class: 'stack' }, box, out))); run();
  }
  register({
    id: 'shadow', cat: 'design', name: 'Box Shadow Generator', abbr: '▢', keys: 'css box shadow drop shadow elevation generator',
    desc: 'Layered CSS box-shadows with a live preview',
    render(root) {
      const v = { x: 0, y: 8, blur: 24, spread: -4, op: 18, col: '#000000', inset: false, layers: 2 }, prev = h('div', { 'data-base': 'width:180px;height:120px;background:#fff;border-radius:14px;' });
      const css = () => { const c = W.parseColor(v.col), rgba = (a) => `rgb(${c.r} ${c.g} ${c.b} / ${(a / 100).toFixed(2)})`; const l = Array.from({ length: v.layers }, (_, i) => { const f = (i + 1) / v.layers; return `${v.inset ? 'inset ' : ''}${Math.round(v.x * f)}px ${Math.round(v.y * f)}px ${Math.round(v.blur * f)}px ${Math.round(v.spread * f)}px ${rgba(v.op / v.layers * 1.4)}`; }); return `box-shadow: ${l.join(',\n  ')};`; };
      cssGen(root, (run) => { const r = (k, l, a, b) => { const i = h('input', { type: 'range', min: a, max: b, value: v[k] }); i.addEventListener('input', () => { v[k] = +i.value; run(); }); return ui.field(l, i); };
        const col = h('input', { type: 'color', value: v.col }); col.addEventListener('input', () => { v.col = col.value; run(); });
        return [r('x', 'Offset X', -50, 50), r('y', 'Offset Y', -50, 50), r('blur', 'Blur', 0, 120), r('spread', 'Spread', -40, 40), r('op', 'Opacity', 0, 100), r('layers', 'Layers (softer)', 1, 5), h('div', { class: 'row' }, ui.field('Colour', col), ui.check('Inset', false, (e) => { v.inset = e.target.checked; run(); }))]; }, css, prev);
    },
  });
  register({
    id: 'radius', cat: 'design', name: 'Border Radius Generator', abbr: '◜', keys: 'css border radius rounded corners blob shape',
    desc: 'Per-corner border-radius CSS, including blob shapes',
    render(root) {
      const v = [24, 24, 24, 24], prev = h('div', { 'data-base': 'width:200px;height:160px;background:var(--accent);' }); let unit = 'px';
      const css = () => `border-radius: ${v.every((x) => x === v[0]) ? v[0] + unit : v.map((x) => x + unit).join(' ')};`;
      cssGen(root, (run) => [ui.seg([['px', 'px'], ['%', '%']], unit, (u) => { unit = u; run(); }), ...['Top left', 'Top right', 'Bottom right', 'Bottom left'].map((l, i) => { const s = h('input', { type: 'range', min: 0, max: 100, value: v[i] }); s.addEventListener('input', () => { v[i] = +s.value; run(); }); return ui.field(l, s); })], css, prev);
    },
  });
  register({
    id: 'type-scale', cat: 'design', name: 'Type Scale', abbr: 'Aa', keys: 'typography type scale font sizes modular scale css heading',
    desc: 'A modular scale of font sizes as CSS',
    render(root) {
      const base = h('input', { type: 'number', value: 16, min: 8, max: 32 }), ratio = ui.select([['1.125', 'Major second 1.125'], ['1.2', 'Minor third 1.2'], ['1.25', 'Major third 1.25'], ['1.333', 'Perfect fourth 1.333'], ['1.5', 'Perfect fifth 1.5'], ['1.618', 'Golden 1.618']], '1.25', () => run());
      const prev = h('div', { class: 'panel stack' }), out = ui.output({ class: 'short' });
      const run = () => { const b = +base.value || 16, r = +ratio.value, names = ['xs', 'sm', 'base', 'md', 'lg', 'xl', '2xl', '3xl', '4xl']; const sizes = names.map((n, i) => [n, b * Math.pow(r, i - 2)]);
        prev.innerHTML = ''; [...sizes].reverse().forEach(([n, s]) => prev.append(h('div', { style: `font-size:${s}px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis` }, h('span', { class: 'muted', style: 'font-size:12px;display:inline-block;width:80px' }, `${n} ${s.toFixed(1)}px`), 'The quick brown fox')));
        out.ta.value = ':root {\n' + sizes.map(([n, s]) => `  --text-${n}: ${(s / 16).toFixed(3).replace(/\.?0+$/, '')}rem; /* ${s.toFixed(1)}px */`).join('\n') + '\n}'; };
      base.addEventListener('input', run);
      root.append(h('div', { class: 'panel row' }, ui.field('Base size (px)', base), ui.field('Ratio', ratio)), prev, out); run();
    },
  });
  register({
    id: 'css-units', cat: 'design', name: 'CSS Unit Converter', abbr: 'rem', keys: 'px to rem em pt vw percent css unit convert clamp fluid',
    desc: 'px, rem, em, pt, vw and fluid clamp() values',
    render(root) {
      calcLike(root);
      function calcLike(r) {
        const px = h('input', { type: 'number', value: 24, step: 'any' }), root2 = h('input', { type: 'number', value: 16 }), vw = h('input', { type: 'number', value: 1440 }), out = h('div', { class: 'panel' });
        const mn = h('input', { type: 'number', value: 18 }), mx = h('input', { type: 'number', value: 32 }), vmin = h('input', { type: 'number', value: 375 }), vmax = h('input', { type: 'number', value: 1440 }), cl = ui.output({ class: 'short', style: 'min-height:60px' });
        const run = () => {
          const p = +px.value, R = +root2.value || 16; out.innerHTML = '';
          out.append(h('table', { class: 'kv' }, [['rem', +(p / R).toFixed(4) + 'rem'], ['em (same parent)', +(p / R).toFixed(4) + 'em'], ['pt', +(p * 0.75).toFixed(3) + 'pt'], [`vw (at ${vw.value}px)`, +(p / vw.value * 100).toFixed(4) + 'vw'], ['% of root', +(p / R * 100).toFixed(2) + '%']]
            .map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', { class: 'mono' }, v, ' ', ui.btn('Copy', () => copy(v), 'sm'))))));
          const slope = (mx.value - mn.value) / (vmax.value - vmin.value), inter = mn.value - slope * vmin.value;
          cl.ta.value = `font-size: clamp(${+(mn.value / R).toFixed(4)}rem, ${+(inter / R).toFixed(4)}rem + ${+(slope * 100).toFixed(4)}vw, ${+(mx.value / R).toFixed(4)}rem);`;
        };
        [px, root2, vw, mn, mx, vmin, vmax].forEach((x) => x.addEventListener('input', run));
        r.append(h('div', { class: 'split' }, h('div', { class: 'panel grid' }, ui.field('Pixels', px), ui.field('Root font size', root2), ui.field('Viewport width', vw)), out),
          h('h3', {}, 'Fluid size with clamp()'), h('div', { class: 'panel grid' }, ui.field('Min size (px)', mn), ui.field('Max size (px)', mx), ui.field('From screen width', vmin), ui.field('To screen width', vmax)), cl); run();
      }
    },
  });
  register({
    id: 'colorblind', cat: 'design', name: 'Colour Blindness Simulator', abbr: '◑', keys: 'color blind simulator protanopia deuteranopia tritanopia accessibility image',
    desc: 'See an image the way colour-blind people might',
    render(root, ctx) {
      const MX = { 'Protanopia (no red)': [.567, .433, 0, .558, .442, 0, 0, .242, .758], 'Deuteranopia (no green)': [.625, .375, 0, .7, .3, 0, 0, .3, .7], 'Tritanopia (no blue)': [.95, .05, 0, 0, .433, .567, 0, .475, .525], 'Achromatopsia (no colour)': [.299, .587, .114, .299, .587, .114, .299, .587, .114] };
      oneImage(root, ctx, (p, bmp) => {
        const k = Math.min(1, 700 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), hh = Math.round(bmp.height * k), src = h('canvas', { width: w, height: hh }); src.getContext('2d').drawImage(bmp, 0, 0, w, hh); const d0 = src.getContext('2d').getImageData(0, 0, w, hh);
        const grid = h('div', { class: 'grid' }, h('div', { class: 'stack' }, h('b', {}, 'Normal'), (() => { const c = h('canvas', { width: w, height: hh, class: 'preview-img' }); c.getContext('2d').drawImage(src, 0, 0); return c; })()));
        for (const [n, m] of Object.entries(MX)) { const c = h('canvas', { width: w, height: hh, class: 'preview-img' }), im = new ImageData(new Uint8ClampedArray(d0.data), w, hh), d = im.data; for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; d[i] = m[0] * r + m[1] * g + m[2] * b; d[i + 1] = m[3] * r + m[4] * g + m[5] * b; d[i + 2] = m[6] * r + m[7] * g + m[8] * b; } c.getContext('2d').putImageData(im, 0, 0); grid.append(h('div', { class: 'stack' }, h('b', {}, n), c)); }
        p.append(h('p', { class: 'muted' }, 'Approximate simulations, good for spotting colours that blur together.'), grid);
      }, { label: 'Drop a screenshot or design' });
    },
  });

  // ======================= SECURITY =======================
  const WORDS = ('acid acorn actor adapt adult agent alarm album alert alien alley alpha amber angle ankle apple april apron arena armor arrow atlas attic audio autumn award bacon badge bagel baker bamboo banjo barn basil basin beach beard beast berry bike bingo birch blade blank blaze blend bloom board boat bonus booth boots brain brass bread brick bride brook brush bubble bucket buddy bugle cabin cable cactus camel candy canoe canyon cargo carpet cedar chalk charm cheek chess chief chili choir cider cinema circus civic clam claw clay cliff cloak clock cloud clover coach coast cobra cocoa comet coral cotton couch crane crate crown cube curry daisy dance delta denim depot desert diary dingo disco dock dolphin donut dragon drift drum eagle earth easel echo eclipse elbow elder elm ember empire engine epic equal fable fairy falcon fancy feast fence ferry fiber field fig flame flask fleet flute focus fog forest fossil fox frost fudge galaxy garden garlic gecko gem giant ginger glacier globe glove goat gold gorilla grape gravel guitar gull habit hammer harbor harp hawk hazel heart hedge helmet hero hill hippo honey hook horizon hornet hotel hummus husky igloo index iris island ivory jacket jaguar jelly jewel jigsaw jolly judge juice jungle kayak kettle kiwi koala ladder lagoon lake lamp lantern laser lava lemon lens lilac lime linen lion lizard llama lobby lotus lunar lynx magnet mango maple marble market meadow melon mentor meteor metro mint mirror mocha monk moose mosaic moss motor mural museum nacho napkin nectar needle nest noble noodle north novel nugget oak oasis ocean olive omega onion opera orbit orchid otter oval owl oyster paddle palm panda paper parade parrot pasta peach pearl pebble pecan pepper piano pickle pilot pine pixel pizza planet plaza plum poem polar pond poppy porch potato prism pulse puzzle quail quartz quest quiet quilt rabbit radar radio raft rain raven razor recipe reef relay rhino ribbon rider ridge river robin rocket rodeo rose ruby rugby saddle safari salad salmon salt sandal satin sauce scarf scout season shadow shark shell shore silk silver sketch skate sky slate sloth smile snail sonic spark spice spider spoon squid stamp star steam stone storm sugar summit sunny swan sweater syrup table taco talon tango tea temple tennis thorn thunder tiger timber toast tomato topaz torch tower trail train tulip tundra turtle twig ultra umbrella unicorn urban valley vapor velvet venus violin visor vivid volcano wagon walnut walrus waltz water wave wheat whale willow window wizard wolf wombat yacht yarn yeti yoga yogurt zebra zenith zero zinc zipper').split(' ');
  register({
    id: 'passphrase', cat: 'security', name: 'Passphrase Generator', abbr: 'w-w', keys: 'passphrase diceware memorable password words',
    desc: 'Memorable multi-word passphrases',
    render(root) {
      const n = h('input', { type: 'range', min: 3, max: 10, value: 5 }), nl = h('b', {}, '5'), sep = ui.select([['-', 'Hyphen'], [' ', 'Space'], ['.', 'Dot'], ['_', 'Underscore'], ['', 'None']], '-', () => gen()), list = h('div', { class: 'stack' }), info = h('p', { class: 'muted' });
      const cap = ui.check('Capitalise words', true, () => gen()), dig = ui.check('Add a number', true, () => gen());
      const gen = () => { list.innerHTML = ''; const k = +n.value; for (let j = 0; j < 5; j++) { let w = Array.from({ length: k }, () => WORDS[W.randInt(WORDS.length)]); if (cap.input.checked) w = w.map((x) => x[0].toUpperCase() + x.slice(1)); if (dig.input.checked) w[W.randInt(k)] += W.randInt(10); const p = w.join(sep.value); list.append(h('div', { class: 'pw' }, h('code', {}, p), ui.btn('Copy', () => copy(p), 'sm'))); }
        info.textContent = `About ${Math.round(k * Math.log2(WORDS.length) + (dig.input.checked ? Math.log2(10 * k) : 0))} bits of randomness (${WORDS.length} words). 5+ words is strong for most accounts.`; };
      n.addEventListener('input', () => { nl.textContent = n.value; gen(); });
      root.append(h('div', { class: 'split' }, h('div', { class: 'panel stack' }, ui.field(h('span', {}, 'Words ', nl), n), ui.field('Between words', sep), h('div', { class: 'row' }, cap, dig), ui.btn('New passphrases', gen, 'primary')), h('div', { class: 'stack' }, list, info))); gen();
    },
  });

  register({
    id: 'pw-check', cat: 'security', name: 'Password Strength Checker', abbr: '✓*', keys: 'password strength check test how strong secure',
    desc: 'How strong a password is (checked here, never sent)',
    render(root) {
      const inp = h('input', { type: 'text', placeholder: 'Type a password to test', autocomplete: 'off', spellcheck: 'false', class: 'mono' }), out = h('div', { class: 'panel stack' });
      const COMMON = /^(password|123456|qwerty|letmein|welcome|admin|iloveyou|monkey|dragon|abc123|111111|football|sunshine|princess|master)/i;
      const run = () => {
        const p = inp.value; out.innerHTML = ''; if (!p) return;
        let pool = 0; if (/[a-z]/.test(p)) pool += 26; if (/[A-Z]/.test(p)) pool += 26; if (/\d/.test(p)) pool += 10; if (/[^a-zA-Z\d]/.test(p)) pool += 32;
        let bits = p.length * Math.log2(pool || 1); const issues = [];
        if (COMMON.test(p)) { bits = Math.min(bits, 10); issues.push('Starts with a very common password'); }
        if (/(.)\1{2,}/.test(p)) { bits -= 10; issues.push('Repeated characters'); }
        if (/(?:abc|bcd|cde|123|234|345|456|567|678|789|qwe|wer|asd|zxc)/i.test(p)) { bits -= 8; issues.push('Keyboard or number sequence'); }
        if (/(19|20)\d\d/.test(p)) { bits -= 5; issues.push('Looks like a year'); }
        if (p.length < 12) issues.push('Shorter than 12 characters');
        bits = Math.max(0, bits); const guesses = Math.pow(2, bits), secs = guesses / 1e10;
        const t = secs < 1 ? 'instantly' : secs < 3600 ? Math.round(secs / 60) + ' minutes' : secs < 86400 * 365 ? Math.round(secs / 86400) + ' days' : secs < 3.15e7 * 1e6 ? Math.round(secs / 3.15e7).toLocaleString() + ' years' : 'millions of years';
        const lvl = bits < 30 ? ['Very weak', 'var(--danger)', 15] : bits < 50 ? ['Weak', '#ea580c', 35] : bits < 70 ? ['Okay', '#d97706', 60] : bits < 90 ? ['Strong', 'var(--ok)', 82] : ['Very strong', 'var(--ok)', 100];
        out.append(h('div', { style: 'height:12px;background:var(--surface-2);border-radius:6px;overflow:hidden' }, h('div', { style: `height:100%;width:${lvl[2]}%;background:${lvl[1]}` })), h('p', { style: 'font-size:1.3rem;font-weight:700;margin:0' }, lvl[0]),
          h('p', { class: 'muted' }, `About ${Math.round(bits)} bits. A fast offline attack (10 billion guesses a second) would take ${t}.`), issues.length ? h('ul', {}, issues.map((x) => h('li', {}, x))) : h('p', { class: 'okc' }, 'No obvious patterns.'));
      };
      inp.addEventListener('input', run);
      root.append(h('p', { class: 'muted' }, 'This check runs in the page; what you type is not stored or sent. Still, prefer testing a similar password rather than your real one.'), inp, out);
    },
  });

  register({
    id: 'redact', cat: 'security', name: 'Text Redactor', abbr: '█', keys: 'redact censor hide emails phone numbers card numbers names anonymize text',
    desc: 'Black out emails, phone numbers, card numbers and names',
    render(root, ctx) {
      const ta = ui.textarea({ value: 'Contact Ada Smith at ada@example.com or +44 7700 900123. Card 4242 4242 4242 4242, IP 10.0.0.12.', style: 'font-family:inherit' }), out = ui.output({ style: 'font-family:inherit' }), words = h('input', { type: 'text', placeholder: 'Also hide these words, comma separated (e.g. Ada, Smith)' });
      const o = { email: ui.check('Emails', true), phone: ui.check('Phone numbers', true), card: ui.check('Card numbers', true), ip: ui.check('IP addresses', true), url: ui.check('Links', false), num: ui.check('All numbers', false) };
      let style = 'block';
      const run = () => {
        const mask = (m, label) => style === 'block' ? '█'.repeat(Math.min(12, [...m].length)) : `[${label}]`; let s = ta.value;
        if (o.email.input.checked) s = s.replace(EXTRACT['Email addresses'], (m) => mask(m, 'EMAIL'));
        if (o.url.input.checked) s = s.replace(EXTRACT['Links (URLs)'], (m) => mask(m, 'LINK'));
        if (o.card.input.checked) s = s.replace(/\b(?:\d[ -]?){13,19}\b/g, (m) => mask(m, 'CARD'));
        if (o.ip.input.checked) s = s.replace(EXTRACT['IP addresses'], (m) => mask(m, 'IP'));
        if (o.phone.input.checked) s = s.replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, (m) => mask(m, 'PHONE'));
        if (o.num.input.checked) s = s.replace(/\d+/g, (m) => mask(m, 'NUMBER'));
        for (const w of words.value.split(',').map((x) => x.trim()).filter(Boolean)) s = s.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => mask(m, 'NAME'));
        out.ta.value = s;
      };
      Object.values(o).forEach((c) => c.input.addEventListener('change', run)); [ta, words].forEach((x) => x.addEventListener('input', run));
      root.append(h('div', { class: 'panel stack' }, h('div', { class: 'row' }, Object.values(o)), words, ui.seg([['block', '█████'], ['label', '[LABEL]']], style, (v) => { style = v; run(); })), h('div', { class: 'split' }, ta, out)); W.preloadText(ta, ctx, run); run();
    },
  });

  register({
    id: 'secret', cat: 'security', name: 'Random Key Generator', abbr: 'KEY', keys: 'random string secret key api key token hex base64 generator salt',
    desc: 'Random secret keys and strings: hex, Base64, any characters',
    render(root) {
      const bytes = h('input', { type: 'number', value: 32, min: 4, max: 512 }), chars = h('input', { type: 'text', value: 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789' }), len = h('input', { type: 'number', value: 24, min: 1, max: 1000 }), list = h('div', { class: 'stack' }); let fmt = 'hex';
      const gen = () => {
        list.innerHTML = '';
        for (let k = 0; k < 4; k++) {
          let s; const u8 = crypto.getRandomValues(new Uint8Array(Math.max(1, +bytes.value)));
          if (fmt === 'hex') s = W.hex(u8); else if (fmt === 'b64') s = btoa(String.fromCharCode(...u8)); else if (fmt === 'b64url') s = btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); else { const c = [...new Set(chars.value)]; s = c.length ? Array.from({ length: Math.max(1, +len.value) }, () => c[W.randInt(c.length)]).join('') : ''; }
          list.append(h('div', { class: 'pw' }, h('code', {}, s), ui.btn('Copy', () => copy(s), 'sm')));
        }
      };
      const bW = ui.field('Bytes of randomness', bytes), cW = h('div', { class: 'stack', hidden: true }, ui.field('Characters to use', chars), ui.field('Length', len));
      [bytes, chars, len].forEach((x) => x.addEventListener('input', gen));
      root.append(h('div', { class: 'split' }, h('div', { class: 'panel stack' }, ui.seg([['hex', 'Hex'], ['b64', 'Base64'], ['b64url', 'Base64URL'], ['chars', 'Custom characters']], fmt, (v) => { fmt = v; bW.hidden = v === 'chars'; cW.hidden = v !== 'chars'; gen(); }), bW, cW, ui.btn('Generate', gen, 'primary')), list)); gen();
    },
  });

  const b32 = (s) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', c = s.toUpperCase().replace(/[^A-Z2-7]/g, ''); let bits = '', out = []; for (const ch of c) bits += A.indexOf(ch).toString(2).padStart(5, '0'); for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return new Uint8Array(out); };
  async function totp(secret, { step = 30, digits = 6, algo = 'SHA-1', t = Date.now() } = {}) {
    const key = await crypto.subtle.importKey('raw', b32(secret), { name: 'HMAC', hash: algo }, false, ['sign']), ctr = new DataView(new ArrayBuffer(8)), c = Math.floor(t / 1000 / step);
    ctr.setUint32(0, Math.floor(c / 2 ** 32)); ctr.setUint32(4, c >>> 0);
    const m = new Uint8Array(await crypto.subtle.sign('HMAC', key, ctr.buffer)), o = m[m.length - 1] & 15, v = ((m[o] & 127) << 24 | m[o + 1] << 16 | m[o + 2] << 8 | m[o + 3]) % 10 ** digits;
    return String(v).padStart(digits, '0');
  }
  Workbench.totp = totp;
  register({
    id: 'totp', cat: 'security', name: '2FA Code Generator (TOTP)', abbr: '2FA', keys: 'totp 2fa two factor authenticator code otp google authenticator',
    desc: 'Six-digit login codes from a 2FA secret, like an authenticator app',
    render(root) {
      const sec = h('input', { type: 'text', class: 'mono', placeholder: 'Base32 secret, e.g. JBSWY3DPEHPK3PXP', autocomplete: 'off' }), code = h('div', { style: 'font-size:3rem;font-weight:700;letter-spacing:.15em;font-variant-numeric:tabular-nums;text-align:center' }, '------');
      const bar = h('div', { style: 'height:6px;background:var(--accent);border-radius:3px;transition:width .2s' }), digits = ui.select([['6', '6 digits'], ['8', '8 digits']], '6'), algo = ui.select([['SHA-1', 'SHA-1 (usual)'], ['SHA-256', 'SHA-256'], ['SHA-512', 'SHA-512']], 'SHA-1');
      const tick = async () => {
        if (!code.isConnected) return clearInterval(iv); const left = 30 - (Math.floor(Date.now() / 1000) % 30); bar.style.width = (left / 30 * 100) + '%';
        if (!b32(sec.value).length) { code.textContent = '------'; return; }
        try { code.textContent = await totp(sec.value, { digits: +digits.value, algo: algo.value }); } catch (e) { code.textContent = 'error'; }
      };
      const iv = setInterval(tick, 1000); sec.addEventListener('input', tick);
      root.append(h('div', { class: 'split' }, h('div', { class: 'panel stack' }, ui.field('Secret key', sec), h('div', { class: 'row' }, digits, algo), h('p', { class: 'muted' }, 'Nothing is saved: the secret stays in this tab only. Use it to test a 2FA setup or as a backup on a device you trust.')),
        h('div', { class: 'panel stack' }, code, h('div', { style: 'background:var(--surface-2);border-radius:3px' }, bar), ui.btn('Copy code', () => copy(code.textContent), 'primary')))); tick();
    },
  });

  register({
    id: 'encrypt', cat: 'security', name: 'Text Encryptor', abbr: '🔒', keys: 'encrypt decrypt text password aes secret message cipher',
    desc: 'Lock text with a password (AES-256), and unlock it again',
    render(root) {
      const ta = ui.textarea({ class: 'short', placeholder: 'Text to lock, or locked text to unlock' }), pw = h('input', { type: 'text', placeholder: 'Password', autocomplete: 'off' }), out = ui.output({ class: 'short' }), msg = h('p', { class: 'muted' });
      const keyFrom = async (salt) => crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.value), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const lock = async () => { if (!pw.value) return toast('Enter a password'); const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(salt), new TextEncoder().encode(ta.value))), all = new Uint8Array(28 + ct.length); all.set(salt); all.set(iv, 16); all.set(ct, 28);
        let s = ''; for (const b of all) s += String.fromCharCode(b); out.ta.value = 'WB1:' + btoa(s); msg.className = 'okc'; msg.textContent = 'Locked. Anyone with the password can unlock it here.'; };
      const unlock = async () => { try { const raw = atob(ta.value.trim().replace(/^WB1:/, '')), u8 = Uint8Array.from(raw, (c) => c.charCodeAt(0));
        out.ta.value = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.slice(16, 28) }, await keyFrom(u8.slice(0, 16)), u8.slice(28))); msg.className = 'okc'; msg.textContent = 'Unlocked.'; }
        catch (e) { out.ta.value = ''; msg.className = 'err'; msg.textContent = 'Wrong password, or the text was changed.'; } };
      root.append(ta, h('div', { class: 'row' }, h('div', { class: 'grow' }, pw), ui.btn('Lock', lock, 'primary'), ui.btn('Unlock', unlock)), msg, out,
        h('p', { class: 'muted' }, 'AES-256-GCM with a key from your password (PBKDF2, 250,000 rounds). If you lose the password the text cannot be recovered.'));
    },
  });
})();
