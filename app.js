'use strict';
/* Prédios por perto — app.js (sem build, sem framework) */

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('pp:' + k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pp:' + k, JSON.stringify(v)); } catch { /* sem armazenamento */ } },
};

/* ---------- ícones ---------- */
const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const I = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  ext: svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  heart: svg('<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z"/>'),
  heartOn: svg('<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z" fill="currentColor"/>'),
  circle: svg('<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>'),
  pen: svg('<path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19l-4 1Z"/>'),
  phone: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1Z"/>'),
  chat: svg('<path d="M4 5h16v11H9l-5 4V5Z"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
};

/* ---------- estado ---------- */
const DEFAULT_CENTER = [-23.5614, -46.6558];
const state = {
  tab: 'predios',
  center: null,
  radius: store.get('radius', 400),
  area: { type: 'circle', pts: [] },
  drawing: false,
  draft: [],
  place: {},
  buildings: [],
  selectedId: null,
  loading: false,
  error: null,
  partial: null,
  searched: false,
  locating: false,
  hasFix: false,
  filters: store.get('filters', { mode: 'venda', pMin: '', pMax: '', aMin: '', aMax: '', beds: 0 }),
  favs: store.get('favs', {}),
  listings: store.get('listings', {}),
  settings: store.get('settings', { gKey: '' }),
  pendingShare: null,
  showForm: false,
};

/* ---------- utilitários ---------- */
const toRad = (d) => (d * Math.PI) / 180;
function haversine(a, b) {
  const R = 6371000;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const fmtDist = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const fmtMoney = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const digits = (s) => String(s || '').replace(/\D/g, '');
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\b(edificio|ed|condominio|cond|residencial|res)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function centroid(pts) {
  const n = pts.length;
  return [pts.reduce((a, p) => a + p[0], 0) / n, pts.reduce((a, p) => a + p[1], 0) / n];
}
function inPoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    if (yi > pt[0] !== yj > pt[0] && pt[1] < ((xj - xi) * (pt[0] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function polyAreaM2(pts) {
  const c = centroid(pts);
  const kx = 111320 * Math.cos(toRad(c[0]));
  const ky = 110540;
  const xy = pts.map((p) => [(p[1] - c[1]) * kx, (p[0] - c[0]) * ky]);
  let a = 0;
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[(i + 1) % xy.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}
const fmtArea = (m2) => (m2 >= 1e6 ? `${(m2 / 1e6).toFixed(2).replace('.', ',')} km²` : m2 >= 1e4 ? `${(m2 / 1e4).toFixed(1).replace('.', ',')} ha` : `${Math.round(m2)} m²`);

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3600);
}

/* ---------- mapa ---------- */
const map = L.map('map', { zoomControl: false, attributionControl: true, tap: true }).setView(store.get('lastCenter', DEFAULT_CENTER), 16);
map.attributionControl.setPrefix(false);
L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
  subdomains: 'abcd', maxZoom: 19, attribution: '© OpenStreetMap · © CARTO',
}).addTo(map);

const layers = {
  circle: L.circle([0, 0], { radius: 1, color: '#522797', weight: 2, fillColor: '#522797', fillOpacity: 0.08, interactive: false }),
  poly: L.polygon([], { color: '#522797', weight: 2, fillColor: '#522797', fillOpacity: 0.1, interactive: false }),
  draft: L.polyline([], { color: '#522797', weight: 2, dashArray: '6 6', interactive: false }),
  vertices: L.layerGroup().addTo(map),
  pins: L.layerGroup().addTo(map),
  center: null,
  me: null,
};
const divIcon = (cls, size) => L.divIcon({ className: '', html: `<div class="${cls}"></div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });

function drawArea() {
  map.removeLayer(layers.circle);
  map.removeLayer(layers.poly);
  if (layers.center) { map.removeLayer(layers.center); layers.center = null; }
  if (state.area.type === 'poly' && state.area.pts.length >= 3) {
    layers.poly.setLatLngs(state.area.pts).addTo(map);
  } else if (state.center) {
    layers.circle.setLatLng(state.center).setRadius(state.radius).addTo(map);
    layers.center = L.marker(state.center, { icon: divIcon('centerpin', 14), interactive: false, keyboard: false }).addTo(map);
  }
}

function drawPins() {
  layers.pins.clearLayers();
  for (const b of state.buildings) {
    const sel = b.id === state.selectedId;
    const cls = `pin${state.favs[b.id] ? ' fav' : ''}${sel ? ' sel' : ''}`;
    const size = sel ? 26 : 18;
    const m = L.marker([b.lat, b.lng], { icon: divIcon(cls, size), title: b.name, zIndexOffset: sel ? 1000 : 0, keyboard: false });
    m.on('click', (e) => { L.DomEvent.stopPropagation(e); openDetail(b.id); });
    layers.pins.addLayer(m);
  }
}

function drawDraft() {
  layers.vertices.clearLayers();
  state.draft.forEach((p) => layers.vertices.addLayer(L.marker(p, { icon: divIcon('vertex', 14), interactive: false, keyboard: false })));
  const pts = state.draft.length >= 3 ? [...state.draft, state.draft[0]] : state.draft;
  layers.draft.setLatLngs(pts);
  if (state.drawing && !map.hasLayer(layers.draft)) layers.draft.addTo(map);
  if (!state.drawing && map.hasLayer(layers.draft)) map.removeLayer(layers.draft);
  const n = state.draft.length;
  $('#draw-done').disabled = n < 3;
  $('#draw-hint').textContent = n === 0 ? 'Toque no mapa para marcar os cantos da área.' : n < 3 ? `${n} ${n === 1 ? 'ponto' : 'pontos'}. Marque pelo menos 3.` : `${n} pontos. Toque em Concluir ou continue marcando.`;
}

/* ---------- painel arrastável ---------- */
const sheet = $('#sheet');
const root = document.documentElement;
const isDesktop = () => matchMedia('(min-width: 760px)').matches;
const snaps = () => ({ peek: 132, half: Math.round(innerHeight * 0.52), full: Math.round(innerHeight * 0.9) });
let vis = snaps().peek;
function setVis(px, animate = true) {
  vis = px;
  document.body.classList.toggle('dragging', !animate);
  sheet.classList.toggle('dragging', !animate);
  root.style.setProperty('--visible', px + 'px');
}
function snapTo(name) { if (!isDesktop()) setVis(snaps()[name]); }
function nearestSnap(v, vel) {
  const s = snaps();
  const order = [s.peek, s.half, s.full];
  if (Math.abs(vel) > 0.5) {
    const up = vel > 0;
    const cands = order.filter((x) => (up ? x > v + 8 : x < v - 8));
    if (cands.length) return up ? cands[0] : cands[cands.length - 1];
  }
  return order.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
}
(function initDrag() {
  const grab = $('#grab');
  let startY = 0, startVis = 0, lastY = 0, lastT = 0, vel = 0, moved = false, active = false;
  grab.addEventListener('pointerdown', (e) => {
    active = true; moved = false; startY = lastY = e.clientY; startVis = vis; lastT = performance.now(); vel = 0;
    grab.setPointerCapture(e.pointerId);
    setVis(vis, false);
  });
  grab.addEventListener('pointermove', (e) => {
    if (!active) return;
    const dy = startY - e.clientY;
    if (Math.abs(dy) > 4) moved = true;
    const now = performance.now();
    vel = (lastY - e.clientY) / Math.max(1, now - lastT);
    lastY = e.clientY; lastT = now;
    setVis(Math.max(96, Math.min(snaps().full, startVis + dy)), false);
  });
  const end = () => {
    if (!active) return;
    active = false;
    if (!moved) { const s = snaps(); setVis(vis <= s.peek + 4 ? s.half : s.peek); return; }
    setVis(nearestSnap(vis, vel));
  };
  grab.addEventListener('pointerup', end);
  grab.addEventListener('pointercancel', end);
  grab.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const s = snaps(); setVis(vis <= s.peek + 4 ? s.half : s.peek); }
  });
  addEventListener('resize', () => setVis(isDesktop() ? 0 : Math.min(vis, snaps().full)));
})();
if (isDesktop()) root.style.setProperty('--visible', '0px');

/* ---------- busca de prédios ---------- */
function searchGeom() {
  if (state.area.type === 'poly' && state.area.pts.length >= 3) {
    const c = centroid(state.area.pts);
    const r = Math.max(...state.area.pts.map((p) => haversine(c, p)));
    return { center: c, radius: Math.max(100, Math.ceil(r)), poly: state.area.pts };
  }
  return { center: state.center, radius: state.radius, poly: null };
}

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
async function fetchOverpass(g) {
  const f = g.poly
    ? `(poly:"${g.poly.map((p) => `${p[0].toFixed(6)} ${p[1].toFixed(6)}`).join(' ')}")`
    : `(around:${g.radius},${g.center[0]},${g.center[1]})`;
  const q = `[out:json][timeout:25];(
    nwr["building"~"^(apartments|residential|dormitory)$"]["name"]${f};
    nwr["building:flats"]["name"]${f};
    nwr["residential"="apartments"]["name"]${f};
    nwr["building"="apartments"]["addr:street"]["addr:housenumber"][!"name"]${f};
  );out center tags 250;`;
  let lastErr;
  for (const url of OVERPASS) {
    try {
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 28000);
      const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      clearTimeout(to);
      if (!res.ok) throw new Error('Overpass ' + res.status);
      const json = await res.json();
      return (json.elements || []).map((el) => {
        const t = el.tags || {};
        const lat = el.lat ?? el.center?.lat;
        const lng = el.lon ?? el.center?.lon;
        if (lat == null || lng == null) return null;
        const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', ');
        const address = [street, t['addr:suburb'] || t['addr:neighbourhood']].filter(Boolean).join(' · ');
        const unnamed = !t.name;
        return { id: `osm:${el.type}/${el.id}`, name: t.name || (street ? `Prédio · ${street}` : 'Prédio sem nome'), unnamed, street, address, lat, lng, src: ['osm'] };
      }).filter(Boolean);
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error('Overpass indisponível');
}

async function fetchGoogle(g) {
  const key = state.settings.gKey;
  const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location' },
    body: JSON.stringify({
      includedTypes: ['apartment_building', 'apartment_complex', 'condominium_complex', 'housing_complex'],
      maxResultCount: 20,
      locationRestriction: { circle: { center: { latitude: g.center[0], longitude: g.center[1] }, radius: Math.min(g.radius, 50000) } },
    }),
  });
  if (!res.ok) throw new Error('Google ' + res.status);
  const json = await res.json();
  return (json.places || []).map((p) => ({
    id: `g:${p.id}`, name: p.displayName?.text || 'Prédio', unnamed: false, street: '',
    address: (p.formattedAddress || '').replace(/, Brasil$/, ''), lat: p.location.latitude, lng: p.location.longitude, src: ['google'],
  }));
}

function mergeBuildings(lists, g) {
  const out = [];
  for (const b of lists.flat()) {
    if (g.poly ? !inPoly([b.lat, b.lng], g.poly) : haversine(g.center, [b.lat, b.lng]) > g.radius * 1.02) continue;
    const nb = norm(b.name);
    const twin = out.find((o) => {
      const d = haversine([o.lat, o.lng], [b.lat, b.lng]);
      const no = norm(o.name);
      const sameName = nb && no && (nb === no || nb.includes(no) || no.includes(nb));
      return (sameName && d < 150) || ((o.unnamed || b.unnamed) && d < 25);
    });
    if (twin) {
      twin.src = [...new Set([...twin.src, ...b.src])];
      if (twin.unnamed && !b.unnamed) { twin.name = b.name; twin.unnamed = false; }
      if (!twin.address && b.address) twin.address = b.address;
    } else out.push({ ...b });
  }
  out.forEach((b) => { b.dist = haversine(g.center, [b.lat, b.lng]); });
  return out.sort((a, b) => a.dist - b.dist);
}

async function reverseGeocode(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=pt-BR&lat=${lat}&lon=${lng}`);
    const j = await r.json();
    const a = j.address || {};
    state.place = { city: a.city || a.town || a.municipality || a.village || '', suburb: a.suburb || a.neighbourhood || a.quarter || '', state: a.state || '' };
  } catch { state.place = {}; }
  updateSubtitle();
}

function updateSubtitle() {
  const where = [state.place.suburb, state.place.city].filter(Boolean).join(', ');
  const scope = state.area.type === 'poly' ? 'área desenhada' : `raio de ${state.radius} m`;
  if (state.drawing) { $('#subtitle').textContent = 'desenhando a área'; return; }
  $('#subtitle').textContent = state.center || state.area.type === 'poly' ? `${scope}${where ? ' · ' + where : ''}` : 'Toque no mapa ou use sua localização';
}

let searchSeq = 0;
let searchTimer;
function scheduleSearch(delay = 350) { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, delay); }
async function runSearch() {
  const g = searchGeom();
  if (!g.center) return;
  const seq = ++searchSeq;
  state.loading = true; state.error = null; state.partial = null; state.searched = true;
  render();
  const jobs = [fetchOverpass(g), state.settings.gKey ? fetchGoogle(g) : Promise.resolve([])];
  const [osm, goo] = await Promise.allSettled(jobs);
  if (seq !== searchSeq) return;
  state.loading = false;
  if (osm.status === 'rejected' && goo.status === 'rejected') {
    state.error = navigator.onLine ? 'Não foi possível consultar os mapas agora.' : 'Sem internet. Conecte-se para buscar prédios.';
    state.buildings = [];
  } else {
    if (osm.status === 'rejected') state.partial = 'O OpenStreetMap não respondeu; mostrando só o Google.';
    if (goo.status === 'rejected' && state.settings.gKey) state.partial = 'O Google não respondeu (confira a chave em Ajustes); mostrando só o OpenStreetMap.';
    state.buildings = mergeBuildings([osm.value || [], goo.value || []], g);
    if (state.selectedId && !state.buildings.some((b) => b.id === state.selectedId) && !state.favs[state.selectedId]) state.selectedId = null;
  }
  drawPins();
  render();
  if (!state.selectedId && !isDesktop() && vis <= snaps().peek + 4 && state.buildings.length) snapTo('half');
}

function focusOn(ll, zoom) {
  const z = zoom || map.getZoom();
  const shift = isDesktop() ? [-200, 0] : [0, Math.round(snaps().half / 2)];
  const target = map.unproject(map.project(ll, z).add(shift), z);
  map.setView(target, z, { animate: true });
}

async function setCenter(latlng, { pan = false, search = true } = {}) {
  state.center = [latlng[0], latlng[1]];
  state.area = { type: 'circle', pts: [] };
  store.set('lastCenter', state.center);
  state.selectedId = null;
  drawArea(); updateSubtitle();
  if (pan) focusOn(state.center, Math.max(map.getZoom(), 16));
  if (search) { scheduleSearch(50); reverseGeocode(state.center[0], state.center[1]); }
}

/* ---------- localização ---------- */
function locate({ quiet = false } = {}) {
  if (!navigator.geolocation) { if (!quiet) toast('Este aparelho não oferece localização.'); return; }
  state.locating = true; $('#locate').classList.remove('on');
  navigator.geolocation.getCurrentPosition((pos) => {
    state.locating = false; state.hasFix = true;
    const ll = [pos.coords.latitude, pos.coords.longitude];
    if (layers.me) map.removeLayer(layers.me);
    layers.me = L.marker(ll, { icon: divIcon('me', 16), interactive: false, keyboard: false, zIndexOffset: 500 }).addTo(map);
    $('#locate').classList.add('on');
    setCenter(ll, { pan: true });
  }, (err) => {
    state.locating = false;
    const msg = err.code === 1 ? 'Localização bloqueada. Toque no mapa para escolher um ponto ou libere nas configurações do navegador.' : err.code === 3 ? 'A localização demorou demais. Tente de novo ou toque no mapa.' : 'Não consegui obter sua localização. Toque no mapa para escolher um ponto.';
    if (!quiet || err.code === 1) toast(msg);
    render();
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
}

/* ---------- desenho de área ---------- */
function startDrawing() {
  state.drawing = true; state.draft = []; state.selectedId = null;
  $('#drawbar').hidden = false;
  [layers.poly, layers.circle].forEach((l) => { if (map.hasLayer(l)) map.removeLayer(l); });
  if (layers.center) { map.removeLayer(layers.center); layers.center = null; }
  drawDraft(); snapTo('peek'); updateSubtitle(); render();
}
function finishDrawing() {
  if (state.draft.length < 3) return;
  state.area = { type: 'poly', pts: state.draft.slice() };
  state.drawing = false; state.draft = [];
  $('#drawbar').hidden = true;
  drawDraft(); drawArea();
  const c = centroid(state.area.pts);
  state.center = c;
  map.fitBounds(L.latLngBounds(state.area.pts), { paddingTopLeft: [isDesktop() ? 430 : 24, 110], paddingBottomRight: [24, isDesktop() ? 24 : Math.round(innerHeight * 0.55)], maxZoom: 18 });
  reverseGeocode(c[0], c[1]);
  updateSubtitle();
  runSearch();
}
function cancelDrawing() {
  state.drawing = false; state.draft = [];
  $('#drawbar').hidden = true;
  drawDraft(); drawArea(); render();
}
$('#draw-undo').addEventListener('click', () => { state.draft.pop(); drawDraft(); });
$('#draw-done').addEventListener('click', finishDrawing);
$('#draw-cancel').addEventListener('click', cancelDrawing);

map.on('click', (e) => {
  if (state.drawing) { state.draft.push([e.latlng.lat, e.latlng.lng]); drawDraft(); return; }
  if (state.selectedId) { state.selectedId = null; drawPins(); render(); return; }
  setCenter([e.latlng.lat, e.latlng.lng]);
});
$('#locate').addEventListener('click', () => locate());

/* ---------- links de busca ---------- */
function searchLinks(b) {
  const f = state.filters;
  const venda = f.mode === 'venda';
  const place = state.place.suburb || state.place.city || '';
  const term = b.unnamed ? (b.street || b.name.replace(/^Prédio · /, '')) : b.name;
  const query = `${term} ${state.place.city || place}`.trim();
  const p = new URLSearchParams();
  p.set('q', query);
  if (f.pMin) p.set('ps', f.pMin);
  if (f.pMax) p.set('pe', f.pMax);
  if (f.aMin) p.set('ss', f.aMin);
  if (f.aMax) p.set('se', f.aMax);
  if (f.beds) p.set('ros', f.beds);
  const g = (site) => `https://www.google.com/search?q=${encodeURIComponent(`"${term}" apartamento ${venda ? 'à venda' : 'para alugar'} ${place}${site ? ' site:' + site : ''}`)}`;
  const hint = [f.pMin || f.pMax ? `${f.pMin ? fmtMoney(f.pMin) : '…'} a ${f.pMax ? fmtMoney(f.pMax) : '…'}` : '', f.aMin || f.aMax ? `${f.aMin || '…'}–${f.aMax || '…'} m²` : ''].filter(Boolean).join(' · ');
  return {
    primary: { label: 'Buscar na OLX', url: `https://www.olx.com.br/imoveis/${venda ? 'venda' : 'aluguel'}/apartamentos?${p}` },
    others: [
      { label: 'ZAP Imóveis', note: 'Busca no Google, só neste site', url: g('zapimoveis.com.br') },
      { label: 'VivaReal', note: 'Busca no Google, só neste site', url: g('vivareal.com.br') },
      { label: 'QuintoAndar', note: 'Busca no Google, só neste site', url: g('quintoandar.com.br') },
      { label: 'Google (todos os sites)', note: 'Resultados de qualquer portal', url: g('') },
      { label: 'Abrir no Google Maps', note: 'Ver o prédio e o entorno', url: `https://www.google.com/maps/search/?api=1&query=${b.lat},${b.lng}` },
      { label: 'Street View', note: 'Ver a fachada', url: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${b.lat},${b.lng}` },
    ],
    hint,
  };
}

/* ---------- visões ---------- */
const findBuilding = (id) => state.buildings.find((b) => b.id === id) || state.favs[id];
const srcChips = (b) => b.src.map((s) => `<span class="chip ${s === 'google' ? 'chip-google' : 'chip-osm'}">${s === 'google' ? 'Google' : 'OpenStreetMap'}</span>`).join('');

function rowHtml(b) {
  const fav = !!state.favs[b.id];
  const n = (state.listings[b.id] || []).length;
  return `<li class="row ${b.id === state.selectedId ? 'sel' : ''}">
    <button class="row-main" data-act="open" data-id="${esc(b.id)}">
      <span class="row-name">${esc(b.name)}</span>
      ${b.address ? `<span class="row-addr">${esc(b.address)}</span>` : ''}
      <span class="row-meta">${b.dist != null ? `<span class="num">${fmtDist(b.dist)}</span>` : ''}${srcChips(b)}${b.unnamed ? '<span class="chip chip-warn">sem nome</span>' : ''}${n ? `<span class="chip chip-ok">${n} ${n === 1 ? 'anúncio' : 'anúncios'}</span>` : ''}</span>
    </button>
    <button class="heart ${fav ? 'on' : ''}" data-act="fav" data-id="${esc(b.id)}" aria-pressed="${fav}" aria-label="${fav ? 'Remover dos salvos' : 'Salvar'}: ${esc(b.name)}">${fav ? I.heartOn : I.heart}</button>
  </li>`;
}

function viewList() {
  const circle = state.area.type === 'circle';
  const head = `<div class="areahead">
    <div class="seg" role="group" aria-label="Tipo de área">
      <button data-act="mode-circle" class="${circle && !state.drawing ? 'on' : ''}" aria-pressed="${circle && !state.drawing}">${I.circle} Raio</button>
      <button data-act="mode-draw" class="${!circle || state.drawing ? 'on' : ''}" aria-pressed="${!circle || state.drawing}">${I.pen} Desenhar área</button>
    </div>
    ${circle ? `<label class="radius"><span>Raio de análise <b id="rv" class="num">${state.radius} m</b></span><input id="radius" type="range" min="100" max="1500" step="50" value="${state.radius}" aria-label="Raio de análise em metros"></label>`
      : `<p class="muted">Área desenhada: <b class="num">${fmtArea(polyAreaM2(state.area.pts))}</b> <button class="link" data-act="mode-draw">Redesenhar</button></p>`}
  </div>`;

  const share = state.pendingShare ? `<div class="banner">Link recebido. Escolha o prédio para anexar o anúncio.</div>` : '';
  let body;
  if (state.drawing) {
    body = `<div class="state"><h2>Desenhando a área</h2><p>Marque os cantos no mapa e toque em Concluir. Depois listo os prédios dentro dela.</p></div>`;
  } else if (!state.center && state.area.type === 'circle') {
    body = `<div class="state"><h2>Escolha onde procurar</h2><p>Toque em um ponto do mapa, desenhe uma área ou use a sua localização${state.locating ? ' (obtendo…)' : ''}.</p>
      <button class="btn btn-primary" data-act="locate">Usar minha localização</button></div>`;
  } else if (state.loading) {
    body = `<div class="summary"><h2>Buscando prédios…</h2></div><div class="skeleton" aria-hidden="true"><div class="sk"></div><div class="sk"></div><div class="sk"></div><div class="sk"></div></div>`;
  } else if (state.error) {
    body = `<div class="state"><h2>Algo deu errado</h2><p>${esc(state.error)}</p><button class="btn btn-primary" data-act="retry">Tentar de novo</button></div>`;
  } else if (!state.buildings.length && state.searched) {
    body = `<div class="state"><h2>Nenhum prédio encontrado</h2><p>O OpenStreetMap pode não ter prédios cadastrados aqui. Aumente o raio, desenhe uma área maior${state.settings.gKey ? '' : ' ou adicione uma chave do Google em Ajustes para somar mais resultados'}.</p></div>`;
  } else {
    const n = state.buildings.length;
    body = `<div class="summary"><h2><span class="num">${n}</span> ${n === 1 ? 'prédio' : 'prédios'} ${circle ? `em ${state.radius} m` : 'na área'}</h2></div>
      ${state.partial ? `<p class="tip">${esc(state.partial)}</p>` : ''}
      <ul class="list">${state.buildings.map(rowHtml).join('')}</ul>
      ${state.settings.gKey ? '' : `<p class="tip">Quer mais resultados? Em Ajustes dá para adicionar uma chave do Google Places e somar os prédios do Google aos do OpenStreetMap.</p>`}`;
  }
  return share + head + body;
}

function viewFilters() {
  const f = state.filters;
  return `<form class="form" id="filters" onsubmit="return false" autocomplete="off">
    <div class="seg" role="group" aria-label="Venda ou aluguel">
      <button type="button" data-act="mode" data-v="venda" class="${f.mode === 'venda' ? 'on' : ''}" aria-pressed="${f.mode === 'venda'}">Venda</button>
      <button type="button" data-act="mode" data-v="aluguel" class="${f.mode === 'aluguel' ? 'on' : ''}" aria-pressed="${f.mode === 'aluguel'}">Aluguel</button>
    </div>
    <div class="field"><span>Faixa de preço (R$)</span>
      <div class="pair">
        <input class="input" inputmode="numeric" data-f="pMin" placeholder="Mínimo" value="${esc(f.pMin)}" aria-label="Preço mínimo">
        <input class="input" inputmode="numeric" data-f="pMax" placeholder="Máximo" value="${esc(f.pMax)}" aria-label="Preço máximo">
      </div></div>
    <div class="field"><span>Metragem (m²)</span>
      <div class="pair">
        <input class="input" inputmode="numeric" data-f="aMin" placeholder="Mínima" value="${esc(f.aMin)}" aria-label="Metragem mínima">
        <input class="input" inputmode="numeric" data-f="aMax" placeholder="Máxima" value="${esc(f.aMax)}" aria-label="Metragem máxima">
      </div></div>
    <div class="field"><span>Quartos</span>
      <div class="beds" role="group" aria-label="Quartos">${[0, 1, 2, 3, 4].map((n) => `<button type="button" data-act="beds" data-v="${n}" class="${f.beds === n ? 'on' : ''}" aria-pressed="${f.beds === n}">${n === 0 ? 'Qualquer' : n + '+'}</button>`).join('')}</div></div>
    <p class="tip">Os filtros vão nos links da OLX de cada prédio e servem para conferir os anúncios que você salvar.</p>
  </form>`;
}

function inFilter(l) {
  const f = state.filters;
  const checks = [];
  if (l.price) { if (f.pMin) checks.push(l.price >= +f.pMin); if (f.pMax) checks.push(l.price <= +f.pMax); }
  if (l.area) { if (f.aMin) checks.push(l.area >= +f.aMin); if (f.aMax) checks.push(l.area <= +f.aMax); }
  if (l.beds && f.beds) checks.push(l.beds >= f.beds);
  return checks.length ? checks.every(Boolean) : null;
}

function contactActions(c) {
  const d = digits(c);
  if (d.length >= 10) {
    const full = d.length <= 11 ? '55' + d : d;
    return `<a class="btn btn-secondary" href="tel:+${full}">${I.phone} Ligar</a><a class="btn btn-secondary" href="https://wa.me/${full}" target="_blank" rel="noopener">${I.chat} WhatsApp</a>`;
  }
  return '';
}

function listingHtml(bid, l) {
  const ok = inFilter(l);
  const ppm = l.price && l.area ? `${fmtMoney(l.price / l.area)}/m²` : '';
  return `<div class="listing">
    <div class="listing-top"><span class="price">${l.price ? fmtMoney(l.price) : 'Preço não informado'}</span>${ok === true ? '<span class="chip chip-ok">dentro do filtro</span>' : ok === false ? '<span class="chip chip-warn">fora do filtro</span>' : ''}</div>
    <p class="listing-meta">${[l.area ? `${l.area} m²` : '', l.beds ? `${l.beds} ${l.beds === 1 ? 'quarto' : 'quartos'}` : '', ppm].filter(Boolean).join(' · ') || 'Sem detalhes'}</p>
    ${l.contact ? `<p class="listing-meta">Contato: ${esc(l.contact)}</p>` : ''}
    ${l.note ? `<p class="listing-meta">${esc(l.note)}</p>` : ''}
    <div class="listing-actions">
      ${l.url ? `<a class="btn btn-secondary" href="${esc(l.url)}" target="_blank" rel="noopener">${I.ext} Abrir anúncio</a>` : ''}
      ${contactActions(l.contact)}
      <button class="btn btn-danger" data-act="del-listing" data-id="${esc(bid)}" data-lid="${esc(l.id)}">Excluir</button>
    </div></div>`;
}

function viewDetail(b) {
  const L_ = searchLinks(b);
  const listings = state.listings[b.id] || [];
  const share = state.pendingShare;
  const formOpen = state.showForm || !!share;
  const pre = share || {};
  return `<div class="detail-head">
      <button class="back" data-act="back">${I.back} Voltar</button>
      <h2>${esc(b.name)}</h2>
      ${b.address ? `<p class="muted">${esc(b.address)}</p>` : ''}
      <p class="row-meta">${b.dist != null ? `<span class="num">${fmtDist(b.dist)} do ponto de busca</span>` : ''}${srcChips(b)}</p>
    </div>
    <div class="actions">
      <a class="btn btn-action btn-block" href="${esc(L_.primary.url)}" target="_blank" rel="noopener">${I.ext} ${L_.primary.label} · ${state.filters.mode === 'venda' ? 'venda' : 'aluguel'}</a>
      ${L_.hint ? `<p class="muted num">Filtros aplicados: ${esc(L_.hint)}</p>` : '<p class="muted">Sem filtros de preço ou metragem. Defina na aba Filtros.</p>'}
      <button class="btn btn-secondary btn-block" data-act="fav" data-id="${esc(b.id)}" aria-pressed="${!!state.favs[b.id]}">${state.favs[b.id] ? I.heartOn + ' Salvo' : I.heart + ' Salvar prédio'}</button>
    </div>
    <h3 class="section">Outros lugares para procurar</h3>
    ${L_.others.map((o) => `<a class="linkrow" href="${esc(o.url)}" target="_blank" rel="noopener"><span>${esc(o.label)}<small>${esc(o.note)}</small></span>${I.ext}</a>`).join('')}
    <h3 class="section">Anúncios salvos neste prédio</h3>
    ${listings.length ? listings.map((l) => listingHtml(b.id, l)).join('') : '<p class="muted">Nenhum ainda. No navegador, compartilhe o anúncio com este app ou cole o link abaixo.</p>'}
    ${formOpen ? `<form class="form" id="listing-form" data-id="${esc(b.id)}" style="margin-top:16px" autocomplete="off">
      <div class="field"><span>Link do anúncio</span><input class="input" name="url" type="url" inputmode="url" placeholder="https://www.olx.com.br/…" value="${esc(pre.url || '')}"></div>
      <div class="pair">
        <div class="field"><span>Preço (R$)</span><input class="input" name="price" inputmode="numeric" placeholder="450000"></div>
        <div class="field"><span>Metragem (m²)</span><input class="input" name="area" inputmode="numeric" placeholder="62"></div>
      </div>
      <div class="pair">
        <div class="field"><span>Quartos</span><input class="input" name="beds" inputmode="numeric" placeholder="2"></div>
        <div class="field"><span>Contato</span><input class="input" name="contact" inputmode="tel" placeholder="(11) 90000-0000"></div>
      </div>
      <div class="field"><span>Observação</span><input class="input" name="note" placeholder="Andar alto, aceita pet…" value="${esc(pre.title || '')}"></div>
      <div class="pair"><button class="btn btn-primary" type="submit">Salvar anúncio</button><button class="btn btn-ghost" type="button" data-act="cancel-form">Cancelar</button></div>
    </form>` : `<div class="actions"><button class="btn btn-secondary btn-block" data-act="add-listing">${I.plus} Adicionar anúncio</button></div>`}`;
}

function viewSaved() {
  const favs = Object.values(state.favs);
  const orphan = Object.keys(state.listings).filter((id) => !state.favs[id] && (state.listings[id] || []).length && findBuilding(id));
  const list = [...favs, ...orphan.map(findBuilding)];
  if (!list.length) return `<div class="state"><h2>Nada salvo ainda</h2><p>Toque no coração de um prédio para guardá-lo aqui, junto com os anúncios e contatos que você anotar.</p></div>`;
  return `<div class="summary"><h2><span class="num">${list.length}</span> ${list.length === 1 ? 'prédio salvo' : 'prédios salvos'}</h2></div><ul class="list">${list.map(rowHtml).join('')}</ul>`;
}

function render() {
  const el = $('#content');
  const detail = state.selectedId ? findBuilding(state.selectedId) : null;
  document.querySelectorAll('.tabs [role=tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === state.tab)));
  const keepScroll = el.dataset.view === (detail ? 'detail' : state.tab) ? el.scrollTop : 0;
  el.dataset.view = detail ? 'detail' : state.tab;
  el.innerHTML = detail ? viewDetail(detail) : state.tab === 'filtros' ? viewFilters() : state.tab === 'salvos' ? viewSaved() : viewList();
  el.scrollTop = keepScroll;
}

/* ---------- ações ---------- */
function openDetail(id) {
  state.selectedId = id;
  state.showForm = false;
  const b = findBuilding(id);
  if (b) focusOn([b.lat, b.lng]);
  drawPins(); render();
  if (!isDesktop() && vis <= snaps().peek + 4) snapTo('half');
  $('#content').scrollTop = 0;
}
function toggleFav(id) {
  const b = findBuilding(id);
  if (!b) return;
  if (state.favs[id]) delete state.favs[id]; else { const { dist, ...rest } = b; state.favs[id] = { ...rest, dist }; }
  store.set('favs', state.favs);
  drawPins(); render();
}
function setMode(m) {
  if (m === 'circle') {
    if (state.drawing) cancelDrawing();
    if (state.area.type === 'poly') {
      state.area = { type: 'circle', pts: [] };
      if (layers.poly && map.hasLayer(layers.poly)) map.removeLayer(layers.poly);
      drawArea(); updateSubtitle();
      if (state.center) scheduleSearch(50);
    }
    render();
  } else startDrawing();
}

$('#content').addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const { act, id, v } = t.dataset;
  switch (act) {
    case 'open': openDetail(id); break;
    case 'fav': toggleFav(id); break;
    case 'back': state.selectedId = null; state.showForm = false; drawPins(); render(); break;
    case 'locate': locate(); break;
    case 'retry': runSearch(); break;
    case 'mode-circle': setMode('circle'); break;
    case 'mode-draw': setMode('draw'); break;
    case 'mode': state.filters.mode = v; store.set('filters', state.filters); render(); break;
    case 'beds': state.filters.beds = +v; store.set('filters', state.filters); render(); break;
    case 'add-listing': state.showForm = true; render(); $('#listing-form input')?.focus(); break;
    case 'cancel-form': state.showForm = false; state.pendingShare = null; render(); break;
    case 'del-listing':
      state.listings[id] = (state.listings[id] || []).filter((l) => l.id !== t.dataset.lid);
      if (!state.listings[id].length) delete state.listings[id];
      store.set('listings', state.listings); render(); break;
    default: break;
  }
});

$('#content').addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'radius') {
    state.radius = +t.value; $('#rv').textContent = state.radius + ' m';
    if (state.center && state.area.type === 'circle') drawArea();
    updateSubtitle();
  } else if (t.dataset.f) {
    const clean = t.value.replace(/\D/g, '');
    if (clean !== t.value) t.value = clean;
    state.filters[t.dataset.f] = clean;
    store.set('filters', state.filters);
  }
});
$('#content').addEventListener('change', (e) => {
  if (e.target.id === 'radius') { store.set('radius', state.radius); scheduleSearch(100); }
});
$('#content').addEventListener('submit', (e) => {
  if (e.target.id !== 'listing-form') return;
  e.preventDefault();
  const fd = new FormData(e.target);
  const bid = e.target.dataset.id;
  const num = (k) => { const n = parseInt(digits(fd.get(k)), 10); return Number.isFinite(n) ? n : null; };
  const url = String(fd.get('url') || '').trim();
  if (url && !/^https?:\/\//i.test(url)) { toast('O link precisa começar com http:// ou https://'); return; }
  const l = { id: String(Date.now()), url, price: num('price'), area: num('area'), beds: num('beds'), contact: String(fd.get('contact') || '').trim(), note: String(fd.get('note') || '').trim() };
  if (!l.url && !l.price && !l.area && !l.contact && !l.note) { toast('Preencha ao menos um campo.'); return; }
  (state.listings[bid] = state.listings[bid] || []).unshift(l);
  store.set('listings', state.listings);
  const b = findBuilding(bid);
  if (b && !state.favs[bid]) { state.favs[bid] = b; store.set('favs', state.favs); }
  state.showForm = false; state.pendingShare = null;
  toast('Anúncio salvo.');
  drawPins(); render();
});

document.querySelector('.tabs').addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab]');
  if (!t) return;
  state.tab = t.dataset.tab; state.selectedId = null; drawPins(); render();
  if (!isDesktop() && vis <= snaps().peek + 4) snapTo('half');
});

/* ---------- ajustes ---------- */
const dlg = $('#settings');
$('#btn-settings').addEventListener('click', () => { $('#gkey').value = state.settings.gKey || ''; dlg.showModal(); });
dlg.addEventListener('close', () => {
  if (dlg.returnValue === 'save') {
    state.settings.gKey = $('#gkey').value.trim();
    store.set('settings', state.settings);
    toast(state.settings.gKey ? 'Chave salva. Buscando de novo…' : 'Chave removida.');
    if (state.center || state.area.type === 'poly') runSearch(); else render();
  }
  dlg.returnValue = '';
});
$('#btn-clear').addEventListener('click', () => {
  if (!confirm('Apagar todos os prédios salvos e anúncios deste aparelho?')) return;
  state.favs = {}; state.listings = {}; store.set('favs', {}); store.set('listings', {});
  dlg.close(); drawPins(); render(); toast('Dados apagados.');
});

/* ---------- compartilhar para o app (share target) ---------- */
(function readShare() {
  const q = new URLSearchParams(location.search);
  if (![...q.keys()].some((k) => ['url', 'text', 'title'].includes(k))) return;
  const text = q.get('text') || '';
  const found = (q.get('url') || text.match(/https?:\/\/\S+/)?.[0] || '').trim();
  if (found) {
    state.pendingShare = { url: found, title: (q.get('title') || text.replace(found, '')).trim().slice(0, 120) };
    toast('Link recebido. Escolha o prédio do anúncio.');
  }
  history.replaceState(null, '', location.pathname);
})();

/* ---------- início ---------- */
render();
updateSubtitle();
addEventListener('online', () => { if (state.error && (state.center || state.area.type === 'poly')) runSearch(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
locate({ quiet: true });
