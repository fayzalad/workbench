/* Workbench shared helpers (no libraries): ZIP read/write, CRC32, CSV, WAV, GIF encoder, YAML, math parser,
   Markdown, SVG charts. Exposed as Workbench.lib. */
(function () {
  'use strict';
  const lib = {};

  // ---------- CRC32 ----------
  const CRC = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
  lib.crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

  async function streamBytes(u8, stream) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer()); }
  lib.canDeflate = typeof CompressionStream !== 'undefined';

  // ---------- ZIP ----------
  // files: [{name, data: Uint8Array|Blob|string, date?}]  -> Blob
  lib.zip = async (files) => {
    const enc = new TextEncoder(), parts = [], central = []; let offset = 0;
    for (const f of files) {
      let data = f.data;
      if (typeof data === 'string') data = enc.encode(data);
      else if (data instanceof Blob) data = new Uint8Array(await data.arrayBuffer());
      const name = enc.encode(f.name), crc = lib.crc32(data);
      let method = 0, comp = data;
      if (lib.canDeflate && data.length > 64) {
        try { const d = await streamBytes(data, new CompressionStream('deflate-raw')); if (d.length < data.length) { comp = d; method = 8; } } catch (e) { /* store */ }
      }
      const dt = f.date || new Date();
      const time = (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1);
      const date = ((Math.max(1980, dt.getFullYear()) - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate();
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
      lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true); lh.setUint32(18, comp.length, true);
      lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, comp);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true);
      ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true); ch.setUint32(20, comp.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + comp.length;
    }
    const cdSize = central.reduce((s, p) => s + p.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  };
  // -> [{name, size, csize, method, dir, read(): Promise<Uint8Array>}]
  lib.unzip = (buf) => {
    const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Not a ZIP file (no end record found)');
    const count = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    if (p === 0xffffffff) throw new Error('ZIP64 archives are not supported');
    const dec = new TextDecoder(), out = [];
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Damaged ZIP directory');
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const flags = dv.getUint16(p + 8, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      out.push({
        name, size, csize, method, dir: name.endsWith('/'), encrypted: !!(flags & 1),
        async read() {
          if (flags & 1) throw new Error('This file is password-protected');
          const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
          const raw = u8.slice(start, start + csize);
          if (method === 0) return raw;
          if (method === 8) return streamBytes(raw, new DecompressionStream('deflate-raw'));
          throw new Error('Unsupported compression method ' + method);
        },
      });
    }
    return out;
  };

  // ---------- CSV ----------
  lib.csvDetect = (text) => {
    const line = text.split(/\r?\n/).slice(0, 5).join('\n');
    let best = ',', n = -1;
    for (const d of [',', ';', '\t', '|']) { const c = line.split(d).length; if (c > n) { n = c; best = d; } }
    return best;
  };
  lib.csvParse = (text, delim) => {
    delim = delim || lib.csvDetect(text);
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"' && f === '') q = true;
      else if (c === delim) { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    if (rows.length && rows[0].length && rows[0][0].charCodeAt(0) === 0xfeff) rows[0][0] = rows[0][0].slice(1);
    return rows;
  };
  lib.csvStringify = (rows, delim = ',') => rows.map((r) => r.map((v) => {
    v = v == null ? '' : String(v);
    return /["\r\n]/.test(v) || v.includes(delim) || /^\s|\s$/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(delim)).join('\r\n');

  // ---------- WAV ----------
  lib.wav = (ab, from = 0, to = ab.length) => {
    const ch = ab.numberOfChannels, n = Math.max(0, to - from), sr = ab.sampleRate;
    const dv = new DataView(new ArrayBuffer(44 + n * ch * 2));
    const s = (o, t) => [...t].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
    s(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); s(8, 'WAVE'); s(12, 'fmt '); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true);
    dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); s(36, 'data'); dv.setUint32(40, n * ch * 2, true);
    const data = []; for (let c = 0; c < ch; c++) data.push(ab.getChannelData(c));
    let o = 44;
    for (let i = from; i < to; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, data[c][i])); dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
    return new Blob([dv.buffer], { type: 'audio/wav' });
  };
  lib.audioCtx = () => { const C = window.AudioContext || window.webkitAudioContext; return new C(); };
  lib.decodeAudio = async (file) => {
    const ctx = lib.audioCtx();
    try { return await ctx.decodeAudioData(await file.arrayBuffer()); } finally { ctx.close && ctx.close(); }
  };
  lib.drawWave = (canvas, ab, color, sel) => {
    const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, d = ab.getChannelData(0), step = Math.max(1, Math.floor(d.length / W));
    g.clearRect(0, 0, W, H);
    if (sel) { g.fillStyle = color + '33'; g.fillRect(sel[0] * W, 0, (sel[1] - sel[0]) * W, H); }
    g.fillStyle = color;
    for (let x = 0; x < W; x++) {
      let mn = 1, mx = -1; const s = x * step;
      for (let i = 0; i < step; i += Math.ceil(step / 200)) { const v = d[s + i] || 0; if (v < mn) mn = v; if (v > mx) mx = v; }
      g.fillRect(x, (1 - mx) * H / 2, 1, Math.max(1, (mx - mn) * H / 2));
    }
  };

  // ---------- GIF encoder (LZW, global 252-colour palette, ordered dithering) ----------
  const PAL = new Uint8Array(768);
  for (let r = 0; r < 6; r++) for (let g = 0; g < 7; g++) for (let b = 0; b < 6; b++) {
    const i = (r * 42 + g * 6 + b) * 3; PAL[i] = Math.round(r * 51); PAL[i + 1] = Math.round(g * 42.5); PAL[i + 2] = Math.round(b * 51);
  }
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.5);
  lib.gifIndex = (rgba, w, h, dither = true) => {
    const out = new Uint8Array(w * h);
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
      const t = dither ? BAYER[(y & 3) * 4 + (x & 3)] : 0, q = p * 4;
      const r = Math.min(5, Math.max(0, Math.round(rgba[q] / 51 + t))), g = Math.min(6, Math.max(0, Math.round(rgba[q + 1] / 42.5 + t))), b = Math.min(5, Math.max(0, Math.round(rgba[q + 2] / 51 + t)));
      out[p] = r * 42 + g * 6 + b;
    }
    return out;
  };
  function lzw(idx) {
    const out = []; let cur = 0, bits = 0, size = 9, next = 258; const table = new Map();
    const emit = (c) => { cur |= c << bits; bits += size; while (bits >= 8) { out.push(cur & 255); cur >>>= 8; bits -= 8; } };
    emit(256);
    let prefix = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = prefix * 256 + k, v = table.get(key);
      if (v !== undefined) { prefix = v; continue; }
      emit(prefix);
      if (next === 4096) { emit(256); next = 258; size = 9; table.clear(); }
      else { if (next >= (1 << size)) size++; table.set(key, next++); }
      prefix = k;
    }
    emit(prefix); emit(257);
    if (bits > 0) out.push(cur & 255);
    return out;
  }
  // frames: [{idx: Uint8Array, delay: ms}]
  lib.gif = (frames, w, h, loop = true) => {
    const b = [], w16 = (v) => b.push(v & 255, (v >> 8) & 255);
    for (const c of 'GIF89a') b.push(c.charCodeAt(0));
    w16(w); w16(h); b.push(0xf7, 0, 0); for (const v of PAL) b.push(v);
    if (loop) { b.push(0x21, 0xff, 0x0b); for (const c of 'NETSCAPE2.0') b.push(c.charCodeAt(0)); b.push(3, 1, 0, 0, 0); }
    const parts = [new Uint8Array(b)];
    for (const f of frames) {
      const hd = [0x21, 0xf9, 4, 0x04, 0, 0, 0, 0, 0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0, 8];
      const cs = Math.round((f.delay || 100) / 10); hd[4] = cs & 255; hd[5] = cs >> 8;
      const data = lzw(f.idx), blocks = [];
      for (let i = 0; i < data.length; i += 255) { const n = Math.min(255, data.length - i); blocks.push(n, ...data.slice(i, i + n)); }
      blocks.push(0);
      parts.push(new Uint8Array(hd), new Uint8Array(blocks));
    }
    parts.push(new Uint8Array([0x3b]));
    return new Blob(parts, { type: 'image/gif' });
  };

  // ---------- YAML (common subset) ----------
  lib.yamlStringify = (v) => {
    const sc = (x) => {
      if (x === null || x === undefined) return 'null';
      if (typeof x === 'number' || typeof x === 'boolean') return String(x);
      const s = String(x);
      return s === '' || /^[\s\-?:,\[\]{}#&*!|>'"%@`]|[:#]\s|\s$|^(true|false|null|yes|no|on|off|~)$/i.test(s) || /\n/.test(s) || !isNaN(+s) ? JSON.stringify(s) : s;
    };
    const walk = (x, ind) => {
      const pad = ' '.repeat(ind);
      if (Array.isArray(x)) {
        if (!x.length) return '[]';
        return x.map((it) => {
          if (it && typeof it === 'object' && !Array.isArray(it) && Object.keys(it).length) {
            const inner = walk(it, ind + 2).split('\n'); inner[0] = inner[0].trimStart(); return pad + '- ' + inner.join('\n');
          }
          return pad + '- ' + (it && typeof it === 'object' ? walk(it, ind + 2).trimStart() : sc(it));
        }).join('\n');
      }
      if (x && typeof x === 'object') {
        const ks = Object.keys(x); if (!ks.length) return '{}';
        return ks.map((k) => {
          const val = x[k], key = pad + sc(k) + ':';
          if (val && typeof val === 'object' && (Array.isArray(val) ? val.length : Object.keys(val).length)) return key + '\n' + walk(val, Array.isArray(val) ? ind : ind + 2);
          return key + ' ' + (val && typeof val === 'object' ? (Array.isArray(val) ? '[]' : '{}') : sc(val));
        }).join('\n');
      }
      return pad + sc(x);
    };
    return walk(v, 0) + '\n';
  };
  lib.yamlParse = (text) => {
    const lines = [];
    text.split(/\r?\n/).forEach((raw, n) => {
      if (/^\s*(#.*)?$/.test(raw) || /^(---|\.\.\.)\s*$/.test(raw)) { lines.push({ blank: true, raw, n }); return; }
      lines.push({ ind: raw.match(/^ */)[0].length, t: raw.trim(), raw, n });
    });
    const strip = (s) => { let q = null; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd(); } return s; };
    const scalar = (s) => {
      s = strip(s).trim();
      if (s === '' || s === '~' || s === 'null') return null;
      if (s[0] === '"') return JSON.parse(s);
      if (s[0] === "'") return s.slice(1, -1).replace(/''/g, "'");
      if (s[0] === '[' || s[0] === '{') return flow(s);
      if (/^(true|yes|on)$/i.test(s)) return true;
      if (/^(false|no|off)$/i.test(s)) return false;
      if (/^[-+]?(\d[\d_]*)(\.\d+)?([eE][-+]?\d+)?$/.test(s)) return +s.replace(/_/g, '');
      if (/^0x[0-9a-f]+$/i.test(s)) return parseInt(s, 16);
      return s;
    };
    const flow = (s) => {
      let i = 0;
      const ws = () => { while (/\s/.test(s[i])) i++; };
      const val = () => {
        ws();
        if (s[i] === '[') { i++; const a = []; ws(); if (s[i] === ']') { i++; return a; } for (;;) { a.push(val()); ws(); if (s[i] === ',') { i++; continue; } if (s[i] === ']') { i++; return a; } throw new Error('Bad flow list'); } }
        if (s[i] === '{') { i++; const o = {}; ws(); if (s[i] === '}') { i++; return o; } for (;;) { const k = atom(true); ws(); if (s[i] !== ':') throw new Error('Expected : in flow map'); i++; o[k] = val(); ws(); if (s[i] === ',') { i++; continue; } if (s[i] === '}') { i++; return o; } throw new Error('Bad flow map'); } }
        return atom(false);
      };
      const atom = (isKey) => {
        ws();
        if (s[i] === '"' || s[i] === "'") { const q = s[i]; let j = i + 1; while (j < s.length && (s[j] !== q || (q === '"' && s[j - 1] === '\\'))) j++; const r = scalar(s.slice(i, j + 1)); i = j + 1; return r; }
        let j = i; while (j < s.length && !(/[,\]}]/.test(s[j])) && !(isKey && s[j] === ':')) j++;
        const r = s.slice(i, j).trim(); i = j; return isKey ? r : scalar(r);
      };
      const r = val(); return r;
    };
    let p = 0;
    const skip = () => { while (p < lines.length && lines[p].blank) p++; };
    const block = (ind) => {
      skip(); if (p >= lines.length) return null;
      const L = lines[p];
      if (L.t.startsWith('- ') || L.t === '-') {
        const arr = [];
        while (p < lines.length) {
          skip(); const l = lines[p]; if (!l || l.ind !== L.ind || !(l.t.startsWith('- ') || l.t === '-')) break;
          const rest = l.t.slice(1).trim();
          if (!rest) { p++; arr.push(block(l.ind + 1)); }
          else if (/^[^'"\[{][^:]*:(\s|$)/.test(rest) || /^["'][^"']*["']:(\s|$)/.test(rest)) {
            // "- key: v" starts a map indented at dash + 2
            lines[p] = { ind: l.ind + 2, t: rest, n: l.n }; arr.push(block(l.ind + 2));
          } else { p++; arr.push(scalar(rest)); }
        }
        return arr;
      }
      const m = /^(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|([^:]+?)):(?:\s+(.*))?$/.exec(L.t);
      if (m) {
        const obj = {};
        while (p < lines.length) {
          skip(); const l = lines[p]; if (!l || l.ind !== L.ind) { if (l && l.ind > L.ind) throw new Error(`Unexpected indent on line ${l.n + 1}`); break; }
          const mm = /^(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|([^:]+?)):(?:\s+(.*))?$/.exec(l.t);
          if (!mm) throw new Error(`Cannot read line ${l.n + 1}: ${l.t}`);
          const key = mm[1] !== undefined ? JSON.parse('"' + mm[1] + '"') : mm[2] !== undefined ? mm[2] : mm[3].trim();
          const rest = mm[4] !== undefined ? strip(mm[4]).trim() : '';
          p++;
          if (rest === '|' || rest === '>' || /^[|>][-+]?$/.test(rest)) {
            const out = []; let bi = null;
            while (p < lines.length && (lines[p].blank || lines[p].ind > l.ind)) { const r = lines[p].raw; if (bi === null && r.trim()) bi = r.match(/^ */)[0].length; out.push(r.slice(bi || 0)); p++; }
            while (out.length && !out[out.length - 1].trim()) out.pop();
            obj[key] = rest[0] === '|' ? out.join('\n') + (rest.endsWith('-') ? '' : '\n') : out.join(' ').replace(/\s+/g, ' ').trim() + (rest.endsWith('-') ? '' : '\n');
          } else if (rest === '') {
            skip(); const nl = lines[p];
            obj[key] = nl && (nl.ind > l.ind || (nl.ind === l.ind && nl.t.startsWith('-'))) ? block(nl.ind) : null;
          } else obj[key] = scalar(rest);
        }
        return obj;
      }
      p++; return scalar(L.t);
    };
    const r = block(0); skip();
    if (p < lines.length) throw new Error(`Cannot read line ${lines[p].n + 1}: ${lines[p].t}`);
    return r;
  };

  // ---------- math expression parser (no eval) ----------
  lib.calc = (src, { deg = false, vars = {} } = {}) => {
    const toks = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi').replace(/√/g, 'sqrt').match(/\d*\.?\d+(?:e[-+]?\d+)?|[a-z_]\w*|\*\*|[-+*/^%(),!]|\S/gi) || [];
    let i = 0;
    const peek = () => toks[i], take = () => toks[i++];
    const fact = (n) => { if (n < 0 || n !== Math.floor(n)) throw new Error('Factorial needs a whole number'); if (n > 170) return Infinity; let r = 1; for (let k = 2; k <= n; k++) r *= k; return r; };
    const tr = (f) => (x) => f(deg ? x * Math.PI / 180 : x), itr = (f) => (x) => deg ? f(x) * 180 / Math.PI : f(x);
    const F = { sin: tr(Math.sin), cos: tr(Math.cos), tan: tr(Math.tan), asin: itr(Math.asin), acos: itr(Math.acos), atan: itr(Math.atan),
      sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, sqrt: Math.sqrt, cbrt: Math.cbrt, ln: Math.log, log: Math.log10, log2: Math.log2, abs: Math.abs,
      exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round, fact, min: Math.min, max: Math.max, pow: Math.pow, nCr: (n, r) => fact(n) / (fact(r) * fact(n - r)), nPr: (n, r) => fact(n) / fact(n - r) };
    const C = Object.assign({ pi: Math.PI, e: Math.E, tau: Math.PI * 2, phi: (1 + Math.sqrt(5)) / 2 }, vars);
    const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') v = take() === '+' ? v + term() : v - term(); return v; };
    const term = () => {
      let v = unary();
      for (;;) {
        const t = peek();
        if (t === '*' || t === '/' || t === '%') { take(); const r = unary(); v = t === '*' ? v * r : t === '/' ? v / r : v % r; }
        else if (t === '(' || (t && /^[a-z\d.]/i.test(t))) v *= unary(); // implicit multiply: 2pi, 3(4)
        else return v;
      }
    };
    const unary = () => { if (peek() === '-') { take(); return -unary(); } if (peek() === '+') { take(); return unary(); } return power(); };
    const power = () => { const b = postfix(); if (peek() === '^' || peek() === '**') { take(); return Math.pow(b, unary()); } return b; };
    const postfix = () => { let v = primary(); while (peek() === '!') { take(); v = fact(v); } return v; };
    const primary = () => {
      const t = take();
      if (t === undefined) throw new Error('Expression ends too early');
      if (t === '(') { const v = expr(); if (take() !== ')') throw new Error('Missing )'); return v; }
      if (/^\d|^\./.test(t)) return parseFloat(t);
      const k = t.toLowerCase() === 'ncr' ? 'nCr' : t.toLowerCase() === 'npr' ? 'nPr' : t.toLowerCase();
      if (F[k]) {
        if (take() !== '(') throw new Error(`${t} needs brackets, like ${t}(2)`);
        const args = [expr()]; while (peek() === ',') { take(); args.push(expr()); }
        if (take() !== ')') throw new Error('Missing )');
        return F[k](...args);
      }
      if (k in C) return C[k];
      throw new Error(`Unknown "${t}"`);
    };
    const v = expr();
    if (i < toks.length) throw new Error(`Unexpected "${toks[i]}"`);
    return v;
  };

  // ---------- Markdown (safe: everything escaped, links http/https/mailto only) ----------
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  lib.esc = esc;
  const inline = (s) => {
    const codes = [];
    s = esc(s).replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, a, u) => /^(https?:|data:image\/)/i.test(u) ? `<img alt="${a}" src="${u}">` : m)
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => /^(https?:|mailto:|#)/i.test(u) ? `<a href="${u}" target="_blank" rel="noopener">${t}</a>` : t)
      .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (m, a, b) => `<strong>${a || b}</strong>`)
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>').replace(/(^|\W)_([^_\s][^_]*)_(?=\W|$)/g, '$1<em>$2</em>')
      .replace(/~~([^~]+)~~/g, '<del>$1</del>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    return s.replace(/\u0000(\d+)\u0000/g, (m, n) => `<code>${codes[n]}</code>`);
  };
  lib.markdown = (src) => {
    const L = src.replace(/\r\n?/g, '\n').split('\n'), out = []; let i = 0;
    while (i < L.length) {
      const l = L[i];
      if (/^```/.test(l)) { const lang = l.slice(3).trim(); const buf = []; i++; while (i < L.length && !/^```/.test(L[i])) buf.push(L[i++]); i++; out.push(`<pre><code${lang ? ` data-lang="${esc(lang)}"` : ''}>${esc(buf.join('\n'))}</code></pre>`); continue; }
      let m;
      if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if (/^>/.test(l)) { const buf = []; while (i < L.length && /^>/.test(L[i])) buf.push(L[i++].replace(/^>\s?/, '')); out.push(`<blockquote>${lib.markdown(buf.join('\n'))}</blockquote>`); continue; }
      if (/^\|.*\|\s*$/.test(l) && /^\|?\s*:?-+/.test(L[i + 1] || '')) {
        const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const head = cells(l); i += 2; const rows = [];
        while (i < L.length && /^\|/.test(L[i])) rows.push(cells(L[i++]));
        out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
        continue;
      }
      if ((m = /^(\s*)([-*+]|\d+[.)])\s+/.exec(l))) {
        const ordered = /\d/.test(m[2]), items = [];
        while (i < L.length && /^\s*([-*+]|\d+[.)])\s+/.test(L[i])) {
          let t = L[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, '');
          const task = /^\[([ xX])\]\s+/.exec(t);
          if (task) t = `<input type="checkbox" disabled${task[1] !== ' ' ? ' checked' : ''}> ` + inline(t.slice(task[0].length)); else t = inline(t);
          items.push(`<li>${t}</li>`);
        }
        out.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`); continue;
      }
      if (!l.trim()) { i++; continue; }
      const buf = []; while (i < L.length && L[i].trim() && !/^(#{1,6}\s|```|>|\s*([-*+]|\d+[.)])\s+|\|)/.test(L[i])) buf.push(L[i++]);
      if (!buf.length) buf.push(L[i++]);
      out.push(`<p>${buf.map(inline).join('<br>')}</p>`);
    }
    return out.join('\n');
  };

  // ---------- SVG charts ----------
  lib.chart = (type, labels, values, { color = '#0f766e', w = 720, h = 360, ink = '#666' } = {}) => {
    const e = (s) => esc(String(s));
    if (type === 'pie') {
      const tot = values.reduce((a, b) => a + Math.max(0, b), 0) || 1, cx = h / 2, cy = h / 2, r = h / 2 - 10; let a = -Math.PI / 2, s = '';
      const cols = ['#0ea5e9', '#a855f7', '#f97316', '#22c55e', '#ec4899', '#eab308', '#14b8a6', '#6366f1', '#ef4444', '#84cc16'];
      values.forEach((v, i) => {
        const f = Math.max(0, v) / tot, b = a + f * Math.PI * 2, large = f > .5 ? 1 : 0;
        const p = f >= .9999 ? `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0` : `M${cx},${cy}L${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}A${r},${r} 0 ${large} 1 ${cx + r * Math.cos(b)},${cy + r * Math.sin(b)}Z`;
        s += `<path d="${p}" fill="${cols[i % cols.length]}"/>`;
        if (i < 14) s += `<rect x="${h + 20}" y="${16 + i * 22}" width="12" height="12" rx="2" fill="${cols[i % cols.length]}"/><text x="${h + 38}" y="${27 + i * 22}" font-size="13" fill="${ink}">${e(labels[i]).slice(0, 28)} (${(f * 100).toFixed(1)}%)</text>`;
        a = b;
      });
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" font-family="system-ui,sans-serif">${s}</svg>`;
    }
    const pl = 56, pb = 60, pt = 14, pr = 10, iw = w - pl - pr, ih = h - pt - pb;
    const max = Math.max(0, ...values), min = Math.min(0, ...values), span = (max - min) || 1;
    const y = (v) => pt + ih - (v - min) / span * ih;
    let s = '';
    for (let k = 0; k <= 4; k++) { const v = min + span * k / 4; s += `<line x1="${pl}" x2="${w - pr}" y1="${y(v)}" y2="${y(v)}" stroke="${ink}" stroke-opacity=".2"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="${ink}">${+v.toPrecision(4)}</text>`; }
    const n = values.length, bw = iw / Math.max(1, n), every = Math.ceil(n / 24);
    if (type === 'line') s += `<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${values.map((v, i) => `${pl + bw * (i + .5)},${y(v)}`).join(' ')}"/>`;
    values.forEach((v, i) => {
      if (type === 'bar') s += `<rect x="${pl + bw * i + bw * .12}" y="${Math.min(y(v), y(0))}" width="${bw * .76}" height="${Math.abs(y(v) - y(0))}" fill="${color}" rx="2"/>`;
      if (i % every === 0) s += `<text transform="translate(${pl + bw * (i + .5)},${h - pb + 14}) rotate(35)" font-size="11" fill="${ink}">${e(labels[i]).slice(0, 14)}</text>`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" font-family="system-ui,sans-serif">${s}</svg>`;
  };
  lib.svgToPng = (svg, w, h, bg = '#ffffff') => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h); c.toBlob(res, 'image/png'); };
    img.onerror = () => rej(new Error('Could not draw the chart'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });

  // ---------- pdf-lib loader ----------
  let pdfP = null;
  lib.pdf = () => pdfP || (pdfP = new Promise((res, rej) => {
    if (window.PDFLib) return res(window.PDFLib);
    const s = document.createElement('script'); s.src = 'vendor/pdf-lib.min.js';
    s.onload = () => res(window.PDFLib); s.onerror = () => { pdfP = null; rej(new Error('Could not load the PDF engine')); };
    document.head.append(s);
  }));
  lib.parseRanges = (str, max) => {
    const out = [];
    for (const part of str.split(/[,;\s]+/).filter(Boolean)) {
      const m = /^(\d+)?\s*-\s*(\d+)?$/.exec(part);
      if (m) { const a = +(m[1] || 1), b = +(m[2] || max); if (a < 1 || b > max || a > b) throw new Error(`Range "${part}" is outside 1-${max}`); const r = []; for (let k = a; k <= b; k++) r.push(k); out.push(r); }
      else if (/^\d+$/.test(part)) { const k = +part; if (k < 1 || k > max) throw new Error(`Page ${k} does not exist (1-${max})`); out.push([k]); }
      else throw new Error(`Cannot read "${part}"`);
    }
    return out;
  };

  window.Workbench.lib = lib;
})();
