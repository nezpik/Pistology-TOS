const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const svg = (tag, at, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in at) e.setAttribute(k, at[k]); if (text != null) e.textContent = text; return e; };
const num = (v, d = 0) => v.toLocaleString(lang, { minimumFractionDigits: d, maximumFractionDigits: d });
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
  // Bytes, as an Excel workbook.
  bytes(name) {
    for (let cap = 1 << 16;;) {
      const got = this.call([new Uint8Array(cap)], (a, e) => { const n = e[name](...a) >>> 0; return n <= cap ? new Uint8Array(e.memory.buffer, a[0], n).slice() : n; });
      if (typeof got !== 'number') return got;
      cap = got;
    }
  },
  // A mark after a plate's Arabic letter keeps the digits that follow it on its right.
  yard: (book, visits = new Uint8Array(0)) => JSON.parse(core.text([book, visits], 'bv_yard').replace(/(\d[\s|/-]*[\u0621-\u064a]{1,2})(?=[\s|/-]*\d)/g, '$1\u200e')),
  quay: (book, edi, movins) => JSON.parse(core.text([book, edi, movins], 'bv_quay')),
  open: (edi, ship, ports) => JSON.parse(core.text([edi, ship, enc(ports.join(','))], 'bv_open')),
  orders: (edi, ship, ports, movins, after) => JSON.parse(core.text([edi, ship, enc(ports.join(',')), movins], 'bv_orders', after ? 1 : 0)),
  movins: (a, b) => JSON.parse(core.text([a, b], 'bv_movins', Date.now() / 6e4 - new Date().getTimezoneOffset())),
  compare: (a, b) => JSON.parse(core.text([a, b], 'bv_compare')),
  port: (alone, loa = 0) => JSON.parse(core.text([], 'bv_port', alone, loa)),
  sail: (tide, ships) => JSON.parse(core.text([new Float64Array(ships.flat())], 'bv_sail', tide)),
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
  ORDER_MISSING: 'Order for nothing on board', ORDER_CELL: 'Ordered from another cell', ORDER_TWICE: 'Two orders for one unit', ORDER_PORT: 'Comes off before its port', ORDER_LEFT: 'No order to come off', ORDER_AVOID: 'Goes to a cell to avoid', ORDER_KIND: 'Instruction not known', ORDER_LOOSE: 'New cell left open', ORDER_OPEN: 'Load without a number',
  READ_OK: 'Report read in full', UNCHECKED: 'Report without totals', MISREAD: 'Report does not add up', ABOARD: 'On board before this port', NO_NUMBER: 'Container numbers left out', EMPTIES: 'Empties worked out by weight', RAISED: 'Stow on raised supports', OUTLINE: 'Above the stack outline',
};
const YARD_CHECKS = {
  YARD_TWICE: 'Container listed twice', YARD_SHARED: 'Two containers at one address', YARD_ADDRESS: 'Address not in this yard', YARD_NOWHERE: 'No address', YARD_FLOATING: 'Nothing underneath', YARD_SIZE: 'Length does not match base', YARD_KIND: 'Type does not match base',
  YARD_STATUS: 'Status not known', YARD_DATE: 'Date not readable', YARD_GONE: 'Left according to its history', YARD_NO_ID: 'No container number', YARD_FULL: 'Listed but not drawn', CHECK_DIGIT: 'Wrong check digit',
};
const TRUCK_CHECKS = {
  RDV_DATE: 'Date or time missing', RDV_PLATE: 'No plate number', RDV_BOX: 'No container number', RDV_DOES: 'Delivery or reception not given', RDV_STATUS: 'Status not known', RDV_MINUTES: 'Parking outside 5 to 30 min', RDV_HOUR: 'Too many trucks in an hour', RDV_PLACES: 'Line longer than the road', RDV_LONG: 'Parks longer than booked', RDV_LATE: 'Late', RDV_EARLY: 'Early', RDV_NONE: 'No appointment', RDV_HOLD: 'Held up', RDV_DAY: 'More trucks than the day can take', RDV_ORDER: 'Time not used', RDV_SET: 'Setting or incident not used',
  RDV_TRUCK: 'Truck in two places', RDV_TWICE: 'Container booked twice', RDV_BON: 'Went in without a bon', RDV_GONE: 'Container not in the yard', RDV_HELD: 'Container suspended', RDV_CUSTOMS: 'No customs clearance', RDV_UNDER: 'Container under others', RDV_HERE: 'Container already in the yard', CHECK_DIGIT: 'Wrong check digit',
};
// Where a truck is at a given time, with its colour in 3D.
const PHASES = { booked: ['Booked', '#9aa7aa'], line: ['In line', '#f0a21a'], office: ['At taxation', '#e76624'], stuck: ['Held up', '#e5484d'], ready: ['Has its bon', '#8bd450'], gate: ['At the entrance', '#9887ef'], wait: ['Waiting near ZI', '#e24d8b'], park: ['In the park', '#338ced'], exit: ['At the exit', '#14b8a6'], out: ['Left', '#3fae49'], off: ['Cancelled', '#7d8a8c'], absent: ['Absent', '#b06a3b'], none: ['Not planned', '#7d8a8c'] };
// A visit's status in the file.
const BOOKING = { booked: 'Booked', arrived: 'Arrived', inside: 'In the park', preparing: 'Being prepared', left: 'Left', cancelled: 'Cancelled', absent: 'Absent' };
const WHY = { papers: 'Document missing', stamp: 'Stamp missing', unpaid: 'Invoice not paid', customs: 'Customs', driver: 'Driver on a break', other: 'Other reason' };
const STOPPED = { tos: 'TOS down', power: 'Power cut', taxation: 'Taxation closed', entrance: 'Entrance closed', yard: 'Park stopped', exit: 'Exit closed' };
const PARTS = { taxation: 'taxation', entrance: 'the entrance', yard: 'the park', exit: 'the exit' };
// The ways to run the day, and how fast work goes.
const PLANS = { free: 'Without appointments', file: 'With appointments', booked: 'As booked', spread: 'Full hours spread', ignore: 'Some ignore their hour', clean: 'No incident, no paper problem' };
const PACES = ['Fast', 'Medium', 'Slow'];
// The five statuses of the terminal's system, in order, with the colours of its screens.
const STATUS = { registered: ['Registered', '#9aa7aa'], active: ['Active', '#338ced'], running: ['In progress', '#f0a21a'], done: ['Completed', '#3fae49'], held: ['Suspended', '#e5484d'] };
// The instructions of a MOVINS, in the guide's order, with their colour on the ship.
const ORDERS = { DIS: ['Discharge', '#e24d8b'], SHI: ['Shift', '#e76624'], RES: ['Restow', '#338ced'], LOA: ['Loading', '#00a888'], COD: ['Change of port', '#9887ef'], EXC: ['Cells given up'], BAL: ['Spare cells'], VOI: ['Cells to avoid'] };
const LEVEL = { error: 'Error', warn: 'Warning', info: 'Note' };
let edi, ship = new Uint8Array(0), isSample = false, doc, diff = null, prior = null, job = null, done = true, order = [], tab = 'checks', selected = -1, marked = new Set(), stop = 0, bay = -1, isolate = false, freeSlots = false, hidden = new Set(), status = [], boxes = new Float32Array(0);
const cam = { yaw: 0.62, pitch: 0.34, dist: 260, x: 0, y: 14, z: 0 };
let renderer;
const harbour = { on: false, tide: 2.2, scene: null, alone: '', plan: null, time: 0, playing: false };
// Every open ship. The variables above belong to the one on screen, `fleet[active]`; the others keep theirs here.
let fleet = [], active = 0, ride = true, follow = null;
const MAX_SHIPS = 12, OWN = {
  edi: [() => edi, v => edi = v], ship: [() => ship, v => ship = v], isSample: [() => isSample, v => isSample = v], doc: [() => doc, v => doc = v], diff: [() => diff, v => diff = v], prior: [() => prior, v => prior = v], job: [() => job, v => job = v], done: [() => done, v => done = v],
  order: [() => order, v => order = v], stop: [() => stop, v => stop = v], hidden: [() => hidden, v => hidden = v], status: [() => status, v => status = v],
};
const stash = () => { if (fleet[active]) for (const k in OWN) fleet[active][k] = OWN[k][0](); };
const wake = i => { active = i; for (const k in OWN) OWN[k][1](fleet[i][k]); renderer.ship = fleet[i].gpu; };
const here = () => fleet[active], sailing = () => harbour.plan?.ships[active];
const shipName = f => f.doc.vessel || t('Unnamed vessel');
// Ships in the port authority's list of authorised movements at Agadir, 14 February to 23 December 2026.
const CALLED = [['Costa Fortuna', 'cruise ship', 1, 272, 36], ['MSC Alabama III', 'container ship', 1, 243, 32], ['MSC Nederland III', 'container ship', 1, 237, 32], ['MSC Olia', 'container ship', 1, 231, 32], ['Pan Topaz', 'bulk carrier', 1, 230, 32], ['MSC Cordelia III', 'container ship', 2, 222, 30], ['Songa Panther', 'container ship', 4, 172, 29], ['Ghana Express', 'reefer', 4, 158, 25], ['CMA CGM Dakhla', 'container ship', 6, 152, 24], ['Rix Onyx', 'dry cargo', 15, 90, 15]];

// ---- Colour ----
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
let legend = [], keyOf = () => '';
const top8 = f => { const n = new Map(); for (const u of doc.units) if (u.known) n.set(f(u), (n.get(f(u)) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map(x => x[0]); };
function setMode() {
  const mode = $('mode').value, given = doc.units.filter(u => u.known), set = (f, keys) => { keyOf = f; legend = keys; };
  // Colour follows the name, so a new rotation does not repaint the ports.
  const named = (f, names, label = x => x || t('Not given')) => { const m = new Map(names.map((k, i) => [k, i < 8 ? k : '\0'])); const rows = names.slice(0, 8).map((k, i) => ({ k, label: label(k), c: SERIES[i] })); if (names.length > 8) rows.push({ k: '\0', label: t`${names.length - 8} others`, c: REST }); set(u => m.get(f(u)), rows); };
  if (mode === 'pod') { named(u => u.pod, [...new Set(given.map(u => u.pod))].sort()); const at = l => l.k === '\0' ? 1e9 : order.indexOf(l.k); legend.sort((a, b) => at(a) - at(b)); }
  if (mode === 'carrier') named(u => u.carrier, top8(u => u.carrier));
  if (mode === 'kind') named(u => u.kind, Object.keys(KIND).filter(k => given.some(u => u.kind === k)), k => t(KIND[k]));
  if (mode === 'weight') set(u => u.kg <= 0 ? 'x' : String(Math.min(5, Math.floor(u.kg / 5000))), [...['Under 5 t', '5 to 10 t', '10 to 15 t', '15 to 20 t', '20 to 25 t', '25 t and over'].map((label, i) => ({ k: String(i), label: t(label), c: BLUES[i] })), { k: 'x', label: t('Not given'), c: REST }]);
  if (mode === 'dg') { const cls = [...new Set(doc.units.flatMap(u => u.dg.slice(0, 1).map(d => d.class)))].sort(); named(u => u.dg[0]?.class ?? '-', cls, k => t`Class ${k}`); legend.push({ k: '-', label: t('Not dangerous'), c: QUIET[light ? 1 : 0] }); const f = keyOf; keyOf = u => u.dg.length ? f(u) : '-'; }
  if (mode === 'check') set(u => status[doc.units.indexOf(u)] || 'ok', [{ k: 'error', label: t('Error'), c: '#dc3c3d' }, { k: 'warn', label: t('Warning'), c: '#fbb315' }, { k: 'info', label: t('Note'), c: '#84b9f3' }, { k: 'ok', label: t('No finding'), c: QUIET[light ? 1 : 0] }]);
  if (mode === 'change' && doc.work) set(u => doc.work.marks[u.i], [...Object.entries(ORDERS).filter(o => o[1][1]).map(([k, [name, c]]) => ({ k, label: t(name), c })), { k: '', label: t('No order'), c: QUIET[light ? 1 : 0] }]);
  else if (mode === 'change') { const on = new Set(diff?.loaded), mv = new Set(diff?.shifted.map(m => m.id)); set(u => on.has(u.id) ? 'new' : mv.has(u.id) ? 'moved' : 'same', [{ k: 'new', label: t('Loaded'), c: SERIES[2] }, { k: 'moved', label: t('Shifted'), c: SERIES[1] }, { k: 'same', label: t(diff ? 'Unchanged' : 'No earlier plan yet'), c: QUIET[light ? 1 : 0] }]); }
  // A load report shows where the earlier cargo stands and nothing else about it.
  const blank = given.length < doc.units.length && mode !== 'check';
  if (blank) legend.push({ k: '\1', label: t('On board before'), c: QUIET[light ? 1 : 0] });
  const tone = new Map(legend.map(l => [l.k, l]));
  for (const l of legend) l.n = 0;
  doc.units.forEach((u, i) => { u.i = i; u.key = mode === 'check' ? status[i] || 'ok' : blank && !u.known ? '\1' : keyOf(u); const l = tone.get(u.key); u.hex = l.c; u.c = rgb(l.c); l.n++; });
  legend = legend.filter(l => l.n);
  drawLegend();
}
function drawLegend() {
  $('legend').replaceChildren(...legend.map(l => {
    const b = el('button', { title: t('Show or hide'), onclick: () => { hidden.has(l.k) ? hidden.delete(l.k) : hidden.add(l.k); drawLegend(); refresh(); } }, el('i', { className: 'sw' }), el('b', {}, l.label), el('small', {}, num(l.n)));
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
  if (freeSlots) for (let i = 0; i < L.empty.length; i += 7) if (!only || only.has(L.empty[i])) ghost.push(L.empty[i + 3], L.empty[i + 4], L.empty[i + 5], ...(L.across.includes(L.empty[i]) ? [2.44, 2.55, 6.06] : [6.06, 2.55, 2.44]), ...(L.empty[i + 6] ? (light ? [.08, .4, .8] : [.35, .75, 1]) : light ? [.3, .38, .4] : [.75, .82, .8]), .4);
  renderer.setBoxes(here().gpu, solid, ghost); redraw();
}
let queued = false;
const camArray = () => new Float64Array([cam.yaw, cam.pitch, cam.dist, cam.x, cam.y, cam.z, $('gl').clientWidth / Math.max(1, $('gl').clientHeight)]);
function redraw() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (doc) { const m = core.camera(camArray()); renderer.draw(m, !isolate); placeNames(m); } }); }
// ---- Port and sailing ----
// The view is drawn from the ship on screen, so the port and the other ships are placed against it.
const turnBy = (x, z, a) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
let last = null;
function poseAt(k, t) {
  let lo = 0, hi = k.length / 4 - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (k[m * 4] <= t) lo = m; else hi = m - 1; }
  const a = lo * 4, b = a + 4, f = b < k.length && t > k[a] ? (t - k[a]) / (k[b] - k[a]) : 0;
  return [1, 2, 3].map(n => k[a + n] + (f && (k[b + n] - k[a + n]) * f));
}
const moored = (s, t) => s.berth >= 0 && t >= s.from && t < s.until;
function place() {
  if (!harbour.on) { renderer.port = null; last = null; return redraw(); }
  const t = harbour.time, at = harbour.plan.ships.map(s => poseAt(s.keys, t)), me = at[active], L = doc.layout;
  // Off the ship, the camera stays where it is while the ship moves on.
  if (last && !ride) moveCam(last, me);
  last = me;
  const from = (x, z) => turnBy(x - me[0], z - me[1], -me[2]);
  fleet.forEach((f, i) => { const [x, z] = from(at[i][0], at[i][1]); f.gpu.pose = [x, L.draft - f.doc.layout.draft, z, at[i][2] - me[2]]; f.gpu.moored = moored(harbour.plan.ships[i], t); });
  const [x, z] = from(0, 0);
  renderer.port = { pose: [x, L.draft - harbour.tide, z, -me[2]], tide: harbour.tide, working: harbour.plan.ships.some(s => s.berth === 1 && moored(s, t)) };
  if (follow) keepInView(at, me, t); else redraw();
}
// Frames every ship under way or alongside, seen from the sea. `follow` holds the point looked at and the distance, in the port's frame.
function keepInView(at, me, t) {
  const up = .62, yaw = -2.867, C = Math.cos(yaw), S = Math.sin(yaw), w = $('gl').clientWidth, h = $('gl').clientHeight, tan = Math.tan(.35), a = w / Math.max(1, h), [cp, sp] = [Math.cos(up), Math.sin(up)];
  const P = harbour.plan.ships, all = fleet.map((_, i) => i), busy = all.filter(i => t >= P[i].start && t <= P[i].end && P[i].end > P[i].start || moored(P[i], t)), pts = [];
  for (const i of busy.length ? busy : all) { const [x, z, q] = at[i], half = fleet[i].doc.layout.loa / 2; for (const d of [-half, half]) for (const y of [0, 75]) pts.push([x + Math.cos(q) * d, y, z + Math.sin(q) * d]); }
  // The free part of the picture: beside or under the colour key, over the time bar, with room for a name tag.
  const key = $('colours'), band = key.offsetWidth > w * .7, l = band ? 0 : key.offsetWidth + 12, top = band ? key.offsetHeight : 0, low = Math.max(top + 80, $('dock').offsetTop), cx = l / w, cy = 1 - (top + low) / h, rx = (w - l) / w * .8, ry = (low - top) / h * .8;
  let x = pts[0][0], z = pts[0][2], dist = 3000;
  for (let n = 0; n < 14; n++) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of pts) { const dx = p[0] - x, dz = p[2] - z, back = dx * C + dz * S, far = Math.max(1, dist - back * cp - p[1] * sp), u = (dx * S - dz * C) / far / tan / a, v = (p[1] * cp - back * sp) / far / tan; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    const ox = ((x0 + x1) / 2 - cx) * dist * tan * a, oy = ((y0 + y1) / 2 - cy) * dist * tan / sp;
    x += S * ox - C * oy; z += -C * ox - S * oy;
    dist = Math.min(6000, Math.max(750, dist * Math.max((x1 - x0) / 2 / rx, (y1 - y0) / 2 / ry)));
  }
  const now = performance.now(), k = harbour.playing && follow.dist ? 1 - Math.exp(-Math.min(200, now - follow.at) / 500) : 1, mix = (from, to) => k === 1 ? to : from + (to - from) * k;
  follow = { x: mix(follow.x, x), z: mix(follow.z, z), dist: mix(follow.dist, dist), at: now };
  const [u, v] = turnBy(follow.x - me[0], follow.z - me[1], -me[2]);
  Object.assign(cam, { yaw: yaw - me[2], pitch: up, dist: follow.dist, x: u, y: 0, z: v }); redraw();
}
function moveCam(a, b) { const [x, z] = turnBy(cam.x, cam.z, a[2]), [u, w] = turnBy(x + a[0] - b[0], z + a[1] - b[1], -b[2]); cam.x = u; cam.z = w; cam.yaw += a[2] - b[2]; }
function setHarbour() {
  $('agadir').setAttribute('aria-pressed', harbour.on); $('harbour').hidden = $('park').hidden = $('sail').hidden = $('boxes').hidden = !harbour.on; renderer.ships = fleet.map(f => f.gpu);
  if (!harbour.on) { play(false); return place(); }
  harbour.plan = core.sail(harbour.tide, fleet.map(f => { const L = f.doc.layout; return [L.loa, L.beam, L.draft, (L.bow + L.stern) / 2, L.depth - L.draft, f.does, f.berth, f.turned ? 1 : 0]; }));
  harbour.plan.ships.forEach((s, i) => renderer.setMesh(fleet[i].gpu.lines, s.vertices, s.indexes));
  const alone = fleet.length === 1 && sailing().berth >= 0 ? sailing().berth : 99;
  // A long ship takes the place of the bulk ship beside it.
  const kind = `${alone} ${alone === 1 ? Math.ceil(doc.layout.loa) : 0}`;
  if (kind !== harbour.alone) { harbour.scene = core.port(alone, doc.layout.loa); harbour.alone = kind; renderer.setPort(harbour.scene); $('plots').replaceChildren(...harbour.scene.yard.map((p, i) => el('button', { onclick: () => zoneAt(i) }, p.code))); standYard(); } else standLorries();
  const mark = (b, on) => { b.setAttribute('aria-pressed', on); return b; };
  $('berths').replaceChildren(...harbour.scene.labels.map((l, i) => mark(el('button', { onclick: () => berthAt(i) }, say(l.name)), i === sailing().berth)),
    ...(fleet.length > 1 ? fleet.map((f, i) => mark(el('button', { className: 'vessel', onclick: () => goAboard(i) }, shipName(f)), i === active)) : []),
    ...harbour.scene.sights.map(l => el('button', { className: 'sight', onclick: () => visit(l) }, say(l.name))));
  setTime(Math.min(harbour.time, harbour.plan.length));
}
// Alongside, if it ever is.
const settle = () => { harbour.time = fleet.length === 1 && harbour.plan ? sailing().from : 0; };
function setTime(t) {
  harbour.time = t; const n = harbour.plan.length, c = $('clock');
  $('when').max = Math.max(1, n); $('when').value = t; $('play').disabled = $('when').disabled = !n;
  c.textContent = `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`; place(); shipStates();
}
let clock = 0;
function play(on) {
  harbour.playing = on; $('play').textContent = t(on ? 'Pause' : 'Sail'); if (!on) return;
  if (harbour.time >= harbour.plan.length) harbour.time = 0;
  clock = performance.now();
  const step = now => {
    if (!harbour.playing) return;
    const t = harbour.time + Math.min(200, Math.max(0, now - clock)) / 1000 * $('speed').value; clock = now;
    if (t >= harbour.plan.length) { setTime(harbour.plan.length); return play(false); }
    setTime(t); requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function berthAt(i) { leaveZone(); here().berth = i; tab = 'port'; const far = cam.dist > 700; setHarbour(); if (fleet.length === 1) { settle(); setHarbour(); } drawPanel(); if (far) look('port'); }
// Goes to a landmark, seen from the water.
function visit(l) {
  if (!['silo', 'grain', 'bulk'].includes(l.id)) { tab = 'trucks'; seeTrucks('line'); return; }
  const P = renderer.port.pose, dig = l.id === 'bulk', to = dig ? harbour.scene.bulkers.stops[4] : l, [x, z] = turnBy(to.x, to.z, P[3]); ride = false; follow = null;
  Object.assign(cam, { yaw: (dig ? -.75 : 2.35) + P[3], pitch: dig ? .5 : .36, dist: (dig ? 165 : 380) * Math.max(1, 1.1 * $('gl').clientHeight / $('gl').clientWidth), x: x + P[0], y: 18, z: z + P[2] }); redraw(); if (l.id === 'bulk') runBulk();
}
function placeNames(m) {
  const box = $('berths'), on = harbour.on && !isolate, show = on && cam.dist > 420; box.hidden = !show; $('plots').hidden = !on; if (!on) return;
  const w = $('gl').clientWidth, h = $('gl').clientHeight, P = renderer.port.pose, n = harbour.scene.labels.length, k = box.children.length - harbour.scene.sights.length;
  const put = (b, p) => {
    const at = r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r], d = at(3), x = (at(0) / d + 1) / 2 * w, y = (1 - at(1) / d) / 2 * h;
    b.hidden = d <= 0 || x < 0 || x > w || y < 20 || y > h; b.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`; return [x, y];
  };
  // The yard's names show from near enough to tell its parts apart.
  const plots = harbour.scene.yard.map(p => { const [x, z] = turnBy(p.x, p.z, P[3]); return [x + P[0], p.y + P[1], z + P[2]]; });
  const reach = cam.pitch > .8 ? 1600 : 900; $('plots').hidden = plots.some(p => m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15] > reach);
  // From above they show from farther. A name that would cover another gives way.
  const names = []; if (!$('plots').hidden) plots.forEach((p, i) => {
    const b = $('plots').children[i], [x, y] = put(b, p), half = 9 + b.textContent.length * 3.8; if (b.hidden) return;
    if (names.some(o => Math.abs(o[0] - x) < o[2] + half && Math.abs(o[1] - y) < 22)) b.hidden = true; else names.push([x, y, half]);
  });
  if (!show) return;
  // Ships close together get their names stacked.
  const seen = [];
  for (let i = n; i < k; i++) {
    const b = box.children[i], p = fleet[i - n].gpu.pose, at = put(b, [p[0], p[1] + 62, p[2]]); if (b.hidden) continue;
    const half = b.offsetWidth / 2; let y = at[1];
    for (let again = true; again;) { again = false; for (const o of seen) if (Math.abs(o[0] - at[0]) < o[2] + half && Math.abs(o[1] - y) < 30) { y = o[1] - 30; again = true; } }
    seen.push([at[0], y, half]); b.style.transform = `translate(${at[0]}px,${y}px) translate(-50%,-100%)`;
  }
  // A berth's name gives way to a ship's.
  [...harbour.scene.labels, ...harbour.scene.sights].forEach((l, j) => { const i = j < n ? j : k + j - n, b = box.children[i]; if (cam.dist > 2600) return b.hidden = true; const [x, z] = turnBy(l.x, l.z, P[3]); const [at, v] = put(b, [x + P[0], l.y + P[1], z + P[2]]), half = b.offsetWidth / 2, u = Math.min(w - half - 4, Math.max(half + 4, at)); b.style.transform = `translate(${u}px,${v}px) translate(-50%,-100%)`; if (seen.some(o => Math.abs(o[0] - u) < o[2] + half && Math.abs(o[1] - v) < 30)) b.hidden = true; else if (!b.hidden) seen.push([u, v, half]); });
}
function look(view) {
  const a = $('gl').clientWidth / $('gl').clientHeight;
  ride = view !== 'port' && view !== 'yard'; follow = null;
  // As on its plan: from above, with the quay along the foot.
  if (view === 'yard') return overYard(55, 404, 440, 165, 1.3);
  if (!ride) {
    if (harbour.plan.length > 0) { follow = {}; return place(); }
    const P = renderer.port.pose, [x, z] = turnBy(-67, -6, P[3]);
    Object.assign(cam, { yaw: -2.867 + P[3], pitch: .78, dist: 1650 * Math.max(1, 1.25 / a), x: x + P[0], y: 0, z: z + P[2] }); return redraw();
  }
  const L = doc.layout, half = Math.tan(.35), wide = L.loa * .56 / (half * a);
  const to = { iso: [.78, .36, wide * .98, 14], side: [Math.PI / 2, .03, wide * 1.06, 20], top: [Math.PI / 2, 1.5, wide * 1.1, 10], bow: [0, .12, L.loa * .5 + Math.max(62, L.beam * .8 / (half * a)), 22] }[view];
  // Alongside, look from the water.
  if (harbour.on && here().turned && view !== 'top') to[0] = -to[0];
  Object.assign(cam, { yaw: to[0], pitch: to[1], dist: to[2], x: (L.bow + L.stern) / 2, y: to[3], z: 0 }); redraw();
}
// Looks down on a part of the yard, `wide` and `deep` metres each way from the middle, in what the colour key leaves free beside it.
function overYard(x, z, wide, deep, pitch) {
  ride = false; follow = null;
  const w = $('gl').clientWidth, a = w / $('gl').clientHeight, key = $('colours').offsetWidth + 12, l = key > w * .7 ? 0 : key, tan = Math.tan(.35), dist = Math.max(wide / (tan * a) * w / (w - l), deep / tan);
  const P = renderer.port.pose, [u, v] = turnBy(x + l / w * dist * tan * a, z, P[3]);
  Object.assign(cam, { yaw: P[3] - Math.PI / 2, pitch, dist, x: u + P[0], y: 0, z: v + P[2] }); redraw();
}

// ---- The yard ----
// What stands there: an Excel workbook's containers, or a made-up day. `yardFile` is the workbook's name.
let yard, yardFile = '';
// The workbooks the stock and the appointments come from, null for the example.
let books = { stock: null, visits: null, quay: null }, visitsFile = '', quayFile = '';
// The zone looked at, the level shown, the place picked as a number in the zone's `addresses`, the container picked, and what the colours tell.
const park = { zone: -1, level: 0, at: -1, one: -1, by: 'full' };
const FULL = [.78, .16, .16], FREE = '#ffb300';
const freeColour = () => park.by === 'status' ? 'var(--raise)' : FREE; // amber is a status
const isBase = i => yard.bases[i]?.places > 0, levelSize = i => harbour.scene.yard[i].rows * yard.bases[i].places;
const above = c => c.zone === park.zone && c.place >= 0 && c.place >= (park.level + 1) * levelSize(c.zone);
function standYard() { paintYard(); }
// Shows the picked base up to its level, that level in its grid's colours, and rings what is picked.
function paintYard() {
  const s = harbour.scene, first = s.boxes.length, boxes = Float32Array.from([...s.boxes, ...yard.boxes]), pi = park.zone; let extra = null;
  yard.containers.forEach((c, i) => {
    if (c.drawn < 0) return;
    const o = first + c.drawn * 10, on = i === park.one;
    if (above(c)) return boxes.fill(0, o + 3, o + 6);
    if (park.by === 'status') boxes.set(rgb(STATUS[c.status]?.[1] ?? REST), o + 6);
    else if (c.zone === pi && c.place >= park.level * levelSize(pi)) boxes.set(FULL, o + 6);
    if (on) boxes[o + 9] = 2;
  });
  if (park.at >= 0 && park.one < 0) {
    const z = s.yard[pi], b = yard.bases[pi], k = park.at % levelSize(pi), h = b.tall - .04, row = Math.floor(k / b.places), i = k % b.places;
    extra = [z.x - z.wide / 2 + (i + .5) * z.wide / b.places, 6.35 + park.level * b.tall + h / 2, z.z + z.deep / 2 - (row + .5) * z.deep / z.rows, Math.min(b.feet === 40 ? 12.19 : 6.06, z.wide / b.places - .3), h, 2.44, 1, .69, .07, .9];
  }
  renderer.setInstances(renderer.gear, Float32Array.from([...boxes, ...(extra ?? [])])); standLorries();
  [...$('plots').children].forEach((b, i) => b.setAttribute('aria-pressed', i === pi));
}
function zoneAt(i, at = -1) {
  const far = i !== park.zone, z = harbour.scene.yard[i];
  park.zone = i; park.at = at; park.one = at >= 0 ? yard.bases[i].stock[at] : -1; if (at >= 0) park.level = Math.floor(at / levelSize(i)); else if (far) park.level = 0;
  tab = 'port'; paintYard(); drawPanel(); if (far) { $('panel').scrollTop = 0; overYard(z.x, z.z, z.wide / 2 + 12, z.deep / 2 + 12, 1.1); } else redraw();
}
function leaveZone() { if (park.zone < 0) return; park.zone = park.at = park.one = -1; paintYard(); redraw(); }
// Goes to a container in the yard. One without a place is shown in the search instead.
function goTo(i) {
  const c = yard.containers[i]; if (c.zone < 0) return openLog(c.id, true);
  if (!harbour.on) showHarbour(true);
  if (selected >= 0) select(-1);
  zoneAt(c.zone, c.place); if (c.place < 0) { park.one = i; paintYard(); drawPanel(); redraw(); }
}
// `B012A07`, also typed with the letter O as in the terminal's own screens. Null when `q` is no address.
function findPlace(q) {
  const m = /^([A-F])([0O][0-9O]{2})([A-C])([0-9O]{2})$/.exec(q); if (!m) return null;
  if (!harbour.on) showHarbour(true);
  const code = m[1] + m[2].replaceAll('O', '0') + m[3] + m[4].replaceAll('O', '0'), i = harbour.scene.yard.findIndex(z => z.code === m[1]); return [i, yard.bases[i].addresses.indexOf(code)];
}
const badge = s => { if (!s) return null; const b = el('span', { className: 'badge' }, t(STATUS[s][0])); b.style.setProperty('--c', STATUS[s][1]); return b; };
const dateText = s => { if (!s) return ''; const [y, m, d, h] = [s.slice(0, 4), s.slice(5, 7), s.slice(8, 10), s.slice(11)]; return `${d}/${m}/${y} ${h}`; };
const fullText = f => f ? t(f === 'P' ? 'Full' : 'Empty') : '', boxType = c => [c.iso, c.feet && t`${c.feet} ft`, c.kind && t(KIND[c.kind] ?? 'Other')].filter(Boolean).join(', '), yesText = s => s && t(s === 'yes' ? 'Yes' : 'No');
const boxTip = c => [c.id, [c.address, fullText(c.full)].filter(Boolean).join(' · '), c.status && t(STATUS[c.status][0])].filter(Boolean).join('\n');
const truckTip = v => [visitName(v), [t(PHASES[phase(v)][0]), v.at.slice(11)].join(' · '), [v.does && t(v.does), v.id].filter(Boolean).join(' ')].join('\n');
const facts = rows => el('dl', {}, ...rows.filter(r => r[1]).flatMap(([a, b]) => [el('dt', {}, t(a)), el('dd', {}, b)]));
function boxFacts(c) {
  const u = doc.units.find(u => u.id === c.id), zone = c.zone >= 0 && c.place < 0 ? harbour.scene?.yard[c.zone] : null;
  return facts([['Address', zone ? `${zone.code}, ${say(zone.use)}` : c.address || t('None')], ['Load', fullText(c.full)], ['Type', boxType(c)], ['Direction', c.sense && t(c.sense)], ['Carrier', c.line], ['Agent', c.agent], ['Weight', c.kg ? tonnes(c.kg) : ''], ['Set at', c.temp != null ? num(c.temp, 1) + ' °C' : ''],
    ['Seal', c.seal], ['In sequence', yesText(c.sequenced)], ['Customs clearance', yesText(c.cleared)], ['In yard since', dateText(c.since)], ['Truck appointment', visitsOf(c.id)],
    ['On the ship plan', u ? [u.bay, u.row, u.tier].map((v, i) => String(v).padStart(i ? 2 : 3, '0')).join(' ') : '']]);
}
const boxCard = i => { const c = yard.containers[i]; return el('div', { className: 'found', id: 'found' }, el('h3', {}, c.id, badge(c.status)), boxFacts(c), el('div', { className: 'bar' }, el('button', { onclick: () => openLog(c.id, true) }, t('Container history')))); };
// The yard's part of the Port tab.
function yardSection() {
  const n = yard.containers.length, off = yard.containers.filter(c => c.zone < 0);
  return [el('div', { className: 'bar', id: 'yard' }, el('h3', {}, t('Container yard')), el('button', { onclick: () => look('yard') }, t('See the yard')), el('button', { onclick: () => openLog('') }, t('Find a container'))),
    el('p', { className: 'note' }, yard.sample ? t`Example stock, made up: ${num(n)} containers. Open an Excel file to see your own.` : t`${yardFile}: ${num(n)} containers, ${num(yard.operations.length)} operations.`),
    el('div', { className: 'bar' }, el('button', { className: 'main', onclick: () => ask('yard') }, t('Open Excel stock')), el('button', { onclick: saveModel }, t('Excel model')), yard.sample ? null : el('button', { onclick: () => { newBooks(); banner(); standYard(); board(); redraw(); } }, t('Example'))),
    ...(yard.findings.length ? [el('h3', {}, t('To check in the file')), ...findingGroups(byCode(yard.findings), YARD_CHECKS, () => false, f => goTo(f.units.at(-1)))] : []),
    ...harbour.scene.yard.map((z, i) => el('button', { className: 'row plot', onclick: () => zoneAt(i) }, el('b', {}, z.code), el('span', {}, say(z.use)), el('small', {}, num(yard.containers.filter(c => c.zone === i).length)))),
    off.length ? el('p', { className: 'note' }, t`${num(off.length)} without a place in the yard.`) : null,
    el('p', { className: 'note' }, t('Laid out from a plan of Marsa Maroc\'s yard, which has no scale: here it is fitted to the buildings and roads behind the Ro-Ro berth and berths 12 to 14. Full containers stand up to three high, empty ones up to four.'))];
}
function saveModel() { const a = el('a', { href: URL.createObjectURL(new Blob([core.bytes('bv_model')], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: 'modele-parc.xlsx' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const swatch = (c, text) => { const i = el('i', { className: 'sw' }); i.style.background = c; return el('span', {}, i, text); };
const statusKeys = list => Object.entries(STATUS).map(([k, [name, c]]) => [k, name, c, list.filter(b => b.status === k).length]).filter(k => k[3]).map(([, name, c, n]) => swatch(c, lang === 'fr' ? `${t(name)}\u00a0: ${num(n)}` : `${t(name)}: ${num(n)}`));
function colourBy() {
  const e = el('select', { ariaLabel: t('Yard colours'), onchange: () => { park.by = e.value; paintYard(); drawPanel(); redraw(); } }, el('option', { value: 'full' }, t('Colours: full and empty')), el('option', { value: 'status' }, t('Colours: status'))); e.value = park.by; return e;
}
function zonePanel() {
  const pi = park.zone, z = harbour.scene.yard[pi], b = yard.bases[pi], back = el('button', { onclick: () => { leaveZone(); drawPanel(); } }, t('Back to the port'));
  const head = el('div', { className: 'bar' }, el('h2', {}, isBase(pi) ? t`Base ${z.code}` : z.code), back), made = yard.sample ? t('The containers are made up.') + ' ' : '';
  if (!isBase(pi)) {
    const list = yard.containers.map((c, i) => [c, i]).filter(([c]) => c.zone === pi);
    const mine = z.code === 'ZI1' ? 0 : z.code === 'ZI2' ? 1 : -1, trucks = mine < 0 ? [] : yard.visits.map((v, i) => i).filter(i => yard.visits[i].zone === mine && ['wait', 'park'].includes(phase(yard.visits[i])));
    return [head, el('p', {}, [say(z.use), z.rows && t`${z.rows} rows`, t`${num(list.length)} containers`].filter(Boolean).join(' · ')), park.one >= 0 ? boxCard(park.one) : null, list.length ? el('div', { className: 'levels' }, colourBy(), el('div', { className: 'keys' }, ...(park.by === 'status' ? statusKeys(list.map(x => x[0])) : []))) : null,
      ...(mine < 0 ? [] : [el('h3', {}, t`Trucks here at ${clockText(truck.now)}`), ...trucks.map(truckRow), trucks.length ? null : el('p', { className: 'note' }, t('None at that time.'))]),
      ...list.slice(0, 300).map(([c, i]) => el('button', { className: 'row held' + (i === park.one ? ' on' : ''), onclick: () => goTo(i) }, c.id, badge(c.status))), list.length > 300 ? el('p', { className: 'note' }, t('The first 300 are listed.')) : null,
      el('p', { className: 'note' }, made + t('Only full containers in bases A to F have an address. Here the file gives the zone, not the exact spot.'))].filter(Boolean);
  }
  const n = levelSize(pi), from = park.level * n, stock = b.stock.slice(from, from + n), held = stock.filter(i => i >= 0).map(i => yard.containers[i]);
  const levels = el('div', { className: 'set', role: 'group' }, ...['A', 'B', 'C'].map((l, i) => { const e = el('button', { onclick: () => { if (park.at >= 0) zoneAt(pi, park.at % n + i * n); else { park.level = i; paintYard(); drawPanel(); redraw(); } } }, t`Level ${l}`); e.setAttribute('aria-pressed', i === park.level); return e; }));
  const code = b.addresses[park.at], picked = park.one >= 0 ? boxCard(park.one) : code ? el('div', { className: 'found' }, el('h3', {}, code, el('span', {}, t('Empty space')))) : el('p', { className: 'note' }, t('Click a place to see its container, or type a container number or an address in the search box.'));
  if (code) { const d = facts([['Base', code[0]], ['Row', code.slice(1, 4)], ['Level', code[4]], ['Pile', code.slice(5)]]); d.className = 'parts'; picked.querySelector('h3').after(d); }
  const keys = [...(park.by === 'status' ? statusKeys(held) : [swatch('#c62828', t`Full: ${num(held.length)}`)]), swatch(freeColour(), t`Empty spaces: ${num(n - held.length)}`)];
  return [head, el('p', {}, say(z.use) + ' · ' + t`${z.rows} rows`), picked, el('div', { className: 'levels' }, levels, colourBy(), el('div', { className: 'keys' }, ...keys)), placesDrawing(z, b, from),
    el('p', { className: 'note' }, t('An address is the base, the row on three digits, the level (A at the bottom, C on top) and the pile on two.') + (b.feet === 40 ? ' ' + t('A 40 ft container takes two piles and goes by the even one.') : '')),
    el('p', { className: 'note' }, made + (b.squeezed ? t('This file has more piles in a row than fit, so the boxes are drawn shorter.') + ' ' : '') + t('In 3D the levels above are hidden. The report does not give the number of piles in a row: it is what fits here, or more if the file goes further. Row 1 is taken to be inland and pile 1 at the right.'))];
}
// One level from above, as on the terminal's screen: piles across from the right, rows down.
function placesDrawing(z, b, from) {
  const step = b.feet / 20, piles = b.places * step, L = 28, T = 16, W = 360, cw = (W - L - 2) / b.places, long = b.feet === 40 && cw > 50, ch = long ? 22 : 28, H = T + z.rows * ch + 2;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': t`Base ${z.code}` });
  for (let p = 0; p < piles; p++) if (cw / step > 14 || p % 2) s.append(svg('text', { x: W - 2 - (p + .5) * cw / step, y: 11 }, p + 1));
  for (let r = 0; r < z.rows; r++) {
    const y = T + r * ch; s.append(svg('text', { x: 12, y: y + ch / 2 + 4 }, r + 1));
    for (let i = 0; i < b.places; i++) {
      const k = from + r * b.places + i, code = b.addresses[k], c = yard.containers[b.stock[k]], x = W - 2 - (i + 1) * cw, on = k === park.at, paint = !c ? freeColour() : park.by === 'status' ? STATUS[c.status]?.[1] ?? REST : '#c62828';
      const g = svg('g', { class: 'cell', tabindex: 0, role: 'button', 'aria-label': [code, ...(c ? [c.id, c.status && t(STATUS[c.status][0])] : [t('Empty space')])].filter(Boolean).join(', ') }), ink = { style: `fill:${paint[0] !== '#' ? 'var(--ink)' : lum(paint) > .2 ? '#171300' : '#fff'};font-size:11px;font-weight:600` };
      g.append(svg('rect', { x: x + 1, y: y + 1, width: cw - 2, height: ch - 2, rx: 1.5, fill: paint, ...(on ? { stroke: 'var(--ink)', 'stroke-width': 2.5 } : {}) }));
      if ((c || on) && cw > 30) for (const [j, part] of (long ? [code] : [code.slice(0, 4), code.slice(4)]).entries()) g.append(svg('text', { x: x + cw / 2, y: long ? y + 15 : y + 12 + j * 11, ...ink }, part));
      const pick = () => { zoneAt(park.zone, k); $('panel').querySelectorAll('.cell')[r * b.places + i].focus({ preventScroll: true }); };
      g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter') pick(); }); g.append(svg('title', {}, c ? boxTip(c) : code)); s.append(g);
    }
  }
  return s;
}

// ---- Truck appointments ----
const dayOf = v => Math.floor(v.due / DAY);
// The moment a day's statuses in the file stand for, or 0. The clock does not go back before it.
const fileTime = day => { let n = 0; for (const v of yard.visits) if (v.steps.length && dayOf(v) === day && v.since > n) n = v.since; return n; };
// The earliest time on the clock: 0 when the file gives the times of every truck that has come, so the day can be replayed.
const known = v => !v.stage || v.real[0] && (v.stage < 2 || v.real[2]) && (v.stage < 4 || v.real[3]);
const floorTime = day => yard.visits.every(v => !v.steps.length || dayOf(v) !== day || known(v)) ? 0 : fileTime(day);
// `now` is the time on show, in seconds as in the visits' `steps`, and `start` where its slider begins; `one` the visit picked, `q` and `phase` what the list is cut to.
const truck = { now: 0, day: 0, start: 0, one: -1, q: '', phase: '', most: 60, drawn: [], plan: 'file', pace: 1 };
const LOADS = [[.2, .5, .52], [.52, .35, .29], [.32, .43, .54], [.58, .59, .56], [.56, .49, .33]];
const DAY = 86400, two = n => String(n).padStart(2, '0'), clockText = s => `${two(Math.floor(s % DAY / 3600))}:${two(Math.floor(s % 3600 / 60))}`;
const dayText = d => { const x = new Date(d * DAY * 1000); return `${two(x.getUTCDate())}/${two(x.getUTCMonth() + 1)}/${x.getUTCFullYear()}`; };
const visitsOf = id => yard.visits.filter(v => v.id === id && v.steps.length).map(v => `${dateText(v.at)}, ${v.plate || '?'}`).join(' · ');
const visitName = v => v.plate || v.id || t`Row ${v.row}`, chip = ([name, c]) => { const b = el('span', { className: 'badge' }, t(name)); b.style.setProperty('--c', c); return b; };
function phase(v, at = truck.now) {
  if (v.status === 'cancelled') return 'off'; if (v.status === 'absent') return 'absent'; if (!v.steps.length) return 'none'; if (v.stage === 4 && at >= v.since) return 'out';
  const h = v.held; if (h.length && at >= h[0] && at < h[2]) return at < h[1] ? 'office' : 'stuck';
  return ['booked', 'line', 'office', 'ready', 'gate', 'wait', 'park', 'exit', 'out'][v.steps.filter(s => s <= at).length];
}
const ON_ROAD = ['line', 'office', 'stuck', 'ready'], headOf = i => yard.visits[i].with >= 0 ? yard.visits[i].with : i;
const planName = k => t(k === 'ignore' ? '{} in 100 ignore their hour' : PLANS[k], yard.flow.set.ignore), tallyOf = (plan, pace) => yard.flow.tallies.find(x => x.plan === plan && x.pace === pace && x.day === truck.day);
// Puts one run of the day on show: its times take the place of the file's, which are kept in `visit.file`.
const RUN = ['steps', 'held', 'zone', 'place', 'stage', 'since'];
function showRun(plan, pace) {
  const run = yard.flow.runs.find(r => r.plan === plan && r.pace === pace), own = plan === 'file'; if (!run && !(own && pace === 1)) return false;
  for (const v of yard.visits) { v.file ??= Object.fromEntries(RUN.map(k => [k, v[k]])); Object.assign(v, v.file); }
  if (run) yard.flow.heads.forEach((i, n) => { const x = run.times.slice(n * 13, n * 13 + 13), v = yard.visits[i]; Object.assign(v, { steps: x.slice(0, 8), held: x[10] ? x.slice(8, 11) : [], zone: x[11], place: x[12] }, own ? {} : { stage: 0, since: 0 }); });
  for (const v of yard.visits) if (v.with >= 0) for (const k of RUN) v[k] = yard.visits[v.with][k];
  Object.assign(truck, { plan, pace }); return true;
}
function pickRun(plan, pace) { if (!showRun(plan, pace)) return; const x = tallyOf(plan, pace); setTruckTime(x?.at ?? truck.now); drawPanel(); }
const visitDays = () => [...new Set(yard.visits.filter(v => v.steps.length).map(v => dayOf(v)))].sort((a, b) => a - b);
// Starts at the moment the file stands for, or else when most trucks are on the road.
function rushOf(day) { return fileTime(day) || yard.flow.tallies.find(x => x.plan === truck.plan && x.pace === truck.pace && x.day === day)?.at || day * DAY + 36000; }
function startTrucks() { const d = visitDays(); Object.assign(truck, { one: -1, q: '', phase: '', most: 60, plan: 'file', pace: 1, day: d[0] ?? 0 }); truck.now = d.length ? rushOf(d[0]) : 0; }
// The bulk zone's lorries and crane. One lorry takes five minutes of the trucks' clock, or eight seconds after a click on the zone.
const bulk = { at: 0, until: 0 };
const smooth = f => { const x = Math.min(1, Math.max(0, f)); return x * x * (3 - 2 * x); };
function bulkBoxes() {
  const { stops: S, crane: C, working } = harbour.scene.bulkers, out = [], y0 = harbour.scene.lanes.y, black = [.2, .2, .22], u = working ? truck.now / 300 % 1000 + bulk.at + .5 : 0, n = Math.floor(u), f = u - n;
  const box = (x, y, z, yaw, len, high, wide, c) => out.push(x, y + high / 2, z, len, high, wide, ...c, 3, yaw);
  const turn = s => Math.atan2(s.ahead_z, s.ahead_x);
  // Each moves on one place, stands, and the fifth place is under the hopper.
  for (let i = 1; i < S.length; i++) {
    if (!working && i > 4) break;
    const a = S[i - 1], b = S[i], e = working ? smooth(f / .16) : 1, x = a.x + (b.x - a.x) * e, z = a.z + (b.z - a.z) * e, from = turn(a), yaw = from + Math.atan2(Math.sin(turn(b) - from), Math.cos(turn(b) - from)) * e, c = Math.cos(yaw), s = Math.sin(yaw);
    const part = (ahead, aside, up, len, high, wide, tint) => box(x + c * ahead - s * aside, y0 + up, z + s * ahead + c * aside, yaw, len, high, wide, tint), body = [.62, .64, .66], full = i > 4 ? 1 : i === 4 ? Math.min(1, Math.max(0, (f - .2) / .75)) : 0;
    part(3.6, 0, .5, 2, 2.5, 2.4, [[.12, .36, .66], [.75, .3, .16], [.86, .86, .84], [.2, .5, .32]][(n - i + 4000) % 4]);
    part(-.6, 0, .3, 8.6, .7, 2.2, [.1, .11, .12]); part(-1.1, 0, 1, 6.6, .25, 2.5, body);
    for (const side of [-1.2, 1.2]) part(-1.1, side, 1.2, 6.6, 1.5, .12, body); for (const end of [-4.35, 2.15]) part(end, 0, 1.2, .12, 1.5, 2.5, body);
    if (full > 0) { part(-1.1, 0, 1.25, 6.3, .1 + 1.3 * full, 2.25, black); if (full > .8) part(-1.1, 0, 2.6, 4.4, .45 * (full - .8) / .2, 1.5, black); if (i === 4 && full < 1) part(-1.1, 0, 1.4, .7, 3.9, .7, black); }
  }
  // Three grabs to a lorry: down in the hold, up, over to the hopper, open, back.
  const g = f * 3 % 1, hop = S[4], ship = turn(C), over = Math.atan2(hop.z - C.z, hop.x - C.x), swing = working ? smooth((g - .3) / .2) - smooth((g - .65) / .2) : 0, yaw = ship + Math.atan2(Math.sin(over - ship), Math.cos(over - ship)) * swing, c = Math.cos(yaw), s = Math.sin(yaw), reach = 23.6;
  const low = working ? 8.8 + harbour.tide + (15.2 - harbour.tide) * (swing > 0 ? 1 : g < .3 ? smooth((g - .15) / .15) : 1 - smooth((g - .87) / .13)) : 32, tip = y0 + 42;
  for (let r = 1; r < reach; r += .9) box(C.x + c * r, y0 + 15.4 + (r - 1) / (reach - 1) * 26, C.z + s * r, yaw, 1, 1.9, 1.3, [.84, .6, .15]);
  box(C.x + c * reach, low + 3, C.z + s * reach, yaw, .4, tip - low - 3, .4, [.1, .1, .11]); box(C.x + c * reach, low, C.z + s * reach, yaw, 3.4, 3, 3, [.3, .31, .33]);
  if (working && g > .15 && g < .58) box(C.x + c * reach, low - .5, C.z + s * reach, yaw, 2.6, .9, 2.4, black);
  return out;
}
// Runs five lorries through, as long as the zone is looked at.
function runBulk() {
  if (!harbour.scene.bulkers.working || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const on = bulk.until > performance.now(); bulk.until = performance.now() + 40000; if (on) return;
  let was = performance.now();
  const step = now => { if (!harbour.on || isolate || now > bulk.until) { bulk.until = 0; return; } bulk.at += Math.min(100, Math.max(0, now - was)) / 8000; was = now; if (harbour.scene.bulkers.working) { standLorries(); redraw(); } requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
const standLorries = () => renderer.setInstances(renderer.lorries, Float32Array.from([...truckBoxes(), ...bulkBoxes()]), renderer.g.DYNAMIC_DRAW);
// The trucks at that time, as boxes for the port's scene.
function truckBoxes() {
  const L = harbour.scene.lanes, out = []; truck.drawn = [];
  if (!yard.visits.some(v => v.steps.length)) return out;
  const at = { line: [], office: [], gate: [], wait0: [], wait1: [], park: [], exit: [] };
  yard.visits.forEach((v, i) => { if (v.with >= 0) return; const p = phase(v); if (p === 'wait') at['wait' + v.zone].push(i); else if (p === 'stuck' || p === 'ready') at.line.push(i); else if (at[p]) at[p].push(i); });
  const first = k => (a, b) => yard.visits[a].steps[k] - yard.visits[b].steps[k];
  const stand = (list, stops, k) => list.sort(first(k)).slice(0, stops.length).forEach((i, n) => put(i, stops[n]));
  const put = (i, s) => {
    const v = yard.visits[i], p = phase(v), on = i === truck.one ? 2 : 3, yaw = Math.atan2(s.ahead_z, s.ahead_x);
    const box = (ahead, up, len, high, wide, c, last = on) => out.push(s.x + s.ahead_x * ahead, L.y + up + high / 2, s.z + s.ahead_z * ahead, len, high, wide, ...c, last, yaw);
    box(6.6, .5, 2.4, 2.9, 2.5, rgb(PHASES[p][1])); box(-1.4, .95, 13, .35, 2.4, [.1, .11, .12], 3); box(-5.2, 0, 3.6, .95, 2.3, [.1, .11, .12], 3); box(5.2, 0, 3.4, .9, 2.2, [.1, .11, .12], 3);
    // A box brought in stays on until halfway through the time in the zone; one collected is on from then.
    const half = truck.now >= (v.steps[5] + v.steps[6]) / 2, does = d => v.does === d || yard.visits.some(o => o.with === i && o.does === d);
    if (half ? does('Delivery') : does('Reception')) box(-1.8, 1.3, 12.19, 2.59, 2.44, LOADS[i % LOADS.length], on === 2 ? 2 : 1);
    // To be picked: one upright box, or a few along a truck that stands askew.
    const c = Math.abs(s.ahead_x), d = Math.abs(s.ahead_z), n = Math.min(c, d) < .05 ? 1 : 5;
    truck.drawn.push([i, ...[0, 1, -1, 2, -2].slice(0, n).map(k => [s.x + s.ahead_x * k * 16 / n, L.y + 2, s.z + s.ahead_z * k * 16 / n, c * 16 / n + d * 2.4, 4, d * 16 / n + c * 2.4])]);
  };
  // The line starts at the entrance. Only the trucks being taxed stand beside the office.
  at.line.push(...at.office.sort(first(1)).splice(L.office.length)); stand(at.office, L.office, 1); stand(at.line, [...L.line, ...L.tail], 0); stand(at.gate, L.entrance, 3); stand(at.wait0, L.wait[0], 4); stand(at.wait1, L.wait[1], 4); stand(at.exit, L.exit, 6);
  for (const i of at.park) put(i, L.at[yard.visits[i].zone][yard.visits[i].place]);
  return out;
}
// The day stays: its last trucks may leave after midnight.
function setTruckTime(at) { truck.now = Math.max(at, floorTime(truck.day)); standYard(); redraw(); drawTruckList(); }
function openTruck(i, fly = true) {
  const v = yard.visits[i]; truck.one = i; if (!harbour.on) showHarbour(true); if (park.zone >= 0) leaveZone(); tab = 'trucks';
  if (v.steps.length) {
    const moved = truck.day !== dayOf(v); truck.day = dayOf(v);
    if (v.stage === 4) { if (moved) truck.now = rushOf(truck.day); } else if (['booked', 'out'].includes(phase(v))) truck.now = v.steps[0];
    truck.now = Math.max(truck.now, floorTime(truck.day));
  }
  paintYard(); drawPanel(); $('panel').scrollTop = 0; const at = truck.drawn.find(d => d[0] === (v.with >= 0 ? v.with : i)); if (fly && at) toSpot(at[1][0], at[1][2], 95); else redraw();
}
// Goes to a point of the port's scene, seen from the quay side.
function toSpot(x, z, dist) { const P = renderer.port.pose, [u, v] = turnBy(x, z, P[3]); ride = false; follow = null; Object.assign(cam, { yaw: P[3] - Math.PI / 2 + .7, pitch: .62, dist: dist * Math.max(1, $('gl').clientHeight / $('gl').clientWidth), x: u + P[0], y: 6, z: v + P[2] }); redraw(); }
function seeTrucks(part) {
  if (!harbour.on) showHarbour(true); if (park.zone >= 0) { leaveZone(); drawPanel(); } tab = 'trucks'; drawPanel();
  const L = harbour.scene.lanes, road = yard.visits.filter(v => v.with < 0 && ON_ROAD.includes(phase(v))).length, s = part === 'line' ? [...L.line, ...L.tail.slice(0, Math.max(0, road - L.line.length)), ...L.entrance] : [...L.wait.flat(), ...L.at.flat()], mid = k => (Math.min(...s.map(p => p[k])) + Math.max(...s.map(p => p[k]))) / 2, half = k => (Math.max(...s.map(p => p[k])) - Math.min(...s.map(p => p[k]))) / 2 + 22;
  overYard(mid('x'), mid('z'), half('x'), half('z'), 1.05);
}
function truckRow(i) {
  const v = yard.visits[i], day = visitDays().length > 1 ? v.at.slice(8, 10) + '/' + v.at.slice(5, 7) + ' ' : '';
  return el('button', { className: 'row visit' + (i === truck.one ? ' on' : ''), onclick: () => openTruck(i) }, el('b', {}, v.at ? day + v.at.slice(11) : '–'), el('span', {}, visitName(v)), chip(PHASES[phase(v)]), el('small', {}, [v.does && t(v.does), v.id, v.urgent && t('Urgent'), v.free && t('No appointment'), v.why && t(WHY[v.why])].filter(Boolean).join(' · ')));
}
const runTimes = (plan, pace, head) => { const r = yard.flow.runs.find(r => r.plan === plan && r.pace === pace), n = yard.flow.heads.indexOf(head); return r && n >= 0 ? r.times.slice(n * 13, n * 13 + 13) : null; };
const between = list => { const a = num(Math.min(...list)), b = num(Math.max(...list)); return a === b ? a : `${a}–${b}`; };
function truckCard(i) {
  const v = yard.visits[i], p = phase(v), s = v.steps, zone = v.zone ? 'ZI2' : 'ZI1', box = v.container, mates = yard.visits.filter((o, k) => k !== i && (o.with >= 0 ? o.with : k) === (v.with >= 0 ? v.with : i) && o.steps.length);
  // What a status alone says is past has no time of its own.
  const from = v.stage === 1 ? (v.real[1] ? 3 : 1) : [0, 1, 5, 5, 8][v.stage], given = { 0: 0, 2: 1, 4: 2, 7: 3 }, h = v.held, sent = h.length && v.why !== 'driver', reason = v.why && t(WHY[v.why]);
  const text = { 0: t('Joins the line on the road'), 1: sent ? t('Taxation again') : t('Taxation: shows its papers'), 2: t('Has its bon'), 3: t('Entrance: police, and an agent checks the truck in'), 4: s[5] >= s[4] + 60 ? t`Inside, waits near ${zone}` : t('Inside'), 5: t`${zone}: the storekeeper stamps the bon, then the straddle carrier comes`, 6: t('Exit: police check the truck out'), 7: t('Out of the terminal') };
  const steps = !s.length ? [] : [...s.map((at, k) => { const real = truck.plan === 'file' && v.real[given[k]]; return real ? [real, text[k] + ' · ' + t('time in the file')] : k >= from ? [at, text[k]] : null; }).filter(Boolean),
    ...(h.length ? [...(sent && h[0] >= v.since ? [[h[0], t('Taxation: shows its papers')]] : []), [h[1], t`Held up: ${reason || t('Other reason')}`], ...((sent ? s[1] : s[3]) < h[2] + 60 ? [] : [[h[2], t('Can go on')]])] : [])].sort((a, b) => a[0] - b[0]);
  const waits = [0, 1, 2].map(k => runTimes(truck.plan, k, headOf(i))).filter(Boolean).map(x => Math.round((x[3] - x[0]) / 60)), better = yard.flow.moves.find(m => m.visit === headOf(i));
  return el('div', { className: 'found' }, el('h3', {}, visitName(v), chip(PHASES[p])),
    facts([['Appointment', v.free ? t('None') : dateText(v.at)], ['Free hour', better && clockText(better.to)], ['Held up', reason], ['On the road', s.length && v.stage < 2 && waits.length ? t`${between(waits)} min` : ''], ['Operation', v.does && t(v.does === 'Delivery' ? 'Delivery: collects a container' : 'Reception: brings a container')], ['Container', v.id], ['Same truck', mates.map(o => [o.does && t(o.does), o.id].filter(Boolean).join(' ')).join(', ')], ['Yard address', box >= 0 ? yard.containers[box].address : ''], ['Haulier', v.carrier], ['Driver number', v.driver], ['Terminal', v.terminal], ['Parking booked', t`${v.minutes} min`], ['Bon', v.bon], ['Priority', v.urgent && t('Urgent')], ['Status in the file', v.status && t(BOOKING[v.status])]]),
    steps.length ? el('ol', { className: 'steps' }, ...steps.map(([at, text], k) => el('li', { className: truck.now >= at ? 'past' : '' }, el('button', { onclick: () => { setTruckTime(at); drawPanel(); } }, clockText(at)), el('span', {}, text)))) : null,
    el('div', { className: 'bar' }, box >= 0 && yard.containers[box].zone >= 0 ? el('button', { className: 'main', onclick: () => goTo(box) }, t('See the container')) : null, el('button', { onclick: () => { truck.one = -1; paintYard(); drawPanel(); redraw(); } }, t('Close'))));
}
const newBooks = () => { books = { ...books, stock: null, visits: null }; yard = core.yard(new Uint8Array(0)); yardFile = visitsFile = ''; startTrucks(); };
function trucksPanel() {
  const days = visitDays(), some = yard.visits.length;
  const head = [el('div', { className: 'bar' }, el('h2', { className: 'whole' }, t('Truck appointments')), some ? el('button', { onclick: () => seeTrucks('line') }, t('See the line')) : null, some ? el('button', { onclick: () => seeTrucks('zones') }, t('See ZI1 and ZI2')) : null),
    el('div', { className: 'bar' }, el('button', { className: 'main', onclick: () => ask('yard') }, t('Open Excel file')), el('button', { onclick: saveModel }, t('Excel model')), yard.sample ? null : el('button', { onclick: () => { if (harbour.scene) leaveZone(); newBooks(); banner(); if (harbour.scene) standYard(); board(); redraw(); } }, t('Example')))];
  if (!some) return [...head, el('p', { className: 'note' }, t('No appointments are open. Fill in the Rendez-vous sheet of the Excel model, with the plate number of every truck.'))];
  const about = el('p', { className: 'note' }, yard.sample ? t`Example day, made up: ${num(some)} appointments.` : t`${visitsFile}: ${num(some)} appointments.` + (yard.stocked ? '' : ' ' + t('No stock is open, so the containers are not checked against the yard.')));
  const groups = yard.visit_findings.length ? [el('h3', {}, t('To check')), ...findingGroups(byCode(yard.visit_findings), TRUCK_CHECKS, f => f.units.includes(truck.one), f => openTruck(f.units.at(-1)))] : [];
  if (!days.length) return [...head, about, ...groups, el('div', { id: 'trucks' }, ...truckList())];
  const today = yard.visits.filter(v => v.steps.length && dayOf(v) === truck.day), to = Math.max(...today.map(v => v.steps[7])), floor = floorTime(truck.day), file = fileTime(truck.day);
  const start = floor || Math.floor(Math.min(...today.map(v => v.steps[0])) / 3600) * 3600, range = el('input', { type: 'range', id: 'truckTime', min: 0, max: Math.max(Math.ceil(to / 3600) * 3600 - start, 3600), step: 60, ariaLabel: t('Time of day'), oninput: () => setTruckTime(start + +range.value) }); truck.start = start;
  const day = days.length > 1 ? el('select', { ariaLabel: t('Day'), onchange: () => { truck.one = -1; truck.day = +day.value; setTruckTime(rushOf(truck.day)); drawPanel(); } }, ...days.map(d => el('option', { value: d }, dayText(d)))) : el('span', {}, dayText(truck.day)); if (days.length > 1) day.value = truck.day;
  return [...head, about, truck.one >= 0 ? truckCard(truck.one) : null, el('div', { className: 'bar time' }, day, range, el('output', { id: 'truckClock' })), file ? el('p', { className: 'note' }, t`At ${clockText(file)} the trucks stand where the file puts them. Later times are worked out from there.`) : null, el('div', { id: 'truckNow' }), ...plansTable(), hoursDrawing(), ...movesList(), ...stopsList(), ...groups,
    el('h3', {}, t('Trucks')), el('div', { className: 'bar' }, truckSearch(), phasePick()), el('div', { id: 'trucks' }),
    ...pacesTable()].filter(Boolean);
}
// The day run in each way, from the fastest pace to the slowest. A row shows its run in 3D.
function plansTable() {
  const names = Object.keys(PLANS).filter(k => tallyOf(k, 1)), has = k => yard.flow.runs.some(r => r.plan === k), cell = (k, f) => between([0, 1, 2].map(p => f(tallyOf(k, p))));
  const clock = k => { const [a, b] = [0, 1, 2].map(p => tallyOf(k, p).last).sort((a, b) => a - b).filter((_, i) => i !== 1), say = s => clockText(s) + (s >= (truck.day + 1) * DAY ? ` (+${Math.floor(s / DAY) - truck.day})` : ''); return say(a) === say(b) ? say(a) : `${say(a)} – ${say(b)}`; };
  const name = k => k === 'file' && names.includes('booked') ? t('As the file has it') : planName(k);
  const rows = names.map(k => el('tr', { className: k === truck.plan ? 'on' : '' }, el('td', {}, has(k) ? el('button', { ariaPressed: k === truck.plan, onclick: () => pickRun(k, truck.pace) }, name(k)) : name(k)), el('td', {}, cell(k, x => x.most)), el('td', {}, cell(k, x => x.wait)), el('td', {}, clock(k))));
  return [el('h3', {}, t('The same day, run in different ways')), el('div', { className: 'plans' }, table(['', 'Longest line', 'Average wait, min', 'Last truck out'], rows)),
    has('file') ? el('div', { className: 'bar' }, el('span', {}, t('Work in 3D')), ...PACES.map((p, k) => el('button', { ariaPressed: k === truck.pace, onclick: () => pickRun(truck.plan, k) }, t(p)))) : null,
    el('p', { className: 'note' }, t`From a fast day to a slow one. Without appointments, all trucks come between ${yard.flow.set.rush_from}:00 and ${yard.flow.set.rush_to}:00.` + (has('file') ? ' ' + t('Pick a row to see it in 3D at its longest line.') : ''))];
}
// Trucks booked in full hours, each with the nearest hour that has room.
function movesList() {
  const list = yard.flow.moves.filter(m => dayOf(yard.visits[m.visit]) === truck.day); if (!list.length) return [];
  const row = m => { const v = yard.visits[m.visit]; return el('button', { className: 'row visit', onclick: () => openTruck(m.visit) }, el('b', {}, `${clockText(v.due)} → ${clockText(m.to)}`), el('span', {}, visitName(v))); };
  return [el('details', {}, el('summary', {}, t(list.length === 1 ? '{} truck to move to a free hour' : '{} trucks to move to a free hour', num(list.length))), el('p', { className: 'note' }, t('Change the hour in the workbook and open it again.')), ...list.map(row))];
}
function stopsList() {
  const list = yard.flow.incidents.filter(x => x.from < (truck.day + 1) * DAY && x.to > truck.day * DAY); if (!list.length) return [];
  return [el('h3', {}, t('Incidents')), ...list.map(x => el('button', { className: 'row', onclick: () => setTruckTime(x.from) }, el('b', {}, t`${clockText(x.from)} to ${clockText(x.to)}`), ' ', t(STOPPED[x.what]), x.note ? el('small', {}, ' · ' + x.note) : ''))];
}
// How long each step is taken to last, and where that comes from.
function pacesTable() {
  const S = yard.flow.set, min = s => num(s / 60, s % 60 ? 1 : 0), from = n => n ? t`${num(n)} times in the file` : t('Estimate');
  const rows = [['Taxation', S.desk, S.seen[0]], ['Entrance', S.gate, S.seen[1]], ['At the ZI', S.zone, S.seen[2]], ['Exit', S.exit, 0], ['To settle a held truck', S.fix, 0]].map(([name, x, n]) => el('tr', {}, el('td', {}, t(name), el('small', {}, from(n))), ...x.map(s => el('td', {}, min(s)))));
  const hours = S.opens === 0 && S.closes === 24 ? t('Open day and night.') : t`Taxation is open from ${S.opens}:00 to ${S.closes}:00.`;
  return [el('h3', {}, t('Minutes for each truck')), el('div', { className: 'plans' }, table(['', ...PACES], rows)),
    el('p', { className: 'note' }, t`Taxation desks: ${S.desks}. Entrance lanes: ${S.gates}. Trucks at a time in each ZI: ${S.bays}. ${hours} Urgent trucks go first. A truck more than ${S.slack} min early or late, or without an appointment, goes after those on time. A held truck keeps its place on the road, and the desk takes the next one. Trucks are placed by calculation, not tracked. All of this can be changed in the Réglages sheet of the workbook.`)];
}
function truckSearch() { const q = el('input', { type: 'search', value: truck.q, placeholder: t('Plate or container'), ariaLabel: t('Plate or container'), autocomplete: 'off', spellcheck: false, oninput: () => { truck.q = q.value; truck.most = 60; drawTruckList(); } }); return q; }
function phasePick() { const e = el('select', { id: 'phase', ariaLabel: t('Status'), onchange: () => { truck.phase = e.value; truck.most = 60; drawTruckList(); } }, el('option', { value: '' }, t('All statuses')), ...Object.entries(PHASES).map(([k, [name]]) => el('option', { value: k }, t(name)))); e.value = truck.phase; return e; }
// Trucks on the road or in the terminal first, then those to come, then the rest.
const turnOf = v => { const p = phase(v); return p === 'booked' ? 1 : p === 'out' ? 2 : ['off', 'absent', 'none'].includes(p) ? 3 : 0; };
function truckList() {
  const q = plateNorm(truck.q), id = norm(truck.q), found = yard.visits.map((v, i) => i).filter(i => { const v = yard.visits[i]; return (!v.steps.length || dayOf(v) === truck.day) && (!q || plateNorm(v.plate).includes(q) || id && id === q && v.id.includes(id)) && (!truck.phase || phase(v) === truck.phase); }).sort((a, b) => turnOf(yard.visits[a]) - turnOf(yard.visits[b]) || (yard.visits[a].at < yard.visits[b].at ? -1 : yard.visits[a].at > yard.visits[b].at ? 1 : a - b));
  return [...found.slice(0, truck.most).map(truckRow), found.length ? '' : el('p', { className: 'note' }, t('None at that time.')), found.length > truck.most ? el('button', { onclick: () => { truck.most += 200; drawTruckList(); } }, t('Show more')) : ''];
}
// What follows the clock, without touching the clock's own slider.
function drawTruckList() {
  const list = $('trucks'); if (!list) return;
  list.replaceChildren(...truckList()); if (!$('truckNow')) return;
  $('truckClock').textContent = clockText(truck.now); $('truckTime').value = truck.now - truck.start; $('truckTime').setAttribute('aria-valuetext', clockText(truck.now));
  const all = yard.visits.filter(v => v.with < 0 && v.steps.length && dayOf(v) === truck.day), n = k => all.filter(v => phase(v) === k).length, line = ON_ROAD.reduce((a, k) => a + n(k), 0), PLACES = yard.flow.set.places, L = harbour.scene?.lanes, room = L ? L.line.length + L.tail.length : Infinity;
  const key = k => { const e = swatch(PHASES[k][1], lang === 'fr' ? `${t(PHASES[k][0])}\u00a0: ${num(n(k))}` : `${t(PHASES[k][0])}: ${num(n(k))}`); return e; };
  $('truckNow').replaceChildren(el('p', { className: line > PLACES ? 'note warn' : 'note' }, t(line === 1 ? '{} truck on the road, for {} places.' : '{} trucks on the road, for {} places.', num(line), num(PLACES)) + (line > room ? ' ' + t`${num(line - room)} are farther back than the 3D view draws.` : '') + (truck.plan === 'file' ? '' : ' ' + planName(truck.plan) + '.')), el('div', { className: 'keys' }, ...['booked', 'line', 'office', 'stuck', 'ready', 'gate', 'wait', 'park', 'exit', 'out'].filter(k => n(k)).map(key)));
  document.querySelectorAll('.hours [data-h]').forEach(g => g.classList.toggle('on', +g.dataset.h === Math.floor(truck.now / 3600)));
}
// Trucks booked in each hour of the day, against how many can pass.
function hoursDrawing() {
  const all = yard.flow.slots.filter(x => Math.floor(x.at / DAY) === truck.day), used = all.map((x, i) => x.booked ? i : -1).filter(i => i >= 0), list = all.slice(used[0], used.at(-1) + 1), n = list.length;
  const W = 360, H = 150, T = 18, B = 18, top = Math.max(1, ...list.map(x => Math.max(x.room * 1.15, x.booked))), bw = Math.min(34, W / n), x0 = (W - bw * n) / 2, y = v => T + (H - T - B) * (1 - v / top), s = svg('svg', { class: 'hours', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': t('Trucks booked per hour') });
  list.forEach(({ at, booked: c, room }, i) => {
    const over = c > room, x = x0 + i * bw + 1, text = t`${c} trucks from ${clockText(at)}, ${room} can pass`, go = () => { setTruckTime(at + 1800); }, g = svg('g', { class: 'cell', tabindex: 0, role: 'button', 'aria-label': text, 'data-h': at / 3600 });
    g.append(svg('rect', { x, y: T, width: bw - 2, height: H - T, fill: 'transparent' }), svg('path', { d: c ? `M${x} ${H - B}V${Math.min(y(c), H - B - 3) + 3}q0-3 3-3h${bw - 8}q3 0 3 3V${H - B}z` : '', fill: over ? 'var(--warn)' : '#338ced' }), svg('text', { x: x + bw / 2 - 1, y: y(c) - 4, class: over ? 'over' : '' }, c || ''), svg('text', { x: x + bw / 2 - 1, y: H - 5 }, bw < 18 && i % 2 ? '' : two(at / 3600 % 24)), svg('title', {}, text));
    g.addEventListener('click', go); g.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); s.append(g);
  });
  s.append(svg('path', { d: list.map((x, i) => `${i ? 'V' : `M${x0} `}${y(x.room)}H${x0 + (i + 1) * bw}`).join(''), stroke: 'var(--ink)', 'stroke-dasharray': '4 3', fill: 'none', 'pointer-events': 'none' }));
  return el('div', {}, el('h3', {}, t('Trucks booked per hour')), s, el('p', { className: 'note' }, t`The dashed line is how many can pass at a medium pace. ${t(PARTS[yard.flow.tight])[0].toUpperCase() + t(PARTS[yard.flow.tight]).slice(1)} is what limits it.`));
}

// ---- Container search and history ----
// `one` is the container on show, else the list matching `q`, `zone` and `status`.
const log = { q: '', one: '', zone: '', status: '', most: 100 };
function openLog(q, one = false) { Object.assign(log, { q, one: one ? q : '', zone: '', status: '', most: 100 }); drawLog(); if (!$('log').open) $('log').showModal(); if (!one) $('log').querySelector('input').focus(); }
const table = (heads, rows) => el('table', {}, el('thead', {}, el('tr', {}, ...heads.map(h => el('th', {}, t(h))))), el('tbody', {}, ...rows));
function drawLog() {
  const list = () => { log.one = ''; log.most = 100; drawLogBody(); }, choose = (label, options, key) => { const e = el('select', { ariaLabel: t(label), onchange: () => { log[key] = e.value; list(); } }, ...options.map(([v, name]) => el('option', { value: v }, name))); e.value = log[key]; return e; };
  const q = el('input', { type: 'search', value: log.q, placeholder: t('Container number or address'), ariaLabel: t('Container number or address'), autocomplete: 'off', spellcheck: false, oninput: () => { log.q = q.value; list(); }, onkeydown: e => { if (e.key !== 'Enter') return; const f = matches(); if (f.length === 1) { log.one = f[0].id; drawLogBody(); } } });
  $('log').replaceChildren(el('div', { className: 'top' }, el('h2', {}, t('Find a container')), q, choose('Zone', [['', t('All zones')], ...(harbour.scene?.yard ?? []).map((z, i) => [String(i), z.code])], 'zone'), choose('Status', [['', t('All statuses')], ...Object.entries(STATUS).map(([k, v]) => [k, t(v[0])])], 'status'), el('button', { onclick: () => $('log').close() }, t('Close'))), el('div', { className: 'body' }));
  drawLogBody();
}
// Containers in the yard, and those only the history knows.
function matches() {
  const q = norm(log.q), here = new Set(yard.containers.map(c => c.id)), gone = new Map(); for (const o of yard.operations) if (!here.has(o.id) && (!gone.has(o.id) || o.at >= gone.get(o.id).at)) gone.set(o.id, o);
  const plain = q.replace(/^([A-F])([0O][0-9O]{2})([A-C])([0-9O]{0,2})$/, m => m[0] + m.slice(1).replaceAll('O', '0'));
  return [...yard.containers, ...[...gone.values()].map(o => ({ id: o.id, full: o.full, line: o.line, agent: o.agent, status: o.status, address: '', since: '', zone: -1, gone: true }))].filter(c => (!q || c.id.includes(q) || c.address.startsWith(plain)) && (!log.zone || String(c.zone) === log.zone) && (!log.status || c.status === log.status));
}
function drawLogBody() {
  const body = $('log').querySelector('.body'), rowOf = (cells, pick) => { const r = el('tr', pick ? { tabIndex: 0, onclick: pick, onkeydown: e => { if (e.key === 'Enter') pick(); } } : {}, ...cells.map(c => el('td', {}, c ?? ''))); return r; };
  body.scrollTop = body.scrollLeft = 0;
  if (!log.one) {
    const found = matches();
    return body.replaceChildren(el('p', { className: 'note' }, t(found.length === 1 ? '{} container' : '{} containers', num(found.length))), found.length ? table(['Container number', 'Address', 'Load', 'Type', 'Carrier', 'Direction', 'In yard since', 'Status'],
      found.slice(0, log.most).map(c => rowOf([c.id, c.gone ? t('Not in the yard') : c.address, fullText(c.full), c.iso ?? '', c.line, c.sense ? t(c.sense) : '', dateText(c.since), badge(c.status)], () => { log.one = c.id; drawLogBody(); }))) : '',
      found.length > log.most ? el('p', {}, el('button', { onclick: () => { const at = body.scrollTop; log.most += 200; drawLogBody(); body.scrollTop = at; } }, t('Show more'))) : '');
  }
  const id = log.one, i = yard.containers.findIndex(c => c.id === id), c = yard.containers[i], past = yard.operations.filter(o => o.id === id).reverse().sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
  const see = i >= 0 && c.zone >= 0 ? el('button', { className: 'main', onclick: () => { $('log').close(); goTo(i); } }, t('See in the yard')) : null;
  body.replaceChildren(el('div', { className: 'bar' }, el('h2', {}, id + ' ', badge(c?.status ?? past[0]?.status) ?? ''), el('button', { onclick: () => { log.one = ''; drawLogBody(); } }, t('Back to the list')), see ?? ''),
    c ? boxFacts(c) : el('p', { className: 'note' }, t('This container is not in the yard: only its history is in the file.')), el('h3', {}, t('Container history')),
    past.length ? table(['Operation', 'Load', 'Carrier', 'Agent', 'Order', 'Reference', 'By', 'Date and time', 'Terminal', 'Status'], past.map(o => rowOf([t(o.kind), fullText(o.full), o.line, o.agent, t(o.order), o.reference, t(o.via), dateText(o.at), o.terminal, badge(o.status)]))) : el('p', { className: 'note' }, t('The file has no history for this container.')));
}

function flyTo(list) {
  if (!list.length) return;
  follow = null; ride = true;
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
const typeText = u => u.kind === 'bulk' ? t('Break-bulk') : [u.iso, t`${u.feet} ft`, !u.iso && u.h > 2.8 && t('high cube'), !u.iso && u.kind !== 'dry' && t(KIND[u.kind]).toLowerCase()].filter(Boolean).join(', ');
function drawUnit() {
  const box = $('unit'), u = doc.units[selected]; box.hidden = !u; if (!u) return;
  const cell = [u.bay, u.row, u.tier].map((v, i) => String(v).padStart(i ? 2 : 3, '0')).join(' ');
  const rows = [['Cell', cell], ['Type', typeText(u)], ['From', u.pol], ['To', u.pod], ['Weight', u.kg ? tonnes(u.kg) + (u.vgm ? ' VGM' : '') : t('Not given')], ['Carrier', u.carrier], ['Load', !u.known ? '' : t(u.full ? 'Full' : 'Empty')], ['Onward', u.dest !== u.pod ? u.dest : '']];
  if (doc.work?.marks[selected]) rows.push(['Order', t(ORDERS[doc.work.marks[selected]][0])]);
  if (u.live) rows.push(['Set at', u.temp != null ? num(u.temp, 1) + ' °C' : say(u.range) || t('Not given')]);
  if (u.attached.length) rows.push(['With', u.attached.join(', ')]);
  if (u.dg.length) rows.push(['IMDG', u.dg.map(d => `${d.class} UN${d.un}`).join(', ')]);
  const o = u.oog, over = [['height', o.height], ['left', o.left], ['right', o.right], ['fore', o.fore], ['aft', o.aft]].filter(x => x[1] > 0);
  if (over.length) rows.push(['Over', over.map(x => t(x[0] + ' {} cm', num(x[1]))).join(', ')]);
  box.replaceChildren(el('h2', {}, u.known ? u.id || t('Number not given') : t`On board before ${doc.port}`, el('button', { onclick: () => select(-1) }, t('Close'))), el('dl', {}, ...rows.filter(r => r[1]).flatMap(r => [el('dt', {}, t(r[0])), el('dd', {}, r[1])])),
    ...doc.findings.filter(f => f.units.includes(selected)).slice(0, 5).map(f => el('p', { className: f.level }, `${t(LEVEL[f.level])}${lang === 'fr' ? '\u00a0' : ''}: ${t(CHECKS[f.code] || f.code)}`)));
}

// ---- Panels ----
function drawPanel() {
  for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === tab);
  $('panel').replaceChildren(...{ checks: checksPanel, bay: bayPanel, weights: weightsPanel, changes: changesPanel, port: portPanel, trucks: trucksPanel, quay: quayPanel, ships: shipsPanel }[tab]()); if (tab === 'trucks') drawTruckList();
}
const openGroups = new Set();
function checksPanel() {
  const n = l => doc.findings.filter(f => f.level === l).length, groups = byCode(doc.findings);
  const head = el('div', { className: 'bar' }, el('h2', {}, doc.findings.length ? [['error', 'error'], ['warn', 'warning'], ['info', 'note']].map(([l, word]) => t(`{} ${word}${n(l) === 1 ? '' : 's'}`, n(l))).join(', ') : t('No findings')), el('button', { onclick: saveChecks, disabled: !doc.findings.length }, t('Save CSV')));
  const about = el('p', { className: 'note' }, t(doc.report ? 'Checked against the slots drawn in the report, which gives no plugs or stack weights.' : doc.ship_plan ? 'Checked against the ship plan.' : 'Import a ship plan to also check slots, reefer plugs and stack weights.') + ' ' + t('These are screening checks and do not replace the loading computer or the DG manifest.'));
  return [head, about, ...findingGroups(groups, CHECKS, f => f.units[0] === selected && f.units.every(i => i === selected || marked.has(i)), f => { hidden.clear(); drawLegend(); isolate = false; flyTo(f.units); select(f.units[0], f.units); })];
}
const byCode = list => list.reduce((m, f) => m.set(f.code, [...(m.get(f.code) || []), f]), new Map());
const findingGroups = (groups, names, isOn, pick) => [...groups].map(([code, list]) => {
  const d = el('details', { open: openGroups.has(code), ontoggle: () => d.open ? openGroups.add(code) : openGroups.delete(code) }, el('summary', {}, el('b', {}, t(names[code] || code)), el('span', { className: 'tag ' + list[0].level }, `${t(LEVEL[list[0].level])} ${list.length}`)),
    ...list.slice(0, 200).map(f => el('button', { className: 'row' + (isOn(f) ? ' on' : ''), disabled: !f.units.length, onclick: () => pick(f) }, say(f.text))));
  if (list.length > 200) d.append(el('p', { className: 'note' }, t(names === CHECKS ? 'The first 200 of {} are listed. Save the CSV for all.' : 'The first 200 of {} are listed.', num(list.length))));
  return d;
});
function saveChecks() {
  const rows = [['level', 'check', 'finding', 'containers', 'cells'].map(h => t(h)), ...doc.findings.map(f => [lang === 'fr' ? t(LEVEL[f.level]).toLowerCase() : f.level, f.code, say(f.text), f.units.map(i => doc.units[i].id).filter(Boolean).join(' '), f.units.map(i => { const u = doc.units[i]; return String(u.bay).padStart(3, '0') + String(u.row).padStart(2, '0') + String(u.tier).padStart(2, '0'); }).join(' ')])];
  saveCsv(rows, `${t('checks')}-${doc.voyage || 'plan'}`);
}
function saveCsv(rows, name) {
  // A leading =, +, - or @ would run as a formula in a spreadsheet, and a French one splits columns at semicolons.
  const q = s => `"${String(s).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const a = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(lang === 'fr' ? ';' : ',')).join('\r\n')], { type: 'text/csv' })), download: `${name}.csv`.replace(/[^\w.-]/g, '_') });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function bayPanel() {
  const bays = doc.layout.bays, starts = bays.map((_, i) => i).filter(i => i === 0 || !bays[i - 1].joined);
  if (bay < 0) bay = starts[Math.floor(starts.length / 2)];
  const at = Math.max(0, starts.indexOf(bay)), go = d => { bay = starts[at + d]; if (isolate) flyBay(); drawPanel(); refresh(); };
  const pair = bayPair(), names = pair.map(b => String(b.bay).padStart(2, '0'));
  const title = pair.length > 1 ? t`Bay ${names[0]} (${String(pair[0].bay + 1).padStart(2, '0')}) ${names[1]}` : t`Bay ${names[0]}`;
  const flyBay = () => { follow = null; ride = true; const p = bayPair(); Object.assign(cam, { yaw: 2.6, pitch: .25, dist: 88, x: (p[0].x + p.at(-1).x) / 2, y: 20, z: 0 }); };
  const iso = el('button', { onclick: () => { isolate = !isolate; isolate ? flyBay() : look('iso'); drawPanel(); refresh(); } }, t('Isolate')); iso.setAttribute('aria-pressed', isolate);
  return [el('div', { className: 'bar' }, el('h2', {}, title), el('button', { ariaLabel: t('Bay ahead'), disabled: at === 0, onclick: () => go(-1) }, t('Fore')), el('button', { ariaLabel: t('Bay behind'), disabled: at === starts.length - 1, onclick: () => go(1) }, t('Aft')), iso), ...pair.map(b => bayDrawing(b.bay)), el('p', { className: 'note' }, t('Seen from astern, port side on the left. Numbers are tonnes. A cross marks a 40 ft unit.'))];
}
function bayDrawing(b) {
  const cells = new Map(), key = (r, t) => r * 100 + t;
  const E = doc.layout.empty; for (let i = 0; i < E.length; i += 7) if (E[i] === b) cells.set(key(E[i + 1], E[i + 2]), { r: E[i + 1], t: E[i + 2], z: E[i + 5], plug: E[i + 6] });
  for (const u of doc.units) if (unitBays(u).includes(b)) cells.set(key(u.row, u.tier), { r: u.row, t: u.tier, z: u.z, u: aboard(u) ? u : null });
  const all = [...cells.values()], box = el('div', {}, el('h3', {}, t`Bay ${String(b).padStart(2, '0')}`)); if (!all.length) { box.append(el('p', { className: 'note' }, t('Empty'))); return box; }
  const wide = doc.layout.across.includes(b) ? 2.4 : 1, maxZ = Math.max(...all.map(c => Math.abs(c.z)), 7.5) + 1.25 * wide, W = 360, k = (W - 34) / (2 * maxZ), cw = 2.5 * k * wide, ch = Math.min(cw / wide * .92, 21), x = z => 26 + (z + maxZ) * k - cw / 2;
  const deck = [...new Set(all.filter(c => c.t >= 70).map(c => c.t))], hold = [...new Set(all.filter(c => c.t < 70).map(c => c.t))], dLo = Math.min(...deck, 82), dHi = deck.length ? Math.max(...deck) : 80, hHi = hold.length ? Math.max(...hold) : 0;
  const deckRows = deck.length ? (dHi - dLo) / 2 + 1 : 0, y = t => 14 + (t >= 70 ? (dHi - t) / 2 * ch : deckRows * ch + 22 + (hHi - t) / 2 * ch), H = 14 + deckRows * ch + 22 + Math.ceil(hHi / 2) * ch + 14;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t`Cross-section of bay ${b}` });
  for (const lvl of [true, false]) { const rows = new Map(all.filter(c => (c.t >= 70) === lvl).map(c => [c.r, c.z])); for (const [r, z] of rows) s.append(svg('text', { x: x(z) + cw / 2, y: lvl ? 10 : H - 3 }, String(r).padStart(2, '0'))); }
  for (const t of [...deck, ...hold]) s.append(svg('text', { x: 11, y: y(t) + ch / 2 + 4 }, String(t).padStart(2, '0')));
  s.append(svg('rect', { x: 26, y: 14 + deckRows * ch + 9, width: W - 34, height: 3, fill: 'var(--cover)' }));
  for (const c of all) {
    const u = c.u, q = { x: x(c.z) + 1, y: y(c.t) + 1, width: cw - 2, height: ch - 2, rx: 1.5 };
    if (!u) { s.append(svg('rect', { ...q, fill: 'none', stroke: c.plug ? 'var(--plug)' : 'var(--cell)' })); continue; }
    const off = hidden.has(u.key), g = svg('g', { class: 'cell', tabindex: 0, role: 'button', 'aria-label': tipText(u) });
    g.append(svg('rect', { ...q, fill: off ? 'var(--off)' : u.hex, ...(u.i === selected || marked.has(u.i) ? { stroke: light ? '#12191b' : '#ffd84a', 'stroke-width': 2.5 } : {}) }));
    if (u.feet >= 40) g.append(svg('path', { d: `M${q.x} ${q.y}l${q.width} ${q.height}m0 ${-q.height}l${-q.width} ${q.height}`, stroke: '#0c1011', 'stroke-opacity': .22, fill: 'none' }));
    if (cw > 17) g.append(svg('text', { x: q.x + q.width / 2, y: q.y + q.height / 2 + 4, style: `fill:${lum(u.hex) > .24 && !off ? '#0b0f10' : off ? 'var(--soft)' : '#fff'};font-size:${Math.min(11, cw * .5)}px` }, u.kg ? Math.round(u.kg / 1000) : ''));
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
  const max = Math.max(...[...at.values()].map(l => l.deck + l.hold), 1), key = (c, name) => { const i = el('i', { className: 'sw' }); i.style.background = c; return el('span', {}, i, t(name)); };
  const side = port === star ? t('Cargo is level') : t(`Cargo is {} heavier to ${star > port ? 'starboard' : 'port'}`, tonnes(Math.abs(star - port)));
  return [el('h2', {}, us.some(u => u.kg) ? side : t('No weights known')), el('p', { className: 'note' }, [t`Port ${tonnes(port)}, starboard ${tonnes(star)}.`, t(`Moment about the centre line {} tm to ${moment >= 0 ? 'starboard' : 'port'}.`, num(Math.abs(moment))), t('Cargo only: no ballast, fuel or lightship.'), us.some(u => !u.known) && t`The ${num(us.filter(u => !u.known).length)} units on board before ${doc.port} have no weight in the report and are left out.`].filter(Boolean).join(' ')),
    el('h3', {}, t('Tonnes by bay, bow first')), el('div', { className: 'keys' }, key(SERIES[0], 'On deck'), key(SERIES[1], 'In the hold')),
    ...[...at].map(([b, l]) => { const mk = (v, c) => { const i = el('i'); i.style.cssText = `width:${v / max * 100}%;background:${c}`; return v ? i : null; }; return el('div', { className: 'load', title: t`Bay ${b}: deck ${tonnes(l.deck)}, hold ${tonnes(l.hold)}` }, el('span', {}, String(b).padStart(2, '0')), el('div', {}, mk(l.deck, SERIES[0]), mk(l.hold, SERIES[1])), el('span', {}, num((l.deck + l.hold) / 1000))); })];
}
function changesPanel() {
  if (doc.work) return ordersPanel();
  if (!diff) return [el('h2', {}, t('Compare with an earlier plan')), el('p', { className: 'note' }, t('Choose the plan from the previous port to see what was loaded, discharged and shifted. Containers are matched by number.')), el('button', { className: 'main', onclick: () => ask('compare') }, t('Choose the earlier plan')),
    el('h3', {}, t('Stowage instructions (MOVINS)')), el('p', { className: 'note' }, t('Open a MOVINS to see what to discharge, shift, restow and load, and the ship before and after the work. It belongs to the open plan.')), el('div', { className: 'bar' }, el('button', { className: 'main', onclick: () => ask('orders') }, t('Open MOVINS')), el('button', { onclick: sampleOrders }, t('Example')))];
  const byId = new Map(doc.units.map(u => [u.id, u.i])), item = (id, text) => el('button', { className: 'row' + (byId.get(id) === selected ? ' on' : ''), disabled: !byId.has(id), onclick: () => { flyTo([byId.get(id)]); select(byId.get(id), [byId.get(id)]); } }, text);
  const group = (name, list) => el('details', { open: list.length > 0 && list.length < 30 }, el('summary', {}, el('b', {}, name), el('span', { className: 'tag' }, num(list.length))), ...list.slice(0, 300), list.length > 300 ? el('p', { className: 'note' }, t('The first 300 are listed.')) : null);
  const save = () => { const m = core.movins(prior, edi); if (!m.ok) return banner([() => say(m.error)], true); download(m.text, `movins-${doc.voyage || 'plan'}.edi`); banner(m.skipped ? [() => t`${num(m.skipped)} without a number are left out.`] : []); };
  return [el('h2', {}, t`${num(diff.loaded.length)} loaded, ${num(diff.discharged.length)} discharged, ${num(diff.shifted.length)} shifted`), el('p', { className: 'note' }, t`${num(diff.stayed)} containers kept their cell.` + (diff.unnumbered ? ' ' + t`${num(diff.unnumbered)} without a number are left out.` : '')),
    el('div', { className: 'bar' }, el('button', { onclick: save }, t('Save as MOVINS'))), el('p', { className: 'note' }, t('The MOVINS holds the orders that turn the earlier plan into this one.')),
    group(t('Shifted'), diff.shifted.map(m => item(m.id, `${m.id}  ${t`${m.from} to ${m.to}`}`))), group(t('Loaded'), diff.loaded.map(i => item(i, i))), group(t('Discharged'), diff.discharged.map(i => item(i, i)))];
}

function download(text, name) { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name.replace(/[^\w.-]/g, '_') }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
// Shows the ship before the orders of its MOVINS or `after` them.
function showWork(after) { const d = openPlan(edi, ship, order, job, after); if (!d.ok) return banner([() => say(d.error)], true); calm(); done = after; stop = 0; show(d); }
function ordersPanel() {
  const w = doc.work, count = (...k) => w.tasks.filter(o => k.includes(o.does)).length, here = new Map(yard.containers.map(c => [c.id, c])), loads = w.tasks.filter(o => o.does === 'LOA' && o.id), there = loads.filter(o => here.has(o.id));
  const side = (after, name) => { const b = el('button', { onclick: () => showWork(after) }, t(name)); b.setAttribute('aria-pressed', done === after); return b; };
  const go = i => { flyTo([i]); select(i, [i]); };
  const row = o => {
    // Cargo to come off is only there before the work, and cargo to load only after it.
    const other = o.unit < 0 && (o.does === 'DIS' || o.does === 'LOA' || o.does === 'SHI' || o.does === 'RES'), c = o.does === 'LOA' ? here.get(o.id) : null, to = o.does === 'COD' ? (o.was ? t`${o.was} to ${o.pod}` : o.pod) : o.to ? t`to ${o.to}` : ['DIS', 'VOI'].includes(o.does) ? '' : o.pod;
    return el('button', { className: 'row order' + (o.unit >= 0 && o.unit === selected ? ' on' : ''), disabled: o.unit < 0 && !other, onclick: () => { if (o.unit >= 0) return go(o.unit); showWork(o.does === 'LOA'); const x = doc.work.tasks.find(x => x.does === o.does && x.cell === o.cell && x.id === o.id); if (x?.unit >= 0) go(x.unit); } }, el('span', {}, o.cell), el('span', {}, o.id || (['EXC', 'BAL', 'VOI'].includes(o.does) ? '' : t('No number'))), el('span', {}, to), c ? el('small', {}, c.address ? t`Yard ${c.address}` : t('In the yard'), c.status ? ' · ' + t(STATUS[c.status][0]) : '') : null);
  };
  const waiting = there.filter(o => here.get(o.id).cleared === 'no').length;
  return [el('div', { className: 'bar' }, el('h2', {}, t`${num(count('DIS'))} to discharge, ${num(count('SHI', 'RES'))} to move, ${num(count('LOA'))} to load`), el('button', { onclick: () => { job = null; if ($('mode').value === 'change') $('mode').value = 'pod'; banner(); showWork(true); } }, t('Close'))),
    el('div', { className: 'set', role: 'group' }, side(false, 'Before the work'), side(true, 'After the work')), el('p', { className: 'note' }, t('The Checks tab judges the plan on show, orders included.')),
    there.length || loads.length && !yard.sample ? el('p', { className: 'note' }, [t`${num(there.length)} of the ${num(loads.length)} containers to load are in the yard.`, waiting && t`${num(waiting)} still wait for customs clearance.`, yard.sample && t('The yard is the made-up example.')].filter(Boolean).join(' ')) : null,
    ...Object.entries(ORDERS).map(([k, [name]]) => [k, name, w.tasks.filter(o => o.does === k)]).filter(g => g[2].length).map(([k, name, list]) => { const id = 'MOVINS_' + k, d = el('details', { open: openGroups.has(id), ontoggle: () => d.open ? openGroups.add(id) : openGroups.delete(id) }, el('summary', {}, el('b', {}, t(name)), el('span', { className: 'tag' }, num(list.length))), ...list.slice(0, 300).map(row), list.length > 300 ? el('p', { className: 'note' }, t('The first 300 are listed.')) : null); return d; })].filter(Boolean);
}

// ---- Quay: tally, stops of work, documents ----
const NONE = new Uint8Array(0);
const TALLY = {
  TALLY_EXTRA: 'Not in the plan', TALLY_STAYS: 'Stays on board in the plan', TALLY_SIDE: 'Wrong operation', TALLY_MISSING: 'Not tallied', TALLY_NUMBER: 'Number probably wrong', TALLY_TWICE: 'Tallied twice', TALLY_TYPE: 'Type differs', TALLY_CELL: 'Another cell', TALLY_DAMAGE: 'Damage and reserves',
  QUAY_MINUTES: 'Minutes not readable', QUAY_DATE: 'Date not readable', QUAY_NO_ID: 'No container number',
};
const CAUSES = { twist: 'Twistlock boxes', sailing: 'Unberthing', crane: 'Crane breakdown', gantry: 'Crane move', setup: 'Crane set-up', tractor: 'Tractors late', straddle: 'Straddle carrier late', hatch: 'Hatch covers', start: 'Shift started late', other: 'Other' };
const SIDES = { DIS: 'Discharge', LOA: 'Loading' };
// The stops of one ship, or of all.
const lost = { ship: '' };
// The open workbook against the ship on screen. The made-up one only goes with the made-up ships.
function quayNow() {
  if (!books.quay && !isSample) return null;
  const f = here(), was = f.quay; if (was && was.book === books.quay && was.edi === edi && was.job === job) return was.r;
  const r = core.quay(books.quay ?? NONE, edi, job ?? NONE); f.quay = { book: books.quay, edi, job, r }; return r;
}
function quayPanel() {
  const q = quayNow(), files = el('div', { className: 'bar' }, el('button', { className: 'main', onclick: () => ask('yard') }, t('Open Excel file')), el('button', { onclick: saveModel }, t('Excel model')), books.quay ? el('button', { onclick: () => { books.quay = null; quayFile = ''; lost.ship = ''; banner(); drawPanel(); } }, t('Close')) : null);
  const head = [files, el('p', { className: 'note' }, !q ? t('Fill in the Pointage and Arrêts sheets of the Excel model: the containers tallied at the quay, and the stops of work with the minutes they cost.') : q.sample ? t('Example, made up. Open an Excel file with your own tally and stops.') : t`${quayFile}: ${num(q.rows)} containers tallied and ${num(q.stops.length)} stops of work.`)];
  return [...head, ...(q ? [...tallyPart(q), ...stopsPart(q)] : []), ...papersPart()].filter(Boolean);
}
function tallyPart(q) {
  if (!q.rows) return unread(q);
  const all = q.discharge.rows + q.load.rows, title = el('h2', { className: 'part' }, t`Tally of ${doc.vessel || t('Unnamed vessel')}`);
  if (!all) return [title, el('p', { className: 'note' }, t`The tally has no container for this ship. It names ${q.ships.join(', ') || t('no ship')}.`), ...unread(q)];
  const at = new Map(doc.units.map(u => [norm(u.id), u.i])), find = g => g.id ? at.get(norm(g.id)) ?? -1 : -1;
  // Cargo to come off is only on show before the work, and cargo to load only after it.
  const points = q.gaps.map(g => ({ ...g, units: find(g) >= 0 ? [find(g)] : g.id && job ? [-1] : [] }));
  const go = g => { if (g.units[0] < 0) showWork(g.does === 'LOA'); const i = doc.units.findIndex(u => norm(u.id) === norm(g.id)); if (i >= 0) { flyTo([i]); select(i, [i]); } };
  const side = (c, name) => c.planned || c.rows ? el('div', { className: 'lost' }, el('span', {}, t(name)), el('div', {}, line(c.planned ? c.found / c.planned : 0)), el('span', {}, !c.known ? t`${num(c.rows)} tallied, not in this plan` : c.rows ? t`${num(c.found)} of ${num(c.planned)}` : t`Not begun, ${num(c.planned)} due`)) : null;
  title.className = ''; return [el('div', { className: 'bar part' }, title, el('button', { onclick: () => saveTally(q), disabled: !q.gaps.length }, t('Save CSV'))), side(q.discharge, 'Discharge'), side(q.load, 'Loading'),
    el('p', { className: 'note' }, [t(job ? 'Compared with the orders of the MOVINS.' : 'Compared with the BAPLIE. With a MOVINS open, its orders are used.'), q.unnumbered && t`${num(q.unnumbered)} containers of the plan have no number and cannot be compared.`].filter(Boolean).join(' ')),
    ...findingGroups(byCode(points), TALLY, g => selected >= 0 && g.units[0] === selected, go), points.length ? null : el('p', {}, t('The tally agrees with the plan.')), ...unread(q)];
}
const unread = q => q.findings.length ? [el('h3', {}, t('Rows not used')), ...findingGroups(byCode(q.findings), TALLY, () => false, () => {})] : [];
const line = part => { const i = el('i'); i.style.width = Math.min(100, part * 100) + '%'; return i; };
// The differential statement, one difference to a row.
function saveTally(q) {
  const rows = [['Mark', 'Number', 'Type', 'Full or empty', 'Operation', 'Short', 'Extra', 'Difference', 'Seal', 'Cell', 'Damage and reserves', 'Detail'].map(h => t(h)), ...q.gaps.map(g => { const id = g.written || g.id; return [id.slice(0, 4), id.slice(4), g.iso, g.full === 'V' ? t('Empty') : g.full ? t('Full') : '', t(SIDES[g.does]), g.code === 'TALLY_MISSING' ? 1 : '', g.code === 'TALLY_EXTRA' || g.code === 'TALLY_STAYS' ? 1 : '', t(TALLY[g.code]), g.seal, g.cell, g.damage, say(g.text)]; })];
  saveCsv(rows, `${t('tally')}-${doc.voyage || 'plan'}`);
}
function stopsPart(q) {
  if (!q.stops.length) return [];
  const ships = [...new Set(q.stops.map(s => s.ship).filter(Boolean))], list = q.stops.filter(s => !lost.ship || s.ship === lost.ship), total = list.reduce((a, s) => a + s.minutes, 0), long = m => m < 60 ? t`${m} min` : t`${Math.floor(m / 60)} h ${two(m % 60)}`;
  const pick = el('select', { ariaLabel: t('Ship'), onchange: () => { lost.ship = pick.value; drawPanel(); } }, el('option', { value: '' }, t('All ships')), ...ships.map(s => el('option', { value: s }, s))); pick.value = lost.ship;
  const group = (title, key, name, byName) => {
    const m = new Map(); for (const s of list) { const k = key(s), e = m.get(k) ?? [0, 0]; m.set(k, [e[0] + s.minutes, e[1] + 1]); } if (m.size < 2 && byName !== 0) return [];
    const rows = [...m].sort((a, b) => byName ? a[0] - b[0] : b[1][0] - a[1][0]), most = Math.max(...rows.map(r => r[1][0]));
    return [el('h3', {}, t(title)), ...rows.map(([k, [min, n]]) => el('div', { className: 'lost', title: t(n === 1 ? '{} stop' : '{} stops', num(n)) }, el('span', {}, name(k)), el('div', {}, line(min / most)), el('span', {}, `${long(min)} · ${num(min / total * 100)}${lang === 'fr' ? '\u00a0' : ''}%`)))];
  };
  const day = d => d ? new Date(d + 'T12:00').toLocaleDateString(lang) : t('No date');
  return [el('div', { className: 'bar part' }, el('h2', {}, t`${long(total)} lost in ${num(list.length)} stops`), ships.length > 1 ? pick : null), ...group('By cause', s => s.cause, k => t(CAUSES[k] ?? '') || k, 0), ...group('By shift', s => s.shift, k => k ? t`Shift ${k}` : t('Not given'), true), ...group('By ship', s => s.ship, k => k || t('Not given')), ...group('By operation', s => s.does, k => k ? t(SIDES[k]) : t('Not given')),
    el('details', { open: openGroups.has('STOPS'), ontoggle: e => e.target.open ? openGroups.add('STOPS') : openGroups.delete('STOPS') }, el('summary', {}, el('b', {}, t('Every stop')), el('span', { className: 'tag' }, num(list.length))), ...list.slice(0, 300).map(s => el('p', { className: 'stopped' }, el('b', {}, `${long(s.minutes)}, ${t(CAUSES[s.cause] ?? '') || s.cause}`), el('small', {}, [day(s.day), s.shift && t`Shift ${s.shift}`, s.ship, s.does && t(SIDES[s.does]), s.note].filter(Boolean).join(' · ')))), list.length > 300 ? el('p', { className: 'note' }, t('The first 300 are listed.')) : '')];
}
// What the port's operating regulation asks for, by article, and the hours before or after which moment.
const MOMENTS = { roads: 'Arrival in the roads', berth: 'Berthing', worked: 'End of discharge', sailed: 'Departure' };
const PAPERS = [
  ['Call announced on Portnet', 'Agent', 'roads', -72, 22], ['Dangerous goods declaration', 'Agent', 'roads', -48, 101], ['Ship’s waste notice', 'Agent', 'roads', -24, 176], ['Sequence of the containers to load', 'Agent', 'berth', -24, 76], ['List of containers to discharge and discharge plan', 'Agent', 'roads', -12, 76],
  ['List of containers to load and loading plan', 'Agent', 'berth', 2, 76], ['List of the containers discharged', 'Terminal', 'worked', 3, 77], ['Totals by type and port, to the port authority', 'Terminal', 'sailed', 24, 77],
];
function papersPart() {
  const times = here().times ??= {}, local = d => d.toLocaleString(lang, { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }), count = doc.units.filter(u => u.dg.length).length;
  const field = ([k, name]) => { const e = el('input', { type: 'datetime-local', value: times[k] ?? '', onchange: () => { times[k] = e.value; drawPanel(); } }); return el('label', {}, t(name), e); };
  const row = ([name, who, from, h, article]) => {
    const start = times[from] ? new Date(times[from]) : null, at = start && !isNaN(start) ? new Date(+start + h * 36e5) : null, rule = t({ roads: '{} h before arrival', berth: h < 0 ? '{} h before berthing' : '{} h after berthing', worked: '{} h after the end of discharge', sailed: '{} h after departure' }[from], Math.abs(h));
    return el('tr', {}, el('td', {}, t(name), el('small', {}, `${t(who)}, ${t`article ${article}`}` + (article === 101 && count ? `. ${t(count === 1 ? '{} dangerous unit on this plan' : '{} dangerous units on this plan', num(count))}` : ''))), el('td', {}, at ? el('b', { className: at < Date.now() ? 'past' : '' }, local(at)) : rule, at ? el('small', {}, at < Date.now() ? `${rule}, ${t('past')}` : rule) : null));
  };
  return [el('h2', { className: 'part' }, t('Ship’s documents')), el('p', { className: 'note' }, t('Latest times set by the operating regulation of the port of Agadir. Enter the times of the call to get the dates.')), el('div', { className: 'moments' }, ...Object.entries(MOMENTS).map(field)), el('div', { className: 'papers' }, table(['Document', 'At the latest'], PAPERS.map(row)))];
}
function portPanel() {
  if (harbour.on && park.zone >= 0) return zonePanel();
  const L = doc.layout, m = v => num(v, 1) + ' m';
  if (!harbour.on) return [el('h2', {}, t('Port of Agadir')), el('p', { className: 'note' }, t('Draw the commercial port around the ship and see which berths can take it.')), el('button', { className: 'main', onclick: () => showHarbour(true) }, t('Show the port'))];
  const at = sailing().berth >= 0 ? sailing().berth : Math.max(0, here().berth), fits = core.fit(L.loa, L.draft, harbour.tide), f = fits[at], why = sailing().why;
  const keel = el('p', { className: 'keel' });
  const under = v => { keel.textContent = v < 0 ? t`Aground by ${m(-v)} now` : t`${m(v)} under the keel now`; keel.className = 'keel ' + (v < 0 ? 'error' : v < L.draft * .1 ? 'warn' : 'good'); };
  under(f.under_keel);
  const out = el('output', {}, m(harbour.tide)), tide = el('input', { type: 'range', id: 'tide', min: .4, max: 3.95, step: .05, value: harbour.tide, oninput: () => { harbour.tide = +tide.value; out.textContent = m(harbour.tide); under(core.fit(L.loa, L.draft, harbour.tide)[at].under_keel); setHarbour(); }, onchange: () => { if (fleet.length === 1) { settle(); setHarbour(); } drawPanel(); } });
  const draught = el('input', { type: 'number', id: 'draught', min: 2, max: (L.depth - 1).toFixed(1), step: .1, value: L.draft.toFixed(1), onchange: () => { const v = +draught.value; if (v >= 2 && v <= L.depth - 1) { L.draft = here().draught = v; renderer.setHull(here().gpu, L); setHarbour(); if (fleet.length === 1) { settle(); setHarbour(); } } drawPanel(); } });
  const turn = el('button', { onclick: () => { here().turned = !here().turned; setHarbour(); if (fleet.length === 1) { settle(); setHarbour(); } look('iso'); drawPanel(); } }, t('Turn the ship'));
  const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
  return [el('div', { className: 'bar' }, el('h2', {}, say(f.name)), turn), el('p', { className: 'fit ' + f.level }, say(f.verdict)), why && why !== f.verdict ? el('p', { className: 'warn' }, say(why)) : null, keel,
    el('p', { className: 'note' }, t`${say(f.cargo)}. Quay ${num(f.length)} m, ${m(f.depth)} deep at chart datum. Ship ${m(L.loa)} long, ${m(L.beam)} wide.`),
    f.id === '17-18' ? el('p', { className: 'note' }, t('The grain silo here holds 40,000 t: ten round cells of 3,700 t and three of 1,000 t between them. Two unloaders of 600 t/h each feed it by conveyor. Its place on the quay and its height are estimates.')) : null,
    el('div', { className: 'set2' }, el('label', { htmlFor: 'tide' }, t('Tide')), tide, out, el('label', { htmlFor: 'draught' }, t('Draught')), draught, el('span', {}, 'm')),
    el('p', { className: 'note' }, t('A bayplan does not carry the draught. It starts as an estimate, so enter the real one.')),
    el('h3', {}, t('Berths')), ...fits.map((b, i) => el('button', { className: 'row berth' + (i === at ? ' on' : ''), onclick: () => berthAt(i) }, el('b', {}, say(b.name)), el('span', { className: b.level }, say(b.verdict)), el('small', {}, t`${num(b.length)} m long, ${m(b.depth)} deep`))),
    ...yardSection(),
    el('h3', {}, t('Ships that called in 2026')), el('table', {}, ...[['Ship', 'Calls', 'Length', 'Beam'], ...[...CALLED, [doc.vessel || t('This ship'), 'this ship', '', L.loa, L.beam]].sort((a, b) => b[3] - a[3])].map((r, i) => el('tr', { className: r[1] === 'this ship' ? 'own' : '' }, ...(i ? [el('td', {}, r[0], el('small', {}, t(r[1]))), el('td', {}, r[2]), el('td', {}, num(r[3]) + ' m'), el('td', {}, num(r[4]) + ' m')] : r.map(c => el('th', {}, t(c))))))),
    L.loa > 243.5 ? el('p', { className: 'note warn' }, t('Longer than the longest container ship found in the 2026 calls. Ask the harbour master.')) : null,
    el('p', { className: 'note' }, [t('Fit allows 10% of the draught under the keel. Spring tides run from 0.4 to 3.95 m, neaps from 1.45 to 2.94 m.'), fleet.length === 1 && t('The grey ships are MSC Olia, CMA CGM Dakhla, Pan Topaz and Rix Onyx to scale; where they lie is made up.'), t('Building heights, cranes and containers ashore are illustrative. Not for navigation. Outline ©'), ''].filter(x => x !== false).join(' '), link('https://www.openstreetmap.org/copyright', t('OpenStreetMap contributors')), ', ', link('https://openmaptiles.org/', 'OpenMapTiles'), ', ', link('https://openfreemap.org/', 'OpenFreeMap'), '. ' + t('Berths, tides and calls:') + ' ', link('https://www.anp.org.ma/fr/port/agadir/page/PortInfrastructure', 'ANP'), '.')].filter(Boolean);
}
function showHarbour(on) { if (!on && harbour.scene) leaveZone(); harbour.on = on; harbour.time = 0; if (on) tab = tab === 'ships' ? tab : 'port'; else if (cam.dist > 700 || !ride) look('iso'); setHarbour(); if (on) { settle(); setHarbour(); } drawPanel(); }

// ---- Ships ----
const DOES = ['Leaves', 'Arrives', 'Stays'];
let states = [];
function stateOf(i) {
  const s = harbour.plan.ships[i], at = harbour.time, does = fleet[i].does, b = s.berth >= 0 ? say(harbour.scene.labels[s.berth].name) : '';
  if (s.why) return [`${b ? t`Alongside, ${b}` : t('Waiting outside')}. ${say(s.why)}`, 'warn'];
  if (does === 2 || does === 0 && at < s.start || does === 1 && at >= s.end) return [t`Alongside, ${b}`, 'good'];
  if (does === 0) return at >= s.end ? [t('At sea'), ''] : [at < s.pass ? t`Leaving ${b}` : t('Sailing out'), 'info'];
  return at < s.start ? [t`Waiting outside for ${b}`, ''] : [at < s.pass ? t`Sailing in for ${b}` : t`Berthing, ${b}`, 'info'];
}
function shipStates() { if (tab === 'ships' && harbour.on) states.forEach((e, i) => { if (!fleet[i]) return; const [text, cls] = stateOf(i); if (e.textContent !== text) { e.textContent = text; e.className = cls; } }); }
function shipsPanel() {
  const add = el('button', { onclick: () => ask('add'), disabled: fleet.length >= MAX_SHIPS }, t('Add ships')), only = fleet.length === 1;
  const sample = only && isSample ? el('button', { onclick: addSamples }, t('Add two sample ships')) : null;
  const head = el('div', { className: 'bar' }, el('h2', {}, only ? t('1 ship') : t`${fleet.length} ships`), sample, add);
  if (!harbour.on) return [head, el('p', { className: 'note' }, t('Show the port to see ships sail in and out.')), el('button', { className: 'main', onclick: () => showHarbour(true) }, t('Show the port'))];
  states = fleet.map(() => el('span', {}));
  const pick = (label, options, value, set) => { const e = el('select', { ariaLabel: label, onchange: () => { set(+e.value); setHarbour(); if (fleet.length === 1) { settle(); setHarbour(); } drawPanel(); } }, ...options.map(([v, name]) => el('option', { value: v }, name))); e.value = value; return e; };
  const swap = (i, d) => { stash(); const me = here();[fleet[i], fleet[i + d]] = [fleet[i + d], fleet[i]]; active = fleet.indexOf(me); last = null; setHarbour(); drawPanel(); };
  const cards = fleet.map((f, i) => {
    const L = f.doc.layout, n = shipName(f);
    return el('li', { className: i === active ? 'on' : '' }, el('button', { className: 'row', onclick: () => goAboard(i) }, el('b', {}, n), el('small', {}, t`${num(L.loa)} × ${num(L.beam)} m, draught ${num(L.draft, 1)} m, ${num(f.doc.units.length)} units`)), states[i],
      el('div', { className: 'bar' }, pick(t`${n}: movement`, DOES.map((name, v) => [v, t(name)]), f.does, v => f.does = v), pick(t`${n}: berth`, [[-1, t('Any berth')], ...harbour.scene.labels.map((l, v) => [v, say(l.name)])], f.berth, v => f.berth = v),
        ...(only ? [] : [el('button', { ariaLabel: t`${n}: earlier`, title: t('Earlier'), disabled: !i, onclick: () => swap(i, -1) }, '▲'), el('button', { ariaLabel: t`${n}: later`, title: t('Later'), disabled: i === fleet.length - 1, onclick: () => swap(i, 1) }, '▼'), el('button', { ariaLabel: t`Remove ${n}`, title: t('Remove'), onclick: () => remove(i) }, '✕')])));
  });
  queueMicrotask(shipStates);
  return [head, el('ol', { className: 'ships' }, ...cards), el('p', { className: 'note' }, t('Ships go in this order. As the port rules require, one ship at a time uses the entrance, and one at a time berths or leaves. The next one in is already on its way outside. The tide stands still: set it in the Port tab. Lanes, speeds and waiting places are made up.'))];
}
// Puts another ship on screen. From far off, the view stays put.
function goAboard(i) {
  if (i !== active) { const was = harbour.on ? last : null; calm(); stash(); wake(i); last = null; if (was && !ride) moveCam(was, poseAt(harbour.plan.ships[i].keys, harbour.time)); board(); }
  if (ride) look('iso');
}
// Leaves the ship on screen with nothing picked out.
function calm() { selected = -1; marked.clear(); bay = -1; isolate = false; refresh(); }
function remove(i) {
  calm(); stash(); const me = here(), [gone] = fleet.splice(i, 1);
  wake(Math.max(0, fleet.indexOf(me))); last = null; renderer.dropShip(gone.gpu); harbour.time = 0; board(); if (fleet.length === 1) { settle(); setHarbour(); } look(harbour.on ? 'port' : 'iso');
}
const newShip = (e, s, sample, d) => ({ edi: e, ship: s, isSample: sample, doc: d, diff: null, prior: null, job: null, done: true, order: [], stop: 0, hidden: new Set(), status: [], gpu: renderer.addShip(), draught: 0, does: d.port === 'MAAGA' ? 0 : d.next_port === 'MAAGA' ? 1 : 2, berth: -1, turned: false });
// Opens plans beside the ones there, or in their place. `list` holds [file name, BAPLIE, ship plan, rotation, sample].
function openMany(list, add) {
  const good = [], bad = [];
  for (const [name, e, s, ports, sample] of list) { const d = core.open(e, s, ports); d.ok ? good.push(newShip(e, s, sample, d)) : bad.push(() => `${sample ? t(name) : name}: ${say(d.error)}`); }
  if (!good.length) return banner(bad, true);
  stash(); if (doc) calm(); if (harbour.scene) leaveZone();
  const old = add ? [] : fleet, twice = [], same = (a, b) => (a.doc.imo && a.doc.imo === b.doc.imo) || (a.doc.vessel && norm(a.doc.vessel) === norm(b.doc.vessel));
  if (!add) fleet = [];
  for (const f of good) {
    const at = fleet.findIndex(x => same(x, f));
    if (at >= 0) { old.push(fleet[at]); fleet[at] = f; twice.push(f); }
    else if (fleet.length < MAX_SHIPS) fleet.push(f);
    else { renderer.dropShip(f.gpu); bad.push(() => t`Only ${MAX_SHIPS} ships fit, so ${shipName(f)} was left out.`); }
  }
  for (const f of old) renderer.dropShip(f.gpu);
  // Out of `Any other port`, a ship among several is taken to be coming in.
  if (fleet.length > 1) for (const f of good) if (f.does === 2) f.does = 1;
  // Departures first, so their berths are free for the arrivals.
  if (!add) fleet.sort((a, b) => a.does - b.does);
  for (let i = 0; i < fleet.length; i++) if (good.includes(fleet[i])) { wake(i); ready(); setMode(); refresh(); stash(); }
  wake(0); last = null; tab = 'ships'; harbour.on = true; harbour.time = 0; play(false); board(); if (fleet.length === 1) { settle(); setHarbour(); } look('port');
  if (twice.length) bad.push(() => t`${twice.map(shipName).join(', ')} came twice, so the later plan is used.`);
  banner(bad);
}
function addSamples() { openMany([3, 4].map(i => ['Sample', core.sample(i), new Uint8Array(0), [], true]), true); }

// ---- Header and voyage ----
function drawHeader() {
  $('name').textContent = doc.vessel || t('Unnamed vessel');
  $('route').textContent = [isSample && t('Sample data'), doc.voyage && t`Voyage ${doc.voyage}`, doc.port && (doc.report ? t`Loading at ${doc.port}` : t`${doc.port} to ${doc.next_port || '?'}`), (doc.report ? '' : 'BAPLIE ') + say(doc.version), doc.ship_plan ? doc.ship_plan === 'Ship plan' ? t(doc.ship_plan) : t`Ship plan: ${doc.ship_plan}` : t(doc.report ? 'Slots from the report' : 'Ship shape estimated from the cargo')].filter(Boolean).join(' · ');
}
function drawFigures() {
  const us = doc.units.filter(aboard), teu = us.reduce((s, u) => s + u.teu, 0);
  const f = [[num(us.length), t('units')], [num(teu), doc.layout.slot_count ? t`TEU of ${num(doc.layout.slot_count)}` : t('TEU')], [num(us.reduce((s, u) => s + u.kg, 0) / 1000), t(us.some(u => !u.known) ? 'tonnes known' : 'tonnes')], [num(us.filter(u => u.live).length), t('live reefers')], [num(us.filter(u => u.dg.length).length), t('dangerous')]];
  $('figures').replaceChildren(...f.map(([b, s]) => el('div', {}, el('b', {}, b), el('span', {}, s))));
}
function drawVoyage() {
  drawFigures();
  const mk = (i, name, sub) => { const b = el('button', { className: 'stop', onclick: () => { stop = i; marked.clear(); if (selected >= 0 && !aboard(doc.units[selected])) { selected = -1; drawUnit(); } drawVoyage(); drawPanel(); refresh(); } }, el('b', {}, name), el('small', {}, sub)); b.setAttribute('aria-pressed', stop === i); return b; };
  const swap = (i, d) => el('button', { title: t(d < 0 ? 'Call earlier' : 'Call later'), ariaLabel: t(`{}: call ${d < 0 ? 'earlier' : 'later'}`, order[i]), disabled: i + d < 0 || i + d >= order.length, onclick: () => { [order[i], order[i + d]] = [order[i + d], order[i]]; stop = 0; reload(); } }, d < 0 ? '◀' : '▶');
  $('voyage').replaceChildren(el('li', {}, mk(0, doc.port || t('Departure'), t('As planned'))), ...doc.ports.map((p, i) => el('li', {}, mk(i + 1, t`After ${p.code}`, t`${num(p.units)} off`), el('div', { className: 'shift' }, swap(i, -1), swap(i, 1)))));
}

// ---- Loading ----
// `notes` are functions giving the text, so what is on show follows the language.
let onShow = [];
function banner(notes = [], bad) { const b = $('banner'); onShow = notes; b.hidden = !notes.length; b.textContent = notes.map(f => f()).join(' '); b.className = bad ? 'bad' : ''; }
// Works out what the ship on screen needs from its plan.
function ready() {
  const d = doc, own = here().draught; order = d.ports.map(p => p.code); status = [];
  if (own && own <= d.layout.depth - 1) d.layout.draft = own;
  const w = { info: 1, warn: 2, error: 3 }; for (const f of d.findings) for (const i of f.units) if (!status[i] || w[f.level] > w[status[i]]) status[i] = f.level;
  renderer.setHull(here().gpu, d.layout);
}
function show(d) { doc = d; ready(); board(); }
// Draws everything there is about the ship on screen.
function board() {
  const d = doc;
  $('ids').replaceChildren(...[...d.units, ...yard.containers].filter(u => u.id).slice(0, 5000).map(u => el('option', { value: u.id })));
  if (selected >= d.units.length) selected = -1;
  $('slots').disabled = !d.layout.empty.length;
  stash(); setHarbour(); setMode(); drawHeader(); drawUnit(); drawPanel(); drawVoyage(); refresh();
}
const openPlan = (e, s, ports, m, after) => m ? core.orders(e, s, ports, m, after) : core.open(e, s, ports);
const reload = () => show(openPlan(edi, ship, order, job, done));
// `next` replaces the plan, the ship or both. Nothing changes on screen unless it opens.
function load(next, ports = next.edi ? [] : order) {
  const e = next.edi ?? edi, s = next.ship ?? ship, d = openPlan(e, s, ports, next.edi ? null : job, done);
  if (!d.ok) return banner([() => say(d.error)], true);
  if (d.ship_error && next.ship) return banner([() => say(d.ship_error)], true);
  if (harbour.scene) leaveZone();
  if (next.edi) { const f = newShip(e, s, isSample, d); for (const x of fleet) renderer.dropShip(x.gpu); fleet = [f]; active = 0; renderer.ship = f.gpu; harbour.on = [d.port, d.next_port].includes('MAAGA'); harbour.time = 0; last = null; play(false); }
  if (next.edi) job = null; edi = e; ship = s; diff = null; tab = 'checks'; selected = -1; marked.clear(); stop = 0; bay = -1; isolate = false; hidden.clear();
  if ($('mode').value === 'change') $('mode').value = 'pod';
  const other = d.ship_plan && d.vessel && !isSample && norm(d.ship_plan) !== norm(d.vessel);
  banner(other ? [() => t`The ship plan is for ${d.ship_plan}, the bayplan for ${d.vessel}. Check that they are the same ship.`] : d.findings.some(f => f.code === 'TRUNCATED') ? [() => t('This file ends early, so units may be missing.')] : []);
  show(d); if (harbour.on && fleet.length === 1) { settle(); setHarbour(); } look('iso');
}
const norm = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
// The same for a plate, whose letter may be Arabic. See `plate_of` in src/trucks.blood.
const plateNorm = s => s.toUpperCase().replace(/[أإآ]/g, 'ا').replace(/ـ|[^\p{L}\p{N}]/gu, '');
function loadSample() { isSample = true; load({ edi: core.sample(0), ship: core.sample(2) }, ['NLRTM', 'DEHAM', 'BEANR', 'GBLGP', 'FRLEH']); }
let want = 'any';
function ask(kind) { want = kind; $('file').multiple = kind === 'any' || kind === 'add' || kind === 'yard'; $('file').accept = kind === 'yard' ? '.xlsx,.xlsm,.xls' : ''; $('file').value = ''; $('file').click(); }
// Several files at once: every BAPLIE is a ship, and a ship plan goes to the ship it names.
async function takeAll(files, kind) {
  files = [...files]; const add = kind === 'add';
  if (kind === 'yard') { for (const f of files) await takeYard(f, f !== files[0]); return; }
  // A MOVINS is carried out on its ship, once the plans that came with it are open.
  const jobs = []; for (const f of files) if (await isOrders(f)) jobs.push(f);
  if (jobs.length) { files = files.filter(f => !jobs.includes(f)); if (files.length) await takeAll(files, kind === 'orders' ? 'any' : kind); for (const f of jobs) await takeOrders(f, files.length > 0 || f !== jobs[0]); return; }
  if (kind === 'orders') return files.length ? banner([() => t`${files[0].name} is not a MOVINS.`], true) : undefined;
  // A workbook is the yard, whatever else comes with it.
  const sheets = []; for (const f of files) if (await isBook(f)) sheets.push(f);
  if (sheets.length) { files = files.filter(f => !sheets.includes(f)); if (files.length) await takeAll(files, kind); for (const f of sheets) await takeYard(f, files.length > 0 || f !== sheets[0]); return; }
  if (files.length < 2 && !add) return take(files[0], kind);
  const plans = [], list = [], bad = [];
  for (const f of files) {
    if (f.size > 64e6) { bad.push(() => t`${f.name} is too big to be a bayplan.`); continue; }
    const raw = new Uint8Array(await f.arrayBuffer());
    if (!/^[\s\ufeff]*\{/.test(new TextDecoder().decode(raw.subarray(0, 64)))) { list.push([f.name, raw, new Uint8Array(0), [], false]); continue; }
    try { const s = JSON.parse(new TextDecoder().decode(raw)).shipData ?? {}; plans.push({ raw, name: norm(s.shipName || ''), imo: String(s.imoCode || ''), file: f.name }); } catch { bad.push(() => t`${f.name} is not a ship plan.`); }
  }
  try {
    const wants = (p, vessel, imo) => p.imo && p.imo === imo || p.name && p.name === norm(vessel), left = [];
    const names = list.map(x => { const d = core.open(x[1], x[2], []); return d.ok ? [d.vessel, d.imo] : ['', '']; });
    // A load report beside the bayplan of the same ship serves as its ship plan.
    for (let i = list.length - 1; i >= 0; i--) { const to = isPdf(list[i][1]) ? names.findIndex((n, j) => !isPdf(list[j][1]) && !list[j][2].length && (n[1] && n[1] === names[i][1] || n[0] && norm(n[0]) === norm(names[i][0]))) : -1; if (to >= 0) { list[to][2] = list[i][1]; list.splice(i, 1); names.splice(i, 1); } }
    for (const p of plans) { let i = names.findIndex(n => wants(p, ...n)); if (i < 0 && list.length === 1 && plans.length === 1) i = 0; if (i >= 0) list[i][2] = p.raw; else left.push(p); }
    if (list.length) { openMany(list, add); bad.push(...onShow); }
    stash();
    for (const p of left) {
      const i = fleet.findIndex(f => wants(p, f.doc.vessel, f.doc.imo)); if (i < 0) { bad.push(() => t`${p.file} names none of these ships.`); continue; }
      const f = fleet[i], d = openPlan(f.edi, p.raw, f.order, f.job, f.done); if (d.ship_error) { bad.push(() => say(d.ship_error)); continue; }
      calm(); stash(); const me = active; wake(i); ship = p.raw; doc = d; ready(); setMode(); refresh(); stash(); wake(me); last = null; board();
    }
    banner(bad, !list.length && !plans.length);
  } catch (err) { console.error(err); banner([() => t`These files could not be read: ${say(err.message)}`], true); }
}
// Excel files start like any ZIP archive, and old or locked ones like any OLE file.
const isBook = async f => { const h = new Uint8Array(await f.slice(0, 4).arrayBuffer()); return h[0] === 0x50 && h[1] === 0x4B || h[0] === 0xD0 && h[1] === 0xCF; };
// Puts the containers of a workbook in the yard, its appointments in the Trucks tab, and its tally and stops
// of work in the Quay tab. A workbook with only some of those joins the others already open. Nothing changes unless it can be read.
async function takeYard(file, quiet) {
  if (!file) return;
  if (file.size > 64e6) return banner([() => t`${file.name} is too big for a yard stock.`], true);
  try {
    const raw = new Uint8Array(await file.arrayBuffer()); let y = core.yard(raw); const q = core.quay(raw, NONE, NONE), some = q.ok && q.rows + q.stops.length + q.findings.length > 0;
    if (!y.ok && !some) return banner([() => `${file.name}: ${say(y.error)}`], true);
    const told = some ? [() => t`${file.name}: ${num(q.rows)} containers tallied and ${num(q.stops.length)} stops of work.`] : [];
    if (some) { books.quay = raw; quayFile = file.name; lost.ship = ''; }
    if (!y.ok) { tab = 'quay'; drawPanel(); return banner([...(quiet ? onShow : []), ...told]); }
    const { stocked, booked } = y, next = { ...books, stock: stocked ? raw : books.stock, visits: booked ? raw : books.visits };
    if (next.stock && next.visits && next.stock !== next.visits) y = core.yard(next.stock, next.visits);
    const kept = quiet ? onShow : []; if (harbour.scene) leaveZone(); yard = y; books = next; if (stocked) yardFile = file.name; if (booked) visitsFile = file.name; startTrucks();
    if (harbour.on) standYard(); else showHarbour(true);
    const only = booked && !stocked; tab = only ? 'trucks' : 'port'; board(); if (only) seeTrucks('line'); else { look('yard'); $('panel').querySelector('#yard')?.scrollIntoView(); }
    const n = stocked ? y.findings.length : 0, m = y.visit_findings.length;
    banner([...kept, ...(stocked ? [() => t`${file.name}: ${num(y.containers.length)} containers in the yard.`] : []), ...(n ? [() => t(n === 1 ? '{} point to check, listed in the Port tab.' : '{} points to check, listed in the Port tab.', num(n))] : []),
      ...(booked ? [() => t`${file.name}: ${num(y.visits.length)} truck appointments.`] : []), ...(m && y.visits.length ? [() => t(m === 1 ? '{} point to check, listed in the Trucks tab.' : '{} points to check, listed in the Trucks tab.', num(m))] : []), ...told]);
  } catch (err) { console.error(err); banner([() => t`${file.name} could not be read: ${say(err.message)}`], true); }
}
const isOrders = async f => /UNH\W[^'+]*\WMOVINS\W/.test(new TextDecoder('latin1').decode(await f.slice(0, 1200).arrayBuffer()));
async function takeOrders(file, quiet) {
  const kept = quiet ? onShow : [];
  if (file.size > 64e6) return banner([...kept, () => t`${file.name} is not a MOVINS.`], true);
  try { carryOut(new Uint8Array(await file.arrayBuffer()), file.name, kept); } catch (err) { console.error(err); banner([...kept, () => t`${file.name} could not be read: ${say(err.message)}`], true); }
}
// Carries out a MOVINS on the ship it is for: the one on screen, or another open one.
function carryOut(raw, name, kept = []) {
  stash(); let d, at = -1, left = true, least = Infinity;
  for (const i of new Set([active, ...fleet.keys()])) {
    const f = fleet[i]; let got = core.orders(f.edi, f.ship, f.order, raw, true), after = true;
    // A ship that ends up empty is shown before the work.
    if (!got.ok) { const b = core.orders(f.edi, f.ship, f.order, raw, false); if (b.ok) { got = b; after = false; } }
    // The name may be missing or a code, so the ship is the one the orders fit best.
    const off = got.ok ? got.findings.filter(x => ['ORDER_MISSING', 'ORDER_CELL', 'ORDER_PORT'].includes(x.code)).length : Infinity;
    if (!d || off < least) { d = got; least = off; if (got.ok) { at = i; left = after; } }
  }
  if (at < 0) return banner([...kept, () => `${name}: ${say(d.error)}`], true);
  calm(); stash(); if (at !== active) { wake(at); last = null; }
  job = raw; done = left; diff = null; stop = 0; hidden.clear(); tab = 'changes'; $('mode').value = 'change'; show(d);
  const n = d.findings.filter(f => f.code.startsWith('ORDER_') && f.level !== 'info').length;
  banner([...kept, () => t`${name}: ${num(d.work.tasks.length)} orders for ${d.vessel || t('Unnamed vessel')}.`, ...(n ? [() => t(n === 1 ? '{} point to check, listed in the Checks tab.' : '{} points to check, listed in the Checks tab.', num(n))] : [])]);
}
function sampleOrders() { isSample = true; load({ edi: core.sample(3), ship: new Uint8Array(0) }); carryOut(core.sample(5), t('Example')); }
const isPdf = raw => new TextDecoder('latin1').decode(raw.subarray(0, 24)).includes('%PDF-');
async function take(file, kind) {
  if (!file) return;
  if (file.size > 64e6) return banner([() => t`${file.name} is ${num(file.size / 1e6)} MB. A bayplan is far smaller, so this is probably another file.`], true);
  try {
    const raw = new Uint8Array(await file.arrayBuffer()), json = /^[\s\ufeff]*\{/.test(new TextDecoder().decode(raw.subarray(0, 64)));
    if (kind === 'compare') {
      const r = core.compare(raw, edi); if (!r.ok) return banner([() => say(r.error)], true);
      diff = r; prior = raw; if (job) { job = null; reload(); } tab = 'changes'; $('mode').value = 'change'; hidden.clear(); banner(r.stayed + r.shifted.length ? [] : [() => t('The two plans share no containers. Check that they belong to the same voyage.')]); setMode(); drawPanel(); refresh();
    } else if (json) { const was = isSample; isSample = false; load({ ship: raw }); if (doc.ship_plan === '' || !$('banner').hidden && $('banner').className) isSample = was; drawHeader(); }
    else if (kind === 'plan') { if (isPdf(raw)) load({ ship: raw }); else banner([() => t('A ship plan is an Open Vessel Definition JSON file or a MACS3 load report in PDF. This file is neither.')], true); }
    // The sample's ship must not be used to judge a real bayplan.
    else { const was = isSample; isSample = false; const before = edi; load(was ? { edi: raw, ship: new Uint8Array(0) } : { edi: raw }); if (edi === before) isSample = was; }
  } catch (err) { console.error(err); banner([() => t`${file.name} could not be read: ${say(err.message)}`], true); }
}

// ---- Light and dark ----
function setTheme(on) {
  light = on; document.documentElement.classList.toggle('light', on); $('theme').textContent = t(on ? 'Dark mode' : 'Light mode'); renderer.light = on;
  if (doc) { repaint(); drawPanel(); }
}
// Paints every ship again after a change of colours.
function repaint() { stash(); const me = active; fleet.forEach((_, i) => { if (i !== me) { wake(i); setMode(); const m = marked, s = selected; marked = new Set(); selected = -1; const iso = isolate; isolate = false; refresh(); marked = m; selected = s; isolate = iso; } }); wake(me); setMode(); refresh(); }
// A page opened from disk may have no storage; the choice then lasts until it is closed.
const saved = what => { try { return localStorage.getItem('pistology-' + what); } catch { return null; } }, keep = (what, v) => { try { localStorage.setItem('pistology-' + what, v); } catch {} };
$('theme').onclick = () => { setTheme(!light); keep('theme', light ? 'light' : 'dark'); };

// ---- English and French ----
// What the page itself says, kept in English to go back to.
const fixed = [];
{
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
  while (walk.nextNode()) {
    const e = walk.currentNode; if (e.id === 'lang') continue;
    for (const a of ['aria-label', 'placeholder', 'data-drop']) if (e.hasAttribute(a)) { const text = e.getAttribute(a); fixed.push(() => e.setAttribute(a, t(text))); }
    if (!e.children.length && Object.hasOwn(FR, e.textContent)) { const text = e.textContent; fixed.push(() => e.textContent = t(text)); }
  }
}
function setLang(to) {
  lang = to; document.documentElement.lang = to; for (const f of fixed) f();
  $('lang').textContent = to === 'fr' ? 'English' : 'Français'; $('lang').lang = to === 'fr' ? 'en' : 'fr';
  $('theme').textContent = t(light ? 'Dark mode' : 'Light mode'); $('play').textContent = t(harbour.playing ? 'Pause' : 'Sail');
  if (!$('banner').hidden) banner(onShow, $('banner').className === 'bad');
  if (doc) { repaint(); board(); }
  if ($('log').open) drawLog();
}
$('lang').onclick = () => { setLang(lang === 'fr' ? 'en' : 'fr'); keep('lang', lang); };

// ---- Input ----
$('open').onclick = () => ask('any'); $('plan').onclick = () => ask('plan'); $('compare').onclick = () => ask('compare');
$('sample').onclick = () => loadSample();
$('file').onchange = e => takeAll(e.target.files, want);
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); takeAll(e.dataTransfer.files, tab === 'ships' ? 'add' : 'any'); });
$('mode').onchange = () => { for (const f of fleet) f.hidden.clear(); repaint(); drawPanel(); if ($('mode').value === 'change' && !diff && !job) { tab = 'changes'; drawPanel(); } };
$('tabs').onclick = e => { const to = e.target.dataset.tab; if (to) { tab = to; drawPanel(); } };
$('tools').onclick = e => { const v = e.target.dataset.view; if (v) look(v); };
$('boxes').onclick = () => openLog(''); $('agadir').onclick = () => showHarbour(!harbour.on);
$('play').onclick = () => { if (!harbour.playing && ride && fleet.length > 1) look('port'); play(!harbour.playing); };
$('when').oninput = () => { play(false); setTime(+$('when').value); };
$('hull').onclick = () => { renderer.solid = !renderer.solid; $('hull').setAttribute('aria-pressed', renderer.solid); redraw(); };
$('slots').onclick = () => { freeSlots = !freeSlots; $('slots').setAttribute('aria-pressed', freeSlots); refresh(); };
$('find').onsubmit = e => {
  e.preventDefault(); const asked = $('q').value, q = norm(asked); if (!q) return;
  const place = findPlace(q); if (place) { if (place[1] < 0) return banner([() => t`${asked} is not an address in this yard.`]); banner(); return zoneAt(...place); }
  const go = u => { banner(); isolate = false; leaveZone(); flyTo([u.i]); select(u.i, [u.i]); };
  const own = doc.units.find(u => norm(u.id) === q); if (own) return go(own);
  // A whole number may stand in the yard or only in its history; part of one is looked for aboard first.
  const box = yard.containers.findIndex(c => c.id === q); if (box >= 0) { banner(); return goTo(box); }
  const plate = plateNorm(asked), lorry = plate.length > 3 ? yard.visits.filter(v => plateNorm(v.plate).includes(plate) || v.id === q) : []; if (lorry.length) { banner(); if (lorry.length === 1) return openTruck(yard.visits.indexOf(lorry[0])); if (!harbour.on) showHarbour(true); Object.assign(truck, { q: asked, phase: '', one: -1 }); tab = 'trucks'; return drawPanel(); }
  if (yard.operations.some(o => o.id === q)) { banner(); return openLog(q, true); }
  const part = doc.units.find(u => norm(u.id).includes(q) || u.attached.some(a => norm(a).includes(q))) || (/^\d{6,7}$/.test(q) && doc.units.find(u => u.bay * 1e4 + u.row * 100 + u.tier === +q)); if (part) return go(part);
  const some = yard.containers.filter(c => c.id.includes(q)); if (some.length) { banner(); return some.length === 1 ? goTo(yard.containers.indexOf(some[0])) : openLog(q); }
  banner([() => t`${asked} is neither in this plan nor in the yard or the appointments.`]);
};
const tipText = u => `${u.known ? u.id || t('Number not given') : t`On board before ${doc.port}`}\n${typeText(u)}${u.kg ? ' · ' + tonnes(u.kg) : u.known ? ' · ' + t('no weight') : ''}${u.pod ? ' · ' + u.pod : ''}\n${t`Bay ${u.bay} row ${u.row} tier ${u.tier}`}`;
const canvas = $('gl'), pointers = new Map();
let moved = 0, spread = 0, hover = null;
const pickAt = e => { const r = canvas.getBoundingClientRect(); return core.pick(camArray(), boxes, (e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); };
function pan(dx, dy) { const m = core.camera(camArray()), k = cam.dist * 2 * Math.tan(.35) / canvas.clientHeight; ['x', 'y', 'z'].forEach((a, i) => { cam[a] += (-dx * m[19 + i] + dy * m[22 + i]) * k; }); }
// Another ship under the pointer, or -1.
function shipAt(e) {
  if (!harbour.on || isolate) return -1;
  const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = 1 - (e.clientY - r.top) / r.height * 2; let best = -1, near = 1e9;
  fleet.forEach((f, i) => {
    const p = f.gpu.pose, L = f.doc.layout, c = camArray(), far = Math.hypot(cam.x + Math.cos(cam.pitch) * Math.cos(cam.yaw) * cam.dist - p[0], cam.z + Math.cos(cam.pitch) * Math.sin(cam.yaw) * cam.dist - p[2]); if (i === active || far > near) return;
    const [u, w] = turnBy(cam.x - p[0], cam.z - p[2], -p[3]); c[0] -= p[3]; c[3] = u; c[4] -= p[1]; c[5] = w;
    if (core.pick(c, new Float32Array([(L.bow + L.stern) / 2, L.depth / 2 + 8, 0, L.loa, L.depth + 16, L.beam, 1]), x, y) === 0) { best = i; near = far; }
  });
  return best;
}
// The yard container under the pointer, -1 for none, or -2 and below for a truck: -2 is the first visit. `i` is the unit found aboard, which wins when it is nearer.
function boxUnder(e, i = -1) {
  if (!harbour.on || isolate) return -1;
  const r = canvas.getBoundingClientRect(), P = renderer.port.pose, c = camArray(), B = yard.boxes, seen = [], who = [];
  const [u, w] = turnBy(cam.x - P[0], cam.z - P[2], -P[3]); c[0] -= P[3]; c[3] = u; c[4] -= P[1]; c[5] = w;
  yard.containers.forEach((b, k) => { if (b.drawn < 0 || above(b)) return; seen.push(...B.slice(b.drawn * 10, b.drawn * 10 + 6), 1); who.push(k); }); for (const [k, ...parts] of truck.drawn) for (const b of parts) { seen.push(...b, 1); who.push(-2 - k); }
  const hit = core.pick(c, new Float32Array(seen), (e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); if (hit < 0) return -1;
  const eye = q => [q[3] + Math.cos(q[1]) * Math.cos(q[0]) * q[2], q[4] + Math.sin(q[1]) * q[2], q[5] + Math.cos(q[1]) * Math.sin(q[0]) * q[2]], away = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  if (i >= 0) { const b = doc.units[i]; if (away([b.x, b.y, b.z], eye(camArray())) < away(seen.slice(hit * 7, hit * 7 + 3), eye(c))) return -1; }
  return who[hit];
}
const zoom = f => { follow = null; cam.dist = Math.min(harbour.on ? 6000 : 1200, Math.max(12, cam.dist * f)); };
canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); if (pointers.size === 1) moved = 0; spread = 0; $('tip').hidden = true; };
canvas.onpointermove = e => {
  const p = pointers.get(e.pointerId);
  if (!p) { if (!hover) requestAnimationFrame(() => { const h = hover; hover = null; if (h && !pointers.size) tip(h); }); hover = e; return; }
  follow = null; const dx = e.clientX - p[0], dy = e.clientY - p[1]; pointers.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
  if (pointers.size === 2) { const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (spread) zoom(spread / d); spread = d; pan(dx / 2, dy / 2); }
  else if (e.shiftKey || e.buttons & 6) pan(dx, dy);
  else { cam.yaw += dx * .006; cam.pitch = Math.min(1.5, Math.max(-.35, cam.pitch + dy * .006)); }
  redraw();
};
const lift = e => { const one = pointers.size === 1; pointers.delete(e.pointerId); spread = 0; if (e.type === 'pointerup' && one && moved < 6 && e.button === 0) { const i = pickAt(e), box = boxUnder(e, i), other = i < 0 ? shipAt(e) : -1; if (box >= 0) goTo(box); else if (box < -1) openTruck(-2 - box, false); else if (other >= 0) goAboard(other); else if (i >= 0 || selected >= 0) select(i); } };
canvas.onpointerup = lift; canvas.onpointercancel = lift; canvas.onpointerleave = () => { hover = null; $('tip').hidden = true; };
canvas.oncontextmenu = e => e.preventDefault();
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(e.deltaY * (e.deltaMode ? .04 : .0012))); redraw(); }, { passive: false });
canvas.onkeydown = e => { const k = { ArrowLeft: () => cam.yaw -= .08, ArrowRight: () => cam.yaw += .08, ArrowUp: () => cam.pitch = Math.min(1.5, cam.pitch + .06), ArrowDown: () => cam.pitch = Math.max(-.35, cam.pitch - .06), '+': () => zoom(.9), '=': () => zoom(.9), '-': () => zoom(1.1), Escape: () => select(-1) }[e.key]; if (k) { e.preventDefault(); follow = null; k(); redraw(); } };
function tip(e) { const i = pickAt(e), t = $('tip'), s = $('stage').getBoundingClientRect(), box = boxUnder(e, i), any = i >= 0 || box !== -1; t.hidden = !any; canvas.style.cursor = any ? 'pointer' : ''; if (!any) return; t.textContent = box >= 0 ? boxTip(yard.containers[box]) : box < -1 ? truckTip(yard.visits[-2 - box]) : tipText(doc.units[i]); t.style.left = Math.min(e.clientX - s.left + 14, s.width - t.offsetWidth - 6) + 'px'; t.style.top = Math.min(e.clientY - s.top + 14, s.height - t.offsetHeight - 6) + 'px'; }
new ResizeObserver(() => { const d = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.max(1, canvas.clientWidth * d); canvas.height = Math.max(1, canvas.clientHeight * d); if (follow) place(); else redraw(); }).observe(canvas);
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); banner([() => t('The graphics card dropped the 3D view. Reload the page to get it back.')], true); });

setLang(saved('lang') ?? (navigator.language.startsWith('fr') ? 'fr' : 'en'));
try { core.start(); newBooks(); renderer = new Renderer(canvas); setTheme(saved('theme') === 'light'); loadSample(); } catch (err) { console.error(err); banner([() => say(err.message)], true); }
