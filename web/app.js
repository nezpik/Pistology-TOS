const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const svg = (tag, at, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in at) e.setAttribute(k, at[k]); if (text != null) e.textContent = text; return e; };
const num = (v, d = 0) => v.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d });
const tonnes = kg => num(kg / 1000, 1) + ' t';

// ---- The Blood core ----
const wasmBytes = Uint8Array.from(atob($('wasm').textContent), c => c.charCodeAt(0));
$('wasm').remove();
const core = {
  start() { this.module ??= new WebAssembly.Module(wasmBytes); this.e = new WebAssembly.Instance(this.module, {}).exports; this.e.__wasm_call_ctors?.(); },
  // Runs `f` with each typed array copied into the module. A trap leaves the module unusable, so restart it.
  call(arrays, f) {
    const held = [];
    try {
      const args = [];
      for (const a of arrays) {
        const p = a.byteLength ? this.e.blood_alloc(a.byteLength, 16) >>> 0 : 0;
        if (a.byteLength && !p) throw new Error('Out of memory.');
        if (p) { held.push([p, a.byteLength]); new Uint8Array(this.e.memory.buffer, p, a.byteLength).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); }
        args.push(p, a.length);
      }
      const r = f(args, this.e);
      for (const [p, n] of held) this.e.blood_free(p, n);
      return r;
    } catch (err) { this.start(); throw err; }
  },
  text(arrays, name, ...rest) {
    let cap = 1 << 20;
    for (;;) {
      const got = this.call([...arrays, new Uint8Array(cap)], (a, e) => {
        const n = e[name](...rest, ...a) >>> 0;
        return n <= cap ? new TextDecoder().decode(new Uint8Array(e.memory.buffer, a[a.length - 2], n)) : n;
      });
      if (typeof got === 'string') return got;
      cap = got;
    }
  },
  open: (edi, ship, ports) => JSON.parse(core.text([edi, ship, enc(ports.join(','))], 'bv_open')),
  compare: (a, b) => JSON.parse(core.text([a, b], 'bv_compare')),
  port: (berth, turned, L) => JSON.parse(core.text([], 'bv_port', berth, turned ? 1 : 0, L.loa, L.beam, (L.bow + L.stern) / 2, L.depth - L.draft)),
  fit: (loa, draft, tide) => JSON.parse(core.text([], 'bv_fit', loa, draft, tide)),
  sample: i => enc(core.text([], 'bv_sample', i)),
  camera: c => core.call([c, new Float32Array(25)], (a, e) => { e.bv_camera(...a); return new Float32Array(e.memory.buffer, a[2], 25).slice(); }),
  pick: (c, boxes, x, y) => core.call([c, boxes], (a, e) => e.bv_pick(...a, x, y)),
};
const enc = s => new TextEncoder().encode(s);

// ---- State ----
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'], REST = '#7d8a8c', QUIET = ['#465154', '#b4bfc2'];
let light = false;
const BLUES = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac'];
const KIND = { dry: 'Dry', reefer: 'Reefer', open: 'Open top', flat: 'Flat rack', tank: 'Tank', bulk: 'Break-bulk', other: 'Other' };
const CHECKS = {
  TRUNCATED: 'File cut short', PARTIAL: 'Partial bayplan', BLOCKED: 'Slot closed for cargo', EXTRA: 'More than one message', COUNT: 'Segment count differs', NO_CELL: 'No stowage cell', NO_ID: 'No container number', ID_TWICE: 'Container stowed twice',
  CELL_TWICE: 'Two units in one cell', CHECK_DIGIT: 'Wrong check digit', NO_WEIGHT: 'Weight missing', NO_POD: 'Discharge port missing', BAY_PARITY: 'Length does not match bay',
  FLOATING: 'Nothing underneath', HALF_SUPPORT: 'Supported at one end', TWENTY_ON_FORTY: '20 ft on top of 40 ft', OVERHEIGHT: 'Stowed on an overheight unit', NO_SLOT: 'Slot not on this ship',
  SLOT_SIZE: 'Slot does not take this size', NO_PLUG: 'Reefer without a plug', STACK_WEIGHT: 'Stack over its weight limit', TOP_HEAVY: 'Over 5 t heavier than the unit below', RESTOW: 'Blocks an earlier port', DG_SEGREGATION: 'Dangerous goods too close',
};
const LEVEL = { error: 'Error', warn: 'Warning', info: 'Note' };
let edi, ship = new Uint8Array(0), isSample = false, doc, diff = null, order = [], tab = 'checks', selected = -1, marked = new Set(), stop = 0, bay = -1, isolate = false, freeSlots = false, hidden = new Set(), status = [], boxes = new Float32Array(0);
const cam = { yaw: 0.62, pitch: 0.34, dist: 260, x: 0, y: 14, z: 0 };
let renderer;
const harbour = { on: false, berth: 0, turned: false, tide: 2.2, scene: null };
// Ships in the port authority's list of authorised movements at Agadir, 14 February to 23 December 2026.
const CALLED = [['Costa Fortuna', 'cruise ship', 1, 272, 36], ['MSC Alabama III', 'container ship', 1, 243, 32], ['MSC Nederland III', 'container ship', 1, 237, 32], ['MSC Olia', 'container ship', 1, 231, 32], ['Pan Topaz', 'bulk carrier', 1, 230, 32], ['MSC Cordelia III', 'container ship', 2, 222, 30], ['Songa Panther', 'container ship', 4, 172, 29], ['Ghana Express', 'reefer', 4, 158, 25], ['CMA CGM Dakhla', 'container ship', 6, 152, 24], ['Rix Onyx', 'dry cargo', 15, 90, 15]];

// ---- Colour ----
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
let legend = [], keyOf = () => '';
const top8 = f => { const n = new Map(); for (const u of doc.units) n.set(f(u), (n.get(f(u)) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(x => x[0]); };
function setMode() {
  const mode = $('mode').value, set = (f, keys) => { keyOf = f; legend = keys; };
  // Colour follows the name, so a new rotation does not repaint the ports.
  const named = (f, names, label = x => x || 'Not given') => { const m = new Map(names.map((k, i) => [k, i < 8 ? k : '\0'])); const rows = names.slice(0, 8).map((k, i) => ({ k, label: label(k), c: SERIES[i] })); if (names.length > 8) rows.push({ k: '\0', label: `${names.length - 8} others`, c: REST }); set(u => m.get(f(u)), rows); };
  if (mode === 'pod') { named(u => u.pod, [...new Set(doc.units.map(u => u.pod))].sort()); const at = l => l.k === '\0' ? 1e9 : order.indexOf(l.k); legend.sort((a, b) => at(a) - at(b)); }
  if (mode === 'carrier') named(u => u.carrier, top8(u => u.carrier));
  if (mode === 'kind') named(u => u.kind, Object.keys(KIND).filter(k => doc.units.some(u => u.kind === k)), k => KIND[k]);
  if (mode === 'weight') set(u => u.kg <= 0 ? 'x' : String(Math.min(5, Math.floor(u.kg / 5000))), [...['Under 5 t', '5 to 10 t', '10 to 15 t', '15 to 20 t', '20 to 25 t', '25 t and over'].map((label, i) => ({ k: String(i), label, c: BLUES[i] })), { k: 'x', label: 'Not given', c: REST }]);
  if (mode === 'dg') { const cls = [...new Set(doc.units.flatMap(u => u.dg.slice(0, 1).map(d => d.class)))].sort(); named(u => u.dg[0]?.class ?? '-', cls, k => 'Class ' + k); legend.push({ k: '-', label: 'Not dangerous', c: QUIET[light ? 1 : 0] }); const f = keyOf; keyOf = u => u.dg.length ? f(u) : '-'; }
  if (mode === 'check') set(u => status[doc.units.indexOf(u)] || 'ok', [{ k: 'error', label: 'Error', c: '#dc3c3d' }, { k: 'warn', label: 'Warning', c: '#fbb315' }, { k: 'info', label: 'Note', c: '#84b9f3' }, { k: 'ok', label: 'No finding', c: QUIET[light ? 1 : 0] }]);
  if (mode === 'change') { const on = new Set(diff?.loaded), mv = new Set(diff?.shifted.map(m => m.id)); set(u => on.has(u.id) ? 'new' : mv.has(u.id) ? 'moved' : 'same', [{ k: 'new', label: 'Loaded', c: SERIES[2] }, { k: 'moved', label: 'Shifted', c: SERIES[1] }, { k: 'same', label: diff ? 'Unchanged' : 'No earlier plan yet', c: QUIET[light ? 1 : 0] }]); }
  const tone = new Map(legend.map(l => [l.k, l]));
  for (const l of legend) l.n = 0;
  doc.units.forEach((u, i) => { u.i = i; u.key = mode === 'check' ? status[i] || 'ok' : keyOf(u); const l = tone.get(u.key); u.hex = l.c; u.c = rgb(l.c); l.n++; });
  legend = legend.filter(l => l.n);
  drawLegend();
}
function drawLegend() {
  $('legend').replaceChildren(...legend.map(l => {
    const b = el('button', { title: 'Show or hide', onclick: () => { hidden.has(l.k) ? hidden.delete(l.k) : hidden.add(l.k); drawLegend(); refresh(); } }, el('i', { className: 'sw' }), el('b', {}, l.label), el('small', {}, num(l.n)));
    b.firstChild.style.background = l.c; b.setAttribute('aria-pressed', !hidden.has(l.k)); return b;
  }));
}

// ---- Scene ----
const rank = u => { const r = order.indexOf(u.pod); return r < 0 ? 1e9 : r; };
const aboard = u => rank(u) >= stop;
const bayPair = () => { const b = doc.layout.bays, i = Math.max(0, bay); return b[i].joined && b[i + 1] ? [b[i], b[i + 1]] : [b[i]]; };
const unitBays = u => u.bay % 2 ? [u.bay] : [u.bay - 1, u.bay + 1];
const inBay = (u, set) => unitBays(u).some(b => set.has(b));
function refresh() {
  const L = doc.layout, solid = [], ghost = [], only = isolate ? new Set(bayPair().map(b => b.bay)) : null;
  boxes = new Float32Array(doc.units.length * 7);
  doc.units.forEach((u, i) => {
    const o = i * 7; boxes.set([u.x, u.y, u.z, u.l, u.h, u.w, 0], o);
    if (!aboard(u)) return;
    // While something is marked, the rest turns to outlines so a unit deep in the stow is visible.
    const lit = i === selected || marked.has(i), shown = !hidden.has(u.key) && !marked.size && (!only || inBay(u, only));
    if (shown || lit) { boxes[o + 6] = 1; solid.push(u.x, u.y, u.z, u.l, u.h, u.w, ...u.c, lit ? 2 : 1); }
    else if (!only || marked.size) ghost.push(u.x, u.y, u.z, u.l, u.h, u.w, ...(light ? [.3, .38, .41, .2] : [.5, .58, .6, .13]));
  });
  const paint = { bridge: [.84, .86, .84], funnel: [.86, .5, .13], hatch: [.29, .22, .2], lashing: [.42, .47, .48] };
  for (const s of L.solids) if (!only || s.kind === 'hatch') {
    const at = only && !bayPair().some(b => Math.abs(b.x - s.x) < 7);
    if (at) continue;
    if (s.kind === 'lashing' || marked.size && s.kind === 'hatch') ghost.push(s.x, s.y, s.z, s.l, s.h, s.w, ...paint.lashing, marked.size ? .3 : .8); else solid.push(s.x, s.y, s.z, s.l, s.h, s.w, ...paint[s.kind], 3);
  }
  if (freeSlots) for (let i = 0; i < L.empty.length; i += 7) if (!only || only.has(L.empty[i])) ghost.push(L.empty[i + 3], L.empty[i + 4], L.empty[i + 5], 6.06, 2.55, 2.44, ...(L.empty[i + 6] ? (light ? [.08, .4, .8] : [.35, .75, 1]) : light ? [.3, .38, .4] : [.75, .82, .8]), .4);
  renderer.setBoxes(solid, ghost); redraw();
}
let queued = false;
const camArray = () => new Float64Array([cam.yaw, cam.pitch, cam.dist, cam.x, cam.y, cam.z, $('gl').clientWidth / Math.max(1, $('gl').clientHeight)]);
function redraw() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (doc) { const m = core.camera(camArray()); renderer.draw(m, !isolate); placeBerths(m); } }); }
// ---- Port ----
function setHarbour() {
  $('agadir').setAttribute('aria-pressed', harbour.on); $('harbour').hidden = !harbour.on;
  if (harbour.on) {
    harbour.scene = core.port(harbour.berth, harbour.turned, doc.layout); renderer.setPort(harbour.scene);
    $('berths').replaceChildren(...harbour.scene.labels.map((l, i) => { const b = el('button', { onclick: () => berthAt(i) }, l.name); b.setAttribute('aria-pressed', i === harbour.berth); return b; }));
  }
  setTide();
}
// The ship floats at its draught, so the port moves down past it as the tide rises.
function setTide() { renderer.port = harbour.on ? { up: doc.layout.draft - harbour.tide, tide: harbour.tide } : null; redraw(); }
function berthAt(i) { harbour.berth = i; tab = 'port'; const far = cam.dist > 700; setHarbour(); drawPanel(); if (far) look('port'); }
function placeBerths(m) {
  const box = $('berths'), show = harbour.on && !isolate && cam.dist > 420; box.hidden = !show; if (!show) return;
  const w = $('gl').clientWidth, h = $('gl').clientHeight;
  harbour.scene.labels.forEach((l, i) => {
    const p = [l.x, l.y + doc.layout.draft - harbour.tide, l.z], at = r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r], d = at(3), x = (at(0) / d + 1) / 2 * w, y = (1 - at(1) / d) / 2 * h, b = box.children[i];
    b.hidden = d <= 0 || x < 0 || x > w || y < 20 || y > h; b.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
  });
}
function look(view) {
  if (view === 'port') { const s = harbour.scene, a = $('gl').clientWidth / $('gl').clientHeight; Object.assign(cam, { yaw: s.yaw, pitch: .78, dist: 1650 * Math.max(1, 1.25 / a), x: s.x, y: 0, z: s.z }); return redraw(); }
  const L = doc.layout, a = $('gl').clientWidth / $('gl').clientHeight, half = Math.tan(.35), wide = L.loa * .56 / (half * a);
  const to = { iso: [.78, .36, wide * .98, 14], side: [Math.PI / 2, .03, wide * 1.06, 20], top: [Math.PI / 2, 1.5, wide * 1.1, 10], bow: [0, .12, L.loa * .5 + Math.max(62, L.beam * .8 / (half * a)), 22] }[view];
  // Alongside, look from the water.
  if (harbour.on && harbour.turned && view !== 'top') to[0] = -to[0];
  Object.assign(cam, { yaw: to[0], pitch: to[1], dist: to[2], x: (L.bow + L.stern) / 2, y: to[3], z: 0 }); redraw();
}
function flyTo(list) {
  if (!list.length) return;
  const us = list.map(i => doc.units[i]), mean = k => us.reduce((s, u) => s + u[k], 0) / us.length, reach = Math.max(...us.map(u => Math.abs(u.x - mean('x'))));
  Object.assign(cam, { x: mean('x'), y: mean('y'), z: mean('z'), dist: Math.min(cam.dist, Math.max(70, reach * 3.4)) });
}

// ---- Selecting ----
function select(i, mark = []) {
  selected = i; marked = new Set(mark);
  if (i >= 0) { const u = doc.units[i]; bay = bayIndex(u); if (stop && !aboard(u)) stop = 0; }
  drawUnit(); drawPanel(); drawVoyage(); refresh();
}
const bayIndex = u => { const b = doc.layout.bays; let i = b.findIndex(x => x.bay === unitBays(u)[0]); if (i > 0 && b[i - 1].joined) i--; return Math.max(0, i); };
function drawUnit() {
  const box = $('unit'), u = doc.units[selected]; box.hidden = !u; if (!u) return;
  const cell = [u.bay, u.row, u.tier].map((v, i) => String(v).padStart(i ? 2 : 3, '0')).join(' ');
  const rows = [['Cell', cell], ['Type', u.kind === 'bulk' ? 'Break-bulk' : `${u.iso || '?'}, ${u.feet} ft`], ['From', u.pol], ['To', u.pod], ['Weight', u.kg ? tonnes(u.kg) + (u.vgm ? ' VGM' : '') : 'Not given'], ['Carrier', u.carrier], ['Load', u.full ? 'Full' : 'Empty'], ['Onward', u.dest !== u.pod ? u.dest : '']];
  if (u.live) rows.push(['Set at', u.temp != null ? num(u.temp, 1) + ' °C' : u.range || 'Not given']);
  if (u.attached.length) rows.push(['With', u.attached.join(', ')]);
  if (u.dg.length) rows.push(['IMDG', u.dg.map(d => `${d.class} UN${d.un}`).join(', ')]);
  const o = u.oog, over = [['height', o.height], ['left', o.left], ['right', o.right], ['fore', o.fore], ['aft', o.aft]].filter(x => x[1] > 0);
  if (over.length) rows.push(['Over', over.map(x => `${x[0]} ${num(x[1])} cm`).join(', ')]);
  box.replaceChildren(el('h2', {}, u.id || 'No number', el('button', { onclick: () => select(-1) }, 'Close')), el('dl', {}, ...rows.filter(r => r[1]).flatMap(r => [el('dt', {}, r[0]), el('dd', {}, r[1])])),
    ...doc.findings.filter(f => f.units.includes(selected)).slice(0, 5).map(f => el('p', { className: f.level }, `${LEVEL[f.level]}: ${CHECKS[f.code] || f.code}`)));
}

// ---- Panels ----
function drawPanel() {
  for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === tab);
  $('panel').replaceChildren(...{ checks: checksPanel, bay: bayPanel, weights: weightsPanel, changes: changesPanel, port: portPanel }[tab]());
}
const openGroups = new Set();
function checksPanel() {
  const n = l => doc.findings.filter(f => f.level === l).length, groups = Map.groupBy ? Map.groupBy(doc.findings, f => f.code) : doc.findings.reduce((m, f) => m.set(f.code, [...(m.get(f.code) || []), f]), new Map());
  const head = el('div', { className: 'bar' }, el('h2', {}, doc.findings.length ? `${n('error')} errors, ${n('warn')} warnings, ${n('info')} notes` : 'No findings'), el('button', { onclick: saveChecks, disabled: !doc.findings.length }, 'Save CSV'));
  const about = el('p', { className: 'note' }, doc.ship_plan ? 'Checked against the ship plan. These are screening checks and do not replace the loading computer or the DG manifest.' : 'Import a ship plan to also check slots, reefer plugs and stack weights. These are screening checks and do not replace the loading computer or the DG manifest.');
  return [head, about, ...[...groups].map(([code, list]) => {
    const d = el('details', { open: openGroups.has(code), ontoggle: () => d.open ? openGroups.add(code) : openGroups.delete(code) }, el('summary', {}, el('b', {}, CHECKS[code] || code), el('span', { className: 'tag ' + list[0].level }, `${LEVEL[list[0].level]} ${list.length}`)),
      ...list.slice(0, 200).map(f => el('button', { className: 'row' + (f.units[0] === selected && f.units.every(i => i === selected || marked.has(i)) ? ' on' : ''), disabled: !f.units.length, onclick: () => { hidden.clear(); drawLegend(); isolate = false; flyTo(f.units); select(f.units[0], f.units); } }, f.text)));
    if (list.length > 200) d.append(el('p', { className: 'note' }, `The first 200 of ${num(list.length)} are listed. Save the CSV for all.`));
    return d;
  })];
}
function saveChecks() {
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const q = s => `"${String(s).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const rows = [['level', 'check', 'finding', 'containers', 'cells'], ...doc.findings.map(f => [f.level, f.code, f.text, f.units.map(i => doc.units[i].id).join(' '), f.units.map(i => { const u = doc.units[i]; return String(u.bay).padStart(3, '0') + String(u.row).padStart(2, '0') + String(u.tier).padStart(2, '0'); }).join(' ')])];
  const a = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' })), download: `checks-${doc.voyage || 'plan'}.csv`.replace(/[^\w.-]/g, '_') });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function bayPanel() {
  const bays = doc.layout.bays, starts = bays.map((_, i) => i).filter(i => i === 0 || !bays[i - 1].joined);
  if (bay < 0) bay = starts[Math.floor(starts.length / 2)];
  const at = Math.max(0, starts.indexOf(bay)), go = d => { bay = starts[at + d]; if (isolate) flyBay(); drawPanel(); refresh(); };
  const pair = bayPair(), names = pair.map(b => String(b.bay).padStart(2, '0'));
  const title = pair.length > 1 ? `Bay ${names[0]} (${String(pair[0].bay + 1).padStart(2, '0')}) ${names[1]}` : `Bay ${names[0]}`;
  const flyBay = () => { const p = bayPair(); Object.assign(cam, { yaw: 2.6, pitch: .25, dist: 88, x: (p[0].x + p.at(-1).x) / 2, y: 20, z: 0 }); };
  const iso = el('button', { onclick: () => { isolate = !isolate; isolate ? flyBay() : look('iso'); drawPanel(); refresh(); } }, 'Isolate'); iso.setAttribute('aria-pressed', isolate);
  return [el('div', { className: 'bar' }, el('h2', {}, title), el('button', { ariaLabel: 'Bay ahead', disabled: at === 0, onclick: () => go(-1) }, 'Fore'), el('button', { ariaLabel: 'Bay behind', disabled: at === starts.length - 1, onclick: () => go(1) }, 'Aft'), iso), ...pair.map(b => bayDrawing(b.bay)), el('p', { className: 'note' }, 'Seen from astern, port side on the left. Numbers are tonnes. A cross marks a 40 ft unit.')];
}
function bayDrawing(b) {
  const cells = new Map(), key = (r, t) => r * 100 + t;
  const E = doc.layout.empty; for (let i = 0; i < E.length; i += 7) if (E[i] === b) cells.set(key(E[i + 1], E[i + 2]), { r: E[i + 1], t: E[i + 2], z: E[i + 5], plug: E[i + 6] });
  for (const u of doc.units) if (unitBays(u).includes(b)) cells.set(key(u.row, u.tier), { r: u.row, t: u.tier, z: u.z, u: aboard(u) ? u : null });
  const all = [...cells.values()], box = el('div', {}, el('h3', {}, `Bay ${String(b).padStart(2, '0')}`)); if (!all.length) { box.append(el('p', { className: 'note' }, 'Empty')); return box; }
  const maxZ = Math.max(...all.map(c => Math.abs(c.z)), 7.5) + 1.25, W = 360, k = (W - 34) / (2 * maxZ), cw = 2.5 * k, ch = Math.min(cw * .92, 21), x = z => 26 + (z + maxZ) * k - cw / 2;
  const deck = [...new Set(all.filter(c => c.t >= 70).map(c => c.t))], hold = [...new Set(all.filter(c => c.t < 70).map(c => c.t))], dLo = Math.min(...deck, 82), dHi = deck.length ? Math.max(...deck) : 80, hHi = hold.length ? Math.max(...hold) : 0;
  const deckRows = deck.length ? (dHi - dLo) / 2 + 1 : 0, y = t => 14 + (t >= 70 ? (dHi - t) / 2 * ch : deckRows * ch + 22 + (hHi - t) / 2 * ch), H = 14 + deckRows * ch + 22 + Math.ceil(hHi / 2) * ch + 14;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Cross-section of bay ${b}` });
  for (const lvl of [true, false]) { const rows = new Map(all.filter(c => (c.t >= 70) === lvl).map(c => [c.r, c.z])); for (const [r, z] of rows) s.append(svg('text', { x: x(z) + cw / 2, y: lvl ? 10 : H - 3 }, String(r).padStart(2, '0'))); }
  for (const t of [...deck, ...hold]) s.append(svg('text', { x: 11, y: y(t) + ch / 2 + 4 }, String(t).padStart(2, '0')));
  s.append(svg('rect', { x: 26, y: 14 + deckRows * ch + 9, width: W - 34, height: 3, fill: 'var(--cover)' }));
  for (const c of all) {
    const u = c.u, q = { x: x(c.z) + 1, y: y(c.t) + 1, width: cw - 2, height: ch - 2, rx: 1.5 };
    if (!u) { s.append(svg('rect', { ...q, fill: 'none', stroke: c.plug ? 'var(--plug)' : 'var(--cell)' })); continue; }
    const off = hidden.has(u.key), g = svg('g', { class: 'cell', tabindex: 0, role: 'button', 'aria-label': `${u.id}, ${tonnes(u.kg)}, ${u.pod}` });
    g.append(svg('rect', { ...q, fill: off ? 'var(--off)' : u.hex, ...(u.i === selected || marked.has(u.i) ? { stroke: light ? '#12191b' : '#ffd84a', 'stroke-width': 2.5 } : {}) }));
    if (u.feet >= 40) g.append(svg('path', { d: `M${q.x} ${q.y}l${q.width} ${q.height}m0 ${-q.height}l${-q.width} ${q.height}`, stroke: '#0c1011', 'stroke-opacity': .22, fill: 'none' }));
    if (cw > 17) g.append(svg('text', { x: q.x + q.width / 2, y: q.y + q.height / 2 + 4, style: `fill:${lum(u.hex) > .24 && !off ? '#0b0f10' : off ? 'var(--soft)' : '#fff'};font-size:${Math.min(11, cw * .5)}px` }, Math.round(u.kg / 1000)));
    g.addEventListener('click', () => select(u.i)); g.addEventListener('keydown', e => { if (e.key === 'Enter') select(u.i); });
    g.append(svg('title', {}, tipText(u))); s.append(g);
  }
  box.append(s); return box;
}
const lum = h => { const [r, g, b] = rgb(h).map(c => c <= .04 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
function weightsPanel() {
  const us = doc.units.filter(aboard), at = new Map(doc.layout.bays.map(b => [b.bay, { deck: 0, hold: 0 }]));
  let port = 0, star = 0, moment = 0;
  for (const u of us) { const bs = unitBays(u).filter(b => at.has(b)); for (const b of bs) at.get(b)[u.tier >= 70 ? 'deck' : 'hold'] += u.kg / bs.length; if (u.z > 0) star += u.kg; if (u.z < 0) port += u.kg; moment += u.kg / 1000 * u.z; }
  const max = Math.max(...[...at.values()].map(l => l.deck + l.hold), 1), key = (c, t) => { const i = el('i', { className: 'sw' }); i.style.background = c; return el('span', {}, i, t); };
  const side = port === star ? 'level' : `${tonnes(Math.abs(star - port))} heavier to ${star > port ? 'starboard' : 'port'}`;
  return [el('h2', {}, `Cargo is ${side}`), el('p', { className: 'note' }, `Port ${tonnes(port)}, starboard ${tonnes(star)}. Moment about the centre line ${num(Math.abs(moment))} tm to ${moment >= 0 ? 'starboard' : 'port'}. Cargo only: no ballast, fuel or lightship.`),
    el('h3', {}, 'Tonnes by bay, bow first'), el('div', { className: 'keys' }, key(SERIES[0], 'On deck'), key(SERIES[1], 'In the hold')),
    ...[...at].map(([b, l]) => { const mk = (v, c) => { const i = el('i'); i.style.cssText = `width:${v / max * 100}%;background:${c}`; return v ? i : null; }; return el('div', { className: 'load', title: `Bay ${b}: deck ${tonnes(l.deck)}, hold ${tonnes(l.hold)}` }, el('span', {}, String(b).padStart(2, '0')), el('div', {}, mk(l.deck, SERIES[0]), mk(l.hold, SERIES[1])), el('span', {}, num((l.deck + l.hold) / 1000))); })];
}
function changesPanel() {
  if (!diff) return [el('h2', {}, 'Compare with an earlier plan'), el('p', { className: 'note' }, 'Choose the plan from the previous port to see what was loaded, discharged and shifted. Containers are matched by number.'), el('button', { className: 'main', onclick: () => ask('compare') }, 'Choose the earlier plan')];
  const byId = new Map(doc.units.map(u => [u.id, u.i])), item = (id, text) => el('button', { className: 'row' + (byId.get(id) === selected ? ' on' : ''), disabled: !byId.has(id), onclick: () => { flyTo([byId.get(id)]); select(byId.get(id), [byId.get(id)]); } }, text);
  const group = (name, list) => el('details', { open: list.length > 0 && list.length < 30 }, el('summary', {}, el('b', {}, name), el('span', { className: 'tag' }, num(list.length))), ...list.slice(0, 300), list.length > 300 ? el('p', { className: 'note' }, 'The first 300 are listed.') : null);
  return [el('h2', {}, `${num(diff.loaded.length)} loaded, ${num(diff.discharged.length)} discharged, ${num(diff.shifted.length)} shifted`), el('p', { className: 'note' }, `${num(diff.stayed)} containers kept their cell.`),
    group('Shifted', diff.shifted.map(m => item(m.id, `${m.id}  ${m.from} to ${m.to}`))), group('Loaded', diff.loaded.map(i => item(i, i))), group('Discharged', diff.discharged.map(i => item(i, i)))];
}

function portPanel() {
  const L = doc.layout, fits = core.fit(L.loa, L.draft, harbour.tide), f = fits[harbour.berth], m = v => num(v, 1) + ' m';
  if (!harbour.on) return [el('h2', {}, 'Port of Agadir'), el('p', { className: 'note' }, 'Draw the commercial port around the ship and see which berths can take it.'), el('button', { className: 'main', onclick: () => showHarbour(true) }, 'Show the port')];
  const keel = el('p', { className: 'keel' });
  const under = v => { keel.textContent = v < 0 ? `Aground by ${m(-v)} now` : `${m(v)} under the keel now`; keel.className = 'keel ' + (v < 0 ? 'error' : v < L.draft * .1 ? 'warn' : 'good'); };
  under(f.under_keel);
  const out = el('output', {}, m(harbour.tide)), tide = el('input', { type: 'range', id: 'tide', min: .4, max: 3.95, step: .05, value: harbour.tide, oninput: () => { harbour.tide = +tide.value; out.textContent = m(harbour.tide); under(core.fit(L.loa, L.draft, harbour.tide)[harbour.berth].under_keel); setTide(); } });
  const draught = el('input', { type: 'number', id: 'draught', min: 2, max: num(L.depth - 1, 1), step: .1, value: L.draft.toFixed(1), onchange: () => { const v = +draught.value; if (v >= 2 && v <= L.depth - 1) { L.draft = v; renderer.setShip(L); setHarbour(); } drawPanel(); } });
  const turn = el('button', { onclick: () => { harbour.turned = !harbour.turned; setHarbour(); look('iso'); drawPanel(); } }, 'Turn the ship');
  const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
  return [el('div', { className: 'bar' }, el('h2', {}, f.name), turn), el('p', { className: 'fit ' + f.level }, f.verdict), keel,
    el('p', { className: 'note' }, `${f.cargo}. Quay ${num(f.length)} m, ${m(f.depth)} deep at chart datum. Ship ${m(L.loa)} long, ${m(L.beam)} wide.`),
    el('div', { className: 'set2' }, el('label', { htmlFor: 'tide' }, 'Tide'), tide, out, el('label', { htmlFor: 'draught' }, 'Draught'), draught, el('span', {}, 'm')),
    el('p', { className: 'note' }, 'A BAPLIE does not carry the draught. It starts as an estimate, so enter the real one.'),
    el('h3', {}, 'Berths'), ...fits.map((b, i) => el('button', { className: 'row berth' + (i === harbour.berth ? ' on' : ''), onclick: () => berthAt(i) }, el('b', {}, b.name), el('span', { className: b.level }, b.verdict), el('small', {}, `${num(b.length)} m long, ${m(b.depth)} deep`))),
    el('h3', {}, 'Ships that called in 2026'), el('table', {}, ...[['Ship', 'Calls', 'Length', 'Beam'], ...[...CALLED, [doc.vessel || 'This ship', 'this ship', '', L.loa, L.beam]].sort((a, b) => b[3] - a[3])].map((r, i) => el('tr', { className: r[1] === 'this ship' ? 'own' : '' }, ...(i ? [el('td', {}, r[0], el('small', {}, r[1])), el('td', {}, r[2]), el('td', {}, num(r[3]) + ' m'), el('td', {}, num(r[4]) + ' m')] : r.map(c => el('th', {}, c)))))),
    L.loa > 243.5 ? el('p', { className: 'note warn' }, 'Longer than the longest container ship found in the 2026 calls. Ask the harbour master.') : null,
    el('p', { className: 'note' }, 'Fit allows 10% of the draught under the keel. Spring tides run from 0.4 to 3.95 m, neaps from 1.45 to 2.94 m. The grey ships are MSC Olia, CMA CGM Dakhla and Pan Topaz to scale. Where they lie, the building heights, cranes and yard stacks are illustrative. Not for navigation. Outline © ', link('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors'), ', ', link('https://openmaptiles.org/', 'OpenMapTiles'), ', ', link('https://openfreemap.org/', 'OpenFreeMap'), '. Berths, tides and calls: ', link('https://www.anp.org.ma/fr/port/agadir/page/PortInfrastructure', 'ANP'), '.')].filter(Boolean);
}
function showHarbour(on) { harbour.on = on; if (on) tab = 'port'; else if (cam.dist > 700) look('iso'); setHarbour(); drawPanel(); }

// ---- Header and voyage ----
function drawHeader() {
  $('name').textContent = doc.vessel || 'Unnamed vessel';
  $('route').textContent = [isSample && 'Sample data', doc.voyage && 'Voyage ' + doc.voyage, doc.port && `${doc.port} to ${doc.next_port || '?'}`, 'BAPLIE ' + doc.version, doc.ship_plan ? 'Ship plan: ' + doc.ship_plan : 'Ship shape estimated from the cargo'].filter(Boolean).join(' · ');
}
function drawFigures() {
  const us = doc.units.filter(aboard), teu = us.reduce((s, u) => s + u.teu, 0);
  const f = [[num(us.length), 'units'], [num(teu), doc.layout.slot_count ? `TEU of ${num(doc.layout.slot_count)}` : 'TEU'], [num(us.reduce((s, u) => s + u.kg, 0) / 1000), 'tonnes'], [num(us.filter(u => u.live).length), 'live reefers'], [num(us.filter(u => u.dg.length).length), 'dangerous']];
  $('figures').replaceChildren(...f.map(([b, s]) => el('div', {}, el('b', {}, b), el('span', {}, s))));
}
function drawVoyage() {
  drawFigures();
  const mk = (i, name, sub) => { const b = el('button', { className: 'stop', onclick: () => { stop = i; marked.clear(); if (selected >= 0 && !aboard(doc.units[selected])) { selected = -1; drawUnit(); } drawVoyage(); drawPanel(); refresh(); } }, el('b', {}, name), el('small', {}, sub)); b.setAttribute('aria-pressed', stop === i); return b; };
  const swap = (i, d) => el('button', { title: d < 0 ? 'Call earlier' : 'Call later', ariaLabel: `${order[i]}: call ${d < 0 ? 'earlier' : 'later'}`, disabled: i + d < 0 || i + d >= order.length, onclick: () => { [order[i], order[i + d]] = [order[i + d], order[i]]; stop = 0; reload(); } }, d < 0 ? '◀' : '▶');
  $('voyage').replaceChildren(el('li', {}, mk(0, doc.port || 'Departure', 'As planned')), ...doc.ports.map((p, i) => el('li', {}, mk(i + 1, 'After ' + p.code, `${num(p.units)} off`), el('div', { className: 'shift' }, swap(i, -1), swap(i, 1)))));
}

// ---- Loading ----
function banner(text, bad) { const b = $('banner'); b.hidden = !text; b.textContent = text || ''; b.className = bad ? 'bad' : ''; }
function show(d) {
  doc = d; order = d.ports.map(p => p.code); status = [];
  const w = { info: 1, warn: 2, error: 3 }; for (const f of d.findings) for (const i of f.units) if (!status[i] || w[f.level] > w[status[i]]) status[i] = f.level;
  $('ids').replaceChildren(...d.units.slice(0, 5000).map(u => el('option', { value: u.id })));
  if (selected >= d.units.length) selected = -1;
  $('slots').disabled = !d.layout.empty.length;
  if (draughtKept) d.layout.draft = draughtKept;
  renderer.setShip(d.layout); setHarbour(); setMode(); drawHeader(); drawUnit(); drawPanel(); drawVoyage(); refresh();
}
let draughtKept = 0;
const reload = () => { draughtKept = doc.layout.draft; show(core.open(edi, ship, order)); draughtKept = 0; };
// `next` replaces the plan, the ship or both. Nothing changes on screen unless it opens.
function load(next, ports = []) {
  const e = next.edi ?? edi, s = next.ship ?? ship, d = core.open(e, s, ports);
  if (!d.ok) return banner(d.error, true);
  if (d.ship_error && next.ship) return banner(d.ship_error, true);
  edi = e; ship = s; diff = null; tab = 'checks'; selected = -1; marked.clear(); stop = 0; bay = -1; isolate = false; hidden.clear();
  if ($('mode').value === 'change') $('mode').value = 'pod';
  const other = d.ship_plan && d.vessel && !isSample && norm(d.ship_plan) !== norm(d.vessel);
  banner(other ? `The ship plan is for ${d.ship_plan}, the BAPLIE for ${d.vessel}. Check that they are the same ship.` : d.findings.some(f => f.code === 'TRUNCATED') ? 'This file ends early, so units may be missing.' : '');
  harbour.on = [d.port, d.next_port].includes('MAAGA');
  show(d); look('iso');
}
const norm = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
function loadSample() { isSample = true; load({ edi: core.sample(0), ship: core.sample(2) }, ['NLRTM', 'DEHAM', 'BEANR', 'GBLGP', 'FRLEH']); }
let want = 'any';
function ask(kind) { want = kind; $('file').value = ''; $('file').click(); }
async function take(file, kind) {
  if (!file) return;
  if (file.size > 64e6) return banner(`${file.name} is ${num(file.size / 1e6)} MB. A bayplan is far smaller, so this is probably another file.`, true);
  try {
    const raw = new Uint8Array(await file.arrayBuffer()), json = /^[\s\ufeff]*\{/.test(new TextDecoder().decode(raw.subarray(0, 64)));
    if (kind === 'compare') {
      const r = core.compare(raw, edi); if (!r.ok) return banner(r.error, true);
      diff = r; tab = 'changes'; $('mode').value = 'change'; hidden.clear(); banner(r.stayed + r.shifted.length ? '' : 'The two plans share no containers. Check that they belong to the same voyage.'); setMode(); drawPanel(); refresh();
    } else if (json) { const was = isSample; isSample = false; load({ ship: raw }); if (doc.ship_plan === '' || !$('banner').hidden && $('banner').className) isSample = was; drawHeader(); }
    else if (kind === 'plan') banner('A ship plan is an Open Vessel Definition JSON file. This file is not JSON.', true);
    // The sample's ship must not be used to judge a real bayplan.
    else { const was = isSample; isSample = false; const before = edi; load(was ? { edi: raw, ship: new Uint8Array(0) } : { edi: raw }); if (edi === before) isSample = was; }
  } catch (err) { console.error(err); banner(`${file.name} could not be read: ${err.message}`, true); }
}

// ---- Light and dark ----
function setTheme(on) {
  light = on; document.documentElement.classList.toggle('light', on); $('theme').textContent = on ? 'Dark mode' : 'Light mode'; renderer.light = on;
  if (doc) { setMode(); drawPanel(); refresh(); }
}
// A page opened from disk may have no storage; the choice then lasts until it is closed.
const saved = () => { try { return localStorage.getItem('pistology-theme'); } catch { return null; } };
$('theme').onclick = () => { setTheme(!light); try { localStorage.setItem('pistology-theme', light ? 'light' : 'dark'); } catch {} };

// ---- Input ----
$('open').onclick = () => ask('any'); $('plan').onclick = () => ask('plan'); $('compare').onclick = () => ask('compare');
$('sample').onclick = () => loadSample();
$('file').onchange = e => take(e.target.files[0], want);
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', async e => { e.preventDefault(); document.body.classList.remove('drop'); const fs = [...e.dataTransfer.files]; fs.sort((a, b) => /json$/i.test(a.name) - /json$/i.test(b.name)); for (const f of fs) await take(f, 'any'); });
$('mode').onchange = () => { hidden.clear(); setMode(); drawPanel(); refresh(); if ($('mode').value === 'change' && !diff) { tab = 'changes'; drawPanel(); } };
$('tabs').onclick = e => { const t = e.target.dataset.tab; if (t) { tab = t; drawPanel(); } };
$('tools').onclick = e => { const v = e.target.dataset.view; if (v) look(v); };
$('agadir').onclick = () => showHarbour(!harbour.on);
$('hull').onclick = () => { renderer.solid = !renderer.solid; $('hull').setAttribute('aria-pressed', renderer.solid); redraw(); };
$('slots').onclick = () => { freeSlots = !freeSlots; $('slots').setAttribute('aria-pressed', freeSlots); refresh(); };
$('find').onsubmit = e => { e.preventDefault(); const q = norm($('q').value); if (!q) return; const u = doc.units.find(u => norm(u.id) === q) || doc.units.find(u => norm(u.id).includes(q) || u.attached.some(a => norm(a).includes(q))); if (u) { banner(''); isolate = false; flyTo([u.i]); select(u.i, [u.i]); } else banner(`${$('q').value} is not in this plan.`); };
const tipText = u => `${u.id}\n${u.iso || KIND[u.kind]} · ${u.kg ? tonnes(u.kg) : 'no weight'} · ${u.pod}\nBay ${u.bay} row ${u.row} tier ${u.tier}`;
const canvas = $('gl'), pointers = new Map();
let moved = 0, spread = 0, hover = null;
const pickAt = e => { const r = canvas.getBoundingClientRect(); return core.pick(camArray(), boxes, (e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); };
function pan(dx, dy) { const m = core.camera(camArray()), k = cam.dist * 2 * Math.tan(.35) / canvas.clientHeight; ['x', 'y', 'z'].forEach((a, i) => { cam[a] += (-dx * m[19 + i] + dy * m[22 + i]) * k; }); }
const zoom = f => { cam.dist = Math.min(harbour.on ? 3200 : 1200, Math.max(12, cam.dist * f)); };
canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); if (pointers.size === 1) moved = 0; spread = 0; $('tip').hidden = true; };
canvas.onpointermove = e => {
  const p = pointers.get(e.pointerId);
  if (!p) { if (!hover) requestAnimationFrame(() => { const h = hover; hover = null; if (h && !pointers.size) tip(h); }); hover = e; return; }
  const dx = e.clientX - p[0], dy = e.clientY - p[1]; pointers.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
  if (pointers.size === 2) { const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (spread) zoom(spread / d); spread = d; pan(dx / 2, dy / 2); }
  else if (e.shiftKey || e.buttons & 6) pan(dx, dy);
  else { cam.yaw += dx * .006; cam.pitch = Math.min(1.5, Math.max(-.35, cam.pitch + dy * .006)); }
  redraw();
};
const lift = e => { const one = pointers.size === 1; pointers.delete(e.pointerId); spread = 0; if (e.type === 'pointerup' && one && moved < 6 && e.button === 0) { const i = pickAt(e); if (i >= 0 || selected >= 0) select(i); } };
canvas.onpointerup = lift; canvas.onpointercancel = lift; canvas.onpointerleave = () => { hover = null; $('tip').hidden = true; };
canvas.oncontextmenu = e => e.preventDefault();
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(e.deltaY * (e.deltaMode ? .04 : .0012))); redraw(); }, { passive: false });
canvas.onkeydown = e => { const k = { ArrowLeft: () => cam.yaw -= .08, ArrowRight: () => cam.yaw += .08, ArrowUp: () => cam.pitch = Math.min(1.5, cam.pitch + .06), ArrowDown: () => cam.pitch = Math.max(-.35, cam.pitch - .06), '+': () => zoom(.9), '=': () => zoom(.9), '-': () => zoom(1.1), Escape: () => select(-1) }[e.key]; if (k) { e.preventDefault(); k(); redraw(); } };
function tip(e) { const i = pickAt(e), t = $('tip'), s = $('stage').getBoundingClientRect(); t.hidden = i < 0; canvas.style.cursor = i < 0 ? '' : 'pointer'; if (i < 0) return; t.textContent = tipText(doc.units[i]); t.style.left = Math.min(e.clientX - s.left + 14, s.width - t.offsetWidth - 6) + 'px'; t.style.top = Math.min(e.clientY - s.top + 14, s.height - t.offsetHeight - 6) + 'px'; }
new ResizeObserver(() => { const d = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.max(1, canvas.clientWidth * d); canvas.height = Math.max(1, canvas.clientHeight * d); redraw(); }).observe(canvas);
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); banner('The graphics card dropped the 3D view. Reload the page to get it back.', true); });

try { core.start(); renderer = new Renderer(canvas); setTheme(saved() === 'light'); loadSample(); } catch (err) { console.error(err); banner(err.message, true); }
