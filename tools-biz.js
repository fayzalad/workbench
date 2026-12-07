/* Business (invoice/quote/receipt PDFs, money calculators) and more Utilities. */
(function () {
  'use strict';
  const W = Workbench, { h, ui, toast, copy, download, debounce, register, lib, store } = W;
  const money = (v, cur) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur }).format(v); } catch (e) { return cur + ' ' + (+v).toFixed(2); } };
  const n2 = (v) => (+v).toLocaleString(undefined, { maximumFractionDigits: 2 });

  // ---------- generic calculator: fields -> rows of results ----------
  function calcTool(root, fields, compute, { note } = {}) {
    const inputs = {}, out = h('div', { class: 'stack' });
    const run = () => {
      const v = {}; for (const [k, el] of Object.entries(inputs)) v[k] = el.tagName === 'SELECT' ? el.value : +el.value;
      out.innerHTML = '';
      try {
        const r = compute(v);
        if (r.big) out.append(h('div', { class: 'stats' }, r.big.map(([l, x]) => ui.stat(l, x))));
        if (r.rows) out.append(h('table', { class: 'kv' }, r.rows.map(([l, x]) => h('tr', {}, h('th', {}, l), h('td', {}, x)))));
        if (r.table) out.append(h('div', { class: 'scroll-x' }, h('table', { class: 'kv grid-table' }, h('thead', {}, h('tr', {}, r.table[0].map((c) => h('th', {}, c)))), h('tbody', {}, r.table.slice(1).map((row) => h('tr', {}, row.map((c) => h('td', {}, c))))))));
      } catch (e) { out.append(h('p', { class: 'err' }, e.message)); }
    };
    const form = h('div', { class: 'panel grid' }, fields.map(([k, label, value, opt = {}]) => {
      inputs[k] = opt.options ? ui.select(opt.options, value, run) : h('input', { type: 'number', step: opt.step || 'any', value, min: opt.min, inputmode: 'decimal' });
      inputs[k].addEventListener('input', run);
      return ui.field(label, inputs[k]);
    }));
    root.append(h('div', { class: 'split' }, h('div', { class: 'stack' }, form, note ? h('p', { class: 'muted' }, note) : null), h('div', { class: 'panel' }, out)));
    run();
  }
  const CUR = [['USD', 'US dollar $'], ['EUR', 'Euro €'], ['GBP', 'Pound £'], ['NGN', 'Naira ₦'], ['INR', 'Rupee ₹'], ['CAD', 'Canadian $'], ['AUD', 'Australian $'], ['JPY', 'Yen ¥'], ['ZAR', 'Rand R'], ['KES', 'Shilling KSh'], ['GHS', 'Cedi ₵'], ['AED', 'Dirham'], ['CHF', 'Franc'], ['CNY', 'Yuan ¥']];

  // ======================= DOCUMENT GENERATOR =======================
  function docGen(root, kind) {
    const KEY = 'doc_' + kind, today = new Date(), iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const due = new Date(today); due.setDate(due.getDate() + 14);
    const st = store.get(KEY, null) || {
      from: 'Your Business Name\n123 Main Street\nCity, Country\nyou@example.com', to: 'Client Name\nClient Company\nClient address',
      number: kind === 'receipt' ? 'R-0001' : kind === 'quote' ? 'Q-0001' : 'INV-0001', date: iso(today), due: iso(due), cur: 'USD', tax: 0, discount: 0, paid: 'Card',
      items: [{ d: 'Design work', q: 10, p: 45 }, { d: 'Hosting (1 year)', q: 1, p: 120 }], notes: kind === 'quote' ? 'This quote is valid for 30 days.' : 'Thank you for your business!',
    };
    const save = debounce(() => store.set(KEY, st), 300);
    const title = { invoice: 'INVOICE', quote: 'QUOTE', receipt: 'RECEIPT' }[kind];
    const fld = (k, label, el) => { el.value = st[k]; el.addEventListener('input', () => { st[k] = el.type === 'number' ? +el.value : el.value; save(); totals(); }); return ui.field(label, el); };
    const items = h('div', { class: 'stack' }), tot = h('div', { class: 'stats' });
    const calc = () => { const sub = st.items.reduce((s, i) => s + (+i.q || 0) * (+i.p || 0), 0), disc = sub * (+st.discount || 0) / 100, tax = (sub - disc) * (+st.tax || 0) / 100; return { sub, disc, tax, total: sub - disc + tax }; };
    const totals = () => { const c = calc(); tot.innerHTML = ''; tot.append(ui.stat('Subtotal', money(c.sub, st.cur)), ui.stat('Discount', money(c.disc, st.cur)), ui.stat('Tax', money(c.tax, st.cur)), ui.stat('Total', money(c.total, st.cur))); };
    const paintItems = () => {
      items.innerHTML = '';
      st.items.forEach((it, i) => {
        const d = h('input', { type: 'text', value: it.d, placeholder: 'Description' }), q = h('input', { type: 'number', value: it.q, step: 'any', style: 'width:80px' }), p = h('input', { type: 'number', value: it.p, step: 'any', style: 'width:110px' });
        d.oninput = () => { it.d = d.value; save(); }; q.oninput = () => { it.q = +q.value; save(); totals(); }; p.oninput = () => { it.p = +p.value; save(); totals(); };
        items.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, d), q, p, ui.btn('✕', () => { st.items.splice(i, 1); save(); paintItems(); totals(); }, 'sm')));
      });
      items.append(h('div', { class: 'row' }, ui.btn('+ Add line', () => { st.items.push({ d: '', q: 1, p: 0 }); save(); paintItems(); }, 'sm'), h('span', { class: 'muted' }, 'Description · Qty · Price')));
    };
    const ta = (rows) => ui.textarea({ style: `min-height:${rows * 1.6}em;font-family:inherit` });
    const makePdf = async () => {
      const { PDFDocument, StandardFonts, rgb } = await lib.pdf(); const doc = await PDFDocument.create(); doc.setTitle(`${title} ${st.number}`);
      const f = await doc.embedFont(StandardFonts.Helvetica), b = await doc.embedFont(StandardFonts.HelveticaBold);
      const safe = (t, font = f) => [...String(t)].map((c) => { try { font.encodeText(c); return c; } catch (e) { return '?'; } }).join('');
      const curSym = (v) => { const s = money(v, st.cur); try { f.encodeText(s); return s; } catch (e) { return st.cur + ' ' + n2(v); } };
      let page = doc.addPage([595.28, 841.89]); const M = 50, R = 595.28 - M; let y = 790;
      const text = (t, x, yy, o = {}) => { const font = o.bold ? b : f, s = safe(t, font), size = o.size || 10; const w = font.widthOfTextAtSize(s, size); page.drawText(s, { x: o.right ? x - w : x, y: yy, size, font, color: o.color || rgb(0.12, 0.12, 0.12) }); };
      const accent = rgb(0.06, 0.46, 0.43), grey = rgb(0.45, 0.45, 0.45);
      text(title, R, y, { right: true, bold: true, size: 26, color: accent });
      st.from.split('\n').forEach((l, i) => text(l, M, y - i * 14, { bold: i === 0, size: i === 0 ? 13 : 10 }));
      y -= 34;
      [['No.', st.number], ['Date', st.date], kind === 'invoice' ? ['Due', st.due] : kind === 'receipt' ? ['Paid by', st.paid] : ['Valid until', st.due]].forEach(([k, v], i) => { text(k, R - 110, y - i * 14, { color: grey }); text(v, R, y - i * 14, { right: true }); });
      y = Math.min(y - 60, 790 - st.from.split('\n').length * 14 - 30);
      text(kind === 'receipt' ? 'Received from' : 'Bill to', M, y, { color: grey }); y -= 15;
      st.to.split('\n').forEach((l, i) => { text(l, M, y, { bold: i === 0 }); y -= 14; });
      y -= 18;
      const cols = [M + 8, R - 190, R - 100, R - 8];
      page.drawRectangle({ x: M, y: y - 6, width: R - M, height: 22, color: rgb(0.93, 0.95, 0.94) });
      text('Description', cols[0], y, { bold: true }); text('Qty', cols[1], y, { bold: true, right: true }); text('Price', cols[2], y, { bold: true, right: true }); text('Amount', cols[3], y, { bold: true, right: true });
      y -= 24;
      for (const it of st.items) {
        if (y < 140) { page = doc.addPage([595.28, 841.89]); y = 790; }
        const words = safe(it.d || '').split(' '); const lines = []; let cur = '';
        for (const w of words) { const t = cur ? cur + ' ' + w : w; if (f.widthOfTextAtSize(t, 10) > cols[1] - cols[0] - 50 && cur) { lines.push(cur); cur = w; } else cur = t; } lines.push(cur);
        lines.forEach((l, i) => text(l, cols[0], y - i * 13));
        text(n2(it.q), cols[1], y, { right: true }); text(curSym(+it.p), cols[2], y, { right: true }); text(curSym((+it.q || 0) * (+it.p || 0)), cols[3], y, { right: true });
        y -= 13 * lines.length + 8; page.drawLine({ start: { x: M, y: y + 4 }, end: { x: R, y: y + 4 }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) });
      }
      const c = calc(); y -= 10;
      const line = (k, v, bold) => { text(k, R - 110, y, { color: bold ? undefined : grey, bold }); text(v, R - 8, y, { right: true, bold, size: bold ? 12 : 10 }); y -= bold ? 20 : 15; };
      line('Subtotal', curSym(c.sub)); if (c.disc) line(`Discount (${st.discount}%)`, '-' + curSym(c.disc)); if (c.tax) line(`Tax (${st.tax}%)`, curSym(c.tax));
      page.drawLine({ start: { x: R - 200, y: y + 12 }, end: { x: R, y: y + 12 }, thickness: 1, color: accent }); y -= 4;
      line(kind === 'receipt' ? 'Total paid' : 'Total', curSym(c.total), true);
      if (kind === 'receipt') { page.drawRectangle({ x: M, y: y + 6, width: 90, height: 30, borderColor: accent, borderWidth: 2, opacity: 0, borderOpacity: 0.9 }); text('PAID', M + 45 - b.widthOfTextAtSize('PAID', 16) / 2, y + 15, { bold: true, size: 16, color: accent }); }
      if (st.notes) { y -= 30; text('Notes', M, y, { color: grey }); y -= 14; st.notes.split('\n').forEach((l) => { text(l, M, y); y -= 13; }); }
      download(new Blob([await doc.save()], { type: 'application/pdf' }), `${title.toLowerCase()}-${st.number}.pdf`);
    };
    const pdfBtn = ui.btn('Download PDF', async () => { pdfBtn.disabled = true; try { await makePdf(); } catch (e) { toast(e.message); } pdfBtn.disabled = false; }, 'primary');
    root.append(h('div', { class: 'split' },
      h('div', { class: 'panel stack' }, fld('from', 'From (you)', ta(5)), fld('to', kind === 'receipt' ? 'Received from' : 'Bill to', ta(4)),
        h('div', { class: 'grid' }, fld('number', 'Number', h('input', { type: 'text' })), fld('date', 'Date', h('input', { type: 'date' })),
          kind === 'receipt' ? fld('paid', 'Paid by', h('input', { type: 'text' })) : fld('due', kind === 'quote' ? 'Valid until' : 'Due date', h('input', { type: 'date' })),
          fld('cur', 'Currency', ui.select(CUR, st.cur)))),
      h('div', { class: 'panel stack' }, h('b', {}, 'Lines'), items, h('div', { class: 'grid' }, fld('discount', 'Discount %', h('input', { type: 'number', step: 'any' })), fld('tax', 'Tax / VAT %', h('input', { type: 'number', step: 'any' }))),
        fld('notes', 'Notes', ta(3)), tot, h('div', { class: 'row' }, pdfBtn, ui.btn('Start over', () => { store.set(KEY, null); location.reload(); })),
        h('p', { class: 'muted' }, 'Your details are kept in this browser so the next one is quicker.'))));
    paintItems(); totals();
  }
  register({ id: 'invoice', cat: 'business', name: 'Invoice Generator', abbr: 'INV', keys: 'invoice bill pdf freelance client', desc: 'Invoices with line items, tax and discount, saved as PDF', render: (r) => docGen(r, 'invoice') });
  register({ id: 'quote', cat: 'business', name: 'Quote / Estimate Maker', abbr: 'QTE', keys: 'quote estimate quotation proposal pdf', desc: 'Price quotes for clients, saved as PDF', render: (r) => docGen(r, 'quote') });
  register({ id: 'receipt', cat: 'business', name: 'Receipt Generator', abbr: 'RCT', keys: 'receipt payment paid pdf', desc: 'Payment receipts as PDF', render: (r) => docGen(r, 'receipt') });

  // ======================= MONEY CALCULATORS =======================
  const curSel = ['cur', 'Currency', 'USD', { options: CUR }];
  register({ id: 'margin', cat: 'business', name: 'Profit Margin Calculator', abbr: '%', keys: 'profit margin markup gross cost price', desc: 'Margin, markup and profit from cost and price',
    render: (r) => calcTool(r, [['cost', 'Cost', 60], ['price', 'Selling price', 100], curSel], (v) => {
      const p = v.price - v.cost; return { big: [['Profit', money(p, v.cur)], ['Margin', n2(p / v.price * 100) + '%'], ['Markup', n2(p / v.cost * 100) + '%']] };
    }) });
  register({ id: 'markup', cat: 'business', name: 'Markup Calculator', abbr: '↑%', keys: 'markup selling price from cost', desc: 'Selling price from cost and markup, or from a target margin',
    render: (r) => calcTool(r, [['cost', 'Cost', 40], ['pct', 'Percent', 50], ['mode', 'Percent is', 'markup', { options: [['markup', 'Markup on cost'], ['margin', 'Target margin']] }], curSel], (v) => {
      const price = v.mode === 'markup' ? v.cost * (1 + v.pct / 100) : v.cost / (1 - v.pct / 100); if (v.mode === 'margin' && v.pct >= 100) throw new Error('A margin must be under 100%');
      return { big: [['Selling price', money(price, v.cur)], ['Profit', money(price - v.cost, v.cur)]], rows: [['Markup', n2((price - v.cost) / v.cost * 100) + '%'], ['Margin', n2((price - v.cost) / price * 100) + '%']] };
    }) });
  register({ id: 'break-even', cat: 'business', name: 'Break-even Calculator', abbr: 'BE', keys: 'break even point units fixed variable costs', desc: 'Units and revenue needed to cover costs',
    render: (r) => calcTool(r, [['fixed', 'Fixed costs (per month)', 5000], ['price', 'Price per unit', 50], ['vc', 'Variable cost per unit', 20], curSel], (v) => {
      const cm = v.price - v.vc; if (cm <= 0) throw new Error('Price must be higher than the variable cost'); const u = v.fixed / cm;
      return { big: [['Units to break even', Math.ceil(u).toLocaleString()], ['Revenue needed', money(u * v.price, v.cur)]], rows: [['Profit per unit', money(cm, v.cur)], ['Contribution margin', n2(cm / v.price * 100) + '%']] };
    }) });
  register({ id: 'vat', cat: 'business', name: 'VAT / Sales Tax Calculator', abbr: 'TAX', keys: 'vat gst sales tax add remove inclusive exclusive', desc: 'Add tax to a price or take it out',
    render: (r) => calcTool(r, [['amt', 'Amount', 100], ['rate', 'Tax rate %', 20], ['mode', 'The amount', 'ex', { options: [['ex', 'excludes tax (add it)'], ['inc', 'includes tax (remove it)']] }], curSel], (v) => {
      const net = v.mode === 'ex' ? v.amt : v.amt / (1 + v.rate / 100), tax = net * v.rate / 100;
      return { big: [['Before tax', money(net, v.cur)], ['Tax', money(tax, v.cur)], ['With tax', money(net + tax, v.cur)]] };
    }) });
  register({ id: 'discount', cat: 'business', name: 'Discount Calculator', abbr: '−%', keys: 'discount sale percent off price savings', desc: 'Sale price and savings, with a second discount',
    render: (r) => calcTool(r, [['price', 'Original price', 80], ['d1', 'Discount %', 25], ['d2', 'Extra discount % (optional)', 0], curSel], (v) => {
      const p = v.price * (1 - v.d1 / 100) * (1 - v.d2 / 100); return { big: [['You pay', money(p, v.cur)], ['You save', money(v.price - p, v.cur)], ['Total off', n2((1 - p / v.price) * 100) + '%']] };
    }) });
  register({ id: 'loan', cat: 'business', name: 'Loan & Mortgage Calculator', abbr: 'EMI', keys: 'loan mortgage emi monthly payment interest amortization car', desc: 'Monthly payment, total interest and a yearly schedule',
    render: (r) => calcTool(r, [['p', 'Loan amount', 25000], ['rate', 'Interest rate % per year', 7.5], ['years', 'Years', 5], curSel], (v) => {
      const n = Math.round(v.years * 12), i = v.rate / 1200; if (n < 1) throw new Error('Enter how many years');
      const pay = i ? v.p * i / (1 - Math.pow(1 + i, -n)) : v.p / n; let bal = v.p; const t = [['Year', 'Paid', 'Interest', 'Balance left']];
      for (let y = 1; y <= Math.ceil(n / 12); y++) { let paid = 0, int = 0; for (let m = 0; m < 12 && bal > 0.005; m++) { const it = bal * i; int += it; const pr = Math.min(bal, pay - it); bal -= pr; paid += pr + it; } t.push([y, money(paid, v.cur), money(int, v.cur), money(Math.max(0, bal), v.cur)]); }
      return { big: [['Monthly payment', money(pay, v.cur)], ['Total interest', money(pay * n - v.p, v.cur)], ['Total paid', money(pay * n, v.cur)]], table: t };
    }) });
  register({ id: 'compound', cat: 'business', name: 'Compound Interest', abbr: 'CI', keys: 'compound interest savings investment growth contributions', desc: 'Growth with monthly contributions, year by year',
    render: (r) => calcTool(r, [['p', 'Starting amount', 1000], ['add', 'Added each month', 100], ['rate', 'Return % per year', 6], ['years', 'Years', 10], curSel], (v) => {
      let bal = v.p, put = v.p; const i = v.rate / 1200, t = [['Year', 'Put in', 'Interest earned', 'Balance']];
      for (let y = 1; y <= Math.min(100, v.years); y++) { for (let m = 0; m < 12; m++) { bal = bal * (1 + i) + v.add; put += v.add; } t.push([y, money(put, v.cur), money(bal - put, v.cur), money(bal, v.cur)]); }
      return { big: [['Final balance', money(bal, v.cur)], ['You put in', money(put, v.cur)], ['Interest', money(bal - put, v.cur)]], table: t };
    }, { note: 'Interest added monthly. Real returns vary; this is a projection.' }) });
  register({ id: 'tip', cat: 'business', name: 'Tip & Bill Splitter', abbr: 'TIP', keys: 'tip gratuity split bill restaurant people', desc: 'Tip and each person’s share',
    render: (r) => calcTool(r, [['bill', 'Bill', 64], ['tip', 'Tip %', 15], ['people', 'People', 3, { min: 1 }], curSel], (v) => {
      const tip = v.bill * v.tip / 100, tot = v.bill + tip, ppl = Math.max(1, Math.round(v.people));
      return { big: [['Each pays', money(tot / ppl, v.cur)], ['Tip', money(tip, v.cur)], ['Total', money(tot, v.cur)]] };
    }) });
  register({ id: 'salary', cat: 'business', name: 'Salary ↔ Hourly', abbr: 'HR', keys: 'salary hourly wage annual monthly weekly pay convert', desc: 'Hourly, daily, weekly, monthly and yearly pay',
    render: (r) => calcTool(r, [['amt', 'Amount', 25], ['per', 'Per', 'hour', { options: [['hour', 'Hour'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']] }], ['hpw', 'Hours per week', 40], ['wpy', 'Weeks worked per year', 52], curSel], (v) => {
      const hours = v.hpw * v.wpy, perYear = { hour: v.amt * hours, day: v.amt * v.wpy * 5, week: v.amt * v.wpy, month: v.amt * 12, year: v.amt }[v.per];
      return { rows: [['Hourly', money(perYear / hours, v.cur)], ['Daily (5-day week)', money(perYear / (v.wpy * 5), v.cur)], ['Weekly', money(perYear / v.wpy, v.cur)], ['Monthly', money(perYear / 12, v.cur)], ['Yearly', money(perYear, v.cur)]] };
    }) });
  register({ id: 'roi', cat: 'business', name: 'ROI Calculator', abbr: 'ROI', keys: 'return on investment roi annualized gain', desc: 'Return on investment, total and per year',
    render: (r) => calcTool(r, [['inv', 'Amount invested', 10000], ['ret', 'Amount returned', 14500], ['years', 'Years held', 3], curSel], (v) => {
      const g = v.ret - v.inv; return { big: [['Gain', money(g, v.cur)], ['ROI', n2(g / v.inv * 100) + '%'], ['Per year', v.years > 0 ? n2((Math.pow(v.ret / v.inv, 1 / v.years) - 1) * 100) + '%' : '—']] };
    }) });

  // ======================= UTILITIES =======================
  register({
    id: 'calculator', cat: 'utils', name: 'Scientific Calculator', abbr: 'f(x)', keys: 'calculator scientific math trig log sin cos sqrt factorial',
    desc: 'Trig, logs, powers, roots, factorials, nCr and history',
    render(root) {
      let deg = store.get('calc_deg', true), ans = 0; const hist = store.get('calc_hist', []);
      const inp = h('input', { type: 'text', class: 'mono', style: 'font-size:1.4rem;min-height:56px', placeholder: '2(3+4)^2 / sqrt(16)', inputmode: 'text', autocomplete: 'off' });
      const res = h('div', { style: 'font-size:2.2rem;font-weight:700;text-align:right;min-height:3rem;word-break:break-all;font-variant-numeric:tabular-nums' }), hl = h('div', { class: 'stack' });
      const fmt = (x) => !isFinite(x) ? String(x) : Math.abs(x) >= 1e15 || (x !== 0 && Math.abs(x) < 1e-9) ? x.toExponential(10).replace(/\.?0+e/, 'e') : String(+x.toPrecision(14));
      const live = () => { try { res.className = ''; res.textContent = inp.value.trim() ? '= ' + fmt(lib.calc(inp.value, { deg, vars: { ans } })) : ''; } catch (e) { res.textContent = ''; } };
      const paintH = () => { hl.innerHTML = ''; hist.slice(0, 12).forEach(([e, r]) => hl.append(h('button', { type: 'button', class: 'btn', style: 'justify-content:space-between', onclick: () => { inp.value = e; live(); } }, h('span', { class: 'mono' }, e), h('b', {}, r)))); };
      const eq = () => {
        try { const v = lib.calc(inp.value, { deg, vars: { ans } }); ans = v; const r = fmt(v); hist.unshift([inp.value, r]); hist.length = Math.min(hist.length, 30); store.set('calc_hist', hist); paintH(); inp.value = r; res.textContent = ''; }
        catch (e) { res.className = 'err'; res.style.fontSize = '1rem'; res.textContent = e.message; setTimeout(() => { res.style.fontSize = ''; }, 1500); }
      };
      inp.addEventListener('input', live); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); eq(); } });
      const key = (label, ins, cls = '') => ui.btn(label, () => { if (ins === '=') return eq(); if (ins === 'C') { inp.value = ''; live(); return; } if (ins === '⌫') { inp.value = inp.value.slice(0, -1); live(); return; } inp.value += ins; live(); }, cls);
      const keys = [['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['(', '('], [')', ')'], ['C', 'C'],
        ['asin', 'asin('], ['acos', 'acos('], ['atan', 'atan('], ['xʸ', '^'], ['√', 'sqrt('], ['⌫', '⌫'],
        ['ln', 'ln('], ['log', 'log('], ['eˣ', 'exp('], ['x!', '!'], ['nCr', 'nCr('], ['÷', '/'],
        ['7', '7'], ['8', '8'], ['9', '9'], ['π', 'pi'], ['e', 'e'], ['×', '*'],
        ['4', '4'], ['5', '5'], ['6', '6'], ['%', '%'], [',', ','], ['−', '-'],
        ['1', '1'], ['2', '2'], ['3', '3'], ['ans', 'ans'], ['abs', 'abs('], ['+', '+'],
        ['0', '0'], ['.', '.'], ['EXP', 'e'], ['x²', '^2'], ['1/x', '^-1'], ['=', '=']];
      const pad = h('div', { style: 'display:grid;grid-template-columns:repeat(6,1fr);gap:.4rem' }, keys.map(([l, i]) => key(l, i, i === '=' ? 'primary' : /^\d$|^\.$/.test(i) ? '' : 'sm')));
      const mode = ui.seg([['deg', 'Degrees'], ['rad', 'Radians']], deg ? 'deg' : 'rad', (v) => { deg = v === 'deg'; store.set('calc_deg', deg); live(); });
      root.append(h('div', { class: 'split' }, h('div', { class: 'panel stack' }, mode, inp, res, pad), h('div', { class: 'panel stack' }, h('div', { class: 'row', style: 'justify-content:space-between' }, h('b', {}, 'History'), ui.btn('Clear', () => { hist.length = 0; store.set('calc_hist', hist); paintH(); }, 'sm')), hl,
        h('p', { class: 'muted' }, 'Type with your keyboard too: 2pi, 5!, nCr(5,2), sqrt(2), ans. Enter = equals.'))));
      paintH(); inp.focus();
    },
  });

  const dIn = (v) => h('input', { type: 'date', value: v });
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  function ymd(a, b) { let y = b.getFullYear() - a.getFullYear(), m = b.getMonth() - a.getMonth(), d = b.getDate() - a.getDate(); if (d < 0) { m--; d += new Date(b.getFullYear(), b.getMonth(), 0).getDate(); } if (m < 0) { y--; m += 12; } return [y, m, d]; }
  const dayMs = 864e5, days = (a, b) => Math.round((b - a) / dayMs);
  register({
    id: 'age', cat: 'utils', name: 'Age Calculator', abbr: 'AGE', keys: 'age birthday how old date of birth next birthday',
    desc: 'Exact age, days lived and the next birthday',
    render(root) {
      const b = dIn('2000-01-01'), on = dIn(iso(new Date())), out = h('div', { class: 'panel' });
      const run = () => {
        out.innerHTML = ''; if (!b.value || !on.value) return; const A = parseD(b.value), B = parseD(on.value); if (A > B) { out.append(h('p', { class: 'err' }, 'Birth date is after the other date.')); return; }
        const [y, m, d] = ymd(A, B), nb = new Date(B.getFullYear(), A.getMonth(), A.getDate()); if (nb < B) nb.setFullYear(nb.getFullYear() + 1); const toNext = days(B, nb);
        out.append(h('div', { class: 'stats' }, ui.stat('Years', y), ui.stat('Months', m), ui.stat('Days', d)), h('table', { class: 'kv' }, [['Total days', days(A, B).toLocaleString()], ['Total weeks', Math.floor(days(A, B) / 7).toLocaleString()], ['Total months', (y * 12 + m).toLocaleString()],
          ['Born on a', A.toLocaleDateString(undefined, { weekday: 'long' })], ['Next birthday', toNext === 0 ? 'Today! 🎉' : `${nb.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} (in ${toNext} days, turning ${nb.getFullYear() - A.getFullYear()})`]].map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v)))));
      };
      [b, on].forEach((x) => x.addEventListener('input', run));
      root.append(h('div', { class: 'split' }, h('div', { class: 'panel grid' }, ui.field('Date of birth', b), ui.field('Age on', on)), out)); run();
    },
  });
  register({
    id: 'date-diff', cat: 'utils', name: 'Date Difference', abbr: 'Δd', keys: 'days between dates count working business days weeks',
    desc: 'Days, weeks and working days between two dates',
    render(root) {
      const t = new Date(), a = dIn(iso(t)), b = dIn(iso(new Date(t.getFullYear(), 11, 31))), incl = ui.check('Count the end date too', false, () => run()), out = h('div', { class: 'panel' });
      const run = () => {
        out.innerHTML = ''; if (!a.value || !b.value) return; let A = parseD(a.value), B = parseD(b.value), sign = 1; if (A > B) { [A, B] = [B, A]; sign = -1; }
        const n = days(A, B) + (incl.input.checked ? 1 : 0); let work = 0; for (let d = new Date(A); d < B || (incl.input.checked && +d === +B); d.setDate(d.getDate() + 1)) { const w = d.getDay(); if (w && w < 6) work++; if (work > 1e6) break; }
        const [y, m, dd] = ymd(A, B);
        out.append(h('div', { class: 'stats' }, ui.stat('Days', (sign * n).toLocaleString()), ui.stat('Working days', work.toLocaleString()), ui.stat('Weeks', n >= 7 ? `${Math.floor(n / 7)}w ${n % 7}d` : `${n}d`)),
          h('p', {}, `${y} years, ${m} months, ${dd} days`));
      };
      [a, b].forEach((x) => x.addEventListener('input', run));
      root.append(h('div', { class: 'split' }, h('div', { class: 'panel stack' }, h('div', { class: 'grid' }, ui.field('From', a), ui.field('To', b)), incl), out)); run();
    },
  });
  register({
    id: 'date-add', cat: 'utils', name: 'Add or Subtract Days', abbr: '±d', keys: 'add days weeks months date calculator deadline future past business days',
    desc: 'What date is 90 days (or working days) from now?',
    render(root) {
      const a = dIn(iso(new Date())), n = h('input', { type: 'number', value: 30 }), unit = ui.select([['d', 'Days'], ['w', 'Weeks'], ['m', 'Months'], ['y', 'Years'], ['bd', 'Working days']], 'd', () => run()), sub = ui.check('Subtract instead', false, () => run()), out = h('div', { class: 'panel' });
      const run = () => {
        out.innerHTML = ''; if (!a.value) return; const d = parseD(a.value), k = (sub.input.checked ? -1 : 1) * Math.round(+n.value || 0);
        if (unit.value === 'd') d.setDate(d.getDate() + k); else if (unit.value === 'w') d.setDate(d.getDate() + 7 * k); else if (unit.value === 'm') d.setMonth(d.getMonth() + k); else if (unit.value === 'y') d.setFullYear(d.getFullYear() + k);
        else { let left = Math.abs(k); const s = Math.sign(k) || 1; while (left > 0) { d.setDate(d.getDate() + s); const w = d.getDay(); if (w && w < 6) left--; } }
        out.append(h('p', { style: 'font-size:1.6rem;font-weight:700;margin:0' }, d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })), h('p', { class: 'muted' }, iso(d)));
      };
      [a, n].forEach((x) => x.addEventListener('input', run));
      root.append(h('div', { class: 'split' }, h('div', { class: 'panel stack' }, h('div', { class: 'grid' }, ui.field('Start date', a), ui.field('Amount', n), ui.field('Unit', unit)), sub), out)); run();
    },
  });
  register({
    id: 'timezone', cat: 'utils', name: 'Time Zone Converter', abbr: 'TZ', keys: 'time zone convert world clock meeting utc gmt est pst',
    desc: 'See a time in other cities, and a live world clock',
    render(root) {
      const zones = (Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : ['UTC', 'Europe/London', 'America/New_York']);
      const here = Intl.DateTimeFormat().resolvedOptions().timeZone, now = new Date();
      const when = h('input', { type: 'datetime-local', value: `${iso(now)}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` });
      const from = ui.select(zones.map((z) => [z, z.replace(/_/g, ' ')]), zones.includes(here) ? here : 'UTC', () => run());
      const picks = store.get('tz_list', ['UTC', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Africa/Lagos', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney']);
      const add = ui.select(zones.map((z) => [z, z.replace(/_/g, ' ')]), 'Europe/Paris'), out = h('div', { class: 'panel' });
      const offset = (z, d) => { const p = new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(d).reduce((o, x) => (o[x.type] = +x.value, o), {}); return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - d.getTime()) / 6e4; };
      const run = () => {
        out.innerHTML = ''; if (!when.value) return;
        const [ds, ts] = when.value.split('T'), [y, mo, da] = ds.split('-').map(Number), [hh, mi] = ts.split(':').map(Number);
        let t = Date.UTC(y, mo - 1, da, hh, mi); t -= offset(from.value, new Date(t)) * 6e4; const d = new Date(t);
        out.append(h('table', { class: 'kv' }, [from.value, ...picks.filter((z) => z !== from.value)].map((z) => h('tr', {}, h('th', {}, z.split('/').pop().replace(/_/g, ' ')),
          h('td', {}, d.toLocaleString(undefined, { timeZone: z, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), ' ', h('span', { class: 'muted' }, 'UTC' + (offset(z, d) >= 0 ? '+' : '') + offset(z, d) / 60)),
          z === from.value ? h('td') : h('td', {}, ui.btn('✕', () => { picks.splice(picks.indexOf(z), 1); store.set('tz_list', picks); run(); }, 'sm'))))));
      };
      when.addEventListener('input', run);
      root.append(h('div', { class: 'split' }, h('div', { class: 'panel stack' }, ui.field('Date and time', when), ui.field('In time zone', from), ui.btn('Now', () => { const n = new Date(); when.value = `${iso(n)}T${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`; from.value = zones.includes(here) ? here : 'UTC'; run(); }, 'sm'),
        h('div', { class: 'row' }, h('div', { class: 'grow' }, add), ui.btn('Add city', () => { if (!picks.includes(add.value)) { picks.push(add.value); store.set('tz_list', picks); run(); } }, 'sm'))), out)); run();
    },
  });
  register({
    id: 'stopwatch', cat: 'utils', name: 'Stopwatch & Timer', abbr: '⏱', keys: 'stopwatch timer countdown alarm laps pomodoro',
    desc: 'Stopwatch with laps, and a countdown with an alarm',
    render(root) {
      const big = 'font-size:clamp(2.4rem,8vw,4rem);font-weight:700;font-variant-numeric:tabular-nums;text-align:center';
      const fmt = (ms) => { const s = ms / 1000, hh = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = s % 60; return (hh ? hh + ':' : '') + String(m).padStart(2, '0') + ':' + ss.toFixed(2).padStart(5, '0'); };
      // stopwatch
      let t0 = 0, acc = 0, run = false, raf; const sw = h('div', { style: big }, '00:00.00'), laps = h('ol', { class: 'mono' });
      const tick = () => { if (!sw.isConnected) return; sw.textContent = fmt(acc + (run ? performance.now() - t0 : 0)); if (run) raf = requestAnimationFrame(tick); };
      const ss = ui.btn('Start', () => { if (run) { acc += performance.now() - t0; run = false; ss.textContent = 'Start'; } else { t0 = performance.now(); run = true; ss.textContent = 'Pause'; tick(); } }, 'primary');
      // countdown
      const mIn = h('input', { type: 'number', value: 25, min: 0 }), sIn = h('input', { type: 'number', value: 0, min: 0, max: 59 }), cd = h('div', { style: big }, '25:00.00'); let end = 0, left = 0, cRun = false, iv;
      const beep = () => { try { const c = lib.audioCtx(); [0, 0.35, 0.7].forEach((t) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; o.connect(g); g.connect(c.destination); g.gain.setValueAtTime(0.3, c.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + t + 0.3); o.start(c.currentTime + t); o.stop(c.currentTime + t + 0.3); }); } catch (e) { /* no audio */ } };
      const cTick = () => { if (!cd.isConnected) return clearInterval(iv); const l = cRun ? end - Date.now() : left; cd.textContent = fmt(Math.max(0, l)); if (cRun && l <= 0) { cRun = false; clearInterval(iv); cs.textContent = 'Start'; cd.textContent = "Time's up!"; beep(); toast("Time's up!"); } };
      const cs = ui.btn('Start', () => { if (cRun) { left = end - Date.now(); cRun = false; clearInterval(iv); cs.textContent = 'Start'; } else { if (!left) left = ((+mIn.value || 0) * 60 + (+sIn.value || 0)) * 1000; end = Date.now() + left; cRun = true; cs.textContent = 'Pause'; iv = setInterval(cTick, 50); } }, 'primary');
      [mIn, sIn].forEach((x) => x.addEventListener('input', () => { if (!cRun) { left = 0; cd.textContent = fmt(((+mIn.value || 0) * 60 + (+sIn.value || 0)) * 1000); } }));
      root.append(h('div', { class: 'split' },
        h('div', { class: 'panel stack' }, h('b', {}, 'Stopwatch'), sw, h('div', { class: 'row', style: 'justify-content:center' }, ss, ui.btn('Lap', () => { if (run || acc) laps.prepend(h('li', {}, sw.textContent)); }), ui.btn('Reset', () => { run = false; acc = 0; ss.textContent = 'Start'; laps.innerHTML = ''; tick(); })), laps),
        h('div', { class: 'panel stack' }, h('b', {}, 'Countdown'), cd, h('div', { class: 'row', style: 'justify-content:center' }, h('div', { style: 'width:90px' }, ui.field('Minutes', mIn)), h('div', { style: 'width:90px' }, ui.field('Seconds', sIn))),
          h('div', { class: 'row', style: 'justify-content:center' }, [1, 5, 10, 25].map((m) => ui.btn(m + ' min', () => { mIn.value = m; sIn.value = 0; left = 0; cRun = false; clearInterval(iv); cs.textContent = 'Start'; cd.textContent = fmt(m * 60000); }, 'sm'))),
          h('div', { class: 'row', style: 'justify-content:center' }, cs, ui.btn('Reset', () => { cRun = false; clearInterval(iv); left = 0; cs.textContent = 'Start'; cd.textContent = fmt(((+mIn.value || 0) * 60 + (+sIn.value || 0)) * 1000); })))));
    },
  });
  register({ id: 'bmi', cat: 'utils', name: 'BMI Calculator', abbr: 'BMI', keys: 'bmi body mass index weight height health', desc: 'Body mass index in metric or imperial',
    render: (r) => calcTool(r, [['units', 'Units', 'metric', { options: [['metric', 'kg and cm'], ['imperial', 'lb and inches']] }], ['w', 'Weight', 70], ['ht', 'Height', 175]], (v) => {
      const bmi = v.units === 'metric' ? v.w / Math.pow(v.ht / 100, 2) : 703 * v.w / (v.ht * v.ht); if (!isFinite(bmi) || bmi <= 0) throw new Error('Enter weight and height');
      const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Healthy range' : bmi < 30 ? 'Overweight' : 'Obese';
      return { big: [['BMI', bmi.toFixed(1)], ['Category', cat]], rows: [['Healthy range for this height', v.units === 'metric' ? `${(18.5 * Math.pow(v.ht / 100, 2)).toFixed(1)} – ${(24.9 * Math.pow(v.ht / 100, 2)).toFixed(1)} kg` : `${(18.5 * v.ht * v.ht / 703).toFixed(1)} – ${(24.9 * v.ht * v.ht / 703).toFixed(1)} lb`]] };
    }, { note: 'BMI is a rough guide for adults and does not account for muscle, age or build.' }) });
  register({
    id: 'random', cat: 'utils', name: 'Random Picker', abbr: '🎲', keys: 'random number generator dice coin flip pick name list shuffle raffle',
    desc: 'Random numbers, dice, coin flips and picking from a list',
    render(root) {
      const R = W.randInt, big = (t) => h('div', { style: 'font-size:2.6rem;font-weight:700;text-align:center;min-height:3.4rem;word-break:break-word' }, t);
      const lo = h('input', { type: 'number', value: 1 }), hi = h('input', { type: 'number', value: 100 }), cnt = h('input', { type: 'number', value: 1, min: 1, max: 1000 }), uniq = ui.check('No repeats', true), n1 = big('–');
      const list = ui.textarea({ class: 'short', value: 'Ada\nLin\nMo\nZoe\nSam', style: 'font-family:inherit' }), n2el = big('–');
      const d1 = big('🎲'), c1 = big('🪙');
      root.append(h('div', { class: 'grid' },
        h('div', { class: 'panel stack' }, h('b', {}, 'Number'), h('div', { class: 'row' }, ui.field('From', lo), ui.field('To', hi), ui.field('How many', cnt)), uniq, n1, ui.btn('Generate', () => {
          const a = Math.ceil(Math.min(+lo.value, +hi.value)), b = Math.floor(Math.max(+lo.value, +hi.value)), k = Math.max(1, Math.min(1000, +cnt.value)), span = b - a + 1;
          if (uniq.input.checked && k > span) { n1.textContent = 'Range too small'; return; }
          const out = new Set(), arr = []; while (arr.length < k) { const v = a + R(span); if (uniq.input.checked) { if (out.has(v)) continue; out.add(v); } arr.push(v); }
          n1.style.fontSize = k > 3 ? '1.2rem' : ''; n1.textContent = arr.join(', ');
        }, 'primary')),
        h('div', { class: 'panel stack' }, h('b', {}, 'Pick from a list'), list, n2el, h('div', { class: 'row' }, ui.btn('Pick one', () => { const l = list.value.split('\n').map((x) => x.trim()).filter(Boolean); n2el.style.fontSize = ''; n2el.textContent = l.length ? l[R(l.length)] : '–'; }, 'primary'),
          ui.btn('Shuffle all', () => { const l = list.value.split('\n').map((x) => x.trim()).filter(Boolean); for (let i = l.length - 1; i > 0; i--) { const j = R(i + 1); [l[i], l[j]] = [l[j], l[i]]; } n2el.style.fontSize = '1.1rem'; n2el.textContent = l.join(' → '); }))),
        h('div', { class: 'panel stack' }, h('b', {}, 'Dice and coin'), d1, h('div', { class: 'row' }, [4, 6, 8, 10, 12, 20].map((s) => ui.btn('d' + s, () => { d1.textContent = String(1 + R(s)); }, 'sm')), ui.btn('2d6', () => { const a = 1 + R(6), b = 1 + R(6); d1.textContent = `${a} + ${b} = ${a + b}`; }, 'sm')),
          c1, ui.btn('Flip a coin', () => { c1.textContent = R(2) ? 'Heads' : 'Tails'; }, 'primary'))));
    },
  });
  register({
    id: 'roman', cat: 'utils', name: 'Roman Numerals', abbr: 'XII', keys: 'roman numerals convert numbers year',
    desc: 'Numbers to Roman numerals and back',
    render(root) {
      const a = h('input', { type: 'text', value: '2026', class: 'mono' }), b = h('input', { type: 'text', class: 'mono' }), msg = h('p', { class: 'err' });
      const M = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
      const to = (n) => M.reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
      const from = (s) => { s = s.toUpperCase().trim(); let n = 0, i = 0; for (const [v, r] of M) while (s.startsWith(r, i)) { n += v; i += r.length; } if (i !== s.length || to(n) !== s) throw new Error('Not a valid Roman numeral'); return n; };
      a.addEventListener('input', () => { msg.textContent = ''; const n = +a.value; if (n >= 1 && n <= 3999 && Number.isInteger(n)) b.value = to(n); else { b.value = ''; if (a.value) msg.textContent = 'Use a whole number from 1 to 3999'; } });
      b.addEventListener('input', () => { msg.textContent = ''; try { a.value = b.value ? from(b.value) : ''; } catch (e) { msg.textContent = e.message; } });
      root.append(h('div', { class: 'panel grid' }, ui.field('Number', a), ui.field('Roman', b)), msg); a.dispatchEvent(new Event('input'));
    },
  });
  register({
    id: 'num-words', cat: 'utils', name: 'Number to Words', abbr: '1→a', keys: 'number to words spell out cheque check amount english',
    desc: 'Spell out numbers in English, e.g. for cheques',
    render(root) {
      const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
      const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'], big = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion'];
      const h3 = (n) => { const hh = Math.floor(n / 100), r = n % 100; return [hh ? ones[hh] + ' hundred' : '', r ? (hh ? 'and ' : '') + (r < 20 ? ones[r] : tens[Math.floor(r / 10)] + (r % 10 ? '-' + ones[r % 10] : '')) : ''].filter(Boolean).join(' '); };
      const words = (n) => { if (n === 0n) return 'zero'; const parts = []; let i = 0; while (n > 0n) { const c = Number(n % 1000n); if (c) parts.unshift(h3(c) + (big[i] ? ' ' + big[i] : '')); n /= 1000n; i++; if (i >= big.length && n > 0n) throw new Error('Number is too big'); } return parts.join(', '); };
      const a = h('input', { type: 'text', value: '1234.56', class: 'mono', inputmode: 'decimal' }), cur = h('input', { type: 'text', value: 'dollars' }), cents = h('input', { type: 'text', value: 'cents' }), out = ui.output({ class: 'short', style: 'font-family:inherit' });
      const run = () => {
        try {
          const m = /^\s*(-)?(\d[\d,]*)(?:\.(\d+))?\s*$/.exec(a.value); if (!m) throw new Error('Type a number like 1234.56');
          const w = words(BigInt(m[2].replace(/,/g, ''))), dec = m[3] ? (m[3] + '0').slice(0, 2) : '';
          const plain = (m[1] ? 'minus ' : '') + w + (m[3] ? ' point ' + [...m[3]].map((d) => ones[+d] || 'zero').join(' ') : '');
          const cheque = (m[1] ? 'minus ' : '') + w + ' ' + cur.value + (dec ? ` and ${+dec ? words(BigInt(+dec)) : 'zero'} ${cents.value}` : '');
          out.ta.value = plain.charAt(0).toUpperCase() + plain.slice(1) + '\n\n' + cheque.charAt(0).toUpperCase() + cheque.slice(1);
        } catch (e) { out.ta.value = e.message; }
      };
      [a, cur, cents].forEach((x) => x.addEventListener('input', run));
      root.append(h('div', { class: 'panel grid' }, ui.field('Number', a), ui.field('Currency word', cur), ui.field('Cents word', cents)), out); run();
    },
  });
  register({ id: 'aspect', cat: 'utils', name: 'Aspect Ratio Calculator', abbr: '16:9', keys: 'aspect ratio resolution scale dimensions width height', desc: 'Find the ratio, or scale a size keeping its ratio',
    render: (r) => calcTool(r, [['w', 'Width', 1920], ['ht', 'Height', 1080], ['nw', 'New width (optional)', 1280]], (v) => {
      const g = (a, b) => b ? g(b, a % b) : a, d = g(Math.round(v.w), Math.round(v.ht)) || 1;
      return { big: [['Ratio', `${Math.round(v.w) / d}:${Math.round(v.ht) / d}`], ['Decimal', (v.w / v.ht).toFixed(4)]], rows: v.nw ? [[`At ${v.nw} wide`, `${v.nw} × ${Math.round(v.nw * v.ht / v.w)}`]] : [] };
    }) });
  register({ id: 'fuel', cat: 'utils', name: 'Trip Fuel Cost', abbr: '⛽', keys: 'fuel gas petrol cost trip mileage mpg consumption', desc: 'What a drive will cost in fuel',
    render: (r) => calcTool(r, [['dist', 'Distance', 300], ['units', 'Units', 'metric', { options: [['metric', 'km and L/100 km'], ['us', 'miles and MPG (US)'], ['uk', 'miles and MPG (UK)']] }], ['eff', 'Fuel use (L/100 km or MPG)', 7], ['price', 'Price per litre / gallon', 1.8], ['people', 'People sharing', 1, { min: 1 }], curSel], (v) => {
      const fuel = v.units === 'metric' ? v.dist * v.eff / 100 : v.dist / v.eff, cost = fuel * v.price;
      return { big: [['Total cost', money(cost, v.cur)], ['Per person', money(cost / Math.max(1, v.people), v.cur)], ['Fuel needed', n2(fuel) + (v.units === 'metric' ? ' L' : ' gal')]] };
    }) });
})();
