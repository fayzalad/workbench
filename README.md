# Workbench

27 everyday tools that run entirely in your browser: image compress/convert/resize, images to PDF, word counter,
JSON formatter, regex tester, hashes, QR codes, passwords, unit and color converters and more. No uploads, no
account, no libraries, works offline. **Use it:** https://fayzalad.github.io/workbench/

Last checked: 2026-12-07

## Resume here
Original offline toolkit app (27 tools), built 2026-12-07 after looking at jellykit.site as the idea. Own name,
design and code; nothing copied from that site. No libraries, no network calls.
- **Open it:** Start menu or desktop shortcut "Workbench" (Edge `--app` window on `index.html`).
- **Dev preview:** `python -m http.server 5178 --directory workbench` from the `Rea` folder (or preview config
  `workbench` in `Rea/.claude/launch.json`), then http://localhost:5178.
- **Online:** GitHub Pages https://fayzalad.github.io/workbench/ (repo fayzalad/workbench, branch main, root);
  push to update. Also a private claude.ai copy: https://claude.ai/artifact/31bgysNdu7bmWCGHhaTawT. Republish changed files with publish_files
  (slug 1047a7c6-7a3b-4ecd-81cb-7b281496d49a). Hosted = sandbox: saves use the `downloads` capability, plain `#name` routes only.
- **Next ideas:** PDF merge/split (needs a PDF parser; pdf-lib would have to be vendored, ask first), Markdown
  preview, CSV viewer.

## How it works
- `index.html` loads `app.js` (helpers, router `#tool-id`, search Ctrl K, favorites/recents in localStorage,
  theme auto/light/dark key `workbench_theme`) then `tools.js` (each `register({...})` is one tool).
- Adding a tool: one `register` call in `tools.js` with `id, cat, name, abbr, desc, keys, render(root, ctx)`.
  `ctx.files` = files dropped on the home page.
- After editing CSS/JS, bump `VERSION` in `sw.js` (local http preview may need a hard reload).

## Gotchas
- `[hidden]` was overridden by `.stack{display:grid}`; fixed with `[hidden]{display:none!important}`. Keep it.
- QR encoder is hand-written (byte mode, v1-40). Checked: 99/100 random codes decode in OpenCV, none wrong.
- Images to PDF writes the PDF by hand (one JPEG per page); xref offsets checked, not opened in Acrobat.
- Service worker only runs over http(s); the file:// app shortcut works offline anyway (all files local).

## Files
`index.html`, `app.css`, `app.js`, `tools.js`, `sw.js`, `manifest.json`, `icon.svg`, `icon.ico` (shortcut),
`icon-256.png`. `workbench/.claude/launch.json` is an unused leftover (the real one is in `Rea/.claude`).
