/* Media (audio, video, GIF, recording) and Social (post sizes, limits, captions) tools. */
(function () {
  'use strict';
  const W = Workbench, { h, ui, fmtBytes, toast, copy, download, debounce, baseName, register, lib } = W;
  const fmtT = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}`; };
  const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#0f766e';

  // ======================= AUDIO =======================
  function audioTool(root, ctx, { accept = 'audio/*', label = 'Drop an audio file', build }) {
    const panel = h('div', { class: 'panel stack', hidden: true });
    const load = async (fs) => {
      panel.hidden = false; panel.innerHTML = ''; panel.append(h('p', { class: 'muted' }, 'Decoding…'));
      try { const ab = await lib.decodeAudio(fs[0]); panel.innerHTML = ''; build(panel, ab, fs[0]); }
      catch (e) { panel.innerHTML = ''; panel.append(h('p', { class: 'err' }, 'Could not decode this file. Try MP3, WAV, OGG, M4A or a video with sound.')); }
    };
    root.append(ui.drop({ accept, label, onFiles: load, compact: true }), panel);
    if (ctx.files) load(ctx.files);
  }
  function player(blob) { const u = URL.createObjectURL(blob); return h('audio', { controls: true, src: u, style: 'width:100%' }); }
  function process(ab, { start = 0, end = ab.duration, gain = 1, fadeIn = 0, fadeOut = 0, normalize = false }) {
    const sr = ab.sampleRate, a = Math.floor(start * sr), b = Math.min(ab.length, Math.floor(end * sr)), n = Math.max(1, b - a);
    const out = new AudioBuffer({ length: n, numberOfChannels: ab.numberOfChannels, sampleRate: sr });
    let peak = 0;
    for (let c = 0; c < ab.numberOfChannels; c++) { const s = ab.getChannelData(c).subarray(a, b); for (let i = 0; i < s.length; i++) peak = Math.max(peak, Math.abs(s[i])); }
    const g = normalize && peak > 0 ? 0.98 / peak : gain, fi = fadeIn * sr, fo = fadeOut * sr;
    for (let c = 0; c < ab.numberOfChannels; c++) {
      const s = ab.getChannelData(c), d = out.getChannelData(c);
      for (let i = 0; i < n; i++) { let v = s[a + i] * g; if (i < fi) v *= i / fi; if (i > n - fo) v *= (n - i) / fo; d[i] = v; }
    }
    return out;
  }
  register({
    id: 'audio-trim', cat: 'media', name: 'Audio Trimmer', abbr: '✂', keys: 'cut trim audio mp3 wav ringtone clip fade',
    desc: 'Cut a section of audio, add fades, save as WAV',
    render(root, ctx) {
      audioTool(root, ctx, { build(p, ab, file) {
        const cv = h('canvas', { width: 1000, height: 140, style: 'width:100%;height:120px;background:var(--bg);border-radius:8px' });
        const s = h('input', { type: 'number', step: 0.01, min: 0, max: ab.duration, value: 0 }), e = h('input', { type: 'number', step: 0.01, min: 0, max: ab.duration, value: +ab.duration.toFixed(2) });
        const fi = h('input', { type: 'number', step: 0.1, min: 0, value: 0 }), fo = h('input', { type: 'number', step: 0.1, min: 0, value: 0 }), res = h('div', { class: 'stack' });
        const draw = () => lib.drawWave(cv, ab, accent(), [s.value / ab.duration, e.value / ab.duration]);
        [s, e].forEach((x) => x.addEventListener('input', draw));
        let dragFrom = null;
        cv.addEventListener('pointerdown', (ev) => { const r = cv.getBoundingClientRect(); dragFrom = (ev.clientX - r.left) / r.width * ab.duration; cv.setPointerCapture(ev.pointerId); });
        cv.addEventListener('pointermove', (ev) => { if (dragFrom == null) return; const r = cv.getBoundingClientRect(); const t = Math.min(ab.duration, Math.max(0, (ev.clientX - r.left) / r.width * ab.duration)); s.value = Math.min(dragFrom, t).toFixed(2); e.value = Math.max(dragFrom, t).toFixed(2); draw(); });
        cv.addEventListener('pointerup', () => { dragFrom = null; });
        p.append(h('p', { class: 'muted' }, `${file.name} · ${fmtT(ab.duration)} · ${ab.sampleRate} Hz · ${ab.numberOfChannels} channel${ab.numberOfChannels > 1 ? 's' : ''}. Drag on the wave to pick a part.`), cv,
          h('div', { class: 'grid' }, ui.field('Start (s)', s), ui.field('End (s)', e), ui.field('Fade in (s)', fi), ui.field('Fade out (s)', fo)),
          ui.btn('Cut', () => {
            const out = process(ab, { start: +s.value, end: +e.value, fadeIn: +fi.value, fadeOut: +fo.value }); const blob = lib.wav(out);
            res.innerHTML = ''; res.append(player(blob), h('p', { class: 'muted' }, `${fmtT(out.duration)} · ${fmtBytes(blob.size)} WAV`), ui.btn('Download WAV', () => download(blob, baseName(file.name) + '-cut.wav'), 'primary'));
          }, 'primary'), res);
        draw();
      } });
    },
  });

  register({
    id: 'audio-volume', cat: 'media', name: 'Change Audio Volume', abbr: '🔊', keys: 'louder quieter volume normalize boost gain audio',
    desc: 'Make audio louder or quieter, or normalize it',
    render(root, ctx) {
      audioTool(root, ctx, { build(p, ab, file) {
        const g = h('input', { type: 'range', min: -24, max: 24, value: 6, step: 1 }), gl = h('b', {}, '+6 dB'), norm = ui.check('Normalize (as loud as possible without clipping)', false), res = h('div', { class: 'stack' });
        g.addEventListener('input', () => { gl.textContent = (g.value > 0 ? '+' : '') + g.value + ' dB'; });
        p.append(h('p', { class: 'muted' }, `${file.name} · ${fmtT(ab.duration)}`), ui.field(h('span', {}, 'Change ', gl), g), norm,
          ui.btn('Apply', () => { const blob = lib.wav(process(ab, { gain: Math.pow(10, g.value / 20), normalize: norm.input.checked })); res.innerHTML = ''; res.append(player(blob), ui.btn('Download WAV', () => download(blob, baseName(file.name) + '-volume.wav'), 'primary')); }, 'primary'), res);
      } });
    },
  });

  register({
    id: 'audio-info', cat: 'media', name: 'Audio Inspector & Waveform', abbr: '∿', keys: 'audio info duration sample rate waveform image',
    desc: 'Duration, sample rate, loudness and a waveform image',
    render(root, ctx) {
      audioTool(root, ctx, { build(p, ab, file) {
        let peak = 0, sq = 0; const d = ab.getChannelData(0);
        for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sq += d[i] * d[i]; }
        const db = (x) => x > 0 ? (20 * Math.log10(x)).toFixed(1) + ' dBFS' : '−∞';
        const cv = h('canvas', { width: 1600, height: 300, style: 'width:100%;height:auto;background:#fff;border-radius:8px' });
        const color = h('input', { type: 'color', value: '#0f766e' });
        const draw = () => { const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1600, 300); const tmp = h('canvas', { width: 1600, height: 300 }); lib.drawWave(tmp, ab, color.value); g.drawImage(tmp, 0, 0); };
        color.addEventListener('input', draw);
        p.append(h('table', { class: 'kv' }, [['File', file.name], ['Size', fmtBytes(file.size)], ['Type', file.type || '?'], ['Duration', fmtT(ab.duration)], ['Sample rate', ab.sampleRate + ' Hz'], ['Channels', ab.numberOfChannels], ['Peak', db(peak)], ['Average (RMS)', db(Math.sqrt(sq / d.length))]]
          .map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v)))), cv, h('div', { class: 'row' }, ui.field('Colour', color), ui.btn('Download waveform PNG', () => cv.toBlob((b) => download(b, baseName(file.name) + '-waveform.png')), 'primary')));
        draw();
      } });
    },
  });

  // ======================= VIDEO =======================
  function videoTool(root, ctx, build) {
    const panel = h('div', { class: 'panel stack', hidden: true });
    const load = (fs) => {
      const v = h('video', { src: URL.createObjectURL(fs[0]), controls: true, playsinline: true, muted: true, preload: 'auto', style: 'width:100%;max-height:420px;background:#000;border-radius:8px' });
      panel.hidden = false; panel.innerHTML = ''; panel.append(v, h('p', { class: 'muted' }, 'Loading video…'));
      v.addEventListener('loadedmetadata', () => { panel.lastChild.textContent = `${fs[0].name} · ${fmtT(v.duration)} · ${v.videoWidth}×${v.videoHeight} · ${fmtBytes(fs[0].size)}`; build(panel, v, fs[0]); }, { once: true });
      v.addEventListener('error', () => { panel.lastChild.className = 'err'; panel.lastChild.textContent = 'This browser cannot play that video format.'; }, { once: true });
    };
    root.append(ui.drop({ accept: 'video/*', label: 'Drop a video', onFiles: load, compact: true }), panel);
    if (ctx.files) load(ctx.files);
  }
  const seek = (v, t) => new Promise((r) => { v.addEventListener('seeked', r, { once: true }); v.currentTime = Math.min(Math.max(0, t), Math.max(0, v.duration - 0.001)); });
  const grab = (v, w = v.videoWidth, hh = v.videoHeight) => { const c = h('canvas', { width: w, height: hh }); c.getContext('2d').drawImage(v, 0, 0, w, hh); return c; };

  register({
    id: 'video-frames', cat: 'media', name: 'Video Frame Extractor', abbr: '▣', keys: 'video screenshot frame still image capture extract',
    desc: 'Save the current frame, or one every few seconds',
    render(root, ctx) {
      videoTool(root, ctx, (p, v, file) => {
        const every = h('input', { type: 'number', min: 0.1, step: 0.1, value: 1 }), fmt = ui.seg([['image/png', 'PNG'], ['image/jpeg', 'JPEG']], 'image/png'), res = h('p', { class: 'muted' });
        p.append(h('div', { class: 'row' }, ui.btn('Save this frame', async () => download(await W.toBlob(grab(v), fmt.value, 0.92), `${baseName(file.name)}-${v.currentTime.toFixed(2)}s.${fmt.value === 'image/png' ? 'png' : 'jpg'}`), 'primary'), fmt),
          h('div', { class: 'row' }, h('div', { style: 'width:160px' }, ui.field('Every N seconds', every)), ui.btn('Save all as ZIP', async (e) => {
            const btn = e.currentTarget; btn.disabled = true; v.pause(); const files = [], step = Math.max(0.1, +every.value);
            const count = Math.floor(v.duration / step) + 1; if (count > 600) { toast('That is over 600 frames; use a bigger gap'); btn.disabled = false; return; }
            for (let t = 0, k = 0; t <= v.duration; t += step, k++) { await seek(v, t); res.textContent = `Frame ${k + 1} of ${count}`; files.push({ name: `frame-${String(k + 1).padStart(4, '0')}-${t.toFixed(1)}s.${fmt.value === 'image/png' ? 'png' : 'jpg'}`, data: await W.toBlob(grab(v), fmt.value, 0.9) }); }
            download(await lib.zip(files), baseName(file.name) + '-frames.zip'); res.textContent = `${files.length} frames saved.`; btn.disabled = false;
          })), res);
      });
    },
  });

  register({
    id: 'video-sheet', cat: 'media', name: 'Video Thumbnail Sheet', abbr: '▦', keys: 'contact sheet thumbnails grid video preview storyboard',
    desc: 'A grid of evenly spaced frames in one image',
    render(root, ctx) {
      videoTool(root, ctx, (p, v, file) => {
        const cols = h('input', { type: 'number', value: 4, min: 1, max: 10 }), rows = h('input', { type: 'number', value: 4, min: 1, max: 10 }), w = h('input', { type: 'number', value: 1600, min: 400, max: 6000 }), res = h('div');
        p.append(h('div', { class: 'grid' }, ui.field('Columns', cols), ui.field('Rows', rows), ui.field('Width (px)', w)), ui.btn('Make sheet', async (e) => {
          const btn = e.currentTarget; btn.disabled = true; v.pause();
          const C = +cols.value, R = +rows.value, W2 = +w.value, gap = 6, tw = (W2 - gap * (C + 1)) / C, th = tw * v.videoHeight / v.videoWidth;
          const c = h('canvas', { width: W2, height: Math.round(R * th + gap * (R + 1)) }), g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height);
          g.font = `${Math.max(12, tw / 14)}px system-ui`; g.textBaseline = 'bottom';
          for (let i = 0; i < C * R; i++) {
            const t = v.duration * (i + 0.5) / (C * R); await seek(v, t);
            const x = gap + (i % C) * (tw + gap), y = gap + Math.floor(i / C) * (th + gap);
            g.drawImage(v, x, y, tw, th); g.fillStyle = 'rgba(0,0,0,.6)'; const lbl = fmtT(t).replace(/\.\d+$/, ''); const lw = g.measureText(lbl).width;
            g.fillRect(x + tw - lw - 12, y + th - tw / 11, lw + 10, tw / 11); g.fillStyle = '#fff'; g.fillText(lbl, x + tw - lw - 7, y + th - 2);
          }
          const b = await W.toBlob(c, 'image/jpeg', 0.9); res.innerHTML = ''; res.append(W.imgFromBlob(b), ui.btn('Download', () => download(b, baseName(file.name) + '-sheet.jpg'), 'primary')); btn.disabled = false;
        }, 'primary'), res);
      });
    },
  });

  register({
    id: 'video-gif', cat: 'media', name: 'Video to GIF', abbr: 'GIF', keys: 'gif animated video clip convert meme',
    desc: 'Turn a short clip into an animated GIF',
    render(root, ctx) {
      videoTool(root, ctx, (p, v, file) => {
        const st = h('input', { type: 'number', min: 0, step: 0.1, value: 0 }), len = h('input', { type: 'number', min: 0.5, max: 20, step: 0.5, value: Math.min(4, Math.floor(v.duration)) || 2 });
        const fps = h('input', { type: 'number', min: 2, max: 25, value: 10 }), w = h('input', { type: 'number', min: 80, max: 800, value: Math.min(480, v.videoWidth) }), res = h('div', { class: 'stack' });
        p.append(h('div', { class: 'grid' }, ui.field('Start (s)', st), ui.field('Length (s, max 20)', len), ui.field('Frames per second', fps), ui.field('Width (px)', w)),
          h('div', { class: 'row' }, ui.btn('Use current position as start', () => { st.value = v.currentTime.toFixed(1); }, 'sm')),
          ui.btn('Make GIF', async (e) => {
            const btn = e.currentTarget; btn.disabled = true; v.pause();
            const W2 = Math.round(+w.value), H = Math.round(W2 * v.videoHeight / v.videoWidth), n = Math.min(400, Math.round(Math.min(20, +len.value) * +fps.value)), frames = [];
            for (let i = 0; i < n; i++) { const t = +st.value + i / +fps.value; if (t > v.duration) break; await seek(v, t); res.textContent = `Frame ${i + 1} of ${n}`; const c = grab(v, W2, H); frames.push({ idx: lib.gifIndex(c.getContext('2d').getImageData(0, 0, W2, H).data, W2, H), delay: 1000 / +fps.value }); }
            const gif = lib.gif(frames, W2, H); res.innerHTML = ''; res.append(W.imgFromBlob(gif), h('p', { class: 'muted' }, `${frames.length} frames · ${fmtBytes(gif.size)}`), ui.btn('Download GIF', () => download(gif, baseName(file.name) + '.gif'), 'primary')); btn.disabled = false;
          }, 'primary'), res);
      });
    },
  });

  register({
    id: 'video-audio', cat: 'media', name: 'Extract Audio from Video', abbr: '♪', keys: 'video to audio sound soundtrack mp4 to wav extract',
    desc: 'Save a video’s soundtrack as WAV',
    render(root, ctx) {
      audioTool(root, ctx, { accept: 'video/*,audio/*', label: 'Drop a video', build(p, ab, file) {
        const blob = lib.wav(ab);
        p.append(h('p', { class: 'muted' }, `${fmtT(ab.duration)} of sound · ${fmtBytes(blob.size)} WAV`), player(blob), ui.btn('Download WAV', () => download(blob, baseName(file.name) + '.wav'), 'primary'));
      } });
    },
  });

  register({
    id: 'gif-frames', cat: 'media', name: 'GIF Frame Extractor', abbr: '⋯', keys: 'gif split frames animated png sequence',
    desc: 'Split an animated GIF into PNG frames',
    render(root, ctx) {
      const out = h('div', { class: 'stack' });
      const load = async (fs) => {
        out.innerHTML = '';
        if (!('ImageDecoder' in window)) { out.append(h('p', { class: 'err' }, 'This browser cannot split GIFs (needs Chrome, Edge or a recent Firefox).')); return; }
        try {
          const dec = new ImageDecoder({ data: await fs[0].arrayBuffer(), type: fs[0].type || 'image/gif' }); await dec.tracks.ready;
          const n = dec.tracks.selectedTrack.frameCount, files = [], grid = h('div', { class: 'grid' });
          for (let i = 0; i < n; i++) {
            const { image } = await dec.decode({ frameIndex: i }); const c = h('canvas', { width: image.displayWidth, height: image.displayHeight }); c.getContext('2d').drawImage(image, 0, 0); image.close();
            const b = await W.toBlob(c, 'image/png'); files.push({ name: `frame-${String(i + 1).padStart(3, '0')}.png`, data: b }); if (i < 60) grid.append(W.imgFromBlob(b));
          }
          out.append(h('p', { class: 'muted' }, `${n} frames`), ui.btn('Download all (ZIP)', async () => download(await lib.zip(files), baseName(fs[0].name) + '-frames.zip'), 'primary'), grid);
        } catch (e) { out.append(h('p', { class: 'err' }, 'Could not read this GIF: ' + e.message)); }
      };
      root.append(ui.drop({ accept: 'image/gif,image/webp,image/png', label: 'Drop an animated GIF', onFiles: load, compact: true }), out);
      if (ctx.files) load(ctx.files);
    },
  });

  register({
    id: 'images-gif', cat: 'media', name: 'Images to GIF', abbr: 'GIF', keys: 'animated gif slideshow images photos make gif',
    desc: 'Make an animated GIF from several images',
    render(root, ctx) {
      const files = [], list = h('div', { class: 'filelist' }), delay = h('input', { type: 'number', value: 500, min: 20, step: 10 }), w = h('input', { type: 'number', value: 480, min: 40, max: 1000 }), res = h('div', { class: 'stack' });
      const paint = () => { list.innerHTML = ''; files.forEach((f, i) => list.append(h('div', { class: 'fileitem' }, W.thumb(f), h('div', { class: 'meta' }, h('b', {}, `${i + 1}. ${f.name}`)), ui.btn('↑', () => { if (i) { [files[i - 1], files[i]] = [files[i], files[i - 1]]; paint(); } }, 'sm'), ui.btn('✕', () => { files.splice(i, 1); paint(); }, 'sm')))); panel.hidden = !files.length; };
      const panel = h('div', { class: 'panel stack', hidden: true }, list, h('div', { class: 'grid' }, ui.field('Each frame (ms)', delay), ui.field('Width (px)', w)), ui.btn('Make GIF', async () => {
        const bmps = await Promise.all(files.map(W.loadBitmap)), W2 = +w.value, H = Math.round(W2 * bmps[0].height / bmps[0].width);
        const frames = bmps.map((b) => { const c = h('canvas', { width: W2, height: H }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W2, H); const s = Math.min(W2 / b.width, H / b.height); g.drawImage(b, (W2 - b.width * s) / 2, (H - b.height * s) / 2, b.width * s, b.height * s); return { idx: lib.gifIndex(g.getImageData(0, 0, W2, H).data, W2, H), delay: +delay.value }; });
        const gif = lib.gif(frames, W2, H); res.innerHTML = ''; res.append(W.imgFromBlob(gif), ui.btn('Download GIF', () => download(gif, 'animation.gif'), 'primary'));
      }, 'primary'), res);
      root.append(ui.drop({ accept: 'image/*', multiple: true, label: 'Drop images', hint: 'in the order they should play', onFiles: (fs) => { files.push(...fs); paint(); }, compact: true }), panel);
      if (ctx.files) { files.push(...ctx.files.filter((f) => f.type.startsWith('image/'))); paint(); }
    },
  });

  function recorder(root, kind) {
    const out = h('div', { class: 'stack' }), status = h('p', { class: 'muted' }, 'Ready.'); let rec = null, chunks = [], stream = null, t0 = 0, timer;
    const start = ui.btn(kind === 'screen' ? 'Start screen recording' : 'Start recording', async () => {
      try {
        stream = kind === 'screen' ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }) : await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) { status.className = 'err'; status.textContent = 'Permission was refused or this view does not allow ' + (kind === 'screen' ? 'screen capture.' : 'the microphone.'); return; }
      chunks = []; rec = new MediaRecorder(stream); rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop()); clearInterval(timer);
        const blob = new Blob(chunks, { type: rec.mimeType }), ext = /mp4/.test(rec.mimeType) ? (kind === 'screen' ? 'mp4' : 'm4a') : 'webm', u = URL.createObjectURL(blob);
        out.prepend(h('div', { class: 'panel stack' }, kind === 'screen' ? h('video', { src: u, controls: true, style: 'width:100%;max-height:360px' }) : h('audio', { src: u, controls: true, style: 'width:100%' }),
          h('div', { class: 'row' }, h('span', { class: 'muted' }, fmtBytes(blob.size)), ui.btn('Download', () => download(blob, `${kind === 'screen' ? 'screen' : 'voice'}-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.${ext}`), 'primary'))));
        status.textContent = 'Saved below. Nothing was uploaded.'; start.disabled = false; stop.disabled = true;
      };
      stream.getVideoTracks().forEach((t) => t.addEventListener('ended', () => rec.state !== 'inactive' && rec.stop()));
      rec.start(1000); t0 = Date.now(); start.disabled = true; stop.disabled = false; status.className = 'err';
      timer = setInterval(() => { status.textContent = '● Recording ' + fmtT((Date.now() - t0) / 1000).replace(/\.\d+$/, ''); }, 250);
    }, 'primary');
    const stop = ui.btn('Stop', () => rec && rec.state !== 'inactive' && rec.stop()); stop.disabled = true;
    root.append(h('div', { class: 'panel row' }, start, stop), status, out);
  }
  register({ id: 'voice-rec', cat: 'media', name: 'Voice Recorder', abbr: '●', keys: 'record microphone voice memo audio', desc: 'Record from your microphone and save it', render(root) { recorder(root, 'voice'); } });
  register({ id: 'screen-rec', cat: 'media', name: 'Screen Recorder', abbr: '◉', keys: 'record screen capture video tab window', desc: 'Record your screen, a window or a tab (computer only)', render(root) { recorder(root, 'screen'); } });

  // ======================= SOCIAL =======================
  const SIZES = [
    ['ig-post', 'Instagram post (square)', 1080, 1080], ['ig-portrait', 'Instagram portrait', 1080, 1350], ['ig-story', 'Instagram / TikTok story', 1080, 1920],
    ['x-post', 'X / Twitter post', 1600, 900], ['x-header', 'X / Twitter header', 1500, 500], ['li-post', 'LinkedIn post', 1200, 627], ['li-banner', 'LinkedIn banner', 1584, 396],
    ['yt-thumb', 'YouTube thumbnail', 1280, 720], ['yt-banner', 'YouTube channel art', 2560, 1440], ['fb-cover', 'Facebook cover', 851, 315], ['fb-post', 'Facebook post', 1200, 630],
    ['og', 'Link preview (Open Graph)', 1200, 630], ['pin', 'Pinterest pin', 1000, 1500], ['avatar', 'Profile picture', 800, 800],
  ];
  function socialResize(root, ctx, preset) {
    let bmp = null, file = null, fit = 'cover', ox = 0.5, oy = 0.5;
    const sel = ui.select(SIZES.map(([k, n, w, hh]) => [k, `${n} · ${w}×${hh}`]), preset, () => draw());
    const bg = h('input', { type: 'color', value: '#ffffff' }), blur = ui.check('Blurred photo behind', true, () => draw()), safe = ui.check('Show safe area', false, () => draw());
    const cv = h('canvas', { class: 'preview-img', style: 'touch-action:none;cursor:grab' });
    const draw = () => {
      if (!bmp) return; const [, , Wd, Ht] = SIZES.find((s) => s[0] === sel.value); cv.width = Wd; cv.height = Ht; const g = cv.getContext('2d');
      g.fillStyle = bg.value; g.fillRect(0, 0, Wd, Ht);
      const cover = Math.max(Wd / bmp.width, Ht / bmp.height), contain = Math.min(Wd / bmp.width, Ht / bmp.height);
      if (fit === 'contain' && blur.input.checked) { g.filter = 'blur(40px) brightness(.8)'; g.drawImage(bmp, (Wd - bmp.width * cover) / 2, (Ht - bmp.height * cover) / 2, bmp.width * cover, bmp.height * cover); g.filter = 'none'; }
      const s = fit === 'cover' ? cover : contain, dw = bmp.width * s, dh = bmp.height * s;
      g.drawImage(bmp, (Wd - dw) * ox, (Ht - dh) * oy, dw, dh);
      if (safe.input.checked) { g.strokeStyle = 'rgba(255,0,80,.9)'; g.lineWidth = Math.max(2, Wd / 300); g.setLineDash([12, 8]); const m = sel.value === 'yt-banner' ? [507, 509] : sel.value === 'ig-story' ? [0, 250] : [Wd * .05, Ht * .05]; g.strokeRect(m[0], m[1], Wd - 2 * m[0], Ht - 2 * m[1]); g.setLineDash([]); }
    };
    let drag = null;
    cv.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY, ox, oy]; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; const r = cv.getBoundingClientRect(); ox = Math.min(1, Math.max(0, drag[2] - (e.clientX - drag[0]) / r.width)); oy = Math.min(1, Math.max(0, drag[3] - (e.clientY - drag[1]) / r.height)); draw(); });
    cv.addEventListener('pointerup', () => { drag = null; });
    bg.addEventListener('input', draw);
    const panel = h('div', { class: 'panel stack', hidden: true }, h('div', { class: 'row' }, h('div', { class: 'grow' }, ui.field('Size', sel)), ui.seg([['cover', 'Fill (crop)'], ['contain', 'Fit (no crop)']], fit, (v) => { fit = v; draw(); })),
      h('div', { class: 'row' }, ui.field('Background', bg), blur, safe), h('p', { class: 'muted' }, 'Drag the picture to move it.'), cv,
      ui.btn('Download', async () => download(await W.toBlob(cv, 'image/jpeg', 0.92), `${baseName(file.name)}-${sel.value}.jpg`), 'primary'));
    const load = async (fs) => { file = fs[0]; bmp = await W.loadBitmap(file); ox = oy = 0.5; panel.hidden = false; draw(); };
    root.append(ui.drop({ accept: 'image/*', label: 'Drop a photo', onFiles: load, compact: true }), panel);
    if (ctx.files) load(ctx.files);
  }
  register({ id: 'social-resize', cat: 'social', name: 'Social Image Resizer', abbr: '⤢', keys: SIZES.map((s) => s[1]).join(' ') + ' size crop fit', desc: 'Fit a photo to any platform size, with safe areas', render: (r, c) => socialResize(r, c, 'ig-post') });
  for (const [k, n, w, hh] of [SIZES[1], SIZES[2], SIZES[3], SIZES[5], SIZES[7], SIZES[8], SIZES[11], SIZES[12]]) {
    register({ id: 'size-' + k, cat: 'social', name: n, abbr: `${w}`, keys: n + ' size dimensions', desc: `Make a ${w}×${hh} image from any photo`, render: (r, c) => socialResize(r, c, k) });
  }

  const LIMITS = [['X / Twitter post', 280], ['Threads post', 500], ['Bluesky post', 300], ['Instagram caption', 2200], ['Instagram bio', 150], ['TikTok caption', 4000], ['LinkedIn post', 3000], ['LinkedIn headline', 220],
    ['YouTube title', 100], ['YouTube description', 5000], ['Facebook post (shown before “See more”)', 477], ['Google title (search)', 60], ['Google description (search)', 160], ['SMS (one message)', 160]];
  register({
    id: 'social-count', cat: 'social', name: 'Social Character Counter', abbr: '280', keys: 'twitter x instagram tiktok linkedin character limit count length seo sms',
    desc: 'Live limits for X, Instagram, LinkedIn, TikTok, YouTube, SEO and SMS',
    render(root) {
      const ta = ui.textarea({ placeholder: 'Write your post…', style: 'min-height:220px;font-family:inherit;font-size:1rem' }), bars = h('div', { class: 'stack' });
      const run = () => {
        const t = ta.value, n = [...t].length, xLen = [...t.replace(/https?:\/\/\S+/g, 'x'.repeat(23))].length, gsm = /^[\x0a\x0d\x20-\x7e£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€]*$/.test(t);
        bars.innerHTML = '';
        bars.append(h('p', { class: 'muted' }, `${n} characters · ${(t.match(/\S+/g) || []).length} words · ${(t.match(/#[\p{L}\d_]+/gu) || []).length} hashtags` + (gsm ? '' : ' · has emoji or special characters (SMS limit drops to 70)')));
        for (const [name, lim0] of LIMITS) {
          const lim = name.startsWith('SMS') && !gsm ? 70 : lim0, used = name.startsWith('X') ? xLen : n, pctv = Math.min(100, used / lim * 100);
          bars.append(h('div', {}, h('div', { class: 'row', style: 'justify-content:space-between' }, h('span', {}, name), h('b', { class: used > lim ? 'err' : '' }, `${used} / ${lim}`)),
            h('div', { style: 'height:8px;background:var(--surface-2);border-radius:4px;overflow:hidden' }, h('div', { style: `height:100%;width:${pctv}%;background:${used > lim ? 'var(--danger)' : pctv > 90 ? '#d97706' : 'var(--accent)'}` }))));
        }
      };
      ta.addEventListener('input', run);
      root.append(h('div', { class: 'split' }, ta, h('div', { class: 'panel' }, bars))); run();
    },
  });

  register({
    id: 'line-breaks', cat: 'social', name: 'Caption Line Break Keeper', abbr: '↵', keys: 'instagram line breaks spacing caption formatter blank lines linkedin',
    desc: 'Keep blank lines in Instagram and LinkedIn captions',
    render(root) {
      const ta = ui.textarea({ placeholder: 'Paste your caption with blank lines…', style: 'font-family:inherit' }), out = ui.output({ style: 'font-family:inherit' });
      const dots = ui.check('Use a dot instead of an invisible character', false, () => run());
      const run = () => { out.ta.value = ta.value.replace(/[ \t]+$/gm, '').replace(/\n(?=\n)/g, '\n' + (dots.input.checked ? '.' : '⠀')); };
      ta.addEventListener('input', run);
      root.append(h('p', { class: 'muted' }, 'Empty lines get an invisible Braille blank, so apps stop squashing your spacing. Copy the result and paste it into the app.'), dots, h('div', { class: 'split' }, ta, out));
    },
  });

  register({
    id: 'hashtags', cat: 'social', name: 'Hashtag Helper', abbr: '#', keys: 'hashtags extract clean count instagram tiktok tags',
    desc: 'Pull, clean, dedupe and count hashtags',
    render(root) {
      const ta = ui.textarea({ class: 'short', placeholder: 'Paste text or a list of words…' }), out = ui.output({ class: 'short' }), info = h('p', { class: 'muted' });
      let mode = 'extract'; const lower = ui.check('Lowercase', false, () => run());
      const run = () => {
        let tags = mode === 'extract' ? (ta.value.match(/#[\p{L}\p{N}_]+/gu) || []) : ta.value.split(/[\s,;]+/).filter(Boolean).map((w) => '#' + w.replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '')).filter((x) => x.length > 1);
        if (lower.input.checked) tags = tags.map((t) => t.toLowerCase());
        const seen = new Set(); tags = tags.filter((t) => { const k = t.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
        out.ta.value = tags.join(' '); info.textContent = `${tags.length} hashtags${tags.length > 30 ? ' (Instagram allows 30)' : ''}`;
      };
      ta.addEventListener('input', run);
      root.append(h('div', { class: 'row' }, ui.seg([['extract', 'Find #tags in text'], ['make', 'Turn words into #tags']], mode, (v) => { mode = v; run(); }), lower), h('div', { class: 'split' }, ta, out), info);
    },
  });

  const FANCY = { 'Bold': [0x1d400, 0x1d41a, 0x1d7ce], 'Italic': [0x1d434, 0x1d44e, null], 'Bold italic': [0x1d468, 0x1d482, null], 'Script': [0x1d4d0, 0x1d4ea, null], 'Double-struck': [0x1d538, 0x1d552, 0x1d7d8],
    'Sans bold': [0x1d5d4, 0x1d5ee, 0x1d7ec], 'Sans italic': [0x1d608, 0x1d622, null], 'Monospace': [0x1d670, 0x1d68a, 0x1d7f6], 'Fraktur': [0x1d56c, 0x1d586, null] };
  // letters Unicode keeps elsewhere (italic h, double-struck C H N P Q R Z)
  const HOLES = { 0x1d455: 0x210e, 0x1d53a: 0x2102, 0x1d53f: 0x210d, 0x1d545: 0x2115, 0x1d547: 0x2119, 0x1d548: 0x211a, 0x1d549: 0x211d, 0x1d551: 0x2124 };
  register({
    id: 'fancy-text', cat: 'social', name: 'Fancy Text for Bios', abbr: '𝐁', keys: 'bold italic font instagram bio unicode text style cursive',
    desc: '𝐁𝐨𝐥𝐝, 𝘪𝘵𝘢𝘭𝘪𝘤 and 𝓈𝒸𝓇𝒾𝓅𝓉 text you can paste anywhere',
    render(root) {
      const ta = h('input', { type: 'text', value: 'Hello there 2026' }), list = h('div', { class: 'stack' });
      const conv = (s, [U, L, D]) => [...s].map((c) => { const o = c.codePointAt(0); let r = null;
        if (o >= 65 && o <= 90) r = U + o - 65; else if (o >= 97 && o <= 122) r = L + o - 97; else if (D && o >= 48 && o <= 57) r = D + o - 48;
        return r ? String.fromCodePoint(HOLES[r] || r) : c; }).join('');
      const run = () => { list.innerHTML = ''; for (const [n, m] of Object.entries(FANCY)) { const t = conv(ta.value, m); list.append(h('div', { class: 'pw' }, h('code', { style: 'font-family:inherit' }, t), h('span', { class: 'muted', style: 'min-width:90px' }, n), ui.btn('Copy', () => copy(t), 'sm'))); } };
      ta.addEventListener('input', run);
      root.append(ta, h('p', { class: 'muted' }, 'Some apps and screen readers read these as symbols, so keep them for short names and bios.'), list); run();
    },
  });

  register({
    id: 'avatar', cat: 'social', name: 'Profile Picture Maker', abbr: '◯', keys: 'avatar profile picture round circle crop pfp',
    desc: 'Square or round profile pictures from any photo',
    render(root, ctx) {
      let bmp, file, zoom = 1, ox = 0.5, oy = 0.5, round = true;
      const cv = h('canvas', { width: 800, height: 800, style: 'width:min(100%,360px);height:auto;display:block;margin:auto;touch-action:none;cursor:grab' });
      const ring = h('input', { type: 'color', value: '#0f766e' }), ringW = h('input', { type: 'range', min: 0, max: 60, value: 0 }), bg = h('input', { type: 'color', value: '#ffffff' });
      const z = h('input', { type: 'range', min: 100, max: 400, value: 100 });
      const draw = () => {
        if (!bmp) return; const g = cv.getContext('2d'); g.clearRect(0, 0, 800, 800); g.save();
        if (round) { g.beginPath(); g.arc(400, 400, 400, 0, Math.PI * 2); g.clip(); }
        g.fillStyle = bg.value; g.fillRect(0, 0, 800, 800);
        const s = Math.max(800 / bmp.width, 800 / bmp.height) * zoom, dw = bmp.width * s, dh = bmp.height * s; g.drawImage(bmp, (800 - dw) * ox, (800 - dh) * oy, dw, dh); g.restore();
        if (+ringW.value) { g.lineWidth = +ringW.value; g.strokeStyle = ring.value; if (round) { g.beginPath(); g.arc(400, 400, 400 - ringW.value / 2, 0, Math.PI * 2); g.stroke(); } else g.strokeRect(ringW.value / 2, ringW.value / 2, 800 - +ringW.value, 800 - +ringW.value); }
      };
      let drag; cv.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY, ox, oy]; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => { if (!drag) return; const r = cv.getBoundingClientRect(); ox = Math.min(1, Math.max(0, drag[2] - (e.clientX - drag[0]) / r.width)); oy = Math.min(1, Math.max(0, drag[3] - (e.clientY - drag[1]) / r.height)); draw(); });
      cv.addEventListener('pointerup', () => { drag = null; });
      [ring, ringW, bg].forEach((x) => x.addEventListener('input', draw)); z.addEventListener('input', () => { zoom = z.value / 100; draw(); });
      const panel = h('div', { class: 'split', hidden: true }, h('div', { class: 'panel' }, cv), h('div', { class: 'panel stack' }, ui.seg([['round', 'Round'], ['square', 'Square']], 'round', (v) => { round = v === 'round'; draw(); }),
        ui.field('Zoom', z), h('div', { class: 'row' }, ui.field('Ring colour', ring), h('div', { class: 'grow' }, ui.field('Ring width', ringW)), ui.field('Background', bg)), h('p', { class: 'muted' }, 'Drag the picture to move it.'),
        ui.btn('Download PNG (800×800)', () => cv.toBlob((b) => download(b, baseName(file.name) + '-avatar.png')), 'primary')));
      const load = async (fs) => { file = fs[0]; bmp = await W.loadBitmap(file); panel.hidden = false; draw(); };
      root.append(ui.drop({ accept: 'image/*', label: 'Drop a photo', onFiles: load, compact: true }), panel);
      if (ctx.files) load(ctx.files);
    },
  });
})();
