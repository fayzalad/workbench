# Workbench

144 everyday tools that run entirely in your browser, in 12 groups: images, PDF (merge, split, sign, number…),
text, data (CSV, YAML, XML), developer, design, files (ZIP), audio/video, social media, business (invoices,
quotes, calculators), utilities and security. No uploads, no account, works offline. **Use it:** https://fayzalad.github.io/workbench/

Last checked: 2026-12-08

## Resume here
Original offline toolkit app, built 2026-12-07 after looking at jellykit.site as the idea; grown to 144 tools on
2026-12-08 to cover the same kinds of jobs. Own name, design and code; nothing copied from that site. One library:
pdf-lib (MIT, vendored in `vendor/`, loaded only by PDF tools). No network calls.
- **Open it:** Start menu or desktop shortcut "Workbench" (Edge `--app` window on `index.html`).
- **Dev preview:** `python -m http.server 5178 --directory workbench` from the `Rea` folder (or preview config
  `workbench` in `Rea/.claude/launch.json`), then http://localhost:5178.
- **Online:** GitHub Pages https://fayzalad.github.io/workbench/ (repo fayzalad/workbench, branch main, root);
  push to update. Also a private claude.ai copy: https://claude.ai/artifact/31bgysNdu7bmWCGHhaTawT. Republish changed files with publish_files
  (slug 1047a7c6-7a3b-4ecd-81cb-7b281496d49a). Hosted = sandbox: saves use the `downloads` capability, plain `#name` routes only.
- **Next ideas:** PDF to images / PDF text extraction (would need pdf.js, ~1 MB, ask first), OCR, background
  remover (both need large ML models, so they were left out on purpose).

## How it works
- `index.html` loads `app.js` (helpers, router `#tool-id`, search Ctrl K, favorites/recents in localStorage,
  theme auto/light/dark key `workbench_theme`) then `tools.js`, `lib.js` and the `tools-*.js` files (each `register({...})` is one tool).
- Adding a tool: one `register` call in any tools file with `id, cat, name, abbr, desc, keys, render(root, ctx)`.
  `ctx.files` = files dropped on the home page.
- After editing CSS/JS, bump `VERSION` in `sw.js` (local http preview may need a hard reload).

## Gotchas
- `[hidden]` was overridden by `.stack{display:grid}`; fixed with `[hidden]{display:none!important}`. Keep it.
- QR encoder is hand-written (byte mode, v1-40). Checked: 99/100 random codes decode in OpenCV, none wrong.
- Images to PDF writes the PDF by hand (one JPEG per page); xref offsets checked, not opened in Acrobat.
- Hand-written: ZIP (CompressionStream), GIF encoder, WAV, YAML subset, safe calculator (no eval), Markdown.
  Checked 2026-12-08: zip round-trip, GIF decodes, YAML round-trip, TOTP matches the RFC 6238 test vector,
  invoice PDF opens in pdf-lib, AES lock/unlock. Not checked: video tools with real files, screen/voice recording.
- claude.ai copy: the downloads allowlist has no `.wav`, so WAV saves from audio tools may be refused there (fine on GitHub Pages).
- Service worker only runs over http(s); the file:// app shortcut works offline anyway (all files local).

## Files
`index.html`, `app.css`, `app.js` (shell), `tools.js` (first 27 tools + shared image helpers), `lib.js`
(zip/csv/gif/wav/yaml/calc/markdown/charts/pdf loader), `tools-pdf.js`, `tools-data.js` (data + files),
`tools-media.js` (audio, video, social), `tools-biz.js` (business + utilities), `tools-more.js` (images, text,
dev, design, security extras), `vendor/pdf-lib.min.js`, `sw.js`, `manifest.json`, `icon.svg`, `icon.ico` (shortcut),
`icon-256.png`. `workbench/.claude/launch.json` is an unused leftover (the real one is in `Rea/.claude`).
