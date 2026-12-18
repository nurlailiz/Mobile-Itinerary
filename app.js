/* Swipe Itinerary — a mobile-first itinerary planner.
 * Data lives in localStorage; no server or build step needed. */
(() => {
  'use strict';

  const STORE_KEY = 'swipe-itinerary.v1'; // keep the same key so existing trips survive updates
  // App version shown in the footer. Goes up by 0.1 with every release; keep it equal to the
  // number in sw.js (CACHE = 'swipe-itinerary-v…') so phones pick up the new files.
  const APP_VERSION = '4.8';
  // Laptop / wide browser window: days down the left, the day in the middle, spending on the right (see styles.css)
  const WIDE_QUERY = '(min-width: 1000px)';
  const isWide = () => !!(window.matchMedia && window.matchMedia(WIDE_QUERY).matches);
  const footerHTML = () => `<footer class="app-footer">Swipe Itinerary · v${APP_VERSION}</footer>`;

  const MODES = [
    { id: '', label: 'None', icon: '📍', color: '#64748b' },
    { id: 'walk', label: 'Walk', icon: '🚶', color: '#16a34a' },
    { id: 'bus', label: 'Bus', icon: '🚌', color: '#ea580c' },
    { id: 'train', label: 'Train', icon: '🚆', color: '#2563eb' },
    { id: 'metro', label: 'Metro', icon: '🚇', color: '#7c3aed' },
    { id: 'car', label: 'Car', icon: '🚗', color: '#0891b2' },
    { id: 'taxi', label: 'Taxi / Grab', icon: '🚕', color: '#ca8a04' },
    { id: 'flight', label: 'Flight', icon: '✈️', color: '#0284c7' },
    { id: 'boat', label: 'Boat', icon: '⛴️', color: '#0d9488' },
    { id: 'bike', label: 'Bike', icon: '🚲', color: '#65a30d' },
    { id: 'other', label: 'Other', icon: '🧭', color: '#db2777' },
  ];
  const modeOf = (id) => MODES.find((m) => m.id === id) || MODES[0];
  // Label + placeholder for the "line / number" box of a transport leg, by mode
  const LINE_HINT = {
    bus: ['Bus no.', 'e.g. 205 / U83'], train: ['Train line', 'e.g. JR Nara Line / KTM'], metro: ['Line', 'e.g. Midosuji / MRT Kajang'],
    flight: ['Flight no.', 'e.g. MH52'], boat: ['Ferry / route', 'e.g. Star Ferry'], taxi: ['Service / plate', 'e.g. Grab, WXY 1234'],
    car: ['Car / plate', 'e.g. rental car'], bike: ['Bike', 'e.g. bike share'], other: ['Name / number', ''], '': ['Line / number', 'e.g. Bus 205'],
  };
  const lineHint = (mode) => LINE_HINT[mode] || LINE_HINT[''];
  // "Myeongdong Stn → Sadang Stn" from the From / To boxes
  const legRoute = (l) => (l.from && l.to ? `${l.from} → ${l.to}` : l.from ? `From ${l.from}` : l.to ? `→ ${l.to}` : '');
  const legLabel = (l) => [l.line, legRoute(l), l.detail].filter(Boolean).join(' · ') || modeOf(l.mode).label;
  function normalizeLeg(l) {
    const leg = {
      mode: modeOf(l?.mode).id, line: String(l?.line || '').trim(),
      from: String(l?.from || '').trim(), to: String(l?.to || '').trim(), detail: String(l?.detail || '').trim(),
    };
    // Older trips typed "From → To" into Details: move it into the From / To boxes (one arrow only)
    const m = !leg.from && !leg.to && leg.detail.match(/^([^→]+?)\s*(?:→|->)\s*([^→]+)$/);
    if (m && !m[2].includes('->')) { leg.from = m[1].trim(); leg.to = m[2].trim(); leg.detail = ''; }
    return leg;
  }
  const legsText = (legs) => legs.map((l) => `${modeOf(l.mode).icon} ${legLabel(l)}`).join(' → ');
  const transferText = (n) => (n > 1 ? `${n - 1} transfer${n > 2 ? 's' : ''}` : '');

  // Categories for whole-trip costs and budget allocations
  const CATS = [
    { id: 'flight', label: 'Flight', icon: '✈️', color: '#0284c7' },
    { id: 'lodging', label: 'Lodging', icon: '🏨', color: '#7c3aed' },
    { id: 'meals', label: 'Meals', icon: '🍜', color: '#ea580c' },
    { id: 'transport', label: 'Transport', icon: '🚆', color: '#2563eb' },
    { id: 'rental', label: 'Rental', icon: '👘', color: '#db2777' },
    { id: 'tickets', label: 'Tickets & tours', icon: '🎟', color: '#0d9488' },
    { id: 'shopping', label: 'Shopping', icon: '🛍', color: '#ca8a04' },
    { id: 'insurance', label: 'Insurance / visa', icon: '🛡', color: '#16a34a' },
    { id: 'sim', label: 'SIM / Wi‑Fi', icon: '📶', color: '#0891b2' },
    { id: 'other', label: 'Other', icon: '🧾', color: '#64748b' },
  ];
  const catOf = (id) => CATS.find((c) => c.id === id) || CATS[CATS.length - 1];

  // [code, symbol, name]
  const CURRENCIES = [
    ['MYR', 'RM', 'Malaysian ringgit'], ['SGD', 'S$', 'Singapore dollar'], ['IDR', 'Rp', 'Indonesian rupiah'],
    ['THB', '฿', 'Thai baht'], ['VND', '₫', 'Vietnamese dong'], ['PHP', '₱', 'Philippine peso'],
    ['BND', 'B$', 'Brunei dollar'], ['KHR', '៛', 'Cambodian riel'], ['JPY', '¥', 'Japanese yen'],
    ['KRW', '₩', 'Korean won'], ['CNY', 'CN¥', 'Chinese yuan'], ['HKD', 'HK$', 'Hong Kong dollar'],
    ['TWD', 'NT$', 'Taiwan dollar'], ['INR', '₹', 'Indian rupee'], ['LKR', 'Rs', 'Sri Lankan rupee'],
    ['MVR', 'Rf', 'Maldivian rufiyaa'], ['NPR', 'रू', 'Nepalese rupee'], ['PKR', '₨', 'Pakistani rupee'],
    ['BDT', '৳', 'Bangladeshi taka'], ['SAR', 'SAR', 'Saudi riyal'], ['AED', 'AED', 'UAE dirham'],
    ['QAR', 'QAR', 'Qatari riyal'], ['TRY', '₺', 'Turkish lira'], ['EGP', 'E£', 'Egyptian pound'],
    ['USD', 'US$', 'US dollar'], ['EUR', '€', 'Euro'], ['GBP', '£', 'British pound'], ['CHF', 'CHF', 'Swiss franc'],
    ['AUD', 'A$', 'Australian dollar'], ['NZD', 'NZ$', 'New Zealand dollar'], ['CAD', 'C$', 'Canadian dollar'],
  ];
  const CUR = Object.fromEntries(CURRENCIES.map(([code, sym, name]) => [code, { code, sym, name }]));
  const SYMBOL_GUESS = { RM: 'MYR', '¥': 'JPY', '$': 'USD', '€': 'EUR', '£': 'GBP', '฿': 'THB', '₩': 'KRW', RP: 'IDR', '₫': 'VND', '₱': 'PHP', '₹': 'INR', '元': 'CNY' };
  CURRENCIES.forEach(([code, sym]) => { if (!SYMBOL_GUESS[sym.toUpperCase()]) SYMBOL_GUESS[sym.toUpperCase()] = code; });
  function normCur(c) {
    const s = String(c ?? '').trim().toUpperCase();
    if (!s) return null;
    return CUR[s] ? s : SYMBOL_GUESS[s] || null;
  }

  // ---------- Storage ----------
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };

  /* Cleans a trip and upgrades older saved data:
   *  - v1 had one `fee` number per activity + a free-text currency symbol on the trip
   *  - now each activity has `fees: [{label, amount, currency}]` and each day has `spend: [...]` */
  // 📍 { name, address, lat, lng, id } — lat/lng are null when the place was typed without picking a map result
  function normalizePlace(p) {
    if (!p || typeof p !== 'object') return null;
    const name = String(p.name || '').trim();
    if (!name) return null;
    const lat = Number(p.lat), lng = Number(p.lng);
    const ok = p.lat != null && p.lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    return { name, address: String(p.address || ''), lat: ok ? lat : null, lng: ok ? lng : null, id: String(p.id || '') };
  }
  // Opens the place in Google Maps (app on phones, website on laptops)
  function mapsUrl(p) {
    const q = p.lat != null && !p.id ? `${p.lat},${p.lng}` : [p.name, p.address].filter(Boolean).join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}${p.id ? `&query_place_id=${encodeURIComponent(p.id)}` : ''}`;
  }
  const placeLink = (p, cls = 'place-link', itemId = '') => `<a class="${cls}" href="${esc(mapsUrl(p))}" target="_blank" rel="noopener"${itemId ? ` data-map-item="${itemId}" title="Show on the map"` : ' title="Open in Google Maps"'}>📍 ${esc(p.name)}</a>`;

  // Map tab: places saved just for reference, each with an emoji category.
  // These are the starting categories; each trip can change them (trip.spotCats, only stored once changed).
  const SPOT_CATS = [
    { id: 'food', icon: '🍜', label: 'Food' },
    { id: 'cafe', icon: '☕', label: 'Café & dessert' },
    { id: 'shopping', icon: '🛍️', label: 'Shopping' },
    { id: 'attraction', icon: '🎡', label: 'Attraction' },
    { id: 'photo', icon: '📸', label: 'Photo spot' },
    { id: 'prayer', icon: '🕌', label: 'Prayer place' },
    { id: 'stay', icon: '🏨', label: 'Stay' },
    { id: 'other', icon: '📌', label: 'Other' },
  ];
  const spotCats = (trip) => trip.spotCats || SPOT_CATS;
  const spotCat = (trip, id) => spotCats(trip).find((c) => c.id === id) || { id, icon: '📌', label: 'Other' };
  const catOrder = (trip, id) => { const i = spotCats(trip).findIndex((c) => c.id === id); return i < 0 ? 999 : i; };
  // split text into characters, keeping each emoji whole (an emoji can be several code points)
  const graphemes = (str) => (window.Intl?.Segmenter ? Array.from(new Intl.Segmenter().segment(String(str || '')), (g) => g.segment) : Array.from(String(str || '')));
  const firstGrapheme = (str) => graphemes(String(str || '').trim())[0] || '';
  const spotPlace = (s) => ({ name: s.name, address: s.address, lat: s.lat, lng: s.lng, id: s.placeId });

  function normalizeTrip(t, freshIds) {
    const id = (x) => (freshIds || !x ? uid() : String(x));
    const base = normCur(t.base) || 'MYR';
    const currency = normCur(t.currency) || base;
    const rates = {};
    if (t.rates && typeof t.rates === 'object') {
      Object.entries(t.rates).forEach(([k, v]) => { const c = normCur(k); if (c && c !== base && Number(v) > 0) rates[c] = Number(v); });
    }
    const fee = (f) => ({ id: id(f?.id), label: String(f?.label || ''), amount: num(f?.amount), currency: normCur(f?.currency) || currency });
    const money = (x) => ({
      id: id(x?.id), item: String(x?.item || catOf(x?.category).label), amount: num(x?.amount),
      currency: normCur(x?.currency) || currency, paidBy: String(x?.paidBy || ''), category: catOf(x?.category).id,
    });
    const allocIds = {}; // old id -> id now (ids change when restoring a backup)
    // forWho: optional person the money is set aside for (e.g. "Lee")
    const allocs = (Array.isArray(t.allocs) ? t.allocs : []).map((a) => {
      const out = { ...money(a), paidBy: '', forWho: String(a?.forWho || '').trim() };
      // optional: amount worked out as perDay × trip days × people (kept in sync when days change)
      out.calc = a?.calc && num(a.calc.perDay) > 0
        ? { perDay: num(a.calc.perDay), people: Math.max(1, Math.min(99, parseInt(a.calc.people, 10) || 1)) } : null;
      if (a?.id) allocIds[a.id] = out.id;
      return out;
    });
    const days = (Array.isArray(t.days) ? t.days : []).map((d) => ({
      id: id(d?.id),
      title: String(d?.title || ''),
      items: (Array.isArray(d?.items) ? d.items : []).map((it) => ({
        id: id(it?.id),
        time: String(it?.time || ''), endTime: String(it?.endTime || ''),
        activity: String(it?.activity || 'Untitled'),
        // v1/v2 had a single mode + transport text; now a list of legs (for transfers)
        legs: (Array.isArray(it?.legs) ? it.legs : (it?.mode || it?.transport ? [{ mode: it.mode, detail: it.transport }] : []))
          .map((l) => normalizeLeg(l))
          .filter((l) => l.mode || l.line || l.from || l.to || l.detail),
        fees: Array.isArray(it?.fees)
          ? it.fees.map(fee).filter((f) => f.amount > 0)
          : (num(it?.fee) > 0 ? [{ id: uid(), label: '', amount: num(it.fee), currency }] : []),
        remarks: String(it?.remarks || ''),
        // '' = planned, 'done' = ticked off, 'skipped' = didn't happen
        status: ['done', 'skipped'].includes(it?.status) ? it.status : '',
        // optional 📍 place (only stored when set, so older trips stay exactly the same)
        ...(normalizePlace(it?.place) ? { place: normalizePlace(it.place) } : {}),
      })),
      spend: (Array.isArray(d?.spend) ? d.spend : []).map((s) => ({
        id: id(s?.id), item: String(s?.item || 'Item'), amount: num(s?.amount),
        currency: normCur(s?.currency) || currency, paidBy: String(s?.paidBy || ''),
        // optional: budget allocation(s) this is taken from. amount null = the whole price (or the rest).
        // v1.7–2.0 stored a single allocId.
        parts: (Array.isArray(s?.parts) ? s.parts : s?.allocId ? [{ allocId: s.allocId, amount: null }] : [])
          .map((p) => ({ allocId: allocIds[p?.allocId] || '', amount: p?.amount == null || p.amount === '' ? null : num(p.amount) }))
          .filter((p) => p.allocId),
      })),
    }));
    if (!days.length) days.push({ id: uid(), title: '', items: [], spend: [] });
    allocs.forEach((a) => { if (a.calc) a.amount = calcAmount(a.calc, days.length); });
    // { id, name, address, lat, lng, placeId, cat, note } — only stored when there are some
    const spots = (Array.isArray(t.spots) ? t.spots : []).map((x) => {
      const pl = normalizePlace({ ...x, id: x?.placeId });
      return pl && { id: id(x.id), name: pl.name, address: pl.address, lat: pl.lat, lng: pl.lng, placeId: pl.id, cat: String(x.cat || 'other'), note: String(x.note || '') };
    }).filter(Boolean);
    // the trip's own category list (ids stay the same, saved places point at them)
    const cats = Array.isArray(t.spotCats) ? t.spotCats.map((c) => ({
      id: String(c?.id || uid()), icon: firstGrapheme(c?.icon) || '📌', label: String(c?.label || '').trim().slice(0, 40) || 'Category',
    })).filter((c, i, a) => a.findIndex((x) => x.id === c.id) === i) : [];
    return {
      id: id(t.id), name: String(t.name || 'Trip'), startDate: String(t.startDate || ''),
      base, currency, rates, ratesUpdated: String(t.ratesUpdated || ''), days,
      costs: (Array.isArray(t.costs) ? t.costs : []).map(money),
      allocs,
      ...(spots.length ? { spots } : {}),
      ...(cats.length ? { spotCats: cats } : {}),
      travellers: Math.max(1, Math.min(99, parseInt(t.travellers, 10) || 1)),
      lastPayer: String(t.lastPayer || ''), lastSpendCurrency: normCur(t.lastSpendCurrency) || '',
      // Online sharing: emails that can open this trip (empty = only on this phone so far)
      // a template is a reusable plan; it is listed separately and new trips can start from it
      isTemplate: !!t.isTemplate,
      members: freshIds || !Array.isArray(t.members) ? [] : [...new Set(t.members.map((m) => String(m).trim().toLowerCase()).filter(Boolean))],
      owner: freshIds ? '' : String(t.owner || '').toLowerCase(),
      updatedAt: freshIds ? 0 : Number(t.updatedAt) || 0,
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (data && Array.isArray(data.trips)) return { loaded: true, trips: data.trips.filter((t) => t && typeof t === 'object').map((t) => normalizeTrip(t)) };
      }
    } catch (e) { /* ignore corrupt or blocked storage */ }
    return { trips: [] };
  }
  let db = load();
  // Content of a trip without its sharing bookkeeping, used to spot real edits
  const contentKey = (t) => JSON.stringify({ ...t, members: undefined, owner: undefined, updatedAt: undefined });
  const localKeys = {}; // tripId -> content when last saved/received
  db.trips.forEach((t) => { localKeys[t.id] = contentKey(t); });

  function writeLocal() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ version: 2, trips: db.trips })); }
    catch (e) { toast('⚠️ Could not save (storage full or blocked)'); }
  }
  // Per-day allocations follow the number of days in the itinerary
  function calcAmount(calc, dayCount) { return Math.round(calc.perDay * dayCount * calc.people * 100) / 100; }
  function syncAllocCalc(trip) { trip.allocs.forEach((a) => { if (a.calc) a.amount = calcAmount(a.calc, trip.days.length); }); }

  function save() {
    db.trips.forEach(syncAllocCalc);
    // Remember when each trip was last edited on this phone (decides which copy wins when syncing)
    db.trips.forEach((t) => {
      const k = contentKey(t);
      if (localKeys[t.id] !== k) { t.updatedAt = Date.now(); localKeys[t.id] = k; }
    });
    writeLocal();
    scheduleSync();
  }

  // UI state that does not need persisting
  const ui = {
    // 'cards' | 'sheet' — laptops start on the sheet, phones on the cards
    mapHidden: {}, // tripId -> Set of map groups switched off ('itin' or a saved-place category)
    view: (() => { const d = isWide() ? 'sheet' : 'cards'; try { return localStorage.getItem(STORE_KEY + '.view') || d; } catch (e) { return d; } })(),
    dayIndex: {},      // tripId -> active day index
    cardIndex: {},     // dayId  -> active card index
  };

  // ---------- Helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function fmtTime(t) {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    if (Number.isNaN(h)) return t;
    const ap = h >= 12 ? 'PM' : 'AM';
    const hh = h % 12 || 12;
    return `${hh}:${String(m).padStart(2, '0')} ${ap}`;
  }
  const sym = (code) => (CUR[code] ? CUR[code].sym : code || '');
  // Currencies normally written without decimals (₩ 2,150, ¥ 380, Rp 50,000…)
  const NO_DECIMALS = new Set(['KRW', 'JPY', 'IDR', 'VND', 'KHR', 'TWD']);
  function fmtMoney(n, code, fixed2) {
    let v = Number(n) || 0;
    if (NO_DECIMALS.has(code)) v = Math.round(v);
    const s = v.toLocaleString(undefined, { minimumFractionDigits: fixed2 || v % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return code ? `${sym(code)} ${s}` : s;
  }
  const fmtRate = (r) => (r ? String(Number(Number(r).toPrecision(6))) : '');

  // Conversion to the trip's "convert to" currency (RM by default)
  const rateOf = (trip, code) => (code === trip.base ? 1 : trip.rates[code] || 0);
  const toBase = (trip, amount, code) => { const r = rateOf(trip, code); return r ? num(amount) * r : null; };
  function sumBase(trip, entries) {
    let total = 0; const missing = new Set();
    entries.forEach((e) => {
      const v = toBase(trip, e.amount, e.currency);
      if (v == null) missing.add(e.currency); else total += v;
    });
    return { total, missing };
  }
  const fmtBase = (trip, s) => `${fmtMoney(s.total, trip.base, true)}${s.missing.size ? '*' : ''}`;
  // Sum of amounts expressed in one currency (amounts already in it are added as-is)
  function sumIn(trip, entries, code) {
    let total = 0; const missing = new Set();
    entries.forEach((e) => {
      if (e.currency === code) { total += num(e.amount); return; }
      const v = toBase(trip, e.amount, e.currency); const r = rateOf(trip, code);
      if (v == null || !r) missing.add(e.currency); else total += v / r;
    });
    return { total, missing };
  }
  // Total in the trip's main currency and in RM, e.g. "¥ 380 (≈ RM 11.02)"
  // Which local currency to show next to RM: the one the fares are actually in
  // (if they use one), else the trip's main currency, else the most-used one.
  function localCurrency(trip, entries) {
    const count = new Map();
    entries.forEach((e) => { if (e.currency !== trip.base) count.set(e.currency, (count.get(e.currency) || 0) + 1); });
    if (!count.size) return trip.currency !== trip.base ? trip.currency : null;
    if (count.size === 1) return [...count.keys()][0];
    if (count.has(trip.currency)) return trip.currency;
    return [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  function fmtDual(trip, entries, forceCode) {
    const b = sumBase(trip, entries);
    const code = forceCode !== undefined ? forceCode : localCurrency(trip, entries);
    if (!code) return fmtBase(trip, b);
    const m = sumIn(trip, entries, code);
    const main = `${fmtMoney(m.total, code)}${m.missing.size ? '*' : ''}`;
    return b.missing.size && !b.total ? main : `${main} (≈ ${fmtBase(trip, b)})`;
  }
  // Two-line version for totals: local amount in bold with "≈ RM …" under it
  function dualHTML(main, rm, cls = '') {
    return `<span class="dual ${cls}"><b>${esc(main)}</b>${rm ? `<small>≈ ${esc(rm)}</small>` : ''}</span>`;
  }
  function dualStack(trip, entries, forceCode) {
    const b = sumBase(trip, entries);
    const code = forceCode !== undefined ? forceCode : localCurrency(trip, entries);
    if (!code) return dualHTML(fmtBase(trip, b), '');
    const m = sumIn(trip, entries, code);
    const main = `${fmtMoney(m.total, code)}${m.missing.size ? '*' : ''}`;
    return dualHTML(main, b.missing.size && !b.total ? '' : fmtBase(trip, b));
  }
  // An RM amount also shown in a local currency (e.g. what's left of the budget)
  function dualStackBase(trip, baseAmount, code, cls) {
    const r = code ? rateOf(trip, code) : 0;
    const rm = fmtMoney(baseAmount, trip.base, true);
    return r ? dualHTML(fmtMoney(baseAmount / r, code), rm, cls) : dualHTML(rm, '', cls);
  }
  const itemFees = (items) => items.filter((it) => it.status !== 'skipped').flatMap((it) => it.fees);
  const STATUS = { done: { icon: '✓', label: 'Done' }, skipped: { icon: '✕', label: 'Didn’t happen' } };
  // "✓ 3/5 done" for a day (skipped ones are left out of the count)
  function dayProgress(items) {
    const planned = items.filter((it) => it.status !== 'skipped');
    const done = planned.filter((it) => it.status === 'done').length;
    const skipped = items.length - planned.length;
    return { done, total: planned.length, skipped };
  }
  // Tick / skip buttons; tapping the active one again puts it back to planned
  const statusButtons = (it) => `<span class="status-btns" role="group" aria-label="Status">
      <button type="button" class="st-done ${it.status === 'done' ? 'on' : ''}" data-status="done" aria-pressed="${it.status === 'done'}" aria-label="Mark as done">✓</button>
      <button type="button" class="st-skip ${it.status === 'skipped' ? 'on' : ''}" data-status="skipped" aria-pressed="${it.status === 'skipped'}" aria-label="Mark as didn't happen">✕</button>
    </span>`;
  const tripFees = (trip) => trip.days.flatMap((d) => itemFees(d.items));
  const tripSpend = (trip) => trip.days.flatMap((d) => d.spend);
  function tripCurrencies(trip) {
    const set = new Set([trip.currency, ...Object.keys(trip.rates)]);
    tripFees(trip).forEach((f) => set.add(f.currency));
    [...tripSpend(trip), ...trip.costs, ...trip.allocs].forEach((s) => set.add(s.currency));
    set.delete(trip.base);
    return [...set].filter(Boolean);
  }
  function curOptions(trip, selected) {
    const mine = [trip.currency, trip.base, ...tripCurrencies(trip)].filter((c, i, a) => c && a.indexOf(c) === i);
    const opt = (c) => `<option value="${c}" ${c === selected ? 'selected' : ''}>${c}</option>`;
    const rest = CURRENCIES.map(([c]) => c).filter((c) => !mine.includes(c));
    return trip
      ? `<optgroup label="This trip">${mine.map(opt).join('')}</optgroup><optgroup label="All currencies">${rest.map(opt).join('')}</optgroup>`
      : CURRENCIES.map(([c]) => opt(c)).join('');
  }
  const allCurOptions = (selected) => CURRENCIES.map(([c, , name]) => `<option value="${c}" ${c === selected ? 'selected' : ''}>${c} — ${esc(name)}</option>`).join('');

  // Whole-trip estimate = trip costs + transport fees + budget allocations
  // (+ any daily spending beyond the allocations, e.g. activity tickets, meals)
  function tripTotals(trip) {
    const costs = sumBase(trip, trip.costs);
    const allocs = sumBase(trip, trip.allocs);
    const fees = sumBase(trip, tripFees(trip));
    const spent = sumBase(trip, tripSpend(trip));
    const missing = new Set([...costs.missing, ...allocs.missing, ...fees.missing]);
    const over = Math.max(0, spent.total - allocs.total);
    [...spent.missing].forEach((c) => missing.add(c));
    return { costs, allocs, fees, spent, over, total: { total: costs.total + allocs.total + fees.total + over, missing } };
  }

  function byPerson(trip, list) {
    const map = new Map();
    list.forEach((s) => {
      const who = s.paidBy.trim() || 'Unassigned';
      const v = toBase(trip, s.amount, s.currency);
      const cur = map.get(who) || { total: 0, missing: new Set() };
      if (v == null) cur.missing.add(s.currency); else cur.total += v;
      map.set(who, cur);
    });
    return [...map.entries()].sort((a, b) => b[1].total - a[1].total);
  }
  function knownPayers(trip) {
    const count = new Map();
    [...tripSpend(trip), ...trip.costs].forEach((s) => { const p = s.paidBy.trim(); if (p) count.set(p, (count.get(p) || 0) + 1); });
    trip.allocs.forEach((a) => { const p = (a.forWho || '').trim(); if (p) count.set(p, (count.get(p) || 0) + 1); });
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p);
  }

  function dayDate(trip, i) {
    if (!trip.startDate) return null;
    const d = new Date(trip.startDate + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return null;
    d.setDate(d.getDate() + i);
    return d;
  }
  // Which day of the trip is today (index), or before / after the trip
  function tripTiming(trip) {
    const start = dayDate(trip, 0);
    if (!start) return { state: 'undated', index: -1 };
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((today - start) / 86400000);
    if (diff < 0) return { state: 'upcoming', index: -1, daysToGo: -diff };
    if (diff < trip.days.length) return { state: 'ongoing', index: diff };
    return { state: 'ended', index: -1 };
  }
  const fmtDate = (d, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => (d ? d.toLocaleDateString(undefined, opts) : '');
  const tripItems = (trip) => trip.days.flatMap((d) => d.items);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function sortItems(items) {
    // Items with a time are sorted by time; items without keep their order at the end.
    return items
      .map((it, i) => ({ it, i }))
      .sort((a, b) => {
        if (a.it.time && b.it.time) return a.it.time.localeCompare(b.it.time) || a.i - b.i;
        if (a.it.time) return -1;
        if (b.it.time) return 1;
        return a.i - b.i;
      })
      .map((x) => x.it);
  }

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function download(filename, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- Routing ----------
  const app = $('#app');

  // ---------- iPhone home-screen app with a short window ----------
  // With the see-through status bar, iOS can give the app a window shorter than the screen (by about the
  // status-bar height); nothing can be drawn below it. In that case the window doesn't reach the home
  // bar, so bottom-pinned things drop the home-bar spacing and sit as low as they can.
  // Only for iOS home-screen apps (navigator.standalone is iOS-only).
  function fitIosGap() {
    let gap = 0;
    if (navigator.standalone === true && window.screen) {
      const portrait = window.innerHeight > window.innerWidth;
      const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
      const diff = full - window.innerHeight;
      if (diff > 0 && diff < 100) gap = diff;
    }
    document.documentElement.style.setProperty('--ios-gap', `${gap}px`);
    // the window then stops above the home bar: drop the home-bar spacing, but never draw below the window
    document.documentElement.classList.toggle('ios-short', gap > 0);
  }
  fitIosGap();
  window.addEventListener('resize', fitIosGap);
  window.addEventListener('orientationchange', () => setTimeout(fitIosGap, 300));

  // ---------- Top bar always on screen (fixed), page padded by its height ----------
  const barSizer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitTopbar()) : null;
  function fitTopbar() {
    const bar = app.querySelector('.topbar');
    app.style.paddingTop = bar ? `${bar.offsetHeight}px` : '';
    app.style.setProperty('--topbar-h', bar ? `${bar.offsetHeight}px` : '0px'); // laptop layout: sticky table header sits under it
  }
  new MutationObserver(() => {
    const bar = app.querySelector(':scope > .topbar');
    if (bar && !bar.dataset.sized) { bar.dataset.sized = '1'; if (barSizer) barSizer.observe(bar); fitTopbar(); }
  }).observe(app, { childList: true });

  function route() {
    const m = location.hash.match(/^#\/trip\/([\w-]+)/);
    const trip = m && db.trips.find((t) => t.id === m[1]);
    if (trip) renderTrip(trip);
    else renderHome();
  }
  window.addEventListener('hashchange', route);
  if (window.matchMedia) {
    const mq = window.matchMedia(WIDE_QUERY);
    const onWide = () => { if (!document.querySelector('dialog[open]')) route(); };
    if (mq.addEventListener) mq.addEventListener('change', onWide); else if (mq.addListener) mq.addListener(onWide);
  }

  // ---------- Opening a trip: the tapped card lifts up, then the trip page slides in from the right ----------
  // ‹ slides the trip page back out and the card settles back into the list.
  // The slide uses the browser's View Transitions; phones without them slide just the page content.
  // Turned off when the phone's "Reduce motion" setting is on.
  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const LIFT_MS = 190;
  let homeScroll = 0;
  let navBusy = false;
  function navigateTrip(hash, tripId, dir) {
    if (navBusy) return;
    if (dir === 'open') homeScroll = window.scrollY;
    if (reduceMotion.matches || document.querySelector('dialog[open]')) { location.hash = hash; return; }
    const root = document.documentElement;
    const card = () => app.querySelector(`.trip-card[data-trip="${tripId}"]`);
    const show = () => {
      history.pushState(null, '', hash); // no hashchange event, so we render here ourselves
      route();
      window.scrollTo(0, dir === 'open' ? 0 : homeScroll);
      if (dir === 'close') card()?.classList.add('lifted'); // comes back lifted, then settles
    };
    const settle = () => { const c = card(); if (c) requestAnimationFrame(() => c.classList.remove('lifted')); };
    const slide = () => {
      if (!document.startViewTransition) {
        show();
        app.dataset.slide = dir === 'open' ? 'left' : 'right';
        clearTimeout(navigateTrip.t);
        navigateTrip.t = setTimeout(() => { delete app.dataset.slide; settle(); navBusy = false; }, 260);
        return;
      }
      root.classList.add('vt-' + dir);
      const vt = document.startViewTransition(show);
      vt.finished.catch(() => {}).then(() => { root.classList.remove('vt-' + dir); settle(); navBusy = false; });
    };
    navBusy = true;
    if (dir === 'open') { card()?.classList.add('lifted'); setTimeout(slide, LIFT_MS); } else slide();
  }

  // ---------- Swipe left / right between Overview and the days ----------
  // Swipes that start on things that scroll sideways themselves (cards, day tabs, the sheet table,
  // chip rows) or on form fields are left alone. Near the left edge is left to the phone's own back gesture.
  const SWIPE_IGNORE = '.trip-map, .deck, .day-tabs, .table-wrap, .chips, .suggest, .seg, .menu, input, select, textarea, dialog';
  function goToDay(trip, idx, dir) {
    ui.dayIndex[trip.id] = idx;
    renderTrip(trip);
    window.scrollTo(0, 0);
    app.dataset.slide = dir;
    clearTimeout(goToDay.t);
    goToDay.t = setTimeout(() => { delete app.dataset.slide; }, 320);
  }
  (() => {
    let start = null;
    app.addEventListener('touchstart', (e) => {
      start = null;
      if (e.touches.length !== 1 || !location.hash.startsWith('#/trip/')) return;
      const tch = e.touches[0];
      if (tch.clientX < 24 || e.target.closest(SWIPE_IGNORE)) return;
      start = { x: tch.clientX, y: tch.clientY, t: Date.now() };
    }, { passive: true });
    app.addEventListener('touchend', (e) => {
      if (!start || document.querySelector('dialog[open]')) { start = null; return; }
      const tch = e.changedTouches[0];
      const dx = tch.clientX - start.x; const dy = tch.clientY - start.y; const quick = Date.now() - start.t < 800;
      start = null;
      // clearly sideways, long enough, and not a slow drag
      if (!quick || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const m = location.hash.match(/^#\/trip\/([\w-]+)/);
      const trip = m && db.trips.find((t) => t.id === m[1]);
      if (!trip) return;
      if (e.target.closest('.trip-map')) return;
      const order = [-1, -2, ...trip.days.map((d, i) => i)]; // Overview, Map, Day 1, Day 2 …
      const cur = Math.min(ui.dayIndex[trip.id] ?? -1, trip.days.length - 1);
      const at = Math.max(0, order.indexOf(cur));
      const next = order[Math.max(0, Math.min(order.length - 1, at + (dx < 0 ? 1 : -1)))];
      if (next !== cur) goToDay(trip, next, dx < 0 ? 'left' : 'right');
    }, { passive: true });
    app.addEventListener('touchcancel', () => { start = null; }, { passive: true });
  })();

  // ---------- Home ----------
  function renderHome() {
    document.title = 'Swipe Itinerary';
    document.body.classList.add('page-home'); // white page, black trip cards
    document.onkeydown = null;
    // Newest trip date first; trips without a start date yet (still being planned) on top
    // templates are not listed here; they're picked from the + button
    const trips = db.trips.filter((t) => !t.isTemplate)
      .map((t, i) => ({ t, i, d: t.startDate || '' }))
      .sort((a, b) => (!a.d && !b.d ? a.i - b.i : !a.d ? -1 : !b.d ? 1 : b.d.localeCompare(a.d) || a.i - b.i))
      .map((x) => x.t);
    app.innerHTML = `
      <header class="topbar">
        <h1>My Trips</h1>
        <button class="icon-btn" id="homeMenu" aria-label="More">⋯</button>
      </header>
      <div id="syncBar">${syncBarHTML()}</div>
      ${trips.length ? `
        <ul class="trip-list">
          ${trips.map((t) => {
            const start = dayDate(t, 0);
            const end = dayDate(t, t.days.length - 1);
            const spend = tripSpend(t);
            const when = tripTiming(t);
            return `<li><button class="trip-card ${when.state} ${t.members.length > 1 ? 'has-shared' : ''}" data-trip="${t.id}">
              ${when.state === 'ended' ? '<span class="stamp" aria-label="Trip completed">✓ Completed</span>' : ''}
              <h3>${esc(t.name)}</h3>
              ${when.state === 'ongoing' ? `<span class="now-badge">● Today · Day ${when.index + 1}</span>`
                : when.state === 'upcoming' && when.daysToGo <= 30 ? `<span class="soon-badge">In ${plural(when.daysToGo, 'day', 'days')}</span>` : ''}
              <div class="meta">
                ${start ? `<span>📅 ${esc(fmtDate(start, { day: 'numeric', month: 'short' }))}${t.days.length > 1 ? ' – ' + esc(fmtDate(end, { day: 'numeric', month: 'short', year: 'numeric' })) : ''}</span>` : ''}
                <span>🗓 ${plural(t.days.length, 'day', 'days')}</span>
              </div>
              <div class="meta money-row">
                <span title="Total">💰 <i class="lbl">Total </i><b>${esc(fmtBase(t, tripTotals(t).total))}</b></span>
                ${spend.length ? `<span title="Spent">💸 <i class="lbl">Spent </i><b>${esc(fmtBase(t, sumBase(t, spend)))}</b></span>` : ''}
              </div>
              ${t.members.length > 1 ? (() => {
                const others = otherMembers(t);
                return `<span class="shared-count" title="Shared with ${esc(others.join(', '))}" aria-label="Shared with ${plural(others.length, 'person', 'people')}">👥 ${others.length}</span>`;
              })() : ''}
            </button></li>`;
          }).join('')}
        </ul>` : `
        <div class="empty">
          <div class="big">🧳</div>
          <h2>No trips yet</h2>
          <p>Create a trip, add activities with time, transport, fares and remarks — then swipe through your day like flashcards and track what everyone spends.</p>
          <button class="btn primary" id="newTripEmpty">Create your first trip</button>
          <div style="height:12px"></div>
          <button class="btn" id="sampleTrip">Try a sample trip</button>
        </div>`}
      ${footerHTML()}
      <button class="add-bar" id="newTrip" aria-label="Add a trip"><span>+</span></button>
    `;
    app.querySelectorAll('[data-trip]').forEach((b) => b.addEventListener('click', (e) => {
      const use = e.target.closest('[data-use-tpl]');
      if (use) { openTripDialog(null, db.trips.find((t) => t.id === use.dataset.useTpl)); return; }
      delete ui.dayIndex[b.dataset.trip]; // so the trip opens on today's day (or the Overview)
      navigateTrip(`#/trip/${b.dataset.trip}`, b.dataset.trip, 'open');
    }));
    $('#newTrip').addEventListener('click', openNewTripChooser);
    $('#newTripEmpty')?.addEventListener('click', openNewTripChooser);
    $('#sampleTrip')?.addEventListener('click', createSample);
    wireSyncBar();
    fitMoneyRows();
    $('#homeMenu').addEventListener('click', (e) => showMenu(e, [
      { label: `🏠 Home currency: ${homeCur()}`, fn: openHomeCurrencyDialog },
      { label: '🧪 Add sample trip', fn: createSample },
      { label: '⬇️ Back up all trips (JSON)', fn: exportJSON },
      { label: '⬆️ Restore from backup', fn: () => $('#importFile').click() },
      { label: '🔄 Update app to latest version', fn: updateApp },
    ]));
  }

  // Keep Total and Spent on one line: on narrow phones drop the words, keep the 💰 / 💸 icons
  function fitMoneyRows() {
    app.querySelectorAll('.money-row').forEach((row) => {
      row.classList.remove('compact');
      const tops = () => new Set([...row.children].map((c) => Math.round(c.getBoundingClientRect().top))).size;
      if (row.children.length > 1 && tops() > 1) row.classList.add('compact');
    });
  }
  window.addEventListener('resize', () => { if (app.querySelector('.money-row')) fitMoneyRows(); });

  // ---------- Trip ----------
  function renderTrip(trip) {
    document.title = `${trip.name} · Itinerary`;
    document.body.classList.remove('page-home');
    try {
      if (!localStorage.getItem(STORE_KEY + '.swipeTip') && 'ontouchstart' in window) {
        localStorage.setItem(STORE_KEY + '.swipeTip', '1');
        setTimeout(() => toast('Tip: swipe left or right to go through the days'), 600);
      }
    } catch (e) { /* ignore */ }
    // -1 = the Overview dashboard (shown before Day 1, and opened first)
    const timing = tripTiming(trip);
    if (ui.dayIndex[trip.id] === undefined && timing.state === 'ongoing') ui.dayIndex[trip.id] = timing.index;
    const di = Math.min(ui.dayIndex[trip.id] ?? -1, trip.days.length - 1);
    ui.dayIndex[trip.id] = di;
    const T = tripTotals(trip);
    const chrome = `
      <header class="topbar">
        <button class="icon-btn" id="back" aria-label="Back">‹</button>
        <h1>${esc(trip.name)}<small>${trip.isTemplate ? '📑 Template · ' : ''}${plural(trip.days.length, 'day', 'days')} · total ≈ ${esc(fmtBase(trip, T.total))}</small></h1>
        <button class="icon-btn" id="tripMenu" aria-label="Trip options">⋯</button>
      </header>

      <nav class="day-tabs" id="dayTabs">
        <button class="day-tab overview ${di === -1 ? 'active' : ''}" data-day="-1">
          <b>📊 Overview</b>
          <span>Costs &amp; budget</span>
        </button>
        <button class="day-tab maptab ${di === -2 ? 'active' : ''}" data-day="-2">
          <b>🗺️ Map</b>
          <span>${(trip.spots || []).length ? plural(trip.spots.length, 'saved place', 'saved places') : 'Places & pins'}</span>
        </button>
        ${trip.days.map((d, i) => `
          <button class="day-tab ${i === di ? 'active' : ''} ${timing.state === 'ongoing' && timing.index === i ? 'today' : ''}" data-day="${i}">
            <b>Day ${i + 1}${timing.state === 'ongoing' && timing.index === i ? ' <i class="today-dot">Today</i>' : ''}</b>
            <span>${esc(fmtDate(dayDate(trip, i)) || d.title || plural(d.items.length, 'item', 'items'))}</span>
            ${(() => { // only shown in the laptop layout's day list
              const pr = dayProgress(d.items);
              return `<em class="rail-extra">${d.title ? `<span class="rail-title">${esc(d.title)}</span>` : ''}<span class="rail-progress">${pr.total ? `✓ ${pr.done}/${pr.total} done` : plural(d.items.length, 'activity', 'activities')}</span>${pr.total ? `<i class="rail-meter"><i style="width:${(pr.done / pr.total) * 100}%"></i></i>` : ''}</em>`;
            })()}
          </button>`).join('')}
        <button class="day-tab add" id="addDay" aria-label="Add day">+</button>
      </nav>`;
    autoFillRates(trip).then((got) => {
      if (got.length && location.hash === `#/trip/${trip.id}`) { renderTrip(trip); toast(`💱 Got today's rate for ${got.join(', ')}`); }
    });
    // (templates get a short note under the tabs explaining what they are)
    if (di === -1) { renderOverview(trip, chrome, T); return; }
    if (di === -2) { renderMapTab(trip, chrome); return; }
    const day = trip.days[di];
    day.items = sortItems(day.items);
    const items = day.items;
    const date = dayDate(trip, di);

    app.innerHTML = `
      ${chrome}

      <div class="trip-main">
      <div class="toolbar">
        <div class="day-title">
          <div class="dt-row">
            <span class="dt-text">${esc(day.title || (date ? fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' }) : `Day ${di + 1}`))}</span>
            <button id="editDay" aria-label="Edit day">✎</button>
          </div>
          ${(() => { const pr = dayProgress(items); return items.length ? `<small class="day-progress">✓ ${pr.done}/${pr.total} done${pr.skipped ? ` · ✕ ${pr.skipped} didn’t happen` : ''}</small>` : ''; })()}
        </div>
        <div class="seg" role="tablist">
          <button class="${ui.view === 'cards' ? 'on' : ''}" data-view="cards">Cards</button>
          <button class="${ui.view === 'sheet' ? 'on' : ''}" data-view="sheet">Sheet</button>
          <button class="${ui.view === 'map' ? 'on' : ''}" data-view="map">Map</button>
        </div>
      </div>

      ${ui.view === 'cards' ? cardsHTML(trip, day, items) : ui.view === 'map' ? dayMapHTML(trip, di, items) : sheetHTML(trip, items)}
      </div>

      <div class="trip-side">${spendHTML(trip, day)}</div>
      ${footerHTML()}

      <button class="fab" id="addItem" aria-label="Add activity">+</button>
    `;

    wireTripChrome(trip, di);
    $('#editDay').addEventListener('click', () => openDayDialog(trip, di));
    app.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
      ui.view = b.dataset.view;
      try { localStorage.setItem(STORE_KEY + '.view', ui.view); } catch (e) { /* ignore */ }
      renderTrip(trip);
    }));
    $('#addItem').addEventListener('click', () => openItemDialog(trip, day));

    // Spending
    app.querySelectorAll('[data-spend]').forEach((b) => b.addEventListener('click', () => {
      openSpendDialog(trip, day, day.spend.find((s) => s.id === b.dataset.spend));
    }));
    $('#addSpend').addEventListener('click', () => openSpendDialog(trip, day));
    $('#spendRates').addEventListener('click', () => openRatesDialog(trip));

    document.onkeydown = null;
    if (ui.view === 'cards') wireDeck(trip, day, items);
    else if (ui.view === 'map') wireDayMap(trip, di, day, items);
    else {
      app.querySelectorAll('tr[data-item]').forEach((tr) => tr.addEventListener('click', (e) => {
        if (e.target.closest('a[href]')) return; // 📍 opens the map
        const it = items.find((x) => x.id === tr.dataset.item);
        // one box per row: planned → ✓ done → ✕ didn't happen → planned …
        if (e.target.closest('[data-cycle]')) { setStatus(trip, it, { '': 'done', done: 'skipped', skipped: '' }[it.status || ''], true); return; }
        openItemDialog(trip, day, it);
      }));
      $('#sheetAdd')?.addEventListener('click', () => openItemDialog(trip, day));
    }
  }

  // ---------- 🗺️ Built-in map: the itinerary's pinned places ----------
  const DAY_COLORS = ['#0ea5e9', '#f97316', '#a855f7', '#22c55e', '#ef4444', '#eab308', '#ec4899', '#14b8a6', '#6366f1', '#84cc16'];
  const dayColor = (i) => DAY_COLORS[i % DAY_COLORS.length];
  const pinned = (it) => it.place && it.place.lat != null;
  const DARK_MAP = [
    { elementType: 'geometry', stylers: [{ color: '#1d2a26' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#1d2a26' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#8fa39d' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#33443f' }] },
    { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#a9b8b3' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f2a33' }] },
    { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#22302c' }] },
    { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1e3a2f' }] },
    { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#2b3a36' }] },
  ];

  function dayMapHTML(trip, di, items) {
    const any = items.some(pinned);
    return `
      <div class="map-view">
        ${any ? '<div class="trip-map" id="dayMap"><div class="map-msg">Loading map…</div></div>'
          : `<div class="map-empty">🗺️ No places pinned on this day yet.<br><small>Edit an activity and search a 📍 Place to see it here.</small></div>`}
        <ol class="map-stops">
          ${items.map((it, i) => `<li><button type="button" class="map-stop ${pinned(it) ? '' : 'nopin'} ${it.status}" data-stop="${it.id}">
            <i class="stop-no" style="--pin:${pinned(it) ? dayColor(di) : 'var(--line)'}">${i + 1}</i>
            <span class="stop-what"><b>${esc(it.activity)}</b><small>${it.time ? esc(fmtTime(it.time)) + ' · ' : ''}${it.place ? esc(it.place.name) + (pinned(it) ? '' : ' (not on the map)') : 'No place yet — tap to add'}</small></span>
          </button></li>`).join('')}
        </ol>
      </div>`;
  }
  // Pins are small HTML buttons drawn on the map (numbered, coloured by day)
  let PinOverlay = null;
  function pinClass(OverlayView, LatLng) {
    if (PinOverlay) return PinOverlay;
    PinOverlay = class extends OverlayView {
      constructor(pos, label, color, onTap, kind) {
        super();
        this.pos = pos;
        this.el = document.createElement('button');
        this.el.type = 'button';
        this.el.className = `map-pin ${kind === 'spot' ? 'spot' : ''}`;
        this.el.style.setProperty('--pin', color);
        this.el.innerHTML = `<span>${esc(label)}</span>`;
        this.el.addEventListener('click', (e) => { e.stopPropagation(); onTap(); });
        OverlayView.preventMapHitsAndGesturesFrom(this.el);
      }
      onAdd() { this.getPanes().overlayMouseTarget.appendChild(this.el); }
      draw() {
        const pt = this.getProjection().fromLatLngToDivPixel(new LatLng(this.pos));
        if (pt) { this.el.style.left = `${pt.x}px`; this.el.style.top = `${pt.y}px`; }
      }
      onRemove() { this.el.remove(); }
    };
    return PinOverlay;
  }

  // stops: [{ id, lat, lng, label, color, title, sub, place, line, group, kind, note }]
  // line: stops with the same key are joined in order; group: can be hidden with filter(); kind 'spot' = saved place (emoji pin)
  async function drawMap(el, stops, onEdit, opts = {}) {
    try {
      await loadMaps();
      const { Map, InfoWindow, Polyline, OverlayView } = await google.maps.importLibrary('maps');
      const { LatLng, LatLngBounds, Size } = await google.maps.importLibrary('core');
      if (!el.isConnected) return null; // page changed while loading
      el.innerHTML = '';
      const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const map = new Map(el, {
        disableDefaultUI: true, zoomControl: true, fullscreenControl: true, gestureHandling: 'greedy', clickableIcons: false,
        ...(dark ? { styles: DARK_MAP, backgroundColor: '#1d2a26' } : {}),
      });
      // no header row / ✕ (it showed up as an empty strip); tapping the map or another pin closes the pop-up
      const info = new InfoWindow({ headerDisabled: true, minWidth: 190 });
      map.addListener('click', () => info.close());
      // …and so does a tap anywhere else on the page (but not the list rows that open it)
      const outside = (e) => {
        if (!el.isConnected) { document.removeEventListener('click', outside, true); return; }
        if (!e.target.closest('.map-info, .map-pin, [data-spot], [data-stop], [data-map-item]')) info.close();
      };
      document.addEventListener('click', outside, true);
      const Pin = pinClass(OverlayView, LatLng);
      const open = (s) => {
        const box = document.createElement('div');
        box.className = 'map-info';
        box.innerHTML = `<small style="color:${s.kind === 'spot' ? '#5b6b67' : s.color}">${esc(s.sub)}</small><b>${esc(s.title)}</b>
          ${s.kind === 'spot' ? (s.note ? `<span class="mi-place">${esc(s.note)}</span>` : '') : `<span class="mi-place">📍 ${esc(s.place.name)}</span>`}
          <span class="mi-actions"><a href="${esc(mapsUrl(s.place))}" target="_blank" rel="noopener">Directions ↗</a>${onEdit ? '<button type="button" class="mi-edit">Edit</button>' : ''}</span>`;
        box.querySelector('.mi-edit')?.addEventListener('click', () => { info.close(); onEdit(s); });
        info.setContent(box);
        info.setPosition({ lat: s.lat, lng: s.lng });
        info.setOptions({ pixelOffset: new Size(0, -30) });
        info.open({ map });
      };
      const pins = stops.map((s) => { const pin = new Pin({ lat: s.lat, lng: s.lng }, s.label, s.color, () => open(s), s.kind); pin.setMap(map); return { s, pin }; });
      // a line through each day's stops, in order
      const lines = {};
      stops.filter((s) => s.line).forEach((s) => { (lines[s.line] = lines[s.line] || { color: s.color, group: s.group, path: [] }).path.push({ lat: s.lat, lng: s.lng }); });
      const polys = Object.values(lines).filter((l) => l.path.length > 1).map((l) => ({ group: l.group, line: new Polyline({
        map, path: l.path, strokeColor: l.color, strokeOpacity: 0.75, strokeWeight: 3, clickable: false,
      }) }));
      const fit = (list) => {
        if (!list.length) return;
        if (list.length === 1) { map.setCenter({ lat: list[0].lat, lng: list[0].lng }); map.setZoom(15); return; }
        const b = new LatLngBounds();
        list.forEach((s) => b.extend({ lat: s.lat, lng: s.lng }));
        map.fitBounds(b, 48);
      };
      let hidden = opts.hidden || new Set();
      const apply = () => {
        pins.forEach(({ s, pin }) => pin.setMap(hidden.has(s.group) ? null : map));
        polys.forEach((p) => p.line.setMap(hidden.has(p.group) ? null : map));
      };
      apply();
      const shown = stops.filter((s) => !hidden.has(s.group));
      fit(shown.length ? shown : stops);
      return {
        map,
        focus(id) { const s = stops.find((x) => x.id === id); if (s) { map.panTo({ lat: s.lat, lng: s.lng }); if (map.getZoom() < 14) map.setZoom(15); open(s); } },
        filter(h) { hidden = h; info.close(); apply(); },
      };
    } catch (err) {
      if (el.isConnected) el.innerHTML = `<div class="map-msg">${esc(mapsBroken || 'The map can\'t load right now (offline?).')}</div>`;
      return null;
    }
  }

  function wireDayMap(trip, di, day, items) {
    const el = $('#dayMap');
    const focusId = ui.mapFocus; ui.mapFocus = null;
    const stops = items.map((it, i) => (pinned(it) ? {
      id: it.id, lat: it.place.lat, lng: it.place.lng, label: String(i + 1), color: dayColor(di), line: 'day',
      title: it.activity, sub: `Stop ${i + 1}${it.time ? ' · ' + fmtTime(it.time) : ''}`, place: it.place,
    } : null)).filter(Boolean);
    const ready = el ? drawMap(el, stops, (s) => openItemDialog(trip, day, items.find((x) => x.id === s.id))) : Promise.resolve(null);
    ready.then((m) => { if (m && focusId) m.focus(focusId); });
    app.querySelectorAll('[data-stop]').forEach((b) => b.addEventListener('click', () => {
      const it = items.find((x) => x.id === b.dataset.stop);
      if (!pinned(it)) { openItemDialog(trip, day, it); return; }
      ready.then((m) => { if (m) { m.focus(it.id); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } });
    }));
  }
  // ---------- 🗺️ Map tab: the itinerary's places + saved places (food, shopping, attractions…) ----------
  function renderMapTab(trip, chrome) {
    const spots = [...(trip.spots || [])].sort((a, b) => catOrder(trip, a.cat) - catOrder(trip, b.cat));
    const itinDays = trip.days.map((d, i) => ({ i, n: d.items.filter(pinned).length })).filter((x) => x.n);
    const itinN = itinDays.reduce((n, x) => n + x.n, 0);
    const hidden = ui.mapHidden[trip.id] || (ui.mapHidden[trip.id] = new Set());
    const known = new Set(spotCats(trip).map((c) => c.id));
    const cats = [...spotCats(trip), ...[...new Set(spots.map((x) => x.cat))].filter((id) => !known.has(id)).map((id) => spotCat(trip, id))]
      .map((c) => ({ ...c, n: spots.filter((x) => x.cat === c.id).length })).filter((c) => c.n);
    const onMap = itinN + spots.filter((x) => x.lat != null).length;
    app.innerHTML = `
      ${chrome}
      <div class="trip-main map-main">
        ${onMap ? `<div class="map-filters chips" id="mapFilters">
          ${itinN ? `<button type="button" class="chip ${hidden.has('itin') ? '' : 'on'}" data-filter="itin">🗓 Itinerary <i>${itinN}</i></button>` : ''}
          ${cats.map((c) => `<button type="button" class="chip ${hidden.has(c.id) ? '' : 'on'}" data-filter="${c.id}">${c.icon} ${esc(c.label)} <i>${c.n}</i></button>`).join('')}
        </div>
        <div class="trip-map big" id="tripMap"><div class="map-msg">Loading map…</div></div>
        ${itinDays.length ? `<div class="map-legend">${itinDays.map((x) => `<button type="button" data-goday="${x.i}"><i style="background:${dayColor(x.i)}"></i>Day ${x.i + 1}</button>`).join('')}</div>` : ''}`
        : `<div class="map-empty">🗺️ Nothing on the map yet.<br><small>Save places you might visit with “+ Save a place”, or add a 📍 Place when editing an activity.</small></div>`}
        <section class="spend spots">
          <div class="spend-head"><h2>📌 Saved places</h2><button type="button" class="icon-btn head-more" id="spotMenu" aria-label="Saved places options">⋯</button></div>
          <p class="spots-note">For reference — not in the itinerary</p>
          ${spots.length ? `<ul class="spend-list spot-list">${spots.map((x) => `<li class="${hidden.has(x.cat) ? 'dim' : ''}">
            <button type="button" class="spot-row" data-spot="${x.id}">
              <span class="spot-ic">${spotCat(trip, x.cat).icon}</span>
              <span class="what"><b>${esc(x.name)}</b><small>${esc(x.note || x.address || spotCat(trip, x.cat).label)}${x.lat == null ? ' · not on the map' : ''}</small></span>
            </button>
            <button type="button" class="row-more" data-spot-edit="${x.id}" aria-label="Edit ${esc(x.name)}">⋯</button></li>`).join('')}</ul>`
            : '<div class="spend-empty">Pin restaurants, shops and sights you might want to visit. They show on the map with their emoji, separate from the itinerary.</div>'}
          <button class="btn add-row-btn" id="addSpot">+ Save a place</button>
        </section>
      </div>
      ${footerHTML()}
      <button class="fab" id="addSpotFab" aria-label="Save a place">+</button>
    `;
    wireTripChrome(trip, -2);
    document.onkeydown = null;
    $('#addSpot').addEventListener('click', () => openSpotDialog(trip));
    $('#spotMenu').addEventListener('click', (e) => showMenu(e, [
      { label: '🏷️ Edit categories', fn: () => openSpotCatsDialog(trip) },
      { label: '＋ Save a place', fn: () => openSpotDialog(trip) },
    ]));
    $('#addSpotFab').addEventListener('click', () => openSpotDialog(trip));
    app.querySelectorAll('[data-spot-edit]').forEach((b) => b.addEventListener('click', () => openSpotDialog(trip, spots.find((x) => x.id === b.dataset.spotEdit))));
    app.querySelectorAll('.map-legend [data-goday]').forEach((b) => b.addEventListener('click', () => {
      ui.dayIndex[trip.id] = Number(b.dataset.goday); renderTrip(trip); window.scrollTo(0, 0);
    }));
    const el = $('#tripMap');
    const stops = [
      ...trip.days.flatMap((d, di) => d.items.map((it, i) => (pinned(it) ? {
        id: it.id, lat: it.place.lat, lng: it.place.lng, label: String(i + 1), color: dayColor(di), line: `d${di}`, group: 'itin', di,
        title: it.activity, sub: `Day ${di + 1} · Stop ${i + 1}${it.time ? ' · ' + fmtTime(it.time) : ''}`, place: it.place,
      } : null)).filter(Boolean)),
      ...spots.filter((x) => x.lat != null).map((x) => ({
        id: x.id, lat: x.lat, lng: x.lng, label: spotCat(trip, x.cat).icon, color: '#fff', group: x.cat, kind: 'spot',
        title: x.name, sub: `${spotCat(trip, x.cat).icon} ${spotCat(trip, x.cat).label}`, note: x.note, place: spotPlace(x),
      })),
    ];
    const ready = el ? drawMap(el, stops, (st) => {
      if (st.kind === 'spot') openSpotDialog(trip, spots.find((x) => x.id === st.id));
      else openItemDialog(trip, trip.days[st.di], trip.days[st.di].items.find((x) => x.id === st.id));
    }, { hidden }) : Promise.resolve(null);
    // filter chips: show / hide the itinerary or a category
    app.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => {
      const g = b.dataset.filter;
      if (hidden.has(g)) hidden.delete(g); else hidden.add(g);
      b.classList.toggle('on', !hidden.has(g));
      app.querySelectorAll('[data-spot]').forEach((r) => {
        const sp = spots.find((x) => x.id === r.dataset.spot);
        r.parentElement.classList.toggle('dim', hidden.has(sp.cat));
      });
      ready.then((m) => m && m.filter(hidden));
    }));
    app.querySelectorAll('[data-spot]').forEach((b) => b.addEventListener('click', () => {
      const sp = spots.find((x) => x.id === b.dataset.spot);
      if (sp.lat == null || !el) { openSpotDialog(trip, sp); return; }
      if (hidden.has(sp.cat)) app.querySelector(`[data-filter="${sp.cat}"]`)?.click(); // show its category again
      ready.then((m) => { if (m) { m.focus(sp.id); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } });
    }));
  }

  // "Save a place" form (Map tab)
  const spotDialog = $('#spotDialog');
  const spotForm = $('#spotForm');
  let spotCtx = null;
  let spotCatSel = 'food';
  const spotPicker = makePlacePicker(
    { input: 'spotInput', suggest: 'spotSuggest', picked: 'spotPicked', name: 'spotName', addr: 'spotAddr', map: 'spotMap', canvas: 'spotCanvas', hint: 'spotHint', clear: 'spotClear' },
  );
  function renderSpotCats() {
    $('#spotCats').innerHTML = spotCats(spotCtx.trip).map((c) => `<button type="button" class="chip ${c.id === spotCatSel ? 'on' : ''}" data-spotcat="${c.id}">${c.icon} ${esc(c.label)}</button>`).join('');
  }
  $('#spotCats').addEventListener('click', (e) => {
    const b = e.target.closest('[data-spotcat]');
    if (b) { spotCatSel = b.dataset.spotcat; renderSpotCats(); }
  });
  function openSpotDialog(trip, spot) {
    spotCtx = { trip, spot };
    spotForm.reset();
    const ids = spotCats(trip).map((c) => c.id);
    spotCatSel = spot?.cat || (ids.includes(ui.lastSpotCat) ? ui.lastSpotCat : ids[0]);
    renderSpotCats();
    $('#spotTitle').textContent = spot ? 'Edit saved place' : 'Save a place';
    $('#spotDelete').style.display = spot ? '' : 'none';
    spotForm.elements.note.value = spot?.note || '';
    spotDialog.showModal();
    spotPicker.open(spot ? spotPlace(spot) : null, { trip, day: null });
    spotDialog.scrollTop = 0;
    if (!spot) setTimeout(() => spotPicker.focus(), 50);
  }
  spotForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const { trip, spot } = spotCtx;
    const pl = spotPicker.value();
    if (!pl) { toast('Search or type a place first'); spotPicker.focus(); return; }
    const data = { name: pl.name, address: pl.address, lat: pl.lat, lng: pl.lng, placeId: pl.id, cat: spotCatSel, note: spotForm.elements.note.value.trim() };
    ui.lastSpotCat = spotCatSel;
    const list = trip.spots || (trip.spots = []);
    const live = spot && list.find((x) => x.id === spot.id);
    if (live) Object.assign(live, data); else list.push({ id: uid(), ...data });
    save();
    spotDialog.close();
    renderTrip(trip);
    toast(`${spotCat(trip, spotCatSel).icon} ${live ? 'Saved' : 'Place saved'}`);
  });
  $('#spotCancel').addEventListener('click', () => spotDialog.close());
  $('#spotCatsEdit').addEventListener('click', () => openSpotCatsDialog(spotCtx.trip));

  // 🏷️ Edit the trip's saved-place categories: emoji + name, add, move up, delete
  function openSpotCatsDialog(trip) {
    const spots = trip.spots || [];
    let draft = spotCats(trip).map((c) => ({ ...c }));
    const count = (id) => spots.filter((x) => x.cat === id).length;
    const dlg = popupSheet(`
      <h2>🏷️ Place categories</h2>
      <p class="muted-note">Tap an emoji to change it. Categories are shared with everyone on this trip.</p>
      <div class="cat-rows" id="catRows"></div>
      <button type="button" class="btn small dashed" data-act="add">+ Add category</button>
      <div class="sheet-actions">
        <button type="button" class="btn ghost" data-act="reset">Reset to default</button>
        <span class="spacer"></span>
        <button type="button" class="btn ghost" data-act="cancel">Cancel</button>
        <button type="button" class="btn primary" data-act="save">Save</button>
      </div>`, (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      readRows();
      const i = Number(b.dataset.i);
      const act = b.dataset.act;
      if (act === 'add') {
        draft.push({ id: uid(), icon: '📌', label: '' });
        paint();
        dlg.querySelector('.cat-row:last-child .cat-name').focus();
      } else if (act === 'up' && i > 0) {
        [draft[i - 1], draft[i]] = [draft[i], draft[i - 1]]; paint();
      } else if (act === 'del') {
        if (draft.length < 2) { toast('Keep at least one category'); return; }
        const n = count(draft[i].id);
        const to = draft.find((c, k) => k !== i);
        if (n && !confirm(`${plural(n, 'saved place uses', 'saved places use')} “${draft[i].label}”. ${n > 1 ? 'They' : 'It'} will move to “${to.label}”.`)) return;
        draft.splice(i, 1); paint();
      } else if (act === 'reset') {
        if (!confirm('Go back to the default categories? Places in removed categories move to the first one.')) return;
        draft = SPOT_CATS.map((c) => ({ ...c })); paint();
      } else if (act === 'cancel') dlg.close();
      else if (act === 'save') {
        const list = draft.map((c) => ({ id: c.id, icon: firstGrapheme(c.icon) || '📌', label: c.label.trim().slice(0, 40) }))
          .filter((c) => c.label || count(c.id))
          .map((c) => ({ ...c, label: c.label || 'Category' }));
        if (!list.length) { toast('Keep at least one category'); return; }
        const ids = new Set(list.map((c) => c.id));
        spots.forEach((x) => { if (!ids.has(x.cat)) x.cat = list[0].id; }); // places of removed categories
        if (JSON.stringify(list) === JSON.stringify(SPOT_CATS)) delete trip.spotCats; else trip.spotCats = list;
        save();
        dlg.close();
        renderTrip(trip);
        if (spotDialog.open) renderSpotCats();
        toast('🏷️ Categories saved');
      }
    });
    dlg.classList.add('cats-dialog');
    function readRows() {
      dlg.querySelectorAll('.cat-row').forEach((r, k) => {
        draft[k].icon = r.querySelector('.cat-emoji').value;
        draft[k].label = r.querySelector('.cat-name').value;
      });
    }
    function paint() {
      dlg.querySelector('#catRows').innerHTML = draft.map((c, i) => `<div class="cat-row">
        <input class="cat-emoji" value="${esc(c.icon)}" aria-label="Emoji for ${esc(c.label || 'new category')}" autocomplete="off" />
        <input class="cat-name" value="${esc(c.label)}" placeholder="Name, e.g. Halal food" autocomplete="off" maxlength="40" />
        ${count(c.id) ? `<span class="cat-n" title="Saved places in this category">${count(c.id)}</span>` : ''}
        <button type="button" class="cat-btn" data-act="up" data-i="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button>
        <button type="button" class="cat-btn" data-act="del" data-i="${i}" aria-label="Delete category">🗑</button>
      </div>`).join('');
    }
    // the emoji box keeps one emoji: typing a new one replaces the old one
    dlg.addEventListener('input', (e) => {
      if (!e.target.classList.contains('cat-emoji')) return;
      const g = graphemes(e.target.value);
      if (g.length > 1) e.target.value = g[g.length - 1];
    });
    dlg.addEventListener('focusin', (e) => { if (e.target.classList.contains('cat-emoji')) e.target.select(); });
    paint();
  }
  $('#spotDelete').addEventListener('click', () => {
    const { trip, spot } = spotCtx;
    if (!confirm(`Remove "${spot.name}" from saved places?`)) return;
    trip.spots = (trip.spots || []).filter((x) => x.id !== spot.id);
    if (!trip.spots.length) delete trip.spots;
    save(); spotDialog.close(); renderTrip(trip);
    toast('Removed');
  });

  // 📍 on a card or sheet row: show it on the built-in map (Map view of that day)
  app.addEventListener('click', (e) => {
    const a = e.target.closest('[data-map-item]');
    if (!a) return;
    e.preventDefault();
    const m = location.hash.match(/^#\/trip\/([\w-]+)/);
    const trip = m && db.trips.find((t) => t.id === m[1]);
    if (!trip) return;
    ui.mapFocus = a.dataset.mapItem;
    ui.view = 'map'; // just for now; the saved Cards / Sheet choice comes back next time
    renderTrip(trip);
    window.scrollTo(0, 0);
  });

  function wireTripChrome(trip, di) {
    $('#back').addEventListener('click', () => { navigateTrip('#/', trip.id, 'close'); });
    // templates: a note under the tabs with a shortcut to start a trip from it
    if (trip.isTemplate && !app.querySelector('.tpl-banner')) {
      app.querySelector('.trip-main').insertAdjacentHTML('afterbegin', `<div class="tpl-banner">📑 This is a template — editing it doesn't change your trips.
        <button type="button" class="link-btn" id="useThisTpl">＋ Start a trip from it</button></div>`);
      $('#useThisTpl').addEventListener('click', () => openTripDialog(null, trip));
    }
    $('#tripMenu').addEventListener('click', (e) => showMenu(e, [
      ...(trip.isTemplate
        ? [{ label: '🆕 Start a new trip from this template', fn: () => openTripDialog(null, trip) }]
        : [{ label: '📑 Save as template', fn: () => saveAsTemplate(trip) }]),
      { label: trip.members.length > 1 ? '👥 Sharing…' : trip.isTemplate ? '👥 Share template' : '👥 Share trip', fn: () => openShareDialog(trip) },
      { label: trip.isTemplate ? '✎ Edit template details' : '✎ Edit trip details', fn: () => openTripDialog(trip) },
      { label: '💱 Currencies & exchange rates', fn: () => openRatesDialog(trip) },
      { label: '📊 Overview (costs & budget)', fn: () => { ui.dayIndex[trip.id] = -1; renderTrip(trip); } },
      { label: '🗺️ Map & saved places', fn: () => { ui.dayIndex[trip.id] = -2; renderTrip(trip); window.scrollTo(0, 0); } },
      { label: '💸 Spending summary (who paid)', fn: () => openSummary(trip) },
      ...(di >= 0 ? [{ label: '📋 Share / copy this day', fn: () => copyDay(trip, di) }] : []),
      { label: '⬇️ Back up trip (JSON)', fn: () => exportJSON(trip) },
      { label: '🔄 Update app to latest version', fn: updateApp },
      { label: trip.isTemplate ? '🗑 Delete template' : '🗑 Delete trip', fn: () => deleteTrip(trip), danger: true },
    ]));
    app.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => {
      ui.dayIndex[trip.id] = Number(b.dataset.day);
      renderTrip(trip);
    }));
    // keep the active tab visible
    app.querySelector('.day-tab.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    $('#addDay').addEventListener('click', () => {
      trip.days.push({ id: uid(), title: '', items: [], spend: [] });
      ui.dayIndex[trip.id] = trip.days.length - 1;
      save(); renderTrip(trip);
      toast(`Day ${trip.days.length} added`);
    });
  }

  // ---------- Overview dashboard ----------
  function moneyRow(trip, x, attr, sub, extra = '') {
    const v = toBase(trip, x.amount, x.currency);
    const c = catOf(x.category);
    return `<li class="${extra ? 'has-more' : ''}"><button class="spend-item" ${attr}="${x.id}">
      <span class="cat-ic" style="--accent:${c.color}">${c.icon}</span>
      <div class="what"><b>${esc(x.item)}</b><small>${sub}</small></div>
      <div class="amt"><b>${esc(fmtMoney(x.amount, x.currency))}</b>
        ${x.currency !== trip.base ? `<small>${v == null ? '<span class="warn">set rate</span>' : '≈ ' + esc(fmtMoney(v, trip.base, true))}</small>` : ''}</div>
    </button>${extra}</li>`;
  }

  // "₩ 30,000/day × 5 days × 2 people"
  function calcText(trip, calc, code) {
    const n = trip.days.length;
    return `${fmtMoney(calc.perDay, code)}/day × ${plural(n, 'day', 'days')}${calc.people > 1 ? ` × ${calc.people} people` : ''}`;
  }

  // How much of a spending goes to each allocation, in the spending's own currency
  function effectiveParts(s) {
    let rest = num(s.amount);
    return (s.parts || []).map((p) => {
      const amt = p.amount == null ? Math.max(0, rest) : Math.min(num(p.amount), Math.max(0, rest));
      rest -= amt;
      return { allocId: p.allocId, amount: amt };
    });
  }
  const partFor = (s, allocId) => effectiveParts(s).find((p) => p.allocId === allocId);
  // How much of an allocation is used by spending linked to it, in the allocation's own currency
  function allocUsage(trip, a, except) {
    const linked = tripSpend(trip).filter((s) => s !== except && partFor(s, a.id));
    const used = sumIn(trip, linked.map((s) => ({ amount: partFor(s, a.id).amount, currency: s.currency })), a.currency);
    return { linked, used: used.total, left: a.amount - used.total, missing: used.missing };
  }
  // Convert any amount into the allocation's currency (null if a rate is missing)
  function inCurrency(trip, amount, from, to) {
    if (from === to) return num(amount);
    const v = toBase(trip, amount, from); const r = rateOf(trip, to);
    return v == null || !r ? null : v / r;
  }
  const allocName = (a) => `${catOf(a.category).icon} ${a.item}${a.forWho ? ` · ${a.forWho}` : ''}`;
  function allocBalanceHTML(trip, a) {
    const u = allocUsage(trip, a);
    const pct = a.amount ? Math.min(100, (u.used / a.amount) * 100) : 0;
    const text = !u.linked.length ? `${esc(fmtMoney(a.amount, a.currency))} left · nothing taken yet`
      : u.left >= 0 ? `Used ${esc(fmtMoney(u.used, a.currency))} · <b>${esc(fmtMoney(u.left, a.currency))} left</b>`
        : `<b class="warn">Over by ${esc(fmtMoney(-u.left, a.currency))}</b> · used ${esc(fmtMoney(u.used, a.currency))}`;
    return `<span class="alloc-bal">${text}${u.missing.size ? ' <span class="warn">*</span>' : ''}</span>
      <span class="meter small"><i style="width:${pct}%" class="${u.left < 0 ? 'over' : ''}"></i></span>`;
  }

  // Allocations per person: what's set aside for them, and what they've paid in daily spending
  function allocPeopleHTML(trip, code) {
    const people = new Map(); // lower-case name -> { name, list }
    trip.allocs.forEach((a) => {
      if (!a.forWho) return;
      const key = a.forWho.toLowerCase();
      if (!people.has(key)) people.set(key, { name: a.forWho, list: [] });
      people.get(key).list.push(a);
    });
    if (!people.size) return '';
    const shared = trip.allocs.filter((a) => !a.forWho);
    return `<div class="alloc-people">
      ${[...people.values()].map((p) => {
        const paid = tripSpend(trip).filter((s) => s.paidBy.trim().toLowerCase() === p.name.toLowerCase());
        return `<div class="ap">
          <span class="who">🙋 ${esc(p.name)}<small>${esc(p.list.map((a) => catOf(a.category).label).filter((v, i, x) => x.indexOf(v) === i).join(', '))}</small>${paid.length ? `<small>paid ${esc(code ? fmtMoney(sumIn(trip, paid, code).total, code) : fmtBase(trip, sumBase(trip, paid)))} so far</small>` : ''}</span>
          ${dualStack(trip, p.list, code)}
        </div>`;
      }).join('')}
      ${shared.length ? `<div class="ap"><span class="who">👥 Shared<small>not for one person</small></span>${dualStack(trip, shared, code)}</div>` : ''}
    </div>`;
  }

  function renderOverview(trip, chrome, T) {
    const B = trip.base;
    const grand = T.total.total;
    const pct = (v) => (grand > 0 ? (v / grand) * 100 : 0);
    // Each part is shown in the currency it was entered in (e.g. ₩) with RM under it
    const segs = [
      { label: 'Trip costs', v: T.costs, color: '#0284c7', html: dualStack(trip, trip.costs) },
      { label: 'Transport fees (from days)', v: T.fees, color: '#14b8a6', html: dualStack(trip, tripFees(trip)) },
      { label: 'Budget allocations', v: T.allocs, color: '#f59e0b', html: dualStack(trip, trip.allocs) },
      ...(T.over > 0 ? [{ label: 'Spending over budget', v: { total: T.over, missing: new Set() }, color: '#ef4444',
        html: dualStackBase(trip, T.over, localCurrency(trip, tripSpend(trip))) }] : []),
    ];
    // The whole trip in the local currency too, e.g. "≈ ₩ 1,930,000"
    const tripCode = localCurrency(trip, [...trip.costs, ...tripFees(trip), ...trip.allocs, ...tripSpend(trip)]);
    const inLocal = (rm) => (tripCode && rateOf(trip, tripCode) ? fmtMoney(rm / rateOf(trip, tripCode), tripCode) : '');
    const left = T.allocs.total - T.spent.total;
    // Budget totals use one local currency throughout (e.g. ₩), alongside RM
    const budgetCode = localCurrency(trip, [...trip.allocs, ...tripSpend(trip)]);
    const n = trip.travellers;
    app.innerHTML = `
      ${chrome}

      <div class="trip-main ov-main">
      <section class="dash-hero">
        <div class="lbl">Estimated total trip cost</div>
        <div class="big">${esc(fmtBase(trip, T.total))}</div>
        ${inLocal(grand) ? `<div class="big-local">≈ ${esc(inLocal(grand))}</div>` : ''}
        <div class="pp">
          <span>≈ <b>${esc(fmtMoney(grand / n, B, true))}</b>${inLocal(grand / n) ? ` (${esc(inLocal(grand / n))})` : ''} per person</span>
          <span class="stepper" aria-label="Number of travellers">
            <button data-trav="-1" aria-label="Fewer travellers">−</button>
            <span>👥 ${n}</span>
            <button data-trav="1" aria-label="More travellers">+</button>
          </span>
        </div>
        <div class="bar">${segs.map((g) => `<i style="width:${pct(g.v.total)}%;background:${g.color}"></i>`).join('')}</div>
        <ul class="legend">
          ${segs.map((g) => `<li><i style="background:${g.color}"></i><span>${g.label}</span>${g.html}</li>`).join('')}
        </ul>
        ${T.total.missing.size ? `<div class="warn" style="font-size:.82rem;margin-top:6px">* No exchange rate yet for ${esc([...T.total.missing].join(', '))} — not counted. <button class="link-btn" id="dashRates">Set rates</button></div>` : ''}
      </section>

      <section class="spend">
        <div class="spend-head"><h2>✈️ Trip costs</h2><span class="muted-note">Flights, rentals, bookings…</span></div>
        ${trip.costs.length ? `<ul class="spend-list">${trip.costs.map((c) => moneyRow(trip, c, 'data-cost',
          `${esc(catOf(c.category).label)}${c.paidBy ? ' · paid by ' + esc(c.paidBy) : ''}`)).join('')}</ul>`
          : '<div class="spend-empty">Add costs for the whole trip — e.g. flights, hotel bookings, hanbok rental, insurance.</div>'}
        <button class="btn add-row-btn" id="addCost">+ Add trip cost</button>
        <div class="spend-foot"><div class="line"><span>Total trip costs</span>${dualStack(trip, trip.costs)}</div></div>
      </section>

      <section class="spend">
        <div class="spend-head"><h2>🍱 Budget allocations</h2><span class="muted-note">Money set aside</span></div>
        ${trip.allocs.length ? `<ul class="spend-list">${trip.allocs.map((a) => moneyRow(trip, a, 'data-alloc', `${[
          a.item.toLowerCase() !== catOf(a.category).label.toLowerCase() ? esc(catOf(a.category).label) : '',
          a.forWho ? `for <b class="for-who">${esc(a.forWho)}</b>` : '',
        ].filter(Boolean).join(' · ')}${a.calc ? `<span class="calc-line">${esc(calcText(trip, a.calc, a.currency))}</span>` : ''}${allocBalanceHTML(trip, a)}`,
        `<button class="row-more" data-alloc-edit="${a.id}" aria-label="Edit ${esc(a.item)}">⋯</button>`)).join('')}</ul>`
          : '<div class="spend-empty">Set aside money for things like meals, lodging, transport and shopping.</div>'}
        <button class="btn add-row-btn" id="addAlloc">+ Add allocation</button>
        <div class="spend-foot">
          ${allocPeopleHTML(trip, budgetCode)}
          <div class="line"><span>Allocated</span>${dualStack(trip, trip.allocs, budgetCode)}</div>
          <div class="line"><span>Spent so far<small class="sub">daily spending</small></span>${dualStack(trip, tripSpend(trip), budgetCode)}</div>
          ${trip.allocs.length ? `<div class="meter"><i style="width:${Math.min(100, T.allocs.total ? (T.spent.total / T.allocs.total) * 100 : 0)}%" class="${left < 0 ? 'over' : ''}"></i></div>
          <div class="line grand"><span>${left < 0 ? 'Over budget by' : 'Left to spend'}</span>${dualStackBase(trip, Math.abs(left), budgetCode, left < 0 ? 'warn' : '')}</div>` : ''}
        </div>
      </section>

      <section class="spend">
        <div class="spend-head"><h2>🗓 Days</h2></div>
        <ul class="spend-list">
          ${trip.days.map((d, i) => `<li><button class="spend-item" data-goday="${i}">
            <span class="cat-ic">${i + 1}</span>
            <div class="what"><b>${esc(d.title || 'Day ' + (i + 1))}</b><small>${esc(fmtDate(dayDate(trip, i)) || '')}${dayDate(trip, i) ? ' · ' : ''}${plural(d.items.length, 'activity', 'activities')}${(() => { const pr = dayProgress(d.items); return pr.done ? ` · ✓ ${pr.done}/${pr.total}` : ''; })()}</small></div>
            <div class="amt"><b>${esc(fmtBase(trip, sumBase(trip, d.spend)))}</b><small>🎫 transport ${esc(fmtDual(trip, itemFees(d.items)))}</small></div>
          </button></li>`).join('')}
        </ul>
      </section>
      </div>
      ${footerHTML()}

      <button class="fab" id="addCostFab" aria-label="Add trip cost">+</button>
    `;
    wireTripChrome(trip, -1);
    document.onkeydown = null;
    app.querySelectorAll('[data-trav]').forEach((b) => b.addEventListener('click', () => {
      trip.travellers = Math.max(1, Math.min(99, trip.travellers + Number(b.dataset.trav)));
      save(); renderTrip(trip);
    }));
    app.querySelectorAll('[data-cost]').forEach((b) => b.addEventListener('click', () =>
      openMoneyDialog('cost', trip, trip.costs, trip.costs.find((x) => x.id === b.dataset.cost))));
    // Tap an allocation → see the spending taken from it; ⋯ → edit the allocation
    app.querySelectorAll('[data-alloc]').forEach((b) => b.addEventListener('click', () =>
      openAllocDetail(trip, trip.allocs.find((x) => x.id === b.dataset.alloc))));
    app.querySelectorAll('[data-alloc-edit]').forEach((b) => b.addEventListener('click', () =>
      openMoneyDialog('alloc', trip, trip.allocs, trip.allocs.find((x) => x.id === b.dataset.allocEdit))));
    app.querySelectorAll('[data-goday]').forEach((b) => b.addEventListener('click', () => {
      ui.dayIndex[trip.id] = Number(b.dataset.goday); renderTrip(trip); window.scrollTo(0, 0);
    }));
    $('#addCost').addEventListener('click', () => openMoneyDialog('cost', trip, trip.costs));
    $('#addCostFab').addEventListener('click', () => openMoneyDialog('cost', trip, trip.costs));
    $('#addAlloc').addEventListener('click', () => openMoneyDialog('alloc', trip, trip.allocs));
    $('#dashRates')?.addEventListener('click', () => openRatesDialog(trip));
  }

  // Fee lines for a card / table cell
  function feesBlock(trip, fees, compact) {
    if (!fees.length) return compact ? '—' : '<div class="val muted">None</div>';
    const s = sumBase(trip, fees);
    const needsTotal = fees.length > 1 || fees.some((f) => f.currency !== trip.base);
    const lines = fees.map((f) => compact
      ? `${f.label ? esc(f.label) + ': ' : ''}${esc(fmtMoney(f.amount, f.currency))}`
      : `<div class="fee-line"><span>${esc(f.label || (fees.length > 1 ? 'Fare' : ''))}</span><span>${esc(fmtMoney(f.amount, f.currency))}</span></div>`);
    const total = needsTotal
      ? `${fees.length > 1 ? `Total ${esc(fmtDual(trip, fees))}` : `≈ ${esc(fmtBase(trip, s))}`}${s.missing.size ? ` <span class="warn">(no rate for ${esc([...s.missing].join(', '))})</span>` : ''}`
      : '';
    return compact
      ? `${lines.join('<br>')}${total ? `<br><small>${total}</small>` : ''}`
      : `<div class="val">${lines.join('')}</div>${total ? `<div class="fee-sum">${total}</div>` : ''}`;
  }

  // One transport leg: coloured badge for the bus no. / line, then the details
  function legHTML(l) {
    const m = modeOf(l.mode);
    const route = l.from && l.to ? `${esc(l.from)} <span class="arrow">→</span> ${esc(l.to)}`
      : l.from ? `From ${esc(l.from)}` : l.to ? `<span class="arrow">→</span> ${esc(l.to)}` : '';
    const main = route || (!l.line ? esc(l.detail || m.label) : '');
    const note = route || l.line ? l.detail : '';
    return `<b class="leg-text">${l.line ? `<span class="line-badge" style="--accent:${m.color}">${esc(l.line)}</span>` : ''}${
      main ? `<span>${main}</span>` : ''}</b>${note ? `<small class="leg-note">${esc(note)}</small>` : ''}`;
  }

  function cardsHTML(trip, day, items) {
    const n = items.length;
    return `
      <div class="deck" id="deck">
        ${items.map((it, i) => {
          const m = modeOf(it.legs[0]?.mode);
          return `<div class="card ${it.status}" data-item="${it.id}" style="--accent:${m.color}" role="button" tabindex="0">
            <div class="card-top">
              <div class="idx">Stop ${i + 1} of ${n}${it.status ? ` · <span class="st-label">${STATUS[it.status].icon} ${STATUS[it.status].label}</span>` : ''}</div>
              ${statusButtons(it)}
            </div>
            <div class="time ${it.time ? '' : 'none'}">${it.time ? esc(fmtTime(it.time)) : 'Any time'}</div>
            ${it.endTime ? `<div class="until">until ${esc(fmtTime(it.endTime))}</div>` : ''}
            <div class="activity">${esc(it.activity)}</div>
            ${it.place ? `<div class="row place-row">
              <div class="ic">📍</div>
              <div><div class="lbl">Place · tap to see it on the map</div>
                <a class="val place-link" href="${esc(mapsUrl(it.place))}" target="_blank" rel="noopener" data-map-item="${it.id}">${esc(it.place.name)} <span class="ext">🗺️</span></a>
                ${it.place.address ? `<small class="place-addr">${esc(it.place.address)}</small>` : ''}</div>
            </div>` : ''}
            <div class="row">
              <div class="ic">${m.icon}</div>
              <div><div class="lbl">Transport${it.legs.length > 1 ? ' · ' + transferText(it.legs.length) : it.legs[0]?.mode ? ' · ' + esc(m.label) : ''}</div>
                ${it.legs.length > 1 ? `<ol class="legs">${it.legs.map((l) => `<li><span>${modeOf(l.mode).icon}</span><div class="leg-body">${legHTML(l)}</div></li>`).join('')}</ol>`
                  : `<div class="val ${it.legs.length ? '' : 'muted'}">${it.legs.length ? legHTML(it.legs[0]) : 'Not set'}</div>`}</div>
            </div>
            <div class="row">
              <div class="ic">🎫</div>
              <div><div class="lbl">Transport fee${it.fees.length > 1 ? 's' : ''}</div>${feesBlock(trip, it.fees)}</div>
            </div>
            <div class="row">
              <div class="ic">📝</div>
              <div><div class="lbl">Remarks</div>
                <div class="val ${it.remarks ? '' : 'muted'}">${esc(it.remarks || 'No remarks')}</div></div>
            </div>
            <div class="grow"></div>
            <div class="hint">Tap to edit · swipe for next</div>
          </div>`;
        }).join('')}
        <button class="card add-card" id="deckAdd">
          <div class="plus">+</div>
          <div><b>${n ? 'Add another activity' : 'Add your first activity'}</b></div>
          <div style="font-size:.85rem">Time · activity · transport · fares · remarks</div>
        </button>
      </div>
      <div class="deck-nav">
        <button class="icon-btn" id="prevCard" aria-label="Previous">‹</button>
        <div class="dots" id="dots">${items.map(() => '<i></i>').join('')}<i></i></div>
        <span class="counter" id="counter"></span>
        <button class="icon-btn" id="nextCard" aria-label="Next">›</button>
      </div>`;
  }

  function wireDeck(trip, day, items) {
    const deck = $('#deck');
    const cards = [...deck.children];
    const dots = [...$('#dots').children];
    const counter = $('#counter');
    let current = -1;

    const setCurrent = (i) => {
      if (i === current) return;
      current = i;
      ui.cardIndex[day.id] = i;
      cards.forEach((c, k) => c.classList.toggle('current', k === i));
      dots.forEach((d, k) => d.classList.toggle('on', k === i));
      counter.textContent = i < items.length ? `${i + 1} / ${items.length}` : items.length ? 'New' : '';
    };
    const goTo = (i, smooth = true) => {
      i = Math.max(0, Math.min(cards.length - 1, i));
      const c = cards[i];
      deck.scrollTo({ left: c.offsetLeft - (deck.clientWidth - c.clientWidth) / 2, behavior: smooth ? 'smooth' : 'auto' });
      setCurrent(i);
    };
    const nearest = () => {
      const mid = deck.scrollLeft + deck.clientWidth / 2;
      let best = 0, bestD = Infinity;
      cards.forEach((c, k) => {
        const d = Math.abs(c.offsetLeft + c.clientWidth / 2 - mid);
        if (d < bestD) { bestD = d; best = k; }
      });
      return best;
    };

    let raf;
    deck.addEventListener('scroll', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setCurrent(nearest()));
    }, { passive: true });

    cards.forEach((c, k) => c.addEventListener('click', (e) => {
      if (e.target.closest('a[href]')) return; // 📍 opens the map
      const st = e.target.closest('[data-status]');
      if (st) { setStatus(trip, items.find((x) => x.id === c.dataset.item), st.dataset.status); return; }
      if (k !== current && !isWide()) { goTo(k); return; } // tapping a side card brings it to the front
      if (c.id === 'deckAdd') openItemDialog(trip, day);
      else openItemDialog(trip, day, items.find((x) => x.id === c.dataset.item));
    }));
    cards.forEach((c) => c.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); c.click(); }
    }));
    $('#prevCard').addEventListener('click', () => goTo(current - 1));
    $('#nextCard').addEventListener('click', () => goTo(current + 1));

    // Restore position (or jump to the first card)
    const start = Math.min(ui.cardIndex[day.id] ?? 0, cards.length - 1);
    goTo(start, false);
    requestAnimationFrame(() => goTo(start, false));

    // Keyboard arrows on desktop
    document.onkeydown = (e) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'ArrowRight') goTo(current + 1);
      if (e.key === 'ArrowLeft') goTo(current - 1);
    };
  }

  function setStatus(trip, it, status, exact) {
    if (!it) return;
    it.status = exact || it.status !== status ? status : '';
    save(); renderTrip(trip);
    toast(it.status === 'done' ? `✓ Done: ${it.activity}` : it.status === 'skipped' ? `✕ Didn’t happen: ${it.activity}` : 'Back to planned');
  }

  function sheetHTML(trip, items) {
    return `
      <div class="table-wrap">
        <table>
          <thead><tr><th class="st-col">Stat</th><th>Time</th><th>Activity</th><th>Transport</th><th class="fee">Fees</th><th>Remarks</th></tr></thead>
          <tbody>
            ${items.map((it) => {
              return `<tr data-item="${it.id}" class="${it.status}">
                <td class="st-col"><button type="button" class="st-cycle ${it.status}" data-cycle
                  aria-label="${it.status === 'done' ? 'Done' : it.status === 'skipped' ? 'Didn’t happen' : 'Planned'} — tap to change">${it.status === 'done' ? '✓' : it.status === 'skipped' ? '✕' : '<i></i>'}</button></td>
                <td class="t">${esc(fmtTime(it.time) || '—')}${it.endTime ? `<br><small>→ ${esc(fmtTime(it.endTime))}</small>` : ''}</td>
                <td class="act"><b>${esc(it.activity)}</b>${it.place ? placeLink(it.place, 'place-mini', it.id) : ''}</td>
                <td class="legs-cell">${it.legs.length ? it.legs.map((l, k) => `<div class="leg-line">${k ? '<i>↓</i>' : ''}${modeOf(l.mode).icon} ${legHTML(l)}</div>`).join('') : '—'}</td>
                <td class="fee">${feesBlock(trip, it.fees, true)}</td>
                <td class="rem">${esc(it.remarks || '')}</td>
              </tr>`;
            }).join('')}
          </tbody>
          <tfoot><tr><td colspan="4">Total transport fees</td><td class="fee">${esc(fmtDual(trip, itemFees(items)))}</td><td></td></tr></tfoot>
        </table>
      </div>
      <button class="btn add-row-btn" id="sheetAdd">+ Add row</button>`;
  }

  function spendHTML(trip, day) {
    const fees = sumBase(trip, itemFees(day.items));
    const spent = sumBase(trip, day.spend);
    const people = byPerson(trip, day.spend);
    const missing = new Set([...fees.missing, ...spent.missing]);
    return `
      <section class="spend" aria-label="Spending">
        <div class="spend-head">
          <h2>💸 Spending</h2>
          <button class="link-btn" id="spendRates">💱 Rates</button>
        </div>
        ${day.spend.length ? `<ul class="spend-list">
          ${day.spend.map((s) => {
            const v = toBase(trip, s.amount, s.currency);
            return `<li><button class="spend-item" data-spend="${s.id}">
              <div class="what"><b>${esc(s.item)}</b><small>${s.paidBy ? `Paid by ${esc(s.paidBy)}` : 'Who paid? —'}${(() => {
                const ps = effectiveParts(s).map((p) => ({ ...p, a: trip.allocs.find((x) => x.id === p.allocId) })).filter((p) => p.a);
                if (!ps.length) return '';
                return `<span class="from-alloc">from ${ps.map((p) => `${esc(allocName(p.a))}${ps.length > 1 ? ` ${esc(fmtMoney(p.amount, s.currency))}` : ''}`).join(' + ')}</span>`;
              })()}</small></div>
              <div class="amt"><b>${esc(fmtMoney(s.amount, s.currency))}</b>
                ${s.currency !== trip.base ? `<small>${v == null ? '<span class="warn">set rate</span>' : '≈ ' + esc(fmtMoney(v, trip.base, true))}</small>` : ''}</div>
            </button></li>`;
          }).join('')}
        </ul>` : '<div class="spend-empty">Nothing spent yet. Add activity tickets, meals, shopping… here.</div>'}
        <button class="btn add-row-btn" id="addSpend">+ Add spending</button>
        <div class="spend-foot">
          ${people.length ? `<div class="people">${people.map(([who, v]) => `<span>${esc(who)} · ${esc(fmtBase(trip, v))}</span>`).join('')}</div>` : ''}
          <div class="line"><span>Spent today</span><b>${esc(fmtBase(trip, spent))}</b></div>
          <div class="line"><span>Transport fees today</span>${dualStack(trip, itemFees(day.items))}</div>
          <div class="line grand"><span>Day total</span><b>${esc(fmtMoney(spent.total + fees.total, trip.base, true))}${missing.size ? '*' : ''}</b></div>
          ${missing.size ? `<div class="warn" style="font-size:.82rem">* No exchange rate yet for ${esc([...missing].join(', '))} — tap 💱 Rates.</div>` : ''}
        </div>
      </section>`;
  }

  // ---------- Menus ----------
  function showMenu(evt, entries) {
    evt.stopPropagation();
    closeMenu();
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.id = 'menu';
    entries.forEach((en) => {
      const b = document.createElement('button');
      b.textContent = en.label;
      if (en.danger) b.className = 'danger';
      b.addEventListener('click', () => { closeMenu(); en.fn(); });
      menu.appendChild(b);
    });
    app.appendChild(menu);
    // open right under the ⋯ button wherever the page is scrolled; keep it on screen
    const r = (evt.currentTarget || evt.target).getBoundingClientRect();
    menu.style.top = `${Math.round(r.bottom + 6)}px`;
    menu.style.right = `${Math.max(8, Math.round(window.innerWidth - r.right))}px`;
    menu.style.maxHeight = `${Math.max(160, window.innerHeight - r.bottom - 16)}px`;
    setTimeout(() => document.addEventListener('click', closeMenu, { once: true }));
  }
  function closeMenu() { $('#menu')?.remove(); }
  window.addEventListener('scroll', () => { if ($('#menu')) closeMenu(); }, { passive: true });

  // ---------- Item dialog ----------
  const itemDialog = $('#itemDialog');
  const itemForm = $('#itemForm');
  let itemCtx = null;

  // ---------- 📍 Place search (Google Maps) ----------
  // Browser key: safe to be visible, it only works from this app's website (restricted in Google Cloud).
  const MAPS_KEY = 'AIzaSyCwVbjQ_17kvGyWu84s6z-_PzIR59_E_-M';
  let mapsLoading = null;  // promise for the Maps code (loaded the first time it's needed)
  let mapsBroken = '';     // why Maps can't be used (key refused, offline…)

  function loadMaps() {
    if (window.google?.maps?.importLibrary) return Promise.resolve(window.google.maps);
    if (mapsLoading) return mapsLoading;
    mapsLoading = new Promise((resolve, reject) => {
      window.__mapsReady = () => resolve(window.google.maps);
      window.gm_authFailure = () => {
        mapsBroken = 'Google Maps refused the key for this website (check the key\'s website restriction).';
        toast('🗺️ ' + mapsBroken);
      };
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${MAPS_KEY}&v=weekly&loading=async&callback=__mapsReady`;
      s.async = true;
      s.onerror = () => { mapsLoading = null; s.remove(); reject(new Error('offline')); };
      document.head.appendChild(s);
    });
    return mapsLoading;
  }

  // A place search box with suggestions, the picked place and a small map to fine-tune the pin.
  // Used by the activity editor and by "Save a place" on the Map tab.
  // ids: the element ids of its parts; onPicked(place) runs after a suggestion is chosen.
  function makePlacePicker(ids, onPicked) {
    const el = (k) => document.getElementById(ids[k]);
    const input = el('input');
    const suggest = el('suggest');
    let draft = null;   // the place being edited
    let ctx = null;     // { trip, day } — searches near the trip's other places
    let map = null;     // one map, reused every time the form opens
    let token = null;   // groups the typing + picking of one search (Google bills it as one)
    let timer = null;
    let seq = 0;
    let results = [];
    const hint = (text, warn) => { const h = el('hint'); h.textContent = text || ''; h.classList.toggle('warn', !!warn); };
    function reset() {
      input.value = '';
      suggest.hidden = true; suggest.innerHTML = '';
      results = []; token = null; clearTimeout(timer);
    }
    // Search near places already pinned (so "Lotte Mart" finds the one in Seoul)
    function bias() {
      if (!ctx) return null;
      const all = [...(ctx.day ? ctx.day.items : []), ...ctx.trip.days.flatMap((d) => d.items)].map((it) => it.place).concat(ctx.trip.spots || []);
      const p = all.find((x) => x && x.lat != null);
      return p ? { center: { lat: p.lat, lng: p.lng }, radius: 50000 } : null;
    }
    function render() {
      const p = draft;
      el('picked').hidden = !p;
      input.placeholder = p ? 'Search to change the place' : 'Search a place, e.g. Gyeongbokgung';
      if (!p) return;
      el('name').textContent = p.name;
      el('addr').textContent = p.address || (p.lat == null ? 'Not pinned on the map — the map link will search for it' : '');
      const box = el('map');
      box.hidden = p.lat == null;
      hint(p.lat != null ? 'Drag the map to move the pin' : '');
      if (p.lat == null) return;
      loadMaps().then(async () => {
        if (draft !== p) return;
        const { Map } = await google.maps.importLibrary('maps');
        const center = { lat: p.lat, lng: p.lng };
        if (!map) {
          map = new Map(el('canvas'), {
            center, zoom: 16, disableDefaultUI: true, zoomControl: true, gestureHandling: 'greedy', clickableIcons: false,
          });
          // the pin stays in the middle; moving the map moves the place
          map.addListener('dragend', () => {
            if (!draft) return;
            const c = map.getCenter();
            draft.lat = Math.round(c.lat() * 1e6) / 1e6;
            draft.lng = Math.round(c.lng() * 1e6) / 1e6;
            draft.id = ''; // a moved pin is a custom spot, so the map link uses the exact point
            hint('📍 Pin moved — Save to keep it');
          });
        } else { map.setCenter(center); map.setZoom(16); }
      }).catch(() => { box.hidden = true; hint(mapsBroken || 'Map can\'t load right now (offline?) — the place is still saved.', true); });
    }
    function show(list, note) {
      results = list;
      suggest.innerHTML = list.map((r, i) => `<li><button type="button" data-pick="${i}"><b>${esc(r.main)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</button></li>`).join('')
        + (note ? `<li class="note">${esc(note)}</li>` : '');
      suggest.hidden = !list.length && !note;
    }
    async function search(text) {
      const mine = ++seq;
      if (mapsBroken) { show([], `${mapsBroken} Saved as typed.`); return; }
      try {
        await loadMaps();
        const { AutocompleteSuggestion, AutocompleteSessionToken } = await google.maps.importLibrary('places');
        if (!token) token = new AutocompleteSessionToken();
        const req = { input: text, sessionToken: token };
        const b = bias();
        if (b) req.locationBias = b;
        const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions(req);
        if (mine !== seq) return; // a newer search is on its way
        const list = (suggestions || []).map((x) => x.placePrediction).filter(Boolean).slice(0, 6).map((pp) => ({
          main: pp.mainText?.text || pp.text?.text || '', sub: pp.secondaryText?.text || '', pred: pp,
        }));
        show(list, list.length ? '' : 'No places found — it will be saved as typed.');
      } catch (err) {
        if (mine !== seq) return;
        show([], mapsBroken ? `${mapsBroken} Saved as typed.` : 'Place search isn\'t available right now — it will be saved as typed.');
      }
    }
    async function pick(r) {
      suggest.hidden = true;
      hint('Getting the place…');
      try {
        const place = r.pred.toPlace();
        await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
        draft = normalizePlace({
          name: place.displayName || r.main, address: place.formattedAddress || r.sub,
          lat: place.location?.lat(), lng: place.location?.lng(), id: place.id,
        });
      } catch (err) {
        draft = normalizePlace({ name: r.main, address: r.sub });
      }
      token = null; // this search is finished
      input.value = '';
      if (draft && onPicked) onPicked(draft);
      render();
    }
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const text = input.value.trim();
      if (text.length < 2) { seq++; show([]); return; }
      timer = setTimeout(() => search(text), 300);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault(); // don't save the whole form
      if (results[0]) pick(results[0]);
    });
    suggest.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]');
      if (b) pick(results[Number(b.dataset.pick)]);
    });
    el('clear').addEventListener('click', () => { draft = null; reset(); render(); });
    return {
      // call after the form is shown (the map needs to be visible to size itself)
      open(place, context) { draft = place ? { ...place } : null; ctx = context; reset(); render(); },
      // the picked place; a name typed but not picked is kept by name (the map link then searches for it)
      value() { const typed = input.value.trim(); return normalizePlace(draft || (typed ? { name: typed } : null)); },
      focus() { input.focus(); },
    };
  }
  const itemPlace = makePlacePicker(
    { input: 'placeInput', suggest: 'placeSuggest', picked: 'placePicked', name: 'placeName', addr: 'placeAddr', map: 'placeMap', canvas: 'placeCanvas', hint: 'placeHint', clear: 'placeClear' },
    (p) => { const act = itemForm.elements.activity; if (!act.value.trim()) act.value = p.name; }, // no activity name yet? use the place's
  );
  let legDraft = [];
  let feeDraft = [];

  function renderLegRows() {
    $('#legRows').innerHTML = legDraft.map((l, i) => `
      ${i ? '<div class="transfer-mark">⇣ Transfer</div>' : ''}
      <div class="leg-row" data-leg="${i}">
        ${legDraft.length > 1 ? `<div class="leg-head"><b>Leg ${i + 1}</b>
          <button type="button" class="rm" data-rmleg="${i}" aria-label="Remove leg ${i + 1}">✕</button></div>` : ''}
        <div class="chips">${MODES.map((m) =>
          `<button type="button" class="chip ${m.id === l.mode ? 'on' : ''}" data-mode="${m.id}">${m.icon} ${esc(m.label)}</button>`).join('')}</div>
        <div class="leg-fields ${l.mode === 'walk' && !l.line ? 'no-line' : ''}">
          <label class="mini line-box"><span data-linelabel>${esc(lineHint(l.mode)[0])}</span>
            <input type="text" data-k="line" value="${esc(l.line)}" placeholder="${esc(lineHint(l.mode)[1])}" autocomplete="off" /></label>
          <div class="from-to">
            <label class="mini"><span>From (optional)</span>
              <input type="text" data-k="from" value="${esc(l.from)}" placeholder="e.g. Myeongdong Stn" autocomplete="off" /></label>
            <button type="button" class="swap" data-swap="${i}" aria-label="Swap from and to">⇄</button>
            <label class="mini"><span>To (optional)</span>
              <input type="text" data-k="to" value="${esc(l.to)}" placeholder="e.g. Sadang Stn" autocomplete="off" /></label>
          </div>
          <div class="suggest" data-suggest="${i}" hidden></div>
          <label class="mini"><span>Details (optional)</span>
            <input type="text" data-k="detail" value="${esc(l.detail)}" placeholder="Platform, exit, direction…" autocomplete="off" /></label>
        </div>
      </div>`).join('');
  }
  $('#legRows').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-mode]');
    const rm = e.target.closest('[data-rmleg]');
    const swap = e.target.closest('[data-swap]');
    if (swap) {
      const l = legDraft[Number(swap.dataset.swap)];
      [l.from, l.to] = [l.to, l.from];
      const row = swap.closest('[data-leg]');
      row.querySelector('[data-k=from]').value = l.from;
      row.querySelector('[data-k=to]').value = l.to;
      return;
    }
    if (chip) {
      const i = Number(chip.closest('[data-leg]').dataset.leg);
      const mode = chip.dataset.mode;
      legDraft[i].mode = mode;
      const row = chip.closest('[data-leg]');
      chip.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === chip));
      // relabel the line box for this mode (Bus no., Train line, Flight no.…) without losing focus/text
      const [label, ph] = lineHint(mode);
      row.querySelector('[data-linelabel]').textContent = label;
      row.querySelector('[data-k=line]').placeholder = ph;
      row.querySelector('.leg-fields').classList.toggle('no-line', mode === 'walk' && !legDraft[i].line);
    } else if (rm) {
      legDraft.splice(Number(rm.dataset.rmleg), 1);
      renderLegRows();
    }
  });
  $('#legRows').addEventListener('input', (e) => {
    const row = e.target.closest('[data-leg]');
    const k = e.target.dataset.k;
    if (row && ['detail', 'line', 'from', 'to'].includes(k)) legDraft[row.dataset.leg][k] = e.target.value;
    if (k === 'from' || k === 'to') showStationSuggestions(e.target);
  });

  // ---- Station name suggestions (only names used in this same trip) ----
  function tripStations(trip) {
    const seen = new Map(); // lower-case name -> { name, n }
    const add = (name) => {
      const v = String(name || '').trim(); if (!v) return;
      const key = v.toLowerCase(); const e = seen.get(key);
      if (e) e.n++; else seen.set(key, { name: v, n: 1 });
    };
    trip.days.forEach((d) => d.items.forEach((it) => it.legs.forEach((l) => { add(l.from); add(l.to); })));
    legDraft.forEach((l) => { add(l.from); add(l.to); }); // also what was just typed in this form
    return [...seen.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((e) => e.name);
  }
  function showStationSuggestions(input) {
    const row = input.closest('[data-leg]');
    const box = row.querySelector('[data-suggest]');
    const typed = input.value.trim().toLowerCase();
    const matches = tripStations(itemCtx.trip)
      .filter((n) => n.toLowerCase() !== typed && (!typed || n.toLowerCase().includes(typed)))
      .slice(0, 8);
    if (!matches.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.dataset.for = input.dataset.k;
    box.innerHTML = matches.map((n) => `<button type="button" class="chip" data-station="${esc(n)}">📍 ${esc(n)}</button>`).join('');
    box.hidden = false;
  }
  $('#legRows').addEventListener('focusin', (e) => {
    if (e.target.dataset.k === 'from' || e.target.dataset.k === 'to') showStationSuggestions(e.target);
  });
  $('#legRows').addEventListener('focusout', (e) => {
    const row = e.target.closest('[data-leg]');
    if (!row || !(e.target.dataset.k === 'from' || e.target.dataset.k === 'to')) return;
    setTimeout(() => {
      const focused = document.activeElement;
      if (!row.contains(focused) || !['from', 'to'].includes(focused.dataset.k)) {
        const box = row.querySelector('[data-suggest]'); if (box) box.hidden = true;
      }
    }, 150);
  });
  // pointerdown + preventDefault keeps the keyboard open while tapping a suggestion
  $('#legRows').addEventListener('pointerdown', (e) => { if (e.target.closest('[data-station]')) e.preventDefault(); });
  $('#legRows').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-station]');
    if (!chip) return;
    const row = chip.closest('[data-leg]');
    const box = chip.closest('[data-suggest]');
    const k = box.dataset.for;
    const input = row.querySelector(`[data-k=${k}]`);
    input.value = chip.dataset.station;
    legDraft[row.dataset.leg][k] = input.value;
    box.hidden = true;
    // picked a From → go straight to To
    const next = k === 'from' ? row.querySelector('[data-k=to]') : null;
    if (next && !next.value) next.focus(); else input.blur();
  });
  $('#addLeg').addEventListener('click', () => {
    const prev = legDraft[legDraft.length - 1];
    legDraft.push({ mode: prev && prev.mode !== 'walk' ? prev.mode : '', line: '', from: (prev && prev.to) || '', to: '', detail: '' });
    renderLegRows();
    const rows = $('#legRows').querySelectorAll('.leg-row');
    rows[rows.length - 1]?.scrollIntoView({ block: 'nearest' });
  });

  // Suggest a fare label from the matching transport leg, e.g. "206 fare"
  function farePlaceholder(i) {
    const l = legDraft[i] || legDraft[0];
    const name = l && (l.line || (l.mode && l.mode !== 'walk' ? modeOf(l.mode).label : ''));
    return `What for? e.g. ${name ? name + ' fare' : 'Bus fare / Grab'} (optional)`;
  }
  function renderFeeRows() {
    const { trip } = itemCtx;
    $('#feeRows').innerHTML = feeDraft.map((f, i) => `
      <div class="fee-row" data-i="${i}">
        <input class="label" type="text" data-k="label" value="${esc(f.label)}" placeholder="${esc(farePlaceholder(i))}" autocomplete="off" />
        <select data-k="currency" aria-label="Currency">${curOptions(trip, f.currency)}</select>
        <input type="number" data-k="amount" value="${f.amount === '' ? '' : esc(f.amount)}" inputmode="decimal" step="any" min="0" placeholder="Amount" aria-label="Amount" />
        <button type="button" class="rm" data-rm="${i}" aria-label="Remove fare">✕</button>
      </div>`).join('');
    updateFeeTotal();
  }
  function updateFeeTotal() {
    const { trip } = itemCtx;
    const fees = feeDraft.filter((f) => num(f.amount) > 0);
    const el = $('#feeTotal');
    if (!fees.length) { el.innerHTML = ''; return; }
    const s = sumBase(trip, fees);
    el.innerHTML = `Total <b>${esc(fmtDual(trip, fees))}</b>${s.missing.size
      ? ` <span class="warn">· no rate for ${esc([...s.missing].join(', '))} (offline?)</span> <button type="button" id="feeRates">Set rate</button>` : ''}`;
    $('#feeRates')?.addEventListener('click', () => openRatesDialog(trip, () => updateFeeTotal()));
  }
  $('#feeRows').addEventListener('input', (e) => {
    const row = e.target.closest('[data-i]');
    if (!row || !e.target.dataset.k) return;
    feeDraft[row.dataset.i][e.target.dataset.k] = e.target.value;
    updateFeeTotal();
    if (e.target.dataset.k === 'currency') {
      autoFillRates(itemCtx.trip, [e.target.value]).then((got) => { if (got.length && itemDialog.open) updateFeeTotal(); });
    }
  });
  $('#feeRows').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    feeDraft.splice(Number(b.dataset.rm), 1);
    if (!feeDraft.length) feeDraft.push({ label: '', amount: '', currency: itemCtx.trip.currency });
    renderFeeRows();
  });
  $('#addFee').addEventListener('click', () => {
    const last = feeDraft[feeDraft.length - 1];
    feeDraft.push({ label: '', amount: '', currency: last ? last.currency : itemCtx.trip.currency });
    renderFeeRows();
    const rows = $('#feeRows').querySelectorAll('.fee-row');
    rows[rows.length - 1]?.querySelector('.label').focus();
  });

  function openItemDialog(trip, day, item) {
    itemCtx = { trip, day, item };
    itemForm.reset();
    $('#itemDialogTitle').textContent = item ? 'Edit activity' : 'New activity';
    $('#itemDelete').style.display = item ? '' : 'none';
    $('#itemDuplicate').style.display = item ? '' : 'none';
    const f = itemForm.elements;
    if (item) {
      f.time.value = item.time || '';
      f.endTime.value = item.endTime || '';
      f.activity.value = item.activity || '';
      f.remarks.value = item.remarks || '';
      legDraft = item.legs.map((l) => ({ ...l }));
      feeDraft = item.fees.map((x) => ({ label: x.label, amount: String(x.amount), currency: x.currency }));
    } else {
      // Suggest a start time right after the last activity of the day
      const last = [...day.items].reverse().find((x) => x.endTime || x.time);
      f.time.value = last ? (last.endTime || last.time) : '';
      legDraft = [];
      feeDraft = [];
    }
    if (!feeDraft.length) feeDraft.push({ label: '', amount: '', currency: trip.currency });
    if (!legDraft.length) legDraft.push({ mode: '', line: '', from: '', to: '', detail: '' });
    renderLegRows();
    renderFeeRows();
    itemDialog.showModal();
    itemPlace.open(item?.place, { trip, day });
    itemDialog.scrollTop = 0;
    if (!item) setTimeout(() => f.activity.focus(), 50);
  }

  itemForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = itemForm.elements;
    const activity = f.activity.value.trim();
    if (!activity) { f.activity.focus(); return; }
    const { trip, day, item } = itemCtx;
    const fees = feeDraft
      .filter((x) => num(x.amount) > 0)
      .map((x) => ({ id: uid(), label: x.label.trim(), amount: num(x.amount), currency: normCur(x.currency) || trip.currency }));
    const data = {
      time: f.time.value, endTime: f.endTime.value, activity,
      legs: legDraft.map((l) => normalizeLeg({ ...l, detail: (l.detail || '').trim() })).filter((l) => l.mode || l.line || l.from || l.to || l.detail),
      fees, remarks: f.remarks.value.trim(),
    };
    // a place typed but not picked from the list is kept by name (the map link then searches for it)
    const place = itemPlace.value();
    let target;
    if (item) { Object.assign(item, data); target = item; }
    else { target = { id: uid(), ...data }; day.items.push(target); }
    if (place) target.place = place; else delete target.place;
    day.items = sortItems(day.items);
    ui.cardIndex[day.id] = day.items.indexOf(target);
    save();
    itemDialog.close();
    renderTrip(trip);
    toast(item ? 'Saved' : 'Activity added');
  });
  $('#itemCancel').addEventListener('click', () => itemDialog.close());
  $('#itemDelete').addEventListener('click', () => {
    const { trip, day, item } = itemCtx;
    if (!confirm(`Delete "${item.activity}"?`)) return;
    const idx = day.items.indexOf(item);
    day.items.splice(idx, 1);
    ui.cardIndex[day.id] = Math.max(0, idx - 1);
    save(); itemDialog.close(); renderTrip(trip);
    toast('Deleted');
  });
  $('#itemDuplicate').addEventListener('click', () => {
    const { trip, day, item } = itemCtx;
    const copy = { ...item, id: uid(), legs: item.legs.map((l) => ({ ...l })), fees: item.fees.map((x) => ({ ...x, id: uid() })) };
    if (item.place) copy.place = { ...item.place };
    day.items.splice(day.items.indexOf(item) + 1, 0, copy);
    day.items = sortItems(day.items);
    ui.cardIndex[day.id] = day.items.indexOf(copy);
    save(); itemDialog.close(); renderTrip(trip);
    toast('Duplicated');
  });

  // ---------- Money dialog (daily spending, trip costs, budget allocations) ----------
  const spendDialog = $('#spendDialog');
  const spendForm = $('#spendForm');
  let spendCtx = null;
  let selectedCat = '';
  const KIND = {
    spend: { title: 'spending', what: 'Item *', ph: 'e.g. Matcha ice cream, souvenirs', toast: 'Spending' },
    cost: { title: 'trip cost', what: 'Item *', ph: 'e.g. Return flight KUL–ICN, hanbok rental', toast: 'Cost' },
    alloc: { title: 'allocation', what: 'Name (optional)', ph: 'e.g. Meals for 5 days', toast: 'Allocation' },
  };

  function updateSpendPreview() {
    const { trip } = spendCtx;
    const f = spendForm.elements;
    const code = f.currency.value;
    const isBase = code === trip.base;
    $('#spendRateField').style.display = isBase ? 'none' : '';
    $('#spendRateFrom').textContent = code;
    $('#spendRateTo').textContent = sym(trip.base);
    const rate = isBase ? 1 : num(f.rate.value);
    const amt = num(f.amount.value);
    $('#spendConverted').innerHTML = isBase
      ? ''
      : rate ? `In ${esc(sym(trip.base))}: <b>${esc(fmtMoney(amt * rate, trip.base, true))}</b>`
        : '<span class="warn">Enter the exchange rate to see the price in ' + esc(sym(trip.base)) + '</span>';
  }
  async function fillSpendRate() {
    const { trip } = spendCtx;
    const f = spendForm.elements;
    const code = f.currency.value;
    f.rate.value = fmtRate(rateOf(trip, code));
    $('#spendXe').href = xeUrl(code, trip.base);
    updateSpendPreview();
    if (code === trip.base || f.rate.value) return;
    f.rate.placeholder = 'Getting today’s rate…';
    await autoFillRates(trip, [code]);
    f.rate.placeholder = 'rate';
    if (f.currency.value === code && !f.rate.value && trip.rates[code]) {
      f.rate.value = fmtRate(trip.rates[code]);
      updateSpendPreview();
    }
  }
  spendForm.elements.currency.addEventListener('change', fillSpendRate);
  spendForm.elements.amount.addEventListener('input', updateSpendPreview);
  spendForm.elements.rate.addEventListener('input', updateSpendPreview);
  $('#payerChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-payer]');
    if (!b) return;
    spendForm.elements.paidBy.value = b.dataset.payer;
    renderPayerChips();
  });
  spendForm.elements.paidBy.addEventListener('input', () => renderPayerChips());
  function renderPayerChips() {
    const cur = spendForm.elements.paidBy.value.trim();
    $('#payerChips').innerHTML = knownPayers(spendCtx.trip).map((p) =>
      `<button type="button" class="chip ${p === cur ? 'on' : ''}" data-payer="${esc(p)}">🙋 ${esc(p)}</button>`).join('');
  }
  function renderCatChips() {
    $('#catChips').innerHTML = CATS.map((c) =>
      `<button type="button" class="chip ${c.id === selectedCat ? 'on' : ''}" data-cat="${c.id}">${c.icon} ${esc(c.label)}</button>`).join('');
  }
  $('#catChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    selectedCat = b.dataset.cat;
    renderCatChips();
  });

  // kind: 'spend' (list = day.spend) | 'cost' (trip.costs) | 'alloc' (trip.allocs)
  function openMoneyDialog(kind, trip, list, sp) {
    spendCtx = { kind, trip, list, sp };
    const K = KIND[kind];
    spendForm.reset();
    const f = spendForm.elements;
    $('#spendDialogTitle').textContent = `${sp ? 'Edit' : 'New'} ${K.title}`;
    $('#spendWhatLabel').textContent = K.what;
    f.what.placeholder = K.ph;
    f.what.required = kind !== 'alloc';
    $('#spendPriceLabel').textContent = kind === 'alloc' ? 'Amount set aside' : 'Price';
    $('#catField').style.display = kind === 'spend' ? 'none' : '';
    $('#payerLabel').textContent = kind === 'alloc' ? 'For who (optional)' : 'Who paid';
    f.paidBy.placeholder = kind === 'alloc' ? 'e.g. Lee — leave empty if shared' : 'Name';
    $('#spendDelete').style.display = sp ? '' : 'none';
    // Optional "calculate per day / per person" (allocations only), folded away unless used
    const calcMore = $('#calcMore');
    calcMore.hidden = kind !== 'alloc';
    calcMore.open = !!(sp && sp.calc);
    f.perDay.value = sp && sp.calc ? sp.calc.perDay : '';
    f.people.value = sp && sp.calc ? sp.calc.people : trip.travellers;
    $('#calcDays').textContent = `${plural(trip.days.length, 'day', 'days')}`;
    // Optional "take from a budget allocation" (daily spending only), folded away unless used
    const more = $('#allocMore');
    more.hidden = kind !== 'spend' || !trip.allocs.length;
    const parts = sp && sp.parts ? sp.parts.filter((p) => trip.allocs.some((a) => a.id === p.allocId)) : [];
    more.open = parts.length > 0;
    // One row per allocation; every row but the last has an amount, the last one takes the rest
    spendCtx.rows = parts.length
      ? parts.map((p, i) => ({ allocId: p.allocId, amount: i < parts.length - 1 && p.amount != null ? String(p.amount) : '' }))
      : [{ allocId: '', amount: '' }];
    const code = sp ? sp.currency : (kind === 'spend' ? trip.lastSpendCurrency || trip.currency : trip.currency);
    f.currency.innerHTML = curOptions(trip, code);
    f.currency.value = code;
    selectedCat = sp ? sp.category || '' : (kind === 'alloc' ? 'meals' : kind === 'cost' ? 'flight' : '');
    if (sp) {
      f.what.value = sp.item;
      f.amount.value = sp.amount || '';
      f.paidBy.value = (kind === 'alloc' ? sp.forWho : sp.paidBy) || '';
    } else {
      f.paidBy.value = kind === 'spend' ? trip.lastPayer || '' : '';
    }
    renderCatChips();
    renderPayerChips();
    fillSpendRate();
    if (kind === 'spend') renderAllocRows(); else { spendCtx.rows = null; $('#allocHint').innerHTML = ''; }
    updateCalc();
    spendDialog.showModal();
    spendDialog.scrollTop = 0;
    if (!sp) setTimeout(() => f.what.focus(), 50);
  }
  const openSpendDialog = (trip, day, sp) => openMoneyDialog('spend', trip, day.spend, sp);

  // ---- Allocation worked out per day / per person ----
  function updateCalc() {
    const f = spendForm.elements;
    const { kind, trip } = spendCtx;
    const on = kind === 'alloc' && num(f.perDay.value) > 0;
    const code = f.currency.value;
    $('#perDayLabel').textContent = `Amount per day${num(f.people.value) > 1 ? ', per person' : ''} (${sym(code)})`;
    f.amount.readOnly = on;
    f.amount.classList.toggle('calculated', on);
    if (!on) { $('#calcResult').innerHTML = kind === 'alloc' ? '<span class="muted-note">Fill in an amount per day to work out the total.</span>' : ''; return; }
    const calc = { perDay: num(f.perDay.value), people: Math.max(1, parseInt(f.people.value, 10) || 1) };
    const total = calcAmount(calc, trip.days.length);
    f.amount.value = total;
    $('#calcResult').innerHTML = `${esc(calcText(trip, calc, code))} = <b>${esc(fmtMoney(total, code))}</b>`;
    updateSpendPreview();
  }
  ['perDay', 'people'].forEach((n) => spendForm.elements[n].addEventListener('input', updateCalc));
  spendForm.elements.currency.addEventListener('change', updateCalc);
  $('#calcClear').addEventListener('click', () => {
    spendForm.elements.perDay.value = '';
    updateCalc();
    $('#calcMore').open = false;
    spendForm.elements.amount.focus();
  });

  // ---- Taking a spending from one or more budget allocations ----
  // rows: [{ allocId, amount }]; the last row gets whatever is left of the price
  function rowShares() {
    const f = spendForm.elements;
    const total = num(f.amount.value);
    const rows = spendCtx.rows;
    let used = 0;
    return rows.map((r, i) => {
      const last = i === rows.length - 1;
      const amt = rows.length === 1 ? total : last ? Math.max(0, total - used) : num(r.amount);
      used += last ? 0 : amt;
      return { ...r, share: amt, last };
    });
  }
  function renderAllocRows() {
    const { trip, sp, rows } = spendCtx;
    const code = spendForm.elements.currency.value;
    const shares = rowShares();
    const many = rows.length > 1;
    const options = (i) => trip.allocs
      .filter((a) => a.id === rows[i].allocId || !rows.some((r, k) => k !== i && r.allocId === a.id))
      .map((a) => {
        const u = allocUsage(trip, a, sp);
        return `<option value="${a.id}" ${a.id === rows[i].allocId ? 'selected' : ''}>${esc(allocName(a))} — ${esc(fmtMoney(u.left, a.currency))} left</option>`;
      }).join('');
    $('#allocRows').innerHTML = rows.map((r, i) => `
      <div class="alloc-row" data-row="${i}">
        <div class="alloc-row-head">
          <span>${many ? `Allocation ${i + 1}` : 'Budget allocation'}</span>
          ${many ? `<button type="button" class="rm" data-rmrow="${i}" aria-label="Remove allocation ${i + 1}">✕</button>` : ''}
        </div>
        <select data-k="allocId" aria-label="Budget allocation ${i + 1}">
          ${!many ? '<option value="">— None —</option>' : r.allocId ? '' : '<option value="" selected>Choose…</option>'}${options(i)}
        </select>
        ${many ? (shares[i].last
          ? `<div class="alloc-rest">Gets the rest: <b>${esc(fmtMoney(shares[i].share, code))}</b></div>`
          : `<input type="number" data-k="amount" value="${esc(r.amount)}" inputmode="decimal" step="any" min="0" placeholder="Amount from this one" aria-label="Amount from allocation ${i + 1}" />`) : ''}
      </div>`).join('');
    // can add another while there is an allocation not used yet (and the first one is chosen)
    const canAdd = rows[0].allocId && rows.length < trip.allocs.length;
    $('#addAllocRow').hidden = !canAdd;
    $('#addAllocRow').textContent = many ? '＋ Add another allocation' : '＋ Split between allocations';
    updateAllocHint();
  }
  // "🍜 Meals: ₩ 250,000 left → ₩ 238,000 after this" for each chosen allocation
  function updateAllocHint() {
    const { trip, sp } = spendCtx;
    const el = $('#allocHint');
    if (!spendCtx.rows) { el.innerHTML = ''; return; }
    const code = spendForm.elements.currency.value;
    const total = num(spendForm.elements.amount.value);
    const shares = rowShares();
    // keep the "gets the rest" amount up to date while typing
    const restEl = $('#allocRows .alloc-rest b');
    if (restEl) restEl.textContent = fmtMoney(shares[shares.length - 1].share, code);
    const chosen = shares.map((r) => ({ ...r, a: trip.allocs.find((x) => x.id === r.allocId) })).filter((r) => r.a);
    if (!chosen.length) { el.innerHTML = ''; return; }
    const fixed = shares.slice(0, -1).reduce((t, r) => t + r.share, 0);
    const warn = shares.length > 1 && fixed > total
      ? `<span class="warn">The amounts add up to ${esc(fmtMoney(fixed, code))}, more than the price (${esc(fmtMoney(total, code))}).</span>` : '';
    el.innerHTML = warn + chosen.map(({ a, share }) => {
      const u = allocUsage(trip, a, sp);
      const thisOne = inCurrency(trip, share, code, a.currency);
      const who = chosen.length > 1 ? `${esc(allocName(a))}: ` : '';
      if (thisOne == null) return `<span>${who}${esc(fmtMoney(u.left, a.currency))} left <span class="warn">(set the exchange rate to see the balance after this)</span></span>`;
      const after = u.left - thisOne;
      return `<span>${who}${esc(fmtMoney(u.left, a.currency))} left → <b class="${after < 0 ? 'warn' : ''}">${after < 0
        ? `over by ${esc(fmtMoney(-after, a.currency))}` : `${esc(fmtMoney(after, a.currency))} after this`}</b></span>`;
    }).join('');
  }
  $('#allocRows').addEventListener('change', (e) => {
    const row = e.target.closest('[data-row]');
    if (row && e.target.dataset.k === 'allocId') { spendCtx.rows[row.dataset.row].allocId = e.target.value; renderAllocRows(); }
  });
  $('#allocRows').addEventListener('input', (e) => {
    const row = e.target.closest('[data-row]');
    if (row && e.target.dataset.k === 'amount') { spendCtx.rows[row.dataset.row].amount = e.target.value; updateAllocHint(); }
  });
  $('#allocRows').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rmrow]');
    if (!rm) return;
    spendCtx.rows.splice(Number(rm.dataset.rmrow), 1);
    if (spendCtx.rows.length === 1) spendCtx.rows[0].amount = '';
    renderAllocRows();
  });
  $('#addAllocRow').addEventListener('click', () => {
    const { trip, rows } = spendCtx;
    const shares = rowShares();
    // the current last row stops being "the rest": give it half of what it had, the new row gets the other half
    const prev = rows[rows.length - 1];
    if (!prev.amount) prev.amount = String(Math.round((shares[shares.length - 1].share / 2) * 100) / 100);
    const free = trip.allocs.find((a) => !rows.some((r) => r.allocId === a.id));
    rows.push({ allocId: free ? free.id : '', amount: '' });
    renderAllocRows();
  });
  spendForm.elements.amount.addEventListener('input', () => { if (spendCtx.rows) updateAllocHint(); });
  spendForm.elements.currency.addEventListener('change', updateAllocHint);
  spendForm.elements.rate.addEventListener('input', updateAllocHint);

  spendForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = spendForm.elements;
    const { kind, trip, list, sp } = spendCtx;
    const itemName = f.what.value.trim() || (kind === 'alloc' ? catOf(selectedCat).label : '');
    if (!itemName) { f.what.focus(); return; }
    const currency = normCur(f.currency.value) || trip.currency;
    const rate = num(f.rate.value);
    if (currency !== trip.base && rate > 0) trip.rates[currency] = rate;
    const data = { item: itemName, amount: num(f.amount.value), currency, paidBy: kind === 'alloc' ? '' : f.paidBy.value.trim() };
    if (kind === 'alloc') {
      data.forWho = f.paidBy.value.trim();
      data.calc = num(f.perDay.value) > 0 ? { perDay: num(f.perDay.value), people: Math.max(1, Math.min(99, parseInt(f.people.value, 10) || 1)) } : null;
      if (data.calc) data.amount = calcAmount(data.calc, trip.days.length);
    }
    if (kind === 'spend') {
      const rows = spendCtx.rows.filter((r) => r.allocId);
      const lastChosen = rows.length && rows[rows.length - 1] === spendCtx.rows[spendCtx.rows.length - 1];
      data.parts = rows.length === 1 && spendCtx.rows.length === 1
        ? [{ allocId: rows[0].allocId, amount: null }]
        // every row keeps its amount; the last row (if an allocation was chosen) takes the rest
        : rows.map((r, i) => ({ allocId: r.allocId, amount: i === rows.length - 1 && lastChosen ? null : num(r.amount) }))
          .filter((p) => p.amount == null || p.amount > 0);
    }
    if (kind !== 'spend') data.category = selectedCat;
    if (sp) Object.assign(sp, data);
    else list.push({ id: uid(), ...data });
    if (kind === 'spend') { trip.lastPayer = data.paidBy; trip.lastSpendCurrency = currency; }
    save(); spendDialog.close(); renderTrip(trip);
    toast(sp ? 'Saved' : `${KIND[kind].toast} added`);
  });
  $('#spendCancel').addEventListener('click', () => spendDialog.close());
  $('#spendDelete').addEventListener('click', () => {
    const { trip, list, sp } = spendCtx;
    if (!confirm(`Delete "${sp.item}"?`)) return;
    list.splice(list.indexOf(sp), 1);
    // Deleting an allocation: other spending keeps its link to any other allocation, with the same amount
    if (spendCtx.kind === 'alloc') tripSpend(trip).forEach((s) => {
      if (!(s.parts || []).some((p) => p.allocId === sp.id)) return;
      const keep = effectiveParts(s).filter((p) => p.allocId !== sp.id);
      s.parts = keep.map((p) => ({ allocId: p.allocId, amount: p.amount >= num(s.amount) ? null : p.amount }));
    });
    save(); spendDialog.close(); renderTrip(trip);
    toast('Deleted');
  });

  // ---------- Live exchange rates ----------
  // Free daily mid-market rates (similar to XE's). XE's own API is paid and needs a secret key,
  // so XE is offered as a one-tap link to compare instead.
  const xeUrl = (from, to) => `https://www.xe.com/currencyconverter/convert/?Amount=1&From=${encodeURIComponent(from)}&To=${encodeURIComponent(to)}`;
  const rateCache = {}; // base -> { at, rates } or { failedAt }
  async function fetchRateTable(base) {
    const c = rateCache[base];
    if (c?.rates && Date.now() - c.at < 60 * 60 * 1000) return c.rates;
    if (c?.failedAt && Date.now() - c.failedAt < 60 * 1000) throw new Error('recently failed');
    try {
      const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`);
      const data = await res.json();
      if (data.result !== 'success' || !data.rates) throw new Error('bad response');
      rateCache[base] = { at: Date.now(), rates: data.rates };
      return data.rates;
    } catch (err) {
      rateCache[base] = { failedAt: Date.now() };
      throw err;
    }
  }
  const todayLabel = () => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

  // Fill in rates the trip doesn't have yet. Never overwrites a rate you typed. Returns the codes filled.
  async function autoFillRates(trip, codes = tripCurrencies(trip)) {
    const missing = [...new Set(codes)].filter((c) => c && c !== trip.base && !trip.rates[c]);
    if (!missing.length || navigator.onLine === false) return [];
    try {
      const table = await fetchRateTable(trip.base);
      const got = missing.filter((c) => table[c] > 0);
      got.forEach((c) => { trip.rates[c] = Number((1 / table[c]).toPrecision(6)); });
      if (got.length) { trip.ratesUpdated = todayLabel(); save(); }
      return got;
    } catch (err) {
      return [];
    }
  }

  // ---------- Rates dialog ----------
  const ratesDialog = $('#ratesDialog');
  const ratesForm = $('#ratesForm');
  let ratesCtx = null;

  function renderRates() {
    const { trip, codes, values } = ratesCtx;
    $('#ratesNote').innerHTML = `How much 1 unit of each currency is worth in <b>${esc(trip.base)}</b>. Rates fill in automatically when you're online (daily market rates, like XE)${trip.ratesUpdated ? ` — last updated ${esc(trip.ratesUpdated)}` : ''}. Tap <b>XE ↗</b> to compare, or type your money changer's rate.`;
    $('#ratesList').innerHTML = codes.length ? codes.map((c) => `
      <div class="rate-line" data-code="${c}">1 <b>${c}</b> =
        <input type="number" step="any" min="0" inputmode="decimal" value="${esc(fmtRate(values[c]))}" placeholder="rate" aria-label="${c} rate" />
        <b>${esc(sym(trip.base))}</b>
        <a class="xe" href="${xeUrl(c, trip.base)}" target="_blank" rel="noopener">XE ↗</a>
        <button type="button" class="rm" data-rm="${c}" aria-label="Remove ${c}">✕</button>
      </div>`).join('') : '<p class="muted-note">Only one currency so far. Add the currencies you will spend in.</p>';
    $('#ratesAddSel').innerHTML = CURRENCIES.map(([c, , name]) => c)
      .filter((c) => c !== trip.base && !codes.includes(c))
      .map((c) => `<option value="${c}">${c}</option>`).join('');
  }
  function readRateInputs() {
    $('#ratesList').querySelectorAll('[data-code]').forEach((row) => { ratesCtx.values[row.dataset.code] = num(row.querySelector('input').value); });
  }
  function openRatesDialog(trip, onDone) {
    const codes = tripCurrencies(trip);
    ratesCtx = { trip, codes, values: { ...trip.rates }, onDone };
    renderRates();
    ratesDialog.showModal();
    fillMissingInDialog();
  }
  // Fetch rates for currencies in the dialog that are still blank (keeps anything typed)
  async function fillMissingInDialog() {
    const ctx = ratesCtx;
    const blank = ctx.codes.filter((c) => !ctx.values[c]);
    if (!blank.length || navigator.onLine === false) return;
    try {
      const table = await fetchRateTable(ctx.trip.base);
      if (ratesCtx !== ctx || !ratesDialog.open) return;
      readRateInputs();
      let n = 0;
      blank.forEach((c) => { if (!ctx.values[c] && table[c] > 0) { ctx.values[c] = 1 / table[c]; n++; } });
      if (n) { ctx.fetched = todayLabel(); renderRates(); }
    } catch (err) { /* offline: leave blank for manual entry */ }
  }
  $('#ratesAdd').addEventListener('click', () => {
    readRateInputs();
    const c = $('#ratesAddSel').value;
    if (c && !ratesCtx.codes.includes(c)) ratesCtx.codes.push(c);
    renderRates();
    fillMissingInDialog();
  });
  $('#ratesList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    readRateInputs();
    ratesCtx.codes = ratesCtx.codes.filter((c) => c !== b.dataset.rm);
    delete ratesCtx.values[b.dataset.rm];
    renderRates();
  });
  $('#ratesFetch').addEventListener('click', async () => {
    const { trip } = ratesCtx;
    readRateInputs();
    const btn = $('#ratesFetch');
    btn.disabled = true; btn.textContent = 'Fetching…';
    try {
      delete rateCache[trip.base]; // force fresh numbers
      const table = await fetchRateTable(trip.base);
      let n = 0;
      ratesCtx.codes.forEach((c) => { if (table[c] > 0) { ratesCtx.values[c] = 1 / table[c]; n++; } });
      ratesCtx.fetched = todayLabel();
      renderRates();
      toast(n ? `Updated ${plural(n, 'rate', 'rates')} — tap Save to keep` : 'No rates to update');
    } catch (err) {
      toast('⚠️ Could not get rates — enter them manually');
    } finally {
      btn.disabled = false; btn.textContent = '🔄 Update all to today’s rates';
    }
  });
  ratesForm.addEventListener('submit', (e) => {
    e.preventDefault();
    readRateInputs();
    const { trip, codes, values, onDone, fetched } = ratesCtx;
    const rates = {};
    codes.forEach((c) => { if (values[c] > 0) rates[c] = values[c]; });
    trip.rates = rates;
    if (fetched) trip.ratesUpdated = fetched;
    save(); ratesDialog.close();
    if (onDone) onDone(); else renderTrip(trip);
    toast('Rates saved');
  });
  $('#ratesCancel').addEventListener('click', () => ratesDialog.close());

  // ---------- Spending summary ----------
  // ---------- Allocation detail: the spending taken from one allocation ----------
  function openAllocDetail(trip, a) {
    if (!a) return;
    const u = allocUsage(trip, a);
    const pct = a.amount ? Math.min(100, (u.used / a.amount) * 100) : 0;
    const rm = (amt, code) => { const v = toBase(trip, amt, code); return code !== trip.base && v != null ? `≈ ${fmtMoney(v, trip.base, true)}` : ''; };
    // linked spending in day order, remembering which day each belongs to
    const rows = [];
    trip.days.forEach((d, di) => d.spend.forEach((s) => { const p = partFor(s, a.id); if (p) rows.push({ s, d, di, part: p.amount, split: effectiveParts(s).length > 1 }); }));
    const dlg = document.createElement('dialog');
    dlg.className = 'sheet';
    dlg.innerHTML = `<form method="dialog">
      <div class="sheet-handle" tabindex="-1" autofocus></div>
      <h2>${esc(allocName(a))}</h2>
      <div class="alloc-sum">
        <div class="line"><span>Allocated</span>${dualHTML(fmtMoney(a.amount, a.currency), rm(a.amount, a.currency).replace('≈ ', ''))}</div>
        <div class="line"><span>Used</span>${dualHTML(fmtMoney(u.used, a.currency), rm(u.used, a.currency).replace('≈ ', ''))}</div>
        <span class="meter"><i style="width:${pct}%" class="${u.left < 0 ? 'over' : ''}"></i></span>
        <div class="line grand"><span>${u.left < 0 ? 'Over by' : 'Left'}</span>${dualHTML(fmtMoney(Math.abs(u.left), a.currency), rm(Math.abs(u.left), a.currency).replace('≈ ', ''), u.left < 0 ? 'warn' : '')}</div>
      </div>
      <h3 class="list-title">Spending from this allocation <span>(${rows.length})</span></h3>
      ${rows.length ? `<ul class="spend-list boxed">${rows.map(({ s, di, part, split }) => {
        const inA = s.currency !== a.currency ? inCurrency(trip, part, s.currency, a.currency) : null;
        const date = dayDate(trip, di);
        return `<li><button type="button" class="spend-item" data-open-spend="${s.id}" data-spend-day="${di}">
          <div class="what"><b>${esc(s.item)}</b><small>Day ${di + 1}${date ? ` · ${esc(fmtDate(date))}` : ''}${s.paidBy ? ` · paid by ${esc(s.paidBy)}` : ''}</small></div>
          <div class="amt"><b>${esc(fmtMoney(part, s.currency))}</b><small>${split ? `of ${esc(fmtMoney(s.amount, s.currency))} (split)` : ''}${split && (inA != null || rm(part, s.currency)) ? '<br>' : ''}${inA != null ? `≈ ${esc(fmtMoney(inA, a.currency))}` : esc(rm(part, s.currency))}</small></div>
        </button></li>`;
      }).join('')}</ul>`
        : '<p class="muted-note">Nothing taken from this allocation yet. When adding spending on a day, open <b>Take from a budget allocation</b> and choose this one.</p>'}
      ${u.missing.size ? '<p class="warn" style="margin:0;font-size:.85rem">* Some amounts have no exchange rate yet and are not counted.</p>' : ''}
      <div class="sheet-actions">
        <button type="button" class="btn ghost" data-edit-alloc>✎ Edit allocation</button>
        <span class="spacer"></span>
        <button class="btn primary">Close</button>
      </div>
    </form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) { dlg.close(); return; }
      const open = e.target.closest('[data-open-spend]');
      if (open) {
        const day = trip.days[Number(open.dataset.spendDay)];
        const s = day && day.spend.find((x) => x.id === open.dataset.openSpend);
        dlg.close();
        if (s) openSpendDialog(trip, day, s);
        return;
      }
      if (e.target.closest('[data-edit-alloc]')) { dlg.close(); openMoneyDialog('alloc', trip, trip.allocs, a); }
    });
    dlg.showModal();
  }

  function openSummary(trip) {
    const spend = tripSpend(trip);
    const fees = sumBase(trip, tripFees(trip));
    const spent = sumBase(trip, spend);
    const costs = sumBase(trip, trip.costs);
    const people = byPerson(trip, [...trip.costs, ...spend]);
    const dlg = document.createElement('dialog');
    dlg.className = 'sheet';
    dlg.innerHTML = `<form method="dialog">
      <div class="sheet-handle" tabindex="-1" autofocus></div>
      <h2>💸 Spending summary</h2>
      <p class="muted-note">All amounts converted to ${esc(trip.base)}.</p>
      <table class="summary-table"><tbody>
        ${trip.days.map((d, i) => {
          const s = sumBase(trip, d.spend);
          return `<tr><td>Day ${i + 1}${d.title ? ' · ' + esc(d.title) : ''}</td><td>${esc(fmtBase(trip, s))}</td></tr>`;
        }).join('')}
        <tr><td><b>Total daily spending</b></td><td>${esc(fmtBase(trip, spent))}</td></tr>
        <tr><td>✈️ Trip costs (flights, rentals…)</td><td>${esc(fmtBase(trip, costs))}</td></tr>
        <tr><td><b>Paid so far</b></td><td>${esc(fmtMoney(spent.total + costs.total, trip.base, true))}</td></tr>
      </tbody></table>
      <h2 style="font-size:1rem">Who paid</h2>
      ${people.length ? `<table class="summary-table"><tbody>
        ${people.map(([who, v]) => `<tr><td>🙋 ${esc(who)}</td><td>${esc(fmtBase(trip, v))}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted-note">No spending recorded yet.</p>'}
      <p class="muted-note">Transport fees for the whole trip: <b>${esc(fmtBase(trip, fees))}</b></p>
      <p class="muted-note">“Who paid” includes trip costs and daily spending.</p>
      ${spent.missing.size || fees.missing.size || costs.missing.size ? `<p class="warn" style="margin:0;font-size:.85rem">* Some amounts have no exchange rate yet and are not counted.</p>` : ''}
      <div class="sheet-actions"><span class="spacer"></span><button class="btn primary">Close</button></div>
    </form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.showModal();
  }

  // ---------- Trip dialog ----------
  const tripDialog = $('#tripDialog');
  const tripForm = $('#tripForm');
  let tripCtx = null;

  let tripFromTpl = null; // template a new trip is being made from
  function openTripDialog(trip, fromTemplate) {
    tripCtx = trip || null;
    tripFromTpl = !trip && fromTemplate ? fromTemplate : null;
    tripForm.reset();
    const f = tripForm.elements;
    const src = trip || tripFromTpl;
    $('#tripDialogTitle').textContent = trip ? (trip.isTemplate ? 'Edit template' : 'Edit trip')
      : tripFromTpl ? `New trip from “${tripFromTpl.name}”` : 'New trip';
    $('#tripDelete').style.display = trip ? '' : 'none';
    $('#tripDelete').textContent = trip && trip.isTemplate ? 'Delete template' : 'Delete trip';
    // templates have no dates
    f.startDate.closest('.field').style.display = trip && trip.isTemplate ? 'none' : '';
    const home = homeCur();
    f.currency.innerHTML = allCurOptions(src ? src.currency : home);
    // existing trips keep theirs; new trips (also from a template) use the home currency
    f.base.innerHTML = allCurOptions(trip ? trip.base : home);
    const showHint = () => {
      const c = f.currency.value; const b = f.base.value;
      $('#tripCurHint').textContent = c === b
        ? `Same as your home currency (${b}). Pick the local currency if you're travelling abroad, e.g. KRW for Korea.`
        : `Use ${c} or ${b} for any amount — ${c} amounts also show the ${b} value underneath.`;
    };
    f.currency.onchange = showHint;
    setTimeout(showHint, 0);
    if (trip) {
      f.name.value = trip.name;
      f.startDate.value = trip.startDate || '';
      f.dayCount.value = trip.days.length;
    } else if (tripFromTpl) {
      f.name.value = tripFromTpl.name.replace(/\s*[-–(]?\s*template\)?\s*$/i, '').trim();
      f.dayCount.value = tripFromTpl.days.length;
    } else {
      f.dayCount.value = 3;
    }
    tripDialog.showModal();
    if (!trip) setTimeout(() => f.name.focus(), 50);
  }

  // Re-express saved rates when the "convert to" currency changes
  function rebaseRates(trip, newBase) {
    if (newBase === trip.base) return;
    const r = trip.rates[newBase];
    const next = {};
    if (r) {
      Object.entries(trip.rates).forEach(([c, v]) => { if (c !== newBase) next[c] = v / r; });
      next[trip.base] = 1 / r;
    }
    trip.rates = next;
    trip.base = newBase;
  }

  tripForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = tripForm.elements;
    const name = f.name.value.trim();
    if (!name) { f.name.focus(); return; }
    const count = Math.max(1, Math.min(60, parseInt(f.dayCount.value, 10) || 1));
    const trip = tripCtx
      || (tripFromTpl ? copyTripPlan(tripFromTpl, false)
        : { id: uid(), days: [], rates: {}, base: homeCur(), costs: [], allocs: [], travellers: 1 });
    trip.name = name;
    trip.startDate = trip.isTemplate ? '' : f.startDate.value;
    trip.currency = normCur(f.currency.value) || 'MYR';
    rebaseRates(trip, tripCtx ? (normCur(f.base.value) || trip.base) : homeCur());

    if (count < trip.days.length) {
      const dropped = trip.days.slice(count);
      const lost = dropped.reduce((a, d) => a + d.items.length + d.spend.length, 0);
      if (lost && !confirm(`Reducing to ${count} day(s) will remove ${plural(lost, 'entry', 'entries')} (activities and spending). Continue?`)) return;
      trip.days.length = count;
    }
    while (trip.days.length < count) trip.days.push({ id: uid(), title: '', items: [], spend: [] });

    // a brand-new trip gets every field a trip has (sharing, budget…), same as a loaded one
    if (!tripCtx) db.trips.unshift(normalizeTrip(trip));
    save();
    tripDialog.close();
    if (tripCtx) route();
    else {
      if (tripFromTpl) toast(`🆕 New trip made from “${tripFromTpl.name}”`);
      delete ui.dayIndex[trip.id];
      location.hash = `#/trip/${trip.id}`;
    }
  });

  // ---------- Home currency: the currency of the country you live in (e.g. MYR) ----------
  // Every trip shows totals in it; amounts in a trip's own currency also show their home-currency value.
  function homeCur() {
    try { return normCur(localStorage.getItem(STORE_KEY + '.home')) || 'MYR'; } catch (e) { return 'MYR'; }
  }
  function openHomeCurrencyDialog() {
    const cur = homeCur();
    const dlg = document.createElement('dialog');
    dlg.className = 'sheet';
    dlg.innerHTML = `<form method="dialog">
      <div class="sheet-handle" tabindex="-1" autofocus></div>
      <h2>🏠 Home currency</h2>
      <p class="muted-note">The money of the country you live in. Every trip shows its totals in it, and amounts in a trip's own currency also show the ${esc(cur)} value underneath.</p>
      <label class="field"><span>Home currency</span><select name="home">${allCurOptions(cur)}</select></label>
      <div class="sheet-actions"><span class="spacer"></span>
        <button type="button" class="btn ghost" data-cancel>Cancel</button>
        <button type="submit" class="btn primary">Save</button></div>
    </form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.querySelector('[data-cancel]').addEventListener('click', () => dlg.close());
    dlg.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const next = normCur(dlg.querySelector('[name=home]').value) || 'MYR';
      try { localStorage.setItem(STORE_KEY + '.home', next); } catch (err) { /* ignore */ }
      // existing trips follow, so everything is in the same home currency
      let changed = 0;
      db.trips.forEach((t) => { if (t.base !== next) { rebaseRates(t, next); changed++; } });
      if (changed) save();
      dlg.close(); route();
      toast(`🏠 Home currency: ${next}${changed ? ` — updated ${plural(changed, 'trip', 'trips')}` : ''}`);
      // get exchange rates to the new home currency right away (when online)
      if (changed) Promise.all(db.trips.map((t) => autoFillRates(t))).then((got) => { if (got.some((g) => g.length)) route(); });
    });
    dlg.showModal();
  }

  // ---------- Templates ----------
  // A copy of a trip's plan: days, activities, transport, fares, trip costs and budget allocations.
  // Left out: daily spending, ticks, dates, who paid, and sharing.
  function copyTripPlan(src, asTemplate) {
    const c = normalizeTrip(JSON.parse(JSON.stringify(src)), true);
    c.isTemplate = asTemplate;
    c.startDate = '';
    c.lastPayer = '';
    c.costs.forEach((x) => { x.paidBy = ''; });
    c.days.forEach((d) => { d.spend = []; d.items.forEach((it) => { it.status = ''; }); });
    return c;
  }
  function saveAsTemplate(trip) {
    const dlg = document.createElement('dialog');
    dlg.className = 'sheet';
    dlg.innerHTML = `<form method="dialog">
      <div class="sheet-handle" tabindex="-1" autofocus></div>
      <h2>📑 Save as template</h2>
      <label class="field"><span>Template name</span>
        <input type="text" name="tplName" value="${esc(trip.name + ' template')}" autocomplete="off" /></label>
      <p class="muted-note">Copies the <b>days, activities, transport, fares, trip costs, budget allocations and saved places</b>.
        Daily spending, ✓ ticks, dates, who paid and sharing are not copied. This trip stays as it is.</p>
      <div class="sheet-actions"><span class="spacer"></span>
        <button type="button" class="btn ghost" data-cancel>Cancel</button>
        <button type="submit" class="btn primary">Save template</button></div>
    </form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.querySelector('[data-cancel]').addEventListener('click', () => dlg.close());
    dlg.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = dlg.querySelector('[name=tplName]').value.trim() || `${trip.name} template`;
      const tpl = copyTripPlan(trip, true);
      tpl.name = name;
      db.trips.push(tpl);
      save();
      dlg.close();
      toast(`📑 Saved as template “${name}” — find it under + on My Trips`);
    });
    dlg.showModal();
  }
  // "+" on My Trips: blank trip, or start from a template
  // small helper for the pop-up sheets made on the fly
  function popupSheet(html, onClick) {
    const dlg = document.createElement('dialog');
    dlg.className = 'sheet';
    dlg.innerHTML = `<form method="dialog"><div class="sheet-handle" tabindex="-1" autofocus></div>${html}</form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); else onClick(e, dlg); });
    dlg.showModal();
    return dlg;
  }
  // "+" on My Trips: Template (left) or New trip (right)
  function openNewTripChooser() {
    const templates = db.trips.filter((t) => t.isTemplate);
    if (!templates.length) { openTripDialog(); return; }
    popupSheet(`
      <h2>Add a trip</h2>
      <div class="choice-row">
        <button type="button" class="choice big" data-pick-tpl><span class="ci">📑</span><b>Template</b><small>${plural(templates.length, 'template', 'templates')}</small></button>
        <button type="button" class="choice big primary" data-blank><span class="ci">🆕</span><b>New trip</b><small>Start from scratch</small></button>
      </div>
      <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost">Cancel</button></div>`,
    (e, dlg) => {
      if (e.target.closest('[data-blank]')) { dlg.close(); openTripDialog(); }
      else if (e.target.closest('[data-pick-tpl]')) { dlg.close(); openTemplatePicker(); }
    });
  }
  // list of templates: tap one to start a trip from it; ✎ opens the template itself (edit / delete)
  function openTemplatePicker() {
    const templates = db.trips.filter((t) => t.isTemplate);
    popupSheet(`
      <h2>📑 Choose a template</h2>
      ${templates.length ? `<div class="tpl-list">${templates.map((t) => `
        <div class="tpl-row">
          <button type="button" class="choice" data-tpl="${t.id}"><span class="ci">📑</span>
            <span><b>${esc(t.name)}</b><small>${plural(t.days.length, 'day', 'days')} · ${plural(tripItems(t).length, 'activity', 'activities')} · ${esc(fmtBase(t, tripTotals(t).total))}</small></span></button>
          <button type="button" class="tpl-edit" data-edit-tpl="${t.id}" aria-label="Open ${esc(t.name)} to edit">✎</button>
        </div>`).join('')}</div>`
        : '<p class="muted-note">No templates yet. Open a trip and use ⋯ → 📑 Save as template.</p>'}
      <p class="muted-note">Tap a template to start a new trip from it, or ✎ to edit or delete the template.</p>
      <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost">Cancel</button></div>`,
    (e, dlg) => {
      const use = e.target.closest('[data-tpl]');
      const edit = e.target.closest('[data-edit-tpl]');
      if (use) { dlg.close(); openTripDialog(null, db.trips.find((t) => t.id === use.dataset.tpl)); }
      else if (edit) { dlg.close(); delete ui.dayIndex[edit.dataset.editTpl]; location.hash = `#/trip/${edit.dataset.editTpl}`; }
    });
  }
  $('#tripCancel').addEventListener('click', () => tripDialog.close());
  $('#tripDelete').addEventListener('click', () => { tripDialog.close(); deleteTrip(tripCtx); });

  function deleteTrip(trip) {
    const others = otherMembers(trip);
    const msg = others.length
      ? `Remove "${trip.name}" from your trips?${trip.owner === sync.user?.email ? ` It will also be deleted for ${others.join(', ')}.` : ' The others keep their copy.'}`
      : trip.isTemplate ? `Delete template "${trip.name}"? Trips made from it are not affected.`
        : `Delete trip "${trip.name}" and all its activities and spending?`;
    if (!confirm(msg)) return;
    cloudDelete(trip);
    db.trips = db.trips.filter((t) => t !== trip);
    save();
    location.hash = '#/';
    route();
    toast('Trip deleted');
  }

  // ---------- Day dialog ----------
  const dayDialog = $('#dayDialog');
  const dayForm = $('#dayForm');
  let dayCtx = null;

  function openDayDialog(trip, i) {
    dayCtx = { trip, i };
    const d = dayDate(trip, i);
    $('#dayDialogTitle').textContent = `Day ${i + 1}${d ? ' · ' + fmtDate(d) : ''}`;
    dayForm.elements.title.value = trip.days[i].title || '';
    $('#dayDelete').style.display = trip.days.length > 1 ? '' : 'none';
    dayDialog.showModal();
  }
  dayForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const { trip, i } = dayCtx;
    trip.days[i].title = dayForm.elements.title.value.trim();
    save(); dayDialog.close(); renderTrip(trip);
  });
  $('#dayCancel').addEventListener('click', () => dayDialog.close());
  $('#dayDelete').addEventListener('click', () => {
    const { trip, i } = dayCtx;
    const n = trip.days[i].items.length + trip.days[i].spend.length;
    if (!confirm(`Delete Day ${i + 1}${n ? ` and its ${plural(n, 'entry', 'entries')}` : ''}? Later days will shift up.`)) return;
    trip.days.splice(i, 1);
    ui.dayIndex[trip.id] = Math.max(0, i - 1);
    save(); dayDialog.close(); renderTrip(trip);
  });

  // Close any bottom sheet when tapping the dimmed backdrop
  document.querySelectorAll('dialog.sheet').forEach((dlg) => {
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  });

  // ---------- Export / import ----------
  const safeName = (s) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'itinerary';

  function exportJSON(trip) {
    const payload = { app: 'swipe-itinerary', version: 2, trips: trip && trip.id ? [trip] : db.trips };
    download(`${trip && trip.id ? safeName(trip.name) : 'itinerary-backup'}.json`, JSON.stringify(payload, null, 2), 'application/json');
    toast('Backup downloaded');
  }

  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const trips = Array.isArray(data.trips) ? data.trips : [];
      let added = 0;
      trips.forEach((t) => {
        if (!t || typeof t.name !== 'string' || !Array.isArray(t.days)) return;
        db.trips.push(normalizeTrip(t, true));
        added++;
      });
      save(); route();
      toast(added ? `Restored ${plural(added, 'trip', 'trips')}` : 'No trips found in that file');
    } catch (err) {
      toast('⚠️ That file is not a valid backup');
    }
  });

  async function copyDay(trip, i) {
    const d = trip.days[i];
    const date = dayDate(trip, i);
    const lines = [`${trip.name} — Day ${i + 1}${date ? ' (' + fmtDate(date) + ')' : ''}${d.title ? ': ' + d.title : ''}`, ''];
    sortItems(d.items).forEach((it) => {
      lines.push(`${it.status === 'done' ? '✅ ' : it.status === 'skipped' ? '❌ ' : ''}${it.time ? fmtTime(it.time) + (it.endTime ? '–' + fmtTime(it.endTime) : '') : '•'}  ${it.activity}${it.status === 'skipped' ? ' (didn’t happen)' : ''}`);
      if (it.place) lines.push(`   📍 ${it.place.name} — ${mapsUrl(it.place)}`);
      if (it.legs.length) lines.push(`   ${legsText(it.legs)}`);
      it.fees.forEach((f) => lines.push(`   🎫 ${f.label ? f.label + ': ' : ''}${fmtMoney(f.amount, f.currency)}`));
      if (it.remarks) lines.push(`   📝 ${it.remarks}`);
    });
    lines.push('', `Transport fees: ${fmtDual(trip, itemFees(d.items))}`);
    if (d.spend.length) {
      lines.push('', '💸 Spending');
      d.spend.forEach((s) => {
        const v = toBase(trip, s.amount, s.currency);
        lines.push(`• ${s.item} — ${fmtMoney(s.amount, s.currency)}${s.currency !== trip.base && v != null ? ` (${fmtMoney(v, trip.base, true)})` : ''}${s.paidBy ? ` · paid by ${s.paidBy}` : ''}`);
      });
      lines.push(`Spent: ${fmtBase(trip, sumBase(trip, d.spend))}`);
    }
    const text = lines.join('\n');
    try {
      if (navigator.share) { await navigator.share({ title: trip.name, text }); return; }
      await navigator.clipboard.writeText(text);
      toast('Copied to clipboard');
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      toast('⚠️ Could not copy');
    }
  }

  // ---------- Sample data ----------
  function createSample() {
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const fee = (amount, label = '', currency = 'JPY') => ({ id: uid(), label, amount, currency });
    // legs: 'mode:line:details' strings, e.g. 'bus:206:To Gojozaka'
    const mk = (time, endTime, activity, legs, fees, remarks) => ({
      id: uid(), time, endTime, activity, fees, remarks,
      legs: legs.map((x) => { const [mode, line, ...d] = x.split(':'); return { mode, line, detail: d.join(':') }; }),
    });
    const sp = (item, amount, paidBy, currency = 'JPY') => ({ id: uid(), item, amount, currency, paidBy });
    const trip = normalizeTrip({
      id: uid(), name: 'Kyoto & Osaka (sample)', startDate: iso, currency: 'JPY', base: 'MYR',
      rates: { JPY: 0.029, USD: 4.2 }, travellers: 2,
      costs: [
        { item: 'Return flight KUL–KIX ×2', category: 'flight', amount: 2380, currency: 'MYR', paidBy: 'Aina' },
        { item: 'Hotel Granvia, 3 nights', category: 'lodging', amount: 66000, currency: 'JPY', paidBy: 'Hafiz' },
        { item: 'Kimono rental ×2', category: 'rental', amount: 9000, currency: 'JPY', paidBy: 'Aina' },
        { item: 'Travel insurance', category: 'insurance', amount: 120, currency: 'MYR', paidBy: 'Hafiz' },
      ],
      allocs: [
        { item: 'Meals', category: 'meals', amount: 600, currency: 'MYR' },
        { item: 'Shopping & souvenirs', category: 'shopping', amount: 400, currency: 'MYR' },
      ],
      days: [
        { title: 'Arrive & explore Kyoto', items: [
          mk('08:30', '09:45', 'Kansai Airport → Kyoto Station', ['train:JR Haruka Express:Platform 30, to Kyoto Stn'], [fee(3600, 'Haruka ticket')], 'Buy ICOCA & Haruka combo at JR ticket office'),
          mk('10:15', '10:45', 'Check in luggage at hotel', ['walk::8 min from Kyoto Stn, Hachijo exit'], [], 'Hotel Granvia — check-in from 3 PM'),
          mk('11:00', '13:30', 'Fushimi Inari Taisha', ['walk::Back to Kyoto Stn', 'train:JR Nara Line:To Inari (2 stops)'], [fee(150, 'JR Nara Line')], 'Go up to Yotsutsuji viewpoint (~45 min hike). Wear good shoes!'),
          mk('14:30', '17:00', 'Kiyomizu-dera & Sannenzaka', ['train:JR Nara Line:Back to Kyoto Stn', 'bus:206:Bus stop D2 → Gojozaka'], [fee(150, 'JR Nara Line'), fee(230, 'Bus 206')], ''),
          mk('18:30', '', 'Dinner at Pontocho Alley', ['bus:207:To Shijo Kawaramachi', 'walk::5 min to Pontocho'], [fee(230, 'Bus 207')], 'Reservation under "Tan" — 7 PM'),
        ], spend: [
          sp('ICOCA card deposit', 2000, 'Hafiz'),
          sp('Kiyomizu-dera temple entry ×2', 800, 'Aina'),
          sp('Dinner set menu, Pontocho', 8000, 'Hafiz'),
          sp('Matcha ice cream ×2', 1000, 'Aina'),
          sp('Omamori charms', 1500, 'Hafiz'),
          sp('eSIM (bought online)', 12, 'Aina', 'USD'),
          sp('Snacks at 7-Eleven', 860, 'Hafiz'),
        ] },
        { title: 'Arashiyama', items: [
          mk('07:30', '09:00', 'Bamboo Grove (early, before crowds)', ['train:JR Sagano Line:To Saga-Arashiyama'], [fee(240)], ''),
          mk('09:30', '11:00', 'Tenryu-ji Temple', ['walk::'], [], ''),
          mk('12:00', '', 'Lunch: yudofu', ['walk::'], [], ''),
        ], spend: [sp('Tenryu-ji garden + temple ×2', 1000, 'Hafiz'), sp('Yudofu lunch ×2', 5000, 'Aina'), sp('Rickshaw ride', 4000, 'Aina')] },
        { title: 'Osaka day trip', items: [
          mk('09:00', '09:30', 'Kyoto → Osaka', ['train:JR Special Rapid:To Osaka Stn'], [fee(580)], ''),
          mk('10:00', '12:00', 'Osaka Castle', ['metro:Midosuji Line:To Hommachi', 'metro:Chuo Line:To Tanimachi 4-chome'], [fee(240, 'Metro (with transfer)')], ''),
          mk('18:00', '', 'Street food in Dotonbori', ['metro:Tanimachi Line:To Higashi-Umeda', 'walk::Underground passage to Umeda', 'metro:Midosuji Line:To Namba'], [fee(290, 'Metro')], 'Try takoyaki at Wanaka'),
        ], spend: [sp('Osaka Castle entry ×2', 1200, 'Hafiz'), sp('Takoyaki & street food', 3000, 'Aina')] },
      ],
    });
    db.trips.unshift(trip);
    save();
    location.hash = `#/trip/${trip.id}`;
  }

  // ---------- Online sync & sharing (see cloud.js) ----------
  const sync = {
    available: false, // Firebase loaded
    failed: false,    // Firebase could not load (offline / blocked)
    user: null,       // { email, name } when signed in
    ready: false,     // first list of online trips received for this user
    state: 'idle',    // idle | syncing | synced | offline | error
    known: new Set(), // trip ids that exist online
    pushed: {},       // tripId -> content last uploaded/received
    pending: [],      // online changes waiting until no form is open
    timer: null,
  };
  const TOMB_KEY = STORE_KEY + '.deleted'; // trips deleted here that still need deleting online
  let tombstones = (() => { try { return JSON.parse(localStorage.getItem(TOMB_KEY)) || []; } catch (e) { return []; } })();
  const saveTombs = () => { try { localStorage.setItem(TOMB_KEY, JSON.stringify(tombstones)); } catch (e) { /* ignore */ } };
  const shortEmail = (e) => String(e).split('@')[0];
  const otherMembers = (t) => t.members.filter((m) => m !== sync.user?.email && m !== (sync.user ? '' : t.owner));
  const isMine = (t) => sync.user && (!t.members.length || t.members.includes(sync.user.email));

  function syncStatusText() {
    if (!sync.user) return '';
    if (!sync.ready) return 'Connecting…';
    return {
      syncing: 'Uploading…', synced: 'All saved online ✓', offline: 'Offline — will upload when back online',
      error: '⚠️ Some changes could not be uploaded', idle: 'All saved online ✓',
    }[sync.state];
  }
  function syncBarHTML() {
    if (sync.user) {
      return `<div class="sync-bar on"><span>☁️ <b>${esc(sync.user.email)}</b><small id="syncStatus">${esc(syncStatusText())}</small></span>
        <button class="link-btn" id="signOutBtn">Sign out</button></div>`;
    }
    if (sync.available) {
      return `<div class="sync-bar"><div><b>☁️ Save trips online &amp; share with family</b>
        <small>Sign in to keep trips safe and edit them together on different phones.</small></div>
        <button class="btn primary small" id="signInBtn">Sign in with Google</button></div>`;
    }
    return sync.failed ? '<div class="sync-bar muted"><small>☁️ Online sync is unavailable right now (offline?). Your trips are saved on this phone.</small></div>' : '';
  }
  function refreshSyncUI() {
    const bar = $('#syncBar');
    if (bar) { bar.innerHTML = syncBarHTML(); wireSyncBar(); }
    const st = $('#syncStatus');
    if (st) st.textContent = syncStatusText();
    if (shareCtx && shareDialog.open) renderShare();
  }
  function setSyncState(s) { sync.state = s; refreshSyncUI(); }
  function wireSyncBar() {
    $('#signInBtn')?.addEventListener('click', signIn);
    $('#signOutBtn')?.addEventListener('click', () => {
      if (!confirm('Sign out? Your trips stay on this phone but stop syncing until you sign in again.')) return;
      window.Cloud.signOut();
    });
  }
  async function signIn() {
    try { await window.Cloud.signIn(); }
    catch (err) {
      const why = err && err.code === 'auth/unauthorized-domain'
        ? 'this web address is not allowed in Firebase (Authentication → Settings → Authorized domains)'
        : (err && (err.code || err.message)) || 'unknown error';
      toast(`⚠️ Sign-in failed: ${why}`);
    }
  }

  function scheduleSync() {
    if (!sync.ready) return;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(pushChanges, 600);
  }
  // Upload trips edited on this phone (and trips that aren't online yet)
  async function pushChanges() {
    if (!sync.ready || !window.Cloud) return;
    const me = sync.user.email;
    const jobs = [];
    db.trips.forEach((t) => {
      if (t.cloudBlocked || !isMine(t)) return;
      const key = contentKey(t);
      if (sync.known.has(t.id) && sync.pushed[t.id] === key) return;
      sync.pushed[t.id] = key;
      if (sync.known.has(t.id)) {
        jobs.push(window.Cloud.update(t.id, { json: JSON.stringify(t), updatedAt: t.updatedAt || Date.now() }).catch((err) => pushFailed(t, err)));
      } else {
        t.members = [me]; t.owner = me;
        sync.known.add(t.id);
        jobs.push(window.Cloud.create(t.id, { json: JSON.stringify(t), updatedAt: t.updatedAt || Date.now(), members: [me], owner: me })
          .catch((err) => pushFailed(t, err)));
      }
    });
    if (!jobs.length) return;
    writeLocal();
    setSyncState(navigator.onLine === false ? 'offline' : 'syncing');
    await Promise.all(jobs); // resolves once the server has the changes
    if (sync.state === 'syncing' || sync.state === 'offline') setSyncState('synced');
  }
  function pushFailed(t, err) {
    console.warn('Upload failed', t.id, err);
    if (err && err.code === 'permission-denied') t.cloudBlocked = true; // e.g. removed from a shared trip: keep as a local copy
    if (err && err.code === 'not-found') { sync.known.delete(t.id); delete sync.pushed[t.id]; }
    setSyncState('error');
  }

  // Online trips changed (from another phone, or the first list after signing in)
  function onCloudChanges(changes) {
    sync.pending.push(...changes);
    applyPending();
  }
  function applyPending() {
    if (!sync.user || document.querySelector('dialog[open]')) return; // wait: a form may be editing this trip
    const changes = sync.pending.splice(0);
    let changed = false;
    changes.forEach((c) => {
      if (c.pending) return; // our own upload echoing back
      const i = db.trips.findIndex((t) => t.id === c.id);
      const local = db.trips[i];
      if (c.type === 'removed') {
        sync.known.delete(c.id); delete sync.pushed[c.id];
        if (local && local.members.length) {
          db.trips.splice(i, 1); changed = true;
          toast(`“${local.name}” was removed or is no longer shared with you`);
        }
        return;
      }
      sync.known.add(c.id);
      if (tombstones.includes(c.id)) { finishDelete(c.id, c.data); return; }
      let remote;
      try { remote = normalizeTrip({ ...JSON.parse(c.data.json), id: c.id }); } catch (e) { return; }
      remote.members = (c.data.members || []).map((m) => String(m).toLowerCase());
      remote.owner = String(c.data.owner || '').toLowerCase();
      remote.updatedAt = Number(c.data.updatedAt) || 0;
      const rk = contentKey(remote);
      if (local) {
        const membersChanged = local.members.join() !== remote.members.join() || local.owner !== remote.owner;
        local.members = remote.members; local.owner = remote.owner;
        if (membersChanged) changed = true;
        const lk = contentKey(local);
        if (lk === rk) { sync.pushed[c.id] = rk; return; }
        // Edited on this phone more recently than the online copy: keep ours, it gets uploaded
        if ((local.updatedAt || 0) > remote.updatedAt) return;
        db.trips[i] = remote;
      } else {
        db.trips.unshift(remote);
        if (sync.ready) toast(`👥 “${remote.name}” was shared with you`);
      }
      sync.pushed[c.id] = rk;
      localKeys[c.id] = rk;
      changed = true;
    });
    if (changed) { writeLocal(); route(); }
    if (!sync.ready) { sync.ready = true; refreshSyncUI(); }
    scheduleSync();
  }
  // Apply waiting online changes once a form closes
  document.querySelectorAll('dialog').forEach((dlg) => dlg.addEventListener('close', () => setTimeout(applyPending, 0)));

  function cloudDelete(trip) {
    if (!trip.members.length) return; // never uploaded
    if (!tombstones.includes(trip.id)) { tombstones.push(trip.id); saveTombs(); }
    if (sync.ready) finishDelete(trip.id, trip);
  }
  // Owner (or only member) deletes the online trip; anyone else just leaves it
  function finishDelete(id, data) {
    const me = sync.user.email;
    const members = data.members || [];
    const job = data.owner === me || members.length <= 1 ? window.Cloud.remove(id) : window.Cloud.removeMember(id, me);
    sync.known.delete(id); delete sync.pushed[id];
    const done = () => { tombstones = tombstones.filter((x) => x !== id); saveTombs(); };
    job.then(done).catch((err) => { if (err && (err.code === 'permission-denied' || err.code === 'not-found')) done(); });
  }

  // ---------- Share dialog ----------
  const shareDialog = $('#shareDialog');
  let shareCtx = null;
  function openShareDialog(trip) {
    shareCtx = { tripId: trip.id };
    renderShare();
    shareDialog.showModal();
  }
  function renderShare() {
    const trip = db.trips.find((t) => t.id === shareCtx.tripId);
    const body = $('#shareBody');
    if (!trip) { body.innerHTML = '<p class="muted-note">This trip is no longer available.</p>'; return; }
    if (!sync.available) {
      body.innerHTML = '<p class="muted-note">Online sharing isn’t available right now — check your internet connection and try again.</p>';
      return;
    }
    if (!sync.user) {
      body.innerHTML = `<p class="muted-note">Sign in with Google to save “${esc(trip.name)}” online and share it. Your husband, family or friends sign in with their own Google account on their phone, and you both see and edit the same trip.</p>
        <button type="button" class="btn primary" id="shareSignIn">Sign in with Google</button>`;
      $('#shareSignIn').addEventListener('click', signIn);
      return;
    }
    const me = sync.user.email;
    const online = sync.known.has(trip.id);
    const owner = trip.owner || me;
    const amOwner = owner === me;
    const members = trip.members.length ? trip.members : [me];
    body.innerHTML = `
      <p class="muted-note">Everyone here can see and edit <b>${esc(trip.name)}</b>. Changes show on all phones within seconds.</p>
      <ul class="member-list">
        ${members.map((m) => `<li><span class="avatar">${esc(m[0].toUpperCase())}</span>
          <span class="who"><b>${esc(m)}</b><small>${m === me ? 'You' : ''}${m === owner ? `${m === me ? ' · ' : ''}Owner` : ''}</small></span>
          ${amOwner && m !== me ? `<button type="button" class="rm" data-unshare="${esc(m)}" aria-label="Stop sharing with ${esc(m)}">✕</button>` : ''}</li>`).join('')}
      </ul>
      <label class="field"><span>Add by Google email</span>
        <div class="money share-add">
          <input type="email" id="shareEmail" placeholder="husband@gmail.com" autocomplete="email" inputmode="email" />
          <button type="button" class="btn primary small" id="shareAdd" ${online ? '' : 'disabled'}>Share</button>
        </div></label>
      ${online ? '' : '<p class="muted-note">Uploading this trip first…</p>'}
      <ol class="share-steps">
        <li>Send them the app link: <b>${esc(location.origin + location.pathname)}</b></li>
        <li>They tap <b>Sign in with Google</b> using the email above.</li>
        <li>The trip appears in their <b>My Trips</b> automatically.</li>
      </ol>
      ${amOwner ? '' : '<button type="button" class="btn ghost danger" id="shareLeave">Leave this trip</button>'}`;
    $('#shareAdd').addEventListener('click', () => addMember(trip));
    $('#shareEmail').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addMember(trip); } });
    body.querySelectorAll('[data-unshare]').forEach((b) => b.addEventListener('click', () => {
      const email = b.dataset.unshare;
      if (!confirm(`Stop sharing “${trip.name}” with ${email}? It disappears from their phone.`)) return;
      trip.members = trip.members.filter((m) => m !== email);
      writeLocal(); renderShare();
      window.Cloud.removeMember(trip.id, email).catch(() => toast('⚠️ Could not update sharing — try again online'));
    }));
    $('#shareLeave')?.addEventListener('click', () => {
      shareDialog.close();
      deleteTrip(trip);
    });
    if (!online) pushChanges();
  }
  function addMember(trip) {
    const input = $('#shareEmail');
    const email = input.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Please enter a valid email address'); input.focus(); return; }
    if (trip.members.includes(email)) { toast('Already shared with that email'); return; }
    if (!trip.members.length) trip.members = [sync.user.email];
    trip.members.push(email);
    writeLocal(); renderShare();
    toast(`Shared with ${email}`);
    window.Cloud.addMember(trip.id, email).catch((err) => {
      trip.members = trip.members.filter((m) => m !== email); writeLocal(); renderShare();
      toast(`⚠️ Could not share: ${(err && (err.code || err.message)) || 'unknown error'}`);
    });
  }
  $('#shareClose').addEventListener('click', () => { shareDialog.close(); route(); });

  // ---------- Connect to cloud.js ----------
  function onCloudReady() {
    if (sync.available) return;
    sync.available = true;
    refreshSyncUI();
    if (window.Cloud.user !== undefined) onCloudUser(window.Cloud.user);
  }
  function onCloudUser(user) {
    if ((user && user.email) === (sync.user && sync.user.email)) return;
    window.Cloud.stop();
    sync.user = user;
    sync.ready = false; sync.known.clear(); sync.pushed = {}; sync.pending = [];
    if (user) {
      window.Cloud.watch(user.email, onCloudChanges, (err) => { console.warn('Sync error', err); setSyncState('error'); });
    }
    refreshSyncUI();
    route();
  }
  window.addEventListener('cloud-ready', onCloudReady);
  window.addEventListener('cloud-user', (e) => { if (sync.available) onCloudUser(e.detail); });
  window.addEventListener('cloud-unavailable', () => { sync.failed = true; refreshSyncUI(); });
  window.addEventListener('online', () => { if (sync.state === 'offline') setSyncState('syncing'); scheduleSync(); });
  window.addEventListener('offline', () => { if (sync.user) setSyncState('offline'); });
  if (window.Cloud) onCloudReady();

  // ---------- App updates ----------
  // The installed app runs from an offline copy; this fetches the newest copy from the website.
  // Trips live in separate storage (and online when signed in), so they are never touched.
  async function updateApp() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') { location.reload(); return; }
    toast('🔄 Checking for a new version…');
    // Never drop the offline copy unless the website is actually reachable
    try {
      const r = await fetch(`sw.js?check=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
    } catch (e) {
      toast('⚠️ Can’t update while offline — try again with internet');
      return;
    }
    try { sessionStorage.setItem(STORE_KEY + '.updateFrom', APP_VERSION); } catch (e) { /* ignore */ }
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update();
        const sw = reg.installing || reg.waiting;
        if (sw && sw.state !== 'activated') {
          await new Promise((done) => {
            const t = setTimeout(done, 8000);
            sw.addEventListener('statechange', () => { if (sw.state === 'activated' || sw.state === 'redundant') { clearTimeout(t); done(); } });
          });
        }
      }
      // Re-download every stored app file; each is replaced only once its new copy arrived,
      // so the offline copy is never left empty or half-missing
      const name = (await caches.keys()).find((k) => k.startsWith('swipe-itinerary-v'));
      if (name) {
        const cache = await caches.open(name);
        await Promise.all((await cache.keys()).map(async (req) => {
          try {
            const res = await fetch(req.url, { cache: 'no-cache' });
            if (res.ok) await cache.put(req, res);
          } catch (e) { /* keep the old copy of this file */ }
        }));
      }
    } catch (e) { /* reload anyway */ }
    location.reload();
  }
  // After an update, say whether anything changed
  (() => {
    let from = null;
    try { from = sessionStorage.getItem(STORE_KEY + '.updateFrom'); sessionStorage.removeItem(STORE_KEY + '.updateFrom'); } catch (e) { /* ignore */ }
    if (from == null) return;
    setTimeout(() => {
      toast(APP_VERSION !== from ? `✓ Updated to v${APP_VERSION}` : `✓ You have the latest version (v${APP_VERSION})`);
    }, 800);
  })();

  // ---------- Boot ----------
  if (db.loaded) save(); // persist the upgrade of older saved data (never overwrite unreadable data)
  delete db.loaded;
  route();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
