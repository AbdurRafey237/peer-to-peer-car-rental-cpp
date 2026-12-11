// =============================================================================
//  AERO — single page app. Talks to the C++ backend at /api/...
// =============================================================================
import { I, RULES_HTML, FAQ, CITY_COORDS, PAINTS } from './content.js';

let C3D = null;                       // 3D module (loaded lazily so the page shows instantly)
const has3D = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
async function three() { if (!has3D) return null; if (!C3D) C3D = await import('./car3d.js'); return C3D; }

const app = document.getElementById('app');
const state = { user: null, token: null, meta: null, pending: 0 };
let disposers = [];                   // cleanup for 3D scenes on page change
let hero = null;

// ------------------------------------------------------------------ helpers --
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pkr = n => 'PKR ' + Number(n || 0).toLocaleString('en-PK');
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const BODY_LABEL = { hatchback: 'Hatchback', sedan: 'Sedan', suv: 'SUV', pickup: 'Pickup' };
const PAY_LABEL = { cash: 'Cash', easypaisa: 'Easypaisa', bank: 'Bank transfer' };

function fmtDT(s) {
  if (!s) return '';
  const [d, t] = s.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(y, m - 1, day);
  const [h, mi] = t.split(':').map(Number);
  const hh = ((h + 11) % 12) + 1;
  return `${dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · ${hh}:${pad(mi)} ${h < 12 ? 'AM' : 'PM'}`;
}
function timeOptions(selected = '10:00') {
  let out = '';
  for (let h = 0; h < 24; h++) for (const m of [0, 30]) {
    const v = `${pad(h)}:${pad(m)}`;
    const label = `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
    out += `<option value="${v}" ${v === selected ? 'selected' : ''}>${label}</option>`;
  }
  return out;
}
function defaultDates() {
  const a = new Date(); a.setDate(a.getDate() + 1);
  const b = new Date(); b.setDate(b.getDate() + 3);
  return { start: isoDate(a), end: isoDate(b) };
}

function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .4s'; }, 3600);
  setTimeout(() => t.remove(), 4100);
}

function modal(html, onMount) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(back);
  const close = () => back.remove();
  back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) close(); });
  onMount && onMount(back, close);
  return close;
}
function confirmBox(title, text, okLabel = 'Confirm', danger = false) {
  return new Promise(res => {
    modal(`<h3>${esc(title)}</h3><p style="color:var(--muted)">${esc(text)}</p>
      <div class="actions"><button class="btn btn-ghost" data-close>Keep</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="okBtn">${esc(okLabel)}</button></div>`,
    (root, close) => {
      $('#okBtn', root).onclick = () => { close(); res(true); };
      root.addEventListener('click', e => { if (e.target === root || e.target.closest('[data-close]')) res(false); });
    });
  });
}

// --------------------------------------------------------------------- API ---
// 'server' = the C++ program answers on /api (own computer, Render...)
// 'wasm'   = the same C++ code runs inside this browser (static hosting such as Vercel)
let BACKEND = 'server', wasmMod = null;
async function detectBackend() {
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    const j = await r.json();
    if (j && j.ok) return 'server';
  } catch {}
  return 'wasm';
}

async function api(path, { method = 'GET', data = null } = {}) {
  const headers = {};
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  let body;
  if (data) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    const toB = wasmMod ? wasmMod.toBackendValue : v => v;
    body = new URLSearchParams(Object.entries(data).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, toB(v)])).toString();
  }
  let res, json;
  if (BACKEND === 'wasm') {
    try { const r = await wasmMod.wasmRequest(method, path, body, state.token); res = { status: r.status }; json = r.json; }
    catch (e) { console.error(e); throw new Error('Something went wrong in the app. Please refresh the page.'); }
  } else {
    try { res = await fetch('/api' + path, { method, headers, body }); }
    catch { throw new Error('Cannot reach the Aero server. Please check your connection.'); }
    json = await res.json().catch(() => ({ ok: false, error: 'Unexpected server reply.' }));
  }
  if (res.status === 401 && state.token && path !== '/login') { setSession(null, null); }
  if (!json.ok) { const e = new Error(json.error || 'Something went wrong.'); e.status = res.status; throw e; }
  return json;
}

function setSession(token, user) {
  state.token = token; state.user = user;
  try { token ? localStorage.setItem('aero-token', token) : localStorage.removeItem('aero-token'); } catch {}
  renderNav();
}

// ------------------------------------------------------------------- theme ---
function currentTheme() { return document.documentElement.getAttribute('data-theme') || 'light'; }
function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('aero-theme', next); } catch {}
  $('meta[name=theme-color]').setAttribute('content', next === 'dark' ? '#090a0f' : '#f4f6fa');
  if (hero) hero.setTheme(next === 'dark');
}

// --------------------------------------------------------------------- nav ---
function renderNav() {
  const u = state.user;
  const sw = `<button class="theme-switch" id="themeBtn" aria-label="Switch dark / light mode" title="Dark / light mode"><span class="knob">${I.moon}${I.sun}</span></button>`;
  $('#navActions').innerHTML = u
    ? `${sw}<div class="user-chip" id="userChip" tabindex="0">
         <span class="avatar">${esc(u.name.split(' ').map(p => p[0]).slice(0, 2).join(''))}</span>
         <span style="font-weight:600;font-size:14.5px">${esc(u.name.split(' ')[0])}</span>
         ${state.pending ? `<span class="badge">${state.pending}</span>` : ''}
       </div>`
    : `${sw}<a href="/login" class="nav-login">Log In</a><a href="/register" class="btn btn-primary">Get Started</a>`;
  $('#themeBtn').onclick = toggleTheme;
  const chip = $('#userChip');
  if (chip) chip.onclick = e => {
    e.stopPropagation();
    const open = $('.dropdown', chip);
    if (open) { open.remove(); return; }
    const d = document.createElement('div');
    d.className = 'dropdown';
    d.innerHTML = `<a href="/dashboard/trips">My trips</a>
      <a href="/dashboard/requests">Requests ${state.pending ? `<span class="badge">${state.pending}</span>` : ''}</a>
      <a href="/dashboard/cars">My cars</a><a href="/dashboard/list">List a car</a>
      <button id="logoutBtn">Log out</button>`;
    chip.appendChild(d);
    $('#logoutBtn', d).onclick = async ev => {
      ev.stopPropagation();
      try { await api('/logout', { method: 'POST' }); } catch {}
      setSession(null, null); toast('You are logged out.'); location.href = '/';
    };
  };
}
document.addEventListener('click', () => $('.dropdown')?.remove());
$('#menuBtn').onclick = () => $('#navLinks').classList.toggle('open');
// reading progress bar at the top
addEventListener('scroll', () => {
  const max = document.documentElement.scrollHeight - innerHeight;
  $('#scrollBar').style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
}, { passive: true });

async function refreshPending() {
  if (!state.user) { state.pending = 0; return; }
  try {
    const r = await api('/owner/stats');
    const changed = state.pending !== r.stats.pending;
    state.pending = r.stats.pending;
    if (changed) renderNav();
  } catch {}
}

// ------------------------------------------------------------- 3D helpers ---
async function hydrateSnaps(root = app) {
  const imgs = $$('img[data-body]', root);
  if (!imgs.length) return;
  const m = await three();
  for (const img of imgs) {
    if (img.dataset.done) continue;
    img.dataset.done = '1';
    if (!m) { img.src = fallbackSvg(img.dataset.color); img.classList.add('ready'); continue; }
    m.carSnapshot(img.dataset.body, img.dataset.color, img.dataset.angle || 'front').then(url => {
      img.src = url || fallbackSvg(img.dataset.color);
      img.onload = () => img.classList.add('ready');
    });
  }
}
function fallbackSvg(color = '#888') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 230"><path d="M40 160 L60 120 L130 100 L180 70 L260 70 L310 105 L345 120 L350 160 Z" fill="${color}"/><path d="M190 80 L255 80 L290 105 L170 105 Z" fill="#1a1d22"/><circle cx="110" cy="165" r="26" fill="#111"/><circle cx="290" cy="165" r="26" fill="#111"/></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
function snapImg(body, color, angle = 'front', alt = '') {
  return `<img data-body="${esc(body)}" data-color="${esc(color)}" data-angle="${angle}" alt="${esc(alt)}">`;
}
// real photo if the car has one; if the photo is missing we fall back to a 3D render
function coverImg(car, alt = '') {
  const photo = car.photos?.[0] || car.photo;
  if (!photo) return snapImg(car.body, car.color, 'front', alt);
  return `<img class="photo ready" src="${esc(photo)}" alt="${esc(alt)}" loading="lazy" data-fb-body="${esc(car.body)}" data-fb-color="${esc(car.color)}" onerror="window.__aeroFallback(this)">`;
}
window.__aeroFallback = img => {
  img.onerror = null; img.removeAttribute('onerror'); img.removeAttribute('src');
  img.className = ''; img.dataset.body = img.dataset.fbBody; img.dataset.color = img.dataset.fbColor;
  hydrateSnaps(img.parentNode);
};
// checks which photo URLs really load
function workingPhotos(urls) {
  return Promise.all((urls || []).map(u => new Promise(res => {
    const im = new Image(); const t = setTimeout(() => res(null), 8000);
    im.onload = () => { clearTimeout(t); res(u); }; im.onerror = () => { clearTimeout(t); res(null); }; im.src = u;
  }))).then(list => list.filter(Boolean));
}
// shrink a photo in the browser before uploading (max 1600px, JPEG)
function resizePhoto(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { reject(new Error(`${file.name}: only JPG, PNG or WEBP photos.`)); return; }
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = Math.round(im.width * scale); c.height = Math.round(im.height * scale);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    im.onerror = () => reject(new Error(`${file.name} could not be opened.`));
    im.src = url;
  });
}

// hovered card grows, tilts toward the cursor and its photo zooms where the mouse points
function enableTilt(root = app) {
  if (matchMedia('(hover: none)').matches) return;
  $$('[data-tilt]', root).forEach(el => {
    if (el.dataset.tiltOn) return;
    el.dataset.tiltOn = '1';
    const big = el.classList.contains('car-card') || el.classList.contains('type-tile');
    el.addEventListener('mouseenter', () => { el.style.transitionDelay = '0ms'; el.classList.add('is-hover'); });
    el.addEventListener('mousemove', e => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(900px) rotateX(${-y * 7}deg) rotateY(${x * 9}deg) translate(${x * 10}px, ${y * 8 - 6}px) scale(${big ? 1.08 : 1.03})`;
      const img = el.querySelector('.car-stage img');
      if (img) img.style.transformOrigin = `${(x + 0.5) * 100}% ${(y + 0.5) * 100}%`;
    });
    el.addEventListener('mouseleave', () => {
      el.classList.remove('is-hover');
      el.style.transform = '';
      const img = el.querySelector('.car-stage img');
      if (img) img.style.transformOrigin = '';
    });
  });
}
function enableReveal(root = app) {
  $$('.car-grid, .steps, .features, .type-grid', root).forEach(g => [...g.children].forEach((ch, i) => { ch.classList.add('reveal'); ch.style.transitionDelay = `${Math.min(i, 8) * 70}ms`; }));
  const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
  $$('.reveal', root).forEach(el => io.observe(el));
}
function after(root = app) { hydrateSnaps(root); enableTilt(root); enableReveal(root); }

// ---------------------------------------------------------------- car card ---
function carCard(c, { reasons = false } = {}) {
  const drive = c.driveMode === 'driver' ? 'Driver only' : c.driveMode === 'both' ? 'Driver available' : 'Self-drive';
  const q = c.quote && c.quote.ok ? `<span class="total">${pkr(c.quote.total)} for ${c.quote.units} ${c.quote.hourly ? 'hr' : 'day'}${c.quote.units > 1 ? 's' : ''}</span>` : '';
  return `<a class="car-card" href="/car/${c.id}" data-tilt>
    <div class="car-stage">
      <div class="car-tags"><span class="tag">${BODY_LABEL[c.body]}</span>${c.driveMode !== 'self' ? `<span class="tag blue">${drive}</span>` : ''}</div>
      ${coverImg(c, c.title)}
      ${c.photos?.length > 1 ? `<span class="photo-count">${c.photos.length} photos</span>` : ''}
    </div>
    <div class="car-body">
      <div class="car-title"><div><h3>${esc(c.title)}</h3><span class="year">${c.year} · ${esc(c.colorName)}</span></div></div>
      <div class="loc">${I.pin}${esc(c.area ? c.area + ', ' : '')}${esc(c.city)}</div>
      <div class="specs"><span>${I.seat}${c.seats} seats</span><span>${I.gear}${esc(c.transmission)}</span><span>${I.fuel}${esc(c.fuel)}</span></div>
      ${reasons && c.reasons?.length ? `<div class="reasons">${c.reasons.map(r => `<span>${esc(r)}</span>`).join('')}</div>` : ''}
      <div class="car-foot">
        <div class="price-split">
          ${c.driveMode !== 'driver' ? `<div class="pp"><small>Self-drive</small><b>${pkr(c.dailyRate)}</b><small>/day</small></div>` : ''}
          ${c.driveMode !== 'self' ? `<div class="pp drv"><small>With driver</small><b>${pkr(c.dailyRate + c.driverRate)}</b><small>/day</small></div>` : ''}
          ${q}
        </div>
      </div>
    </div>
  </a>`;
}

// -------------------------------------------------------- date/time widget ---
function dateTimeFields(prefix, v, { compact = false } = {}) {
  const today = isoDate(new Date());
  return `
  <div class="field" data-dt="${prefix}-start">
    <label>Pickup</label>
    <div class="control dt">${I.cal}<input type="date" name="${prefix}StartDate" min="${today}" value="${v.startDate}" required>
      <select name="${prefix}StartTime" aria-label="Pickup time">${timeOptions(v.startTime)}</select></div>
  </div>
  <div class="field" data-dt="${prefix}-end">
    <label>${compact ? 'Return' : 'Return'}</label>
    <div class="control dt">${I.cal}<input type="date" name="${prefix}EndDate" min="${today}" value="${v.endDate}" ${v.hourly ? 'disabled' : ''}>
      <select name="${prefix}EndTime" aria-label="Return time">${timeOptions(v.endTime)}</select></div>
  </div>`;
}
function readDT(form, prefix) {
  const sd = form[`${prefix}StartDate`].value, st = form[`${prefix}StartTime`].value;
  const hourly = form.hourly?.checked;
  const ed = hourly ? sd : form[`${prefix}EndDate`].value, et = form[`${prefix}EndTime`].value;
  if (!sd || !ed) return { start: '', end: '', hourly };
  return { start: `${sd}T${st}`, end: `${ed}T${et}`, hourly };
}
function wireHourly(form, prefix, onChange) {
  const sync = () => {
    const end = form[`${prefix}EndDate`];
    const h = form.hourly.checked;
    end.disabled = h;
    if (h) { end.value = form[`${prefix}StartDate`].value; if (form[`${prefix}EndTime`].value <= form[`${prefix}StartTime`].value) {
      const [hh, mm] = form[`${prefix}StartTime`].value.split(':').map(Number);
      form[`${prefix}EndTime`].value = `${pad(Math.min(hh + 4, 23))}:${pad(mm)}`;
    } }
    else if (end.value <= form[`${prefix}StartDate`].value) {
      const d = new Date(form[`${prefix}StartDate`].value); d.setDate(d.getDate() + 1); end.value = isoDate(d);
    }
    form.closest('[data-hourly-root]')?.querySelector('[data-hourly-hint]')?.toggleAttribute('hidden', !h);
    onChange && onChange();
  };
  form.hourly.addEventListener('change', sync);
  form[`${prefix}StartDate`].addEventListener('change', () => {
    const sd = form[`${prefix}StartDate`].value;
    form[`${prefix}EndDate`].min = sd;
    if (form.hourly.checked || form[`${prefix}EndDate`].value < sd) sync(); else onChange && onChange();
  });
  [form[`${prefix}EndDate`], form[`${prefix}StartTime`], form[`${prefix}EndTime`]].forEach(el => el.addEventListener('change', () => onChange && onChange()));
}
function splitDT(s, fallbackDate, fallbackTime) {
  if (s && s.includes('T')) { const [d, t] = s.split('T'); return [d, t.slice(0, 5)]; }
  return [fallbackDate, fallbackTime];
}

function nearestCity(lat, lon) {
  let best = 'Islamabad', bestD = Infinity;
  for (const [city, [a, b]] of Object.entries(CITY_COORDS)) {
    const d = (a - lat) ** 2 + (b - lon) ** 2;
    if (d < bestD) { bestD = d; best = city; }
  }
  return best;
}
function useMyLocation(input, onDone) {
  if (!navigator.geolocation) { toast('Location is not supported on this device.', 'bad'); return; }
  toast('Finding your location…');
  navigator.geolocation.getCurrentPosition(
    p => { input.value = nearestCity(p.coords.latitude, p.coords.longitude); toast(`Showing cars near ${input.value}.`, 'ok'); onDone && onDone(); },
    () => toast('Could not get your location. Please type your city.', 'bad'),
    { timeout: 8000 });
}
function cityDatalist() {
  const cities = state.meta?.cities || Object.keys(CITY_COORDS);
  return `<datalist id="cityList">${cities.map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
}

// ================================================================= PAGES ====
const SLIDES = [
  { name: 'Rosso Red', t: 'Made to be noticed.', color: '#b3121b' },
  { name: 'Obsidian Black', t: 'Drive Beyond Limits.', color: '#121418' },
  { name: 'Deep Blue', t: 'Any city. Any day. Any hour.', color: '#1f3b73' },
  { name: 'Pearl White', t: 'Clean lines. Clear prices.', color: '#e9eaec' }
];
const SHOWROOM_PHOTOS = [
  { src: '/assets/hero/m4-front.jpg', label: 'Front' },
  { src: '/assets/hero/m4-side.jpg', label: 'Side profile' },
  { src: '/assets/hero/m4-rear.jpg', label: 'Rear' },
  { src: '/assets/hero/m4-sunset.jpg', label: 'Front at sunset' },
  { src: '/assets/hero/m4-interior.jpg', label: 'Interior' }
];
const RED_CARS = ['/assets/hero/m4-front.jpg', '/assets/hero/m4-sunset.jpg', '/assets/hero/m4-side.jpg', '/assets/hero/m4-rear.jpg'];
const DECK = ['/assets/hero/m5-3.jpg', '/assets/hero/m4-front.jpg', '/assets/hero/m4-interior.jpg', '/assets/hero/m4-side.jpg', '/assets/hero/m5-2.jpg'];
const HERO_SLIDES = [
  { img: '/assets/hero/m4-front.jpg', pos: '50% 55%', k: '01 / Experience', t: 'Drive Beyond Limits.' },
  { img: '/assets/hero/m5-3.jpg', pos: '50% 62%', k: '02 / Freedom', t: 'Any city. Any day. Any hour.' },
  { img: '/assets/hero/m5-2.jpg', pos: '50% 55%', k: '03 / Trust', t: 'Owner-approved. Every trip.' },
  { img: '/assets/hero/m5-1.jpg', pos: '50% 74%', k: '04 / Choice', t: 'With a driver, or on your own.' }
];
// cars with the clearest photos come first in lists and animations
const FEATURED = [18, 17, 16, 9, 7, 20, 14, 11, 19, 8, 13, 6, 10, 12, 5, 4, 1, 2, 15, 3];
const byFeatured = list => [...list].sort((a, b) => {
  const ra = FEATURED.indexOf(a.id), rb = FEATURED.indexOf(b.id);
  const pa = a.photos.length ? 0 : 1, pb = b.photos.length ? 0 : 1;
  return pa - pb || (ra < 0 ? 999 : ra) - (rb < 0 ? 999 : rb);
});

// counts numbers up when they scroll into view
function animateCounters(root = document) {
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const el = e.target, end = +el.dataset.count, suffix = el.dataset.suffix || '', t0 = performance.now();
    const tick = now => {
      const p = Math.min((now - t0) / 1400, 1), v = Math.round(end * (1 - Math.pow(1 - p, 3)));
      el.textContent = v + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), { threshold: 0.4 });
  $$('[data-count]', root).forEach(el => io.observe(el));
}

async function pageHome() {
  const d = defaultDates();
  const stats = state.meta?.stats || { cars: 12, owners: 3 };
  app.innerHTML = `
  <section class="hero2">
    <div class="hero-ambient" id="heroAmbient">${HERO_SLIDES.map((h, i) => `<div style="background-image:url('${h.img}')" class="${i ? '' : 'on'}"></div>`).join('')}</div>
    <div class="wrap hero2-grid">
      <div class="hero-copy">
        <p class="eyebrow anim-up" style="--d:.05s">The future of car renting</p>
        <h1 class="reveal-lines"><span class="line"><span style="--d:.15s">Your Journey.</span></span><span class="line"><span style="--d:.3s">Your Car.</span></span><span class="line accent"><span style="--d:.45s">Your Freedom.</span></span></h1>
        <p class="lede anim-up" style="--d:.7s">Discover and rent exceptional cars from people around you. Your next journey starts here.</p>
        <div class="hero-cta anim-up" style="--d:.85s">
          <a href="/cars" class="btn btn-primary btn-lg shine">Explore Cars ${I.arrow}</a>
          <a href="/list-car" class="btn btn-ghost btn-lg">List your car</a>
        </div>
        <div class="hero-meta anim-up" style="--d:1s">
          <div><b data-count="${stats.cars}">0</b>cars listed</div>
          <div><b data-count="${(state.meta?.cities || []).length || 8}">0</b>cities</div>
          <div><b data-count="100" data-suffix="%">0</b>owner-approved</div>
        </div>
      </div>
      <div class="stack-wrap anim-fade" style="--d:.3s">
        <div class="stack" id="stack">
          ${HERO_SLIDES.map((h, i) => `<figure class="stack-card" data-pos="${i}"><img src="${h.img}" alt="BMW M5" style="object-position:${h.pos}"><div class="stack-shade"></div></figure>`).join('')}
          <div class="stack-caption"><div class="kicker" id="heroKicker">${HERO_SLIDES[0].k}</div><h3 id="heroTitle">${HERO_SLIDES[0].t}</h3>
            <div class="stack-progress">${HERO_SLIDES.map((_, i) => `<button data-i="${i}" aria-label="Slide ${i + 1}"><i></i></button>`).join('')}</div></div>
        </div>
      </div>
    </div>
    <a href="#find" class="scroll-cue" aria-label="Scroll down"><span></span></a>
  </section>
  <div class="marquee" aria-hidden="true"><div class="marquee-track">${Array(2).fill(['Toyota', 'Suzuki', 'Honda', 'Kia', 'Haval', 'Hyundai', 'MG', 'Changan', 'Islamabad', 'Lahore', 'Karachi', 'Peshawar', 'With driver', 'Self-drive', 'Hourly', 'Daily'].map(w => `<span>${w}</span><i>✦</i>`).join('')).join('')}</div></div>

  <section class="section alt" id="find">
    <div class="wrap">
      <div class="section-head reveal"><div><h2>Find Your Perfect Ride</h2><p class="sub">Where would you like to go?</p></div></div>
      <form class="search-panel reveal" id="homeSearch" data-hourly-root>
        <div class="search-grid">
          <div class="field"><label>Location</label>
            <div class="control">${I.pin}<input name="city" list="cityList" placeholder="City or area, e.g. Lahore, DHA" autocomplete="off">
            <button type="button" class="loc-btn" id="locBtn" title="Use my location">${I.locate}</button></div></div>
          ${dateTimeFields('s', { startDate: d.start, startTime: '10:00', endDate: d.end, endTime: '10:00' })}
          <button class="btn btn-primary btn-lg search-go" type="submit">${I.search.replace('<svg', '<svg width="18" height="18"')} Search</button>
        </div>
        <div class="search-row2">
          <label class="toggle"><input type="checkbox" name="hourly"><span class="track"></span> Same day (hourly)</label>
          <span class="hint" data-hourly-hint hidden>Pick a time range on the same day. You'll pay per hour.</span>
          <div class="segmented" id="driverSeg"><button type="button" class="on" data-v="">Any</button><button type="button" data-v="without">Self-drive</button><button type="button" data-v="with">With driver</button></div>
        </div>
        ${cityDatalist()}
      </form>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="section-head reveal"><div><span class="kicker">Popular now</span><h2>Cars people love</h2><p class="sub">Popular Pakistani cars from trusted local owners.</p></div>
        <a href="/cars" class="btn btn-ghost">See all cars ${I.arrow}</a></div>
      <div class="car-grid" id="popular">${'<div class="skeleton"></div>'.repeat(15)}</div>
    </div>
  </section>

  <section class="section showroom">
    <div class="wrap showroom-grid">
      <div class="reveal">
        <span class="kicker">3D Showroom</span>
        <h2>Walk around it.<br>Every angle, real photos.</h2>
        <p class="sub">The ring spins by itself. Drag it, use the arrows, or tap the front photo to see it full size.</p>
        <a class="btn btn-primary btn-lg shine" href="/car/17" style="margin-top:28px">Rent this car ${I.arrow}</a>
      </div>
      <div class="showroom-frame reveal"><div id="photoRing"></div></div>
    </div>
  </section>

  <section class="section alt">
    <div class="wrap">
      <div class="section-head reveal"><div><span class="kicker">Browse by type</span><h2>Pick your kind of car</h2></div></div>
      <div class="type-grid">
        ${[['hatchback', '#b3121f', 'Hatchbacks', 'Easy in city traffic'], ['sedan', '#1f3b73', 'Sedans', 'Comfort for every trip'], ['suv', '#2b3340', 'SUVs', 'Space and power'], ['pickup', '#6b7280', 'Pickups', 'Built for hard work']]
          .map(([b, col, t, p]) => `<a class="type-tile reveal" data-tilt data-type="${b}" href="/cars?body=${b}"><div class="car-stage">${snapImg(b, col, 'front', t)}</div><h4>${t}</h4><p>${p}</p></a>`).join('')}
      </div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="section-head reveal"><div><span class="kicker">How it works</span><h2>Four steps to the road</h2><p class="sub">Every booking is approved by the car's owner.</p></div></div>
      <div class="steps">
        ${[['Search', 'Enter your city or location with exact pickup and return times. Only free cars are shown.', I.search],
           ['Apply', 'Choose a car, with or without a driver. See the full price before you send a request.', I.send],
           ['Owner decides', 'The owner accepts or declines. Contact details are shared once accepted.', I.shield],
           ['Drive', 'Meet the owner, show your ID, pay in cash and enjoy the ride.', I.key]]
          .map(([t, p, ic], i) => `<div class="step reveal" data-tilt data-n="0${i + 1}"><span class="num">STEP 0${i + 1}</span><div class="icon">${ic}</div><h4>${t}</h4><p>${p}</p></div>`).join('')}
      </div>
    </div>
  </section>

  <section class="section alt">
    <div class="wrap">
      <div class="section-head reveal"><div><span class="kicker">Why Aero</span><h2>Renting, made personal</h2></div></div>
      <div class="features">
        ${[[I.card, 'ID-checked members', 'Everyone registers with a CNIC, Passport or National ID card and a valid mobile number.'],
           [I.shield, 'No double bookings', 'Our system checks every date and time, so a car can never be confirmed twice.'],
           [I.wheel, 'With or without driver', 'Drive yourself or let a professional driver take the wheel for a fixed daily charge.'],
           [I.clock, 'Hourly or daily', 'Need a car for a few hours? Book a time range on the same day and pay per hour.'],
           [I.cash, 'Simple payments', 'Pay cash at pickup. Easypaisa or bank transfer if you and the owner agree.'],
           [I.sparkle, 'Smart suggestions', 'Wanted car taken? We suggest similar cars by price, type and brand.']]
          .map(([ic, t, p]) => `<div class="feature reveal"><div class="icon">${ic}</div><h4>${t}</h4><p>${p}</p></div>`).join('')}
      </div>
      <div class="stats-band reveal" style="margin-top:40px">
        <div><b data-count="${stats.cars}">0</b><span>cars available</span></div>
        <div><b data-count="${stats.owners}">0</b><span>trusted owners</span></div>
        <div><b data-count="${(state.meta?.cities || []).length || 8}">0</b><span>cities covered</span></div>
        <div><b>24/7</b><span>browse without an account</span></div>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="cta-band reveal">
        <div><h2>Your car can earn while you don't drive it.</h2>
          <p>List your car in two minutes, set your own price and approve every renter yourself.</p>
          <a href="/dashboard/list" class="btn btn-primary btn-lg">Become an owner ${I.arrow}</a></div>
        <div class="deck" id="deck">${DECK.map((src, i) => `<img src="${src}" alt="" data-pos="${i}">`).join('')}</div>
      </div>
    </div>
  </section>`;

  // ---- hero: 3D stack of photos that cycles
  const cards = $$('#stack .stack-card');
  let order = cards.map((_, i) => i), timer = null;
  const layoutStack = () => {
    order.forEach((ci, pos) => { cards[ci].dataset.pos = pos; });
    const cur = order[0];
    $('#heroKicker').textContent = HERO_SLIDES[cur].k; $('#heroTitle').textContent = HERO_SLIDES[cur].t;
    $$('#heroAmbient div').forEach((d, i) => d.classList.toggle('on', i === cur));
    $$('.stack-progress button').forEach((b, i) => { b.classList.toggle('on', i === cur); b.classList.remove('run'); void b.offsetWidth; if (i === cur) b.classList.add('run'); });
  };
  const advance = (to = null) => {
    const front = cards[order[0]];
    front.dataset.pos = 'out';
    setTimeout(() => {
      if (to === null) order.push(order.shift());
      else while (order[0] !== to) order.push(order.shift());
      layoutStack();
    }, 380);
  };
  const restart = () => { clearInterval(timer); timer = setInterval(() => advance(), 3000); };
  $$('.stack-progress button').forEach(b => b.onclick = () => { if (+b.dataset.i !== order[0]) advance(+b.dataset.i); restart(); });
  $('#stack').addEventListener('click', e => { if (e.target.closest('.stack-card')) { advance(); restart(); } });
  layoutStack(); restart();
  disposers.push(() => clearInterval(timer));
  const wrapEl = $('.stack-wrap');
  if (!matchMedia('(hover: none)').matches) {
    wrapEl.addEventListener('mousemove', e => {
      const r = wrapEl.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      $('#stack').style.transform = `rotateY(${-8 + x * 10}deg) rotateX(${-y * 8}deg)`;
    });
    wrapEl.addEventListener('mouseleave', () => { $('#stack').style.transform = ''; });
  }

  // ---- photo ring showroom (plain JS, see js/ring.js)
  import('./ring.js').then(({ mountShowroom }) => {
    const el = $('#photoRing');
    if (!el) return;
    const ringCtl = mountShowroom(el, SHOWROOM_PHOTOS, { speed: 14, resumeDelay: 2500 });
    disposers.push(() => ringCtl.destroy());
  });
  animateCounters(app);
  // ---- owner banner: shuffling photo deck
  const deckImgs = $$('#deck img');
  let deckOrder = deckImgs.map((_, i) => i);
  const deckTimer = setInterval(() => {
    const top = deckImgs[deckOrder[0]];
    top.dataset.pos = 'out';
    setTimeout(() => { deckOrder.push(deckOrder.shift()); deckOrder.forEach((ci, pos) => { deckImgs[ci].dataset.pos = pos; }); }, 450);
  }, 3000);
  disposers.push(() => clearInterval(deckTimer));


  // search form
  const form = $('#homeSearch');
  let driver = '';
  $$('#driverSeg button').forEach(b => b.onclick = () => { driver = b.dataset.v; $$('#driverSeg button').forEach(x => x.classList.toggle('on', x === b)); });
  wireHourly(form, 's');
  $('#locBtn').onclick = () => useMyLocation(form.city);
  form.onsubmit = e => {
    e.preventDefault();
    const { start, end, hourly } = readDT(form, 's');
    if (start >= end) { toast('Return time must be after pickup time.', 'bad'); return; }
    const q = new URLSearchParams({ city: form.city.value.trim(), start, end });
    if (hourly) q.set('hourly', '1');
    if (driver) q.set('driver', driver);
    location.href = '/cars?' + q.toString();
  };

  after();
  try {
    const r = await api('/cars?sort=popular');
    const el = $('#popular');
    const withPhotos = byFeatured(r.results);
    if (el) { el.innerHTML = withPhotos.slice(0, 15).map(c => carCard(c)).join(''); after(el); }
    // show a real photo on each "browse by type" tile
    $$('.type-tile[data-type]').forEach(tile => {
      const car = withPhotos.find(c => c.body === tile.dataset.type && c.photos.length);
      if (car) workingPhotos([car.photos[0]]).then(ok => { if (ok.length) $('.car-stage', tile).innerHTML = `<img class="photo ready" src="${esc(ok[0])}" alt="">`; });
    });
  } catch (e) { const el = $('#popular'); if (el) el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

// ------------------------------------------------------------------ explore --
async function pageCars(params) {
  const d = defaultDates();
  const [sd, st] = splitDT(params.get('start'), d.start, '10:00');
  const [ed, et] = splitDT(params.get('end'), d.end, '10:00');
  const hasDates = !!params.get('start');
  const hourly = params.get('hourly') === '1';
  const f = {
    city: params.get('city') || '', q: params.get('q') || '', body: params.get('body') || '', driver: params.get('driver') || '',
    min: params.get('min') || '', max: params.get('max') || '', trans: params.get('trans') || '', seats: params.get('seats') || '',
    sort: params.get('sort') || 'recommended'
  };
  app.innerHTML = `
  <div class="wrap page-head"><span class="kicker">Explore</span><h1>Find a car near you</h1><p>Browse freely. You only need an account when you apply.</p></div>
  <div class="wrap explore">
    <form class="filters" id="filters" data-hourly-root>
      <h3>Filters <button type="button" class="link" id="resetBtn" style="background:none;border:0;cursor:pointer;font-size:14px">Reset</button></h3>
      <div class="field"><label>Location</label>
        <div class="control">${I.pin}<input name="city" list="cityList" value="${esc(f.city)}" placeholder="City or area" autocomplete="off">
          <button type="button" class="loc-btn" id="locBtn" title="Use my location">${I.locate}</button></div></div>
      <label class="toggle"><input type="checkbox" name="useDates" ${hasDates ? 'checked' : ''}><span class="track"></span> Filter by dates</label>
      <div id="dateBox" ${hasDates ? '' : 'hidden'} style="display:flex;flex-direction:column;gap:14px">
        ${dateTimeFields('f', { startDate: sd, startTime: st, endDate: ed, endTime: et, hourly })}
        <label class="toggle"><input type="checkbox" name="hourly" ${hourly ? 'checked' : ''}><span class="track"></span> Same day (hourly)</label>
        <span class="hint" data-hourly-hint ${hourly ? '' : 'hidden'}>Choose a time range within one day.</span>
      </div>
      <div class="field"><label>Car model</label><div class="control">${I.search}<input name="q" value="${esc(f.q)}" placeholder="e.g. Corolla, Civic, Alto"></div></div>
      <div class="field"><label>Body type</label><div class="chips" id="bodyChips">
        ${[['', 'All'], ['hatchback', 'Hatchback'], ['sedan', 'Sedan'], ['suv', 'SUV'], ['pickup', 'Pickup']].map(([v, l]) => `<button type="button" class="chip ${f.body === v ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div></div>
      <div class="field"><label>Driver</label><div class="segmented" id="driverSeg">
        ${[['', 'Any'], ['without', 'Self-drive'], ['with', 'With driver']].map(([v, l]) => `<button type="button" class="${f.driver === v ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div></div>
      <div class="field"><label>Price per day (PKR)</label><div class="two">
        <input class="input" name="min" type="number" min="0" step="500" placeholder="Min" value="${esc(f.min)}">
        <input class="input" name="max" type="number" min="0" step="500" placeholder="Max" value="${esc(f.max)}"></div></div>
      <div class="two">
        <div class="field"><label>Gearbox</label><select class="input" name="trans"><option value="">Any</option><option ${f.trans === 'Automatic' ? 'selected' : ''}>Automatic</option><option ${f.trans === 'Manual' ? 'selected' : ''}>Manual</option></select></div>
        <div class="field"><label>Seats</label><select class="input" name="seats"><option value="">Any</option><option value="4" ${f.seats === '4' ? 'selected' : ''}>4+</option><option value="5" ${f.seats === '5' ? 'selected' : ''}>5+</option><option value="7" ${f.seats === '7' ? 'selected' : ''}>7+</option></select></div>
      </div>
      ${cityDatalist()}
    </form>
    <div>
      <div class="results-bar"><div class="count" id="count">Searching…</div>
        <div class="control" style="height:42px;width:auto"><select name="sort" id="sortSel" style="padding-right:10px">
          ${[['recommended', 'Recommended'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['popular', 'Most popular'], ['newest', 'Newest models']].map(([v, l]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select></div></div>
      <div id="results"><div class="car-grid">${'<div class="skeleton"></div>'.repeat(6)}</div></div>
    </div>
  </div>`;

  const form = $('#filters');
  let body = f.body, driver = f.driver, timer = null, seq = 0;
  const collect = () => {
    const q = new URLSearchParams();
    const v = { city: form.city.value.trim(), q: form.q.value.trim(), body, driver, min: form.min.value, max: form.max.value, trans: form.trans.value, seats: form.seats.value, sort: $('#sortSel').value };
    for (const [k, val] of Object.entries(v)) if (val && !(k === 'sort' && val === 'recommended')) q.set(k, val);
    if (form.useDates.checked) {
      const dt = readDT(form, 'f');
      if (dt.start && dt.end) { q.set('start', dt.start); q.set('end', dt.end); if (dt.hourly) q.set('hourly', '1'); }
    }
    return q;
  };
  const run = async () => {
    const q = collect();
    history.replaceState(null, '', '/cars' + (q.toString() ? '?' + q : ''));
    sessionStorage.setItem('aero-search', JSON.stringify({ start: q.get('start') || '', end: q.get('end') || '', hourly: q.get('hourly') === '1', driver: q.get('driver') || '' }));
    if (q.get('start') && q.get('start') >= q.get('end')) { $('#count').innerHTML = 'Check your dates'; $('#results').innerHTML = `<div class="notice warn">${I.info}<div>Return time must be after the pickup time.</div></div>`; return; }
    const mine = ++seq;
    try {
      const r = await api('/cars?' + q.toString());
      if (mine !== seq) return;
      $('#count').innerHTML = `${r.count} car${r.count === 1 ? '' : 's'} <span>${q.get('start') ? 'free for your dates' : 'available'}${r.bookedOut ? ` · ${r.bookedOut} already booked` : ''}</span>`;
      const list = (q.get('sort') || 'recommended') === 'recommended' ? byFeatured(r.results) : r.results;
      let html = r.count ? `<div class="car-grid">${list.map(c => carCard(c)).join('')}</div>`
        : `<div class="empty">${I.search.replace('<svg', '<svg width="34" height="34"')}<h3>No exact match</h3><p>Try another city, different dates or fewer filters.</p></div>`;
      if (r.suggestions.length) {
        html += `<div class="notice">${I.sparkle}<div><b>Similar cars for you.</b> ${esc(r.note)}</div></div>
          <div class="car-grid">${r.suggestions.map(c => carCard(c, { reasons: true })).join('')}</div>`;
      }
      $('#results').innerHTML = html;
      after($('#results'));
    } catch (e) { $('#results').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(run, 350); };

  $$('#bodyChips .chip').forEach(b => b.onclick = () => { body = b.dataset.v; $$('#bodyChips .chip').forEach(x => x.classList.toggle('on', x === b)); run(); });
  $$('#driverSeg button').forEach(b => b.onclick = () => { driver = b.dataset.v; $$('#driverSeg button').forEach(x => x.classList.toggle('on', x === b)); run(); });
  form.useDates.onchange = () => { $('#dateBox').hidden = !form.useDates.checked; run(); };
  wireHourly(form, 'f', later);
  form.addEventListener('input', e => { if (['city', 'q', 'min', 'max'].includes(e.target.name)) later(); });
  form.trans.onchange = run; form.seats.onchange = run; $('#sortSel').onchange = run;
  form.onsubmit = e => { e.preventDefault(); run(); };
  $('#locBtn').onclick = () => useMyLocation(form.city, run);
  $('#resetBtn').onclick = () => { location.href = '/cars'; };
  run();
}

// -------------------------------------------------------------- car detail --
async function pageCar(id) {
  app.innerHTML = `<div class="wrap" style="padding:60px 0"><div class="skeleton" style="min-height:480px"></div></div>`;
  let r;
  try { r = await api('/cars/' + id); }
  catch (e) { app.innerHTML = `<div class="wrap page-head"><h1>Car not found</h1><p>${esc(e.message)}</p><p style="margin-top:20px"><a class="btn btn-primary" href="/cars">Browse cars</a></p></div>`; return; }
  const c = r.car;
  const o = c.owner || { name: 'Owner', city: '', memberSince: '', cars: 1, idType: 'CNIC' };
  const mine = state.user && state.user.id === o.id;
  const d = defaultDates();
  const saved = JSON.parse(sessionStorage.getItem('aero-search') || '{}');
  const [sd, st] = splitDT(saved.start, d.start, '10:00');
  const [ed, et] = splitDT(saved.end, d.end, '10:00');
  const hourlyOk = c.hourlyRate > 0;
  const startHourly = hourlyOk && !!saved.hourly;
  const driveDefault = c.driveMode === 'driver' ? '1' : (saved.driver === 'with' && c.driveMode === 'both' ? '1' : '0');

  app.innerHTML = `
  <div class="wrap detail">
    <div>
      <div class="crumbs"><a href="/cars">Explore</a> / <span>${esc(c.city)}</span> / <span>${esc(c.title)}</span></div>
      <h1>${esc(c.title)}</h1>
      <div class="loc" style="font-size:15.5px">${I.pin}${esc(c.area ? c.area + ', ' : '')}${esc(c.city)} · ${c.year} · ${esc(c.colorName)} · ${c.trips} trip${c.trips === 1 ? '' : 's'}</div>
      <div id="media" style="margin-top:24px"><div class="viewer skeleton" style="min-height:0"></div></div>
      <div class="spec-grid">
        <div class="spec">${I.seat}<b>${c.seats} seats</b><span>Capacity</span></div>
        <div class="spec">${I.gear}<b>${esc(c.transmission)}</b><span>Gearbox</span></div>
        <div class="spec">${I.fuel}<b>${esc(c.fuel)}</b><span>Fuel</span></div>
        <div class="spec">${I.wheel}<b>${c.driveMode === 'self' ? 'Self-drive' : c.driveMode === 'driver' ? 'With driver' : 'Both'}</b><span>Driving</span></div>
      </div>
      <h3 style="margin:0 0 8px">About this car</h3>
      <p style="color:var(--text-2);margin:0 0 26px">${esc(c.description || 'No description provided.')}</p>
      <div class="owner-card">
        <span class="avatar">${esc(o.name.split(' ').map(p => p[0]).slice(0, 2).join(''))}</span>
        <div style="flex:1"><b>${esc(o.name)}</b> <span class="verified">${I.check} ${esc(o.idType)} provided</span>
          <div class="meta">Owner in ${esc(o.city)} · member since ${o.memberSince} · ${o.cars} car${o.cars === 1 ? '' : 's'} listed</div></div>
      </div>
      <div style="margin-top:26px">
        <h3 style="margin:0 0 10px">Rates</h3>
        <div class="breakdown">
          <div class="row"><span>Per day (24 hours)</span><b>${pkr(c.dailyRate)}</b></div>
          ${hourlyOk ? `<div class="row"><span>Per hour (same-day trips, max one day)</span><b>${pkr(c.hourlyRate)}</b></div>` : `<div class="row"><span>Hourly rental</span><span>Not offered</span></div>`}
          ${c.driveMode !== 'self' ? `<div class="row"><span>Driver per day${c.driveMode === 'driver' ? ' (required)' : ' (optional)'}</span><b>+ ${pkr(c.driverRate)}</b></div><div class="row"><span>With driver, per day</span><b>${pkr(c.dailyRate + c.driverRate)}</b></div>` : ''}
        </div>
      </div>
      ${r.booked.length ? `<div style="margin-top:26px"><h3 style="margin:0 0 10px">Already booked</h3><div class="booked-list">${r.booked.map(b => `<div>${fmtDT(b.start)} → ${fmtDT(b.end)}</div>`).join('')}</div></div>` : ''}
    </div>

    <aside class="book-panel" data-hourly-root>
      <div class="price-table">
        ${c.driveMode !== 'driver' ? `<div><span>${I.key.replace('<svg', '<svg width="16" height="16"')} Self-drive</span><b>${pkr(c.dailyRate)}</b><small>/day</small></div>` : ''}
        ${c.driveMode !== 'self' ? `<div class="drv"><span>${I.wheel.replace('<svg', '<svg width="16" height="16"')} With driver</span><b>${pkr(c.dailyRate + c.driverRate)}</b><small>/day</small></div>` : ''}
        <p class="hint" style="margin:4px 0 0">Prices set by the owner${c.hourlyRate ? ` · same-day from ${pkr(c.hourlyRate)}/hour` : ''}.</p>
      </div>
      ${mine ? `<div class="notice" style="margin:0">${I.info}<div>This is your car. Manage it from <a class="link" href="/dashboard/cars">My cars</a>.</div></div>` : `
      <form id="bookForm" style="display:flex;flex-direction:column;gap:14px">
        ${hourlyOk ? `<label class="toggle"><input type="checkbox" name="hourly" ${startHourly ? 'checked' : ''}><span class="track"></span> Same day (hourly)</label>` : `<input type="checkbox" name="hourly" hidden>`}
        ${dateTimeFields('b', { startDate: sd, startTime: st, endDate: startHourly ? sd : ed, endTime: et, hourly: startHourly })}
        <span class="hint" data-hourly-hint ${startHourly ? '' : 'hidden'}>Hourly booking: pick a time range on one day.</span>
        ${c.driveMode === 'both' ? `<div class="field"><label>Driver</label><div class="segmented" id="drvSeg"><button type="button" data-v="0" class="${driveDefault === '0' ? 'on' : ''}">Self-drive · ${pkr(c.dailyRate)}</button><button type="button" data-v="1" class="${driveDefault === '1' ? 'on' : ''}">With driver · ${pkr(c.dailyRate + c.driverRate)}</button></div></div>`
          : `<div class="hint">${c.driveMode === 'driver' ? I.info.replace('<svg', '<svg width="14" height="14" style="vertical-align:-2px"') + ' This car comes with a professional driver.' : 'Self-drive only. Bring your driving licence.'}</div>`}
        <div class="breakdown" id="quoteBox"><div class="row"><span>Calculating price…</span></div></div>
        <div class="field"><label>Your offer (optional)</label><input class="input" name="offer" type="number" min="0" step="100" placeholder="Leave empty to pay the listed price"></div>
        <div class="field"><label>Payment</label><div class="pay-opts" id="payOpts">
          <div class="pay-opt on" data-v="cash">Cash<small>at pickup</small></div>
          <div class="pay-opt" data-v="easypaisa">Easypaisa<small>by agreement</small></div>
          <div class="pay-opt" data-v="bank">Bank<small>by agreement</small></div></div></div>
        <div class="field"><label>Message to owner (optional)</label><textarea class="input" name="note" maxlength="300" placeholder="Purpose of trip, pickup place…"></textarea></div>
        <div class="err" id="bookErr" hidden></div>
        <button class="btn btn-primary btn-lg btn-block" id="applyBtn" type="submit">${state.user ? 'Apply for this car' : 'Log in to apply'} ${I.arrow}</button>
        <p class="hint" style="margin:0;text-align:center">The owner must accept before the car is yours. You won't pay anything now.</p>
      </form>`}
    </aside>
  </div>
  ${r.similar.length ? `<section class="section alt"><div class="wrap"><div class="section-head"><div><span class="kicker">Similar cars</span><h2>You might also like</h2><p class="sub">Picked by similar price, type and brand.</p></div></div>
    <div class="car-grid">${r.similar.map(s => carCard(s, { reasons: true })).join('')}</div></div></section>` : ''}`;

  // real photos first; a 3D model only when the owner has not added photos yet
  const photos = await workingPhotos(c.photos);
  const media = $('#media');
  if (photos.length) {
    media.innerHTML = `<div class="gallery">
      <div class="gallery-main"><img id="galMain" src="${esc(photos[0])}" alt="${esc(c.title)}">
        ${photos.length > 1 ? `<button class="gal-nav prev" data-step="-1" aria-label="Previous photo">‹</button><button class="gal-nav next" data-step="1" aria-label="Next photo">›</button>` : ''}
        <span class="gal-count" id="galCount">1 / ${photos.length}</span></div>
      ${photos.length > 1 ? `<div class="gallery-thumbs">${photos.map((p, i) => `<button class="${i ? '' : 'on'}" data-i="${i}"><img src="${esc(p)}" alt="Photo ${i + 1}"></button>`).join('')}</div>` : ''}
    </div>`;
    let cur = 0;
    const show = i => {
      cur = (i + photos.length) % photos.length;
      $('#galMain').src = photos[cur];
      $('#galCount').textContent = `${cur + 1} / ${photos.length}`;
      $$('.gallery-thumbs button').forEach((b, j) => b.classList.toggle('on', j === cur));
    };
    $$('.gallery-thumbs button').forEach(b => b.onclick = () => show(+b.dataset.i));
    $$('.gal-nav').forEach(b => b.onclick = () => show(cur + +b.dataset.step));
  } else {
    media.innerHTML = `<div class="viewer"><canvas id="studio" aria-label="3D model of the car"></canvas>
      ${has3D ? '' : `<img src="${fallbackSvg(c.color)}" alt="" style="position:absolute;inset:15%;width:70%">`}
      <div class="floor"></div><span class="hint-3d">No photos yet · 3D preview, drag to rotate</span></div>`;
    const m = await three();
    if (m && $('#studio')) {
      try { const studio = m.createStudio($('#studio'), { body: c.body, color: c.color }); disposers.push(() => studio.dispose()); } catch (e) { console.warn(e); }
    }
  }
  after();
  if (mine) return;

  const form = $('#bookForm');
  let withDriver = driveDefault, payment = 'cash', lastQuote = null;
  $$('#drvSeg button').forEach(b => b.onclick = () => { withDriver = b.dataset.v; $$('#drvSeg button').forEach(x => x.classList.toggle('on', x === b)); quote(); });
  $$('#payOpts .pay-opt').forEach(p => p.onclick = () => { payment = p.dataset.v; $$('#payOpts .pay-opt').forEach(x => x.classList.toggle('on', x === p)); });
  const showErr = msg => { const e = $('#bookErr'); e.textContent = msg || ''; e.hidden = !msg; };

  async function quote() {
    const { start, end } = readDT(form, 'b');
    sessionStorage.setItem('aero-search', JSON.stringify({ ...saved, start, end, hourly: form.hourly.checked }));
    try {
      const q = await api('/quote', { method: 'POST', data: { carId: c.id, start, end, withDriver } });
      const box = $('#quoteBox');
      if (!q.quote.ok) { box.innerHTML = `<div class="row"><span class="err">${esc(q.quote.error)}</span></div>`; lastQuote = null; return; }
      const x = q.quote; lastQuote = x;
      const unit = x.hourly ? 'hour' : 'day';
      box.innerHTML = `
        <div class="row"><span>${x.hourly ? pkr(c.hourlyRate) + ' × ' + x.units + ' hours' + (x.basePrice < x.units * c.hourlyRate ? ' (capped at 1 day)' : '') : pkr(c.dailyRate) + ' × ' + x.units + ' ' + unit + (x.units > 1 ? 's' : '')}</span><span>${pkr(x.basePrice)}</span></div>
        ${x.driverPrice ? `<div class="row"><span>Driver</span><span>${pkr(x.driverPrice)}</span></div>` : ''}
        <div class="row total"><span>Total</span><span>${pkr(x.total)}</span></div>
        ${q.available ? '' : `<div class="row"><span class="err">Already booked for part of this time. Try other times or see similar cars below.</span></div>`}`;
      form.offer.placeholder = `Listed price: ${pkr(x.total)}`;
    } catch (e) { $('#quoteBox').innerHTML = `<div class="row"><span class="err">${esc(e.message)}</span></div>`; }
  }
  if (hourlyOk) wireHourly(form, 'b', quote);
  else { [form.bStartDate, form.bEndDate, form.bStartTime, form.bEndTime].forEach(el => el.addEventListener('change', quote)); }
  quote();

  form.onsubmit = async e => {
    e.preventDefault(); showErr('');
    if (!state.user) {
      sessionStorage.setItem('aero-redirect', '/car/' + c.id);
      toast('Please log in or create an account to apply.');
      location.href = '/login'; return;
    }
    const { start, end } = readDT(form, 'b');
    if (!lastQuote) { showErr('Please choose valid dates and times first.'); return; }
    const btn = $('#applyBtn'); btn.disabled = true;
    try {
      await api('/bookings', { method: 'POST', data: { carId: c.id, start, end, withDriver, offer: form.offer.value, payment, note: form.note.value } });
      modal(`<div style="text-align:center"><div style="width:64px;height:64px;border-radius:50%;background:var(--ok-soft);color:var(--ok);display:grid;place-items:center;margin:0 auto 14px">${I.check.replace('<svg', '<svg width="30" height="30"')}</div>
        <h3>Request sent!</h3><p style="color:var(--muted)">${esc(o.name)} will review your request for the ${esc(c.title)}. You'll see the status in My trips, and the owner's phone number appears once accepted.</p>
        <div class="actions" style="justify-content:center"><button class="btn btn-ghost" data-close>Stay here</button><a class="btn btn-primary" href="/dashboard/trips" data-close>Go to My trips</a></div></div>`);
    } catch (err) { showErr(err.message); }
    btn.disabled = false;
  };
}

// --------------------------------------------------------------------- auth --
function authArt(title, text, img = '/assets/hero/m5-3.jpg') {
  return `<div class="auth-art photo-art"><img class="kenburns" src="${img}" alt=""><div class="art-shade"></div><div class="copy"><span class="kicker">Aero</span><h2>${title}</h2><p>${text}</p></div></div>`;
}
async function mountAuthArt(body, color) {
  const m = await three();
  const cv = $('#authCanvas');
  if (m && cv) { try { const st = m.createStudio(cv, { body, color, real: true }); disposers.push(() => st.dispose()); } catch {} }
}
function afterLogin() {
  const go = sessionStorage.getItem('aero-redirect') || '/dashboard/trips';
  sessionStorage.removeItem('aero-redirect');
  location.href = go;
  refreshPending();
}

function pageLogin() {
  if (state.user) { location.href = '/dashboard/trips'; return; }
  app.innerHTML = `<div class="auth">${authArt('Welcome back.', 'Log in to apply for cars, manage your trips and respond to requests for your own cars.')}
    <div class="auth-form"><form class="auth-card" id="loginForm">
      <h1>Log in</h1><p class="sub">New to Aero? <a class="link" href="/register">Create an account</a></p>
      <div class="field"><label>Email or mobile number</label><input class="input" name="login" autocomplete="username" placeholder="you@example.com or 0300 1234567" required></div>
      <div class="field"><label>Password</label><div class="pw-wrap"><input class="input" type="password" name="password" autocomplete="current-password" required><button type="button" data-pw>Show</button></div></div>
      <div class="err" id="err" hidden></div>
      <button class="btn btn-primary btn-lg btn-block">Log in ${I.arrow}</button>
      <div class="demo-box"><b>Demo accounts</b> (password <code>aero1234</code>):<br>Renter <code>renter@aero.pk</code> · Owner <code>ahmed@aero.pk</code></div>
    </form></div></div>`;

  wirePw();
  const form = $('#loginForm');
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = $('button.btn', form); btn.disabled = true;
    try {
      const r = await api('/login', { method: 'POST', data: { login: form.login.value.trim(), password: form.password.value } });
      setSession(r.token, r.user); toast(`Welcome back, ${r.user.name.split(' ')[0]}!`, 'ok'); afterLogin();
    } catch (err) { $('#err').textContent = err.message; $('#err').hidden = false; btn.disabled = false; }
  };
}
function wirePw() {
  $$('[data-pw]').forEach(b => b.onclick = () => { const i = b.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password'; b.textContent = i.type === 'password' ? 'Show' : 'Hide'; });
}

function pageRegister() {
  if (state.user) { location.href = '/dashboard/trips'; return; }
  const data = { idType: 'cnic' };
  let step = 1;
  app.innerHTML = `<div class="auth">${authArt('Join Aero in three steps.', 'Rent cars from people you trust, or list your own car and earn. We only ask for what keeps everyone safe.', '/assets/hero/m5-1.jpg')}
    <div class="auth-form"><form class="auth-card" id="regForm" novalidate></form></div></div>`;

  const form = $('#regForm');
  const cities = state.meta?.cities || Object.keys(CITY_COORDS);

  const ID_INFO = {
    cnic: { label: 'CNIC number', ph: '35202-1234567-1', test: v => /^\d{13}$/.test(v.replace(/[-\s]/g, '')), err: 'CNIC must have 13 digits, e.g. 35202-1234567-1.' },
    passport: { label: 'Passport number', ph: 'AB1234567', test: v => /^(?=.*\d)[A-Za-z0-9]{6,9}$/.test(v.replace(/[-\s]/g, '')), err: 'Passport number must be 6 to 9 letters and digits.' },
    national: { label: 'National ID card number', ph: 'ID number as printed on your card', test: v => /^[A-Za-z0-9]{5,20}$/.test(v.replace(/[-\s]/g, '')), err: 'National ID number must be 5 to 20 letters and digits.' }
  };
  const phoneOk = v => { let d = v.replace(/[\s-]/g, '').replace(/^\+/, ''); if (d.startsWith('92')) d = d.slice(2); else if (d.startsWith('0')) d = d.slice(1); return /^3\d{9}$/.test(d); };

  function draw() {
    const bars = [1, 2, 3].map(i => `<div class="${i <= step ? 'on' : ''}"></div>`).join('');
    let inner = '';
    if (step === 1) inner = `
      <span class="step-label">Step 1 of 3 · Account</span>
      <div class="field"><label>Full name</label><input class="input" name="name" value="${esc(data.name || '')}" autocomplete="name" placeholder="As on your ID document"></div>
      <div class="field"><label>Email</label><input class="input" name="email" type="email" value="${esc(data.email || '')}" autocomplete="email" placeholder="you@example.com"></div>
      <div class="field"><label>Password</label><div class="pw-wrap"><input class="input" type="password" name="password" value="${esc(data.password || '')}" autocomplete="new-password" placeholder="At least 8 characters, letters and numbers"><button type="button" data-pw>Show</button></div></div>
      <div class="field"><label>City</label><select class="input" name="city">${cities.map(c => `<option ${data.city === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>`;
    if (step === 2) {
      const info = ID_INFO[data.idType];
      inner = `
      <span class="step-label">Step 2 of 3 · Identity</span>
      <div class="field"><label>Identity document</label><div class="id-tabs">
        <div class="id-tab ${data.idType === 'cnic' ? 'on' : ''}" data-v="cnic">${I.card}<b>CNIC</b><small>Pakistani ID</small></div>
        <div class="id-tab ${data.idType === 'passport' ? 'on' : ''}" data-v="passport">${I.passport}<b>Passport</b><small>Any country</small></div>
        <div class="id-tab ${data.idType === 'national' ? 'on' : ''}" data-v="national">${I.globe}<b>National ID</b><small>Other country card</small></div>
      </div></div>
      <div class="field"><label>${info.label}</label><input class="input" name="idNumber" value="${esc(data.idNumber || '')}" placeholder="${info.ph}"></div>
      <div class="field"><label>Mobile number</label><div class="control">${I.phone}<input name="phone" type="tel" value="${esc(data.phone || '')}" placeholder="0300 1234567" autocomplete="tel"></div>
        <span class="hint">A valid Pakistani mobile number. Shared with the other person only after a booking is confirmed.</span></div>`;
    }
    if (step === 3) inner = `
      <span class="step-label">Step 3 of 3 · Rules &amp; regulations</span>
      <p class="sub" style="margin:0">Please read the Aero rules. Scroll to the end to accept.</p>
      <div class="rules-box" id="rulesBox">${RULES_HTML}</div>
      <label class="check"><input type="checkbox" name="accept" id="acceptBox" disabled> <span>I have read and accept the Aero rules and regulations.</span></label>
      <label class="check"><input type="checkbox" name="truth"> <span>I confirm that my name, ID document and mobile number are true and belong to me.</span></label>`;
    form.innerHTML = `<div class="stepper">${bars}</div><h1>Create account</h1>
      <p class="sub">Already registered? <a class="link" href="/login">Log in</a></p>
      ${inner}
      <div class="err" id="err" hidden></div>
      <div style="display:flex;gap:10px">${step > 1 ? '<button type="button" class="btn btn-ghost btn-lg" id="backBtn">Back</button>' : ''}
        <button class="btn btn-primary btn-lg" style="flex:1" type="submit">${step < 3 ? 'Continue' : 'Create my account'} ${I.arrow}</button></div>`;
    wirePw();
    $('#backBtn', form)?.addEventListener('click', () => { save(); step--; draw(); });
    $$('.id-tab', form).forEach(t => t.onclick = () => { save(); data.idType = t.dataset.v; data.idNumber = ''; draw(); });
    const rb = $('#rulesBox', form);
    if (rb) rb.addEventListener('scroll', () => { if (rb.scrollTop + rb.clientHeight >= rb.scrollHeight - 20) $('#acceptBox').disabled = false; });
    form.querySelector('input')?.focus();
  }
  function save() { new FormData(form).forEach((v, k) => { if (!['accept', 'truth'].includes(k)) data[k] = v; }); }
  const err = m => { const e = $('#err', form); e.textContent = m; e.hidden = !m; };

  form.onsubmit = async e => {
    e.preventDefault(); save(); err('');
    if (step === 1) {
      if (!/^[A-Za-z .'-]{2,60}$/.test((data.name || '').trim())) return err('Please enter your full name (letters only).');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email || '')) return err('Please enter a valid email address.');
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,64}$/.test(data.password || '')) return err('Password needs at least 8 characters with a letter and a number.');
      step = 2; draw(); return;
    }
    if (step === 2) {
      if (!ID_INFO[data.idType].test(data.idNumber || '')) return err(ID_INFO[data.idType].err);
      if (!phoneOk(data.phone || '')) return err('Enter a valid Pakistani mobile number, e.g. 0300 1234567.');
      step = 3; draw(); return;
    }
    if (!form.accept.checked) return err('You must read and accept the rules and regulations.');
    if (!form.truth.checked) return err('Please confirm that your information is true.');
    const btn = $('button[type=submit]', form); btn.disabled = true;
    try {
      const r = await api('/register', { method: 'POST', data: { ...data, acceptRules: '1' } });
      setSession(r.token, r.user);
      toast('Welcome to Aero! Your account is ready.', 'ok');
      afterLogin();
    } catch (ex) {
      btn.disabled = false; err(ex.message);
      if (/email|name|password/i.test(ex.message)) { step = 1; draw(); err(ex.message); }
      else if (/CNIC|Passport|National|mobile|ID/i.test(ex.message)) { step = 2; draw(); err(ex.message); }
    }
  };
  draw();
}

// ---------------------------------------------------------------- dashboard --
async function pageDashboard(tab, params) {
  if (!state.user) {
    sessionStorage.setItem('aero-redirect', location.pathname + location.search);
    toast('Please log in to open your dashboard.');
    location.href = '/login'; return;
  }
  tab = tab || 'trips';
  let stats = { cars: 0, pending: 0, confirmed: 0, completed: 0, revenue: 0, upcoming: 0 };
  try { stats = (await api('/owner/stats')).stats; state.pending = stats.pending; renderNav(); } catch {}
  app.innerHTML = `<div class="wrap">
    <div class="dash-head"><div><span class="kicker">Dashboard</span><h1>Hi, ${esc(state.user.name.split(' ')[0])}</h1></div>
      <a href="/cars" class="btn btn-ghost">Find a car ${I.arrow}</a></div>
    <div class="stat-cards">
      <div class="stat-card"><span>Cars listed</span><b>${stats.cars}</b></div>
      <div class="stat-card"><span>Pending requests</span><b>${stats.pending}</b></div>
      <div class="stat-card"><span>Confirmed / completed</span><b>${stats.confirmed} / ${stats.completed}</b></div>
      <div class="stat-card"><span>Earnings (confirmed)</span><b>${pkr(stats.revenue)}</b></div>
    </div>
    <div class="tabs">
      ${[['trips', 'My trips'], ['requests', 'Requests'], ['cars', 'My cars'], ['list', params.get('edit') ? 'Edit car' : 'List a car']]
        .map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${l}${k === 'requests' && stats.pending ? ` <span class="badge">${stats.pending}</span>` : ''}</button>`).join('')}
    </div>
    <div id="tabBody"></div></div>`;
  $$('.tabs button').forEach(b => b.onclick = () => { location.href = '/dashboard/' + b.dataset.tab; });
  const body = $('#tabBody');
  if (tab === 'trips') return tabTrips(body);
  if (tab === 'requests') return tabRequests(body);
  if (tab === 'cars') return tabCars(body);
  if (tab === 'list') return tabList(body, params.get('edit'));
}

function bookingRow(b, owner) {
  const dur = `${b.units} ${b.hourly ? 'hour' : 'day'}${b.units > 1 ? 's' : ''}`;
  const price = b.finalTotal ? pkr(b.finalTotal) : b.offerTotal ? `${pkr(b.offerTotal)} offered <s style="color:var(--muted)">${pkr(b.listedTotal)}</s>` : pkr(b.listedTotal);
  const other = owner ? b.renter : b.owner;
  const phone = other?.phone;
  let actions = '';
  if (owner && b.status === 'pending') actions = `<button class="btn btn-ok btn-sm" data-act="accept" data-id="${b.id}">Accept</button><button class="btn btn-danger btn-sm" data-act="reject" data-id="${b.id}">Decline</button>`;
  if (owner && b.status === 'confirmed') actions = `<button class="btn btn-ghost btn-sm" data-act="complete" data-id="${b.id}">Mark completed</button>`;
  if (!owner && (b.status === 'pending' || b.status === 'confirmed')) actions = `<button class="btn btn-danger btn-sm" data-act="cancel" data-id="${b.id}">Cancel</button>`;
  return `<div class="row-card">
    <div class="car-stage">${b.car ? coverImg(b.car, b.car.title) : ''}</div>
    <div>
      <h4>${esc(b.car?.title || 'Removed car')} <span class="status ${b.status}">${b.status}</span></h4>
      <div class="meta"><span>${I.cal.replace('<svg', '<svg width="14" height="14" style="vertical-align:-2px"')} <b>${fmtDT(b.start)}</b> → <b>${fmtDT(b.end)}</b></span><span>${dur}${b.withDriver ? ' · with driver' : ' · self-drive'}</span></div>
      <div class="meta" style="margin-top:4px"><span>${owner ? `Renter: <b>${esc(b.renter?.name)}</b> (${esc(b.renter?.idType)} provided, member since ${b.renter?.memberSince})` : `Owner: <b>${esc(b.owner?.name)}</b> · ${esc(b.car?.area ? b.car.area + ', ' : '')}${esc(b.car?.city || '')}`}</span>
        <span>Total: <b>${price}</b> · ${PAY_LABEL[b.payment]}</span></div>
      ${b.note ? `<div class="note">“${esc(b.note)}”</div>` : ''}
      ${phone ? `<div class="contact-reveal" style="margin-top:8px">${I.phone.replace('<svg', '<svg width="16" height="16"')} <a href="tel:${esc(phone)}">${esc(phone)}</a> · call to arrange pickup${b.payment === 'cash' ? ' · pay cash at pickup' : ''}</div>` : ''}
    </div>
    <div class="actions">${actions}${b.car && !b.car.deleted ? `<a class="link" style="font-size:14px" href="/car/${b.car.id}">View car</a>` : ''}</div>
  </div>`;
}

async function bookingActions(root, reload) {
  $$('[data-act]', root).forEach(btn => btn.onclick = async () => {
    const act = btn.dataset.act;
    const labels = { accept: ['Accept this request?', 'The car will be reserved for these dates and overlapping requests will be declined automatically.', 'Accept'],
      reject: ['Decline this request?', 'The renter will see that you declined.', 'Decline'],
      cancel: ['Cancel this booking?', 'The owner will see that you cancelled.', 'Cancel booking'],
      complete: ['Mark trip as completed?', 'Do this after the car is returned.', 'Mark completed'] }[act];
    if (!(await confirmBox(labels[0], labels[1], labels[2], act === 'reject' || act === 'cancel'))) return;
    try { await api(`/bookings/${btn.dataset.id}/${act}`, { method: 'POST' }); toast('Done.', 'ok'); reload(); refreshPending(); }
    catch (e) { toast(e.message, 'bad'); }
  });
}

async function tabTrips(body) {
  const r = await api('/bookings/mine').catch(e => ({ bookings: [], error: e.message }));
  body.innerHTML = r.bookings.length ? `<div class="list">${r.bookings.map(b => bookingRow(b, false)).join('')}</div>`
    : `<div class="empty" style="margin-bottom:80px">${I.car.replace('<svg', '<svg width="36" height="36"')}<h3>No trips yet</h3><p>Find a car and send your first request.</p><a class="btn btn-primary" href="/cars" style="margin-top:10px">Explore cars</a></div>`;
  after(body); bookingActions(body, () => tabTrips(body));
}
async function tabRequests(body) {
  const r = await api('/owner/requests').catch(() => ({ bookings: [] }));
  body.innerHTML = r.bookings.length ? `<div class="list">${r.bookings.map(b => bookingRow(b, true)).join('')}</div>`
    : `<div class="empty" style="margin-bottom:80px">${I.send.replace('<svg', '<svg width="36" height="36"')}<h3>No requests yet</h3><p>When someone applies for one of your cars, it appears here for you to accept or decline.</p><a class="btn btn-primary" href="/dashboard/list" style="margin-top:10px">List a car</a></div>`;
  after(body); bookingActions(body, () => pageDashboard('requests', new URLSearchParams()));
}
async function tabCars(body) {
  const r = await api('/owner/cars').catch(() => ({ cars: [] }));
  body.innerHTML = r.cars.length ? `<div class="list">${r.cars.map(c => `
    <div class="row-card"><div class="car-stage">${coverImg(c, c.title)}</div>
      <div><h4>${esc(c.title)} <span class="status ${c.hidden ? 'hidden' : 'confirmed'}">${c.hidden ? 'Hidden' : 'Visible'}</span></h4>
        <div class="meta"><span>${c.year} · ${esc(c.colorName)} · ${BODY_LABEL[c.body]}</span><span>${esc(c.area ? c.area + ', ' : '')}${esc(c.city)}</span></div>
        <div class="meta" style="margin-top:4px"><span>${c.photos.length} photo${c.photos.length === 1 ? '' : 's'}</span><span><b>${pkr(c.dailyRate)}</b>/day${c.hourlyRate ? ` · <b>${pkr(c.hourlyRate)}</b>/hour` : ''}${c.driveMode !== 'self' ? ` · driver ${pkr(c.driverRate)}/day` : ''}</span><span>${c.trips} trips</span></div></div>
      <div class="actions"><a class="btn btn-ghost btn-sm" href="/dashboard/list?edit=${c.id}">Edit</a>
        <button class="btn btn-ghost btn-sm" data-car="${c.id}" data-do="toggle">${c.hidden ? 'Show' : 'Hide'}</button>
        <button class="btn btn-danger btn-sm" data-car="${c.id}" data-do="delete">Delete</button>
        <a class="link" style="font-size:14px" href="/car/${c.id}">View page</a></div></div>`).join('')}</div>`
    : `<div class="empty" style="margin-bottom:80px">${I.key.replace('<svg', '<svg width="36" height="36"')}<h3>You haven't listed a car</h3><p>List your car, set your price and start earning.</p><a class="btn btn-primary" href="/dashboard/list" style="margin-top:10px">List a car</a></div>`;
  after(body);
  $$('[data-do]', body).forEach(b => b.onclick = async () => {
    if (b.dataset.do === 'delete' && !(await confirmBox('Delete this car?', 'It will be removed from Aero and its pending requests declined.', 'Delete', true))) return;
    try { await api(`/owner/cars/${b.dataset.car}/${b.dataset.do}`, { method: 'POST' }); toast('Saved.', 'ok'); tabCars(body); }
    catch (e) { toast(e.message, 'bad'); }
  });
}

async function tabList(body, editId) {
  let c = { brand: '', model: '', year: 2022, city: state.user.city || '', area: '', body: 'sedan', color: '#16181d', colorName: 'Black', transmission: 'Automatic', fuel: 'Petrol', seats: 5, dailyRate: '', hourlyRate: '', driveMode: 'both', driverRate: 2500, description: '', photos: [] };
  if (editId) {
    try { const r = await api('/owner/cars'); const f = r.cars.find(x => String(x.id) === String(editId)); if (f) c = f; } catch {}
  }
  let saved = [...(c.photos || [])];   // photos already on the server (edit mode)
  let pending = [];                     // new photos (data URLs) waiting to upload
  body.innerHTML = `<div class="list-car">
    <form id="carForm" class="form-grid">
      <div class="full"><h2 style="margin:0 0 4px;font-size:24px;letter-spacing:-.02em">${editId ? 'Edit your car' : 'List your car on Aero'}</h2>
        <p class="hint" style="margin:0">${editId ? 'Changes go live as soon as you save.' : 'Fill in the details, add real photos and publish. Your car is live straight away. You approve every renter yourself.'}</p></div>
      <div class="field"><label>Brand</label><input class="input" name="brand" value="${esc(c.brand)}" placeholder="Toyota, Suzuki, Honda…" required></div>
      <div class="field"><label>Model</label><input class="input" name="model" value="${esc(c.model)}" placeholder="Corolla Altis, Alto VXL…" required></div>
      <div class="field"><label>Model year</label><input class="input" name="year" type="number" min="1990" max="2027" value="${c.year}"></div>
      <div class="field"><label>Body type</label><select class="input" name="body">${Object.entries(BODY_LABEL).map(([v, l]) => `<option value="${v}" ${c.body === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label>City</label><input class="input" name="city" list="cityList" value="${esc(c.city)}" required></div>
      <div class="field"><label>Area</label><input class="input" name="area" value="${esc(c.area)}" placeholder="DHA Phase 5, F-10…"></div>
      <div class="field full"><label>Colour</label><div class="color-row" id="colors">
        ${PAINTS.map(([h, n]) => `<button type="button" style="background:${h}" data-h="${h}" data-n="${n}" title="${n}" class="${c.color === h ? 'on' : ''}"></button>`).join('')}
        <input type="color" id="customColor" value="${esc(c.color)}" title="Custom colour"><input class="input" name="colorName" value="${esc(c.colorName)}" style="width:170px;height:40px" placeholder="Colour name"></div></div>
      <div class="field"><label>Gearbox</label><select class="input" name="transmission"><option ${c.transmission === 'Automatic' ? 'selected' : ''}>Automatic</option><option ${c.transmission === 'Manual' ? 'selected' : ''}>Manual</option></select></div>
      <div class="field"><label>Fuel</label><select class="input" name="fuel">${['Petrol', 'Diesel', 'Hybrid', 'Electric'].map(f => `<option ${c.fuel === f ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
      <div class="field"><label>Seats</label><input class="input" name="seats" type="number" min="2" max="15" value="${c.seats}"></div>
      <div class="field"><label>Price per day (PKR)</label><input class="input" name="dailyRate" type="number" min="1000" step="100" value="${c.dailyRate}" placeholder="e.g. 8000" required></div>
      <div class="field"><label>Price per hour (PKR, optional)</label><input class="input" name="hourlyRate" type="number" min="0" step="50" value="${c.hourlyRate || ''}" placeholder="Leave empty for no hourly rentals"></div>
      <div class="field"><label>Driving options</label><select class="input" name="driveMode">
        <option value="self" ${c.driveMode === 'self' ? 'selected' : ''}>Self-drive only</option>
        <option value="both" ${c.driveMode === 'both' ? 'selected' : ''}>Self-drive or with driver</option>
        <option value="driver" ${c.driveMode === 'driver' ? 'selected' : ''}>With driver only</option></select></div>
      <div class="field" id="drvField"><label>Driver charge per day (PKR)</label><input class="input" name="driverRate" type="number" min="500" step="100" value="${c.driverRate || 2500}"></div>
      <div class="field full"><label>Description</label><textarea class="input" name="description" maxlength="400" placeholder="Condition, features, rules for your car…">${esc(c.description)}</textarea></div>
      <input type="hidden" name="color" value="${esc(c.color)}">
      <div class="err full" id="err" hidden></div>
      <div class="full" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn btn-primary btn-lg" id="saveBtn">${editId ? 'Save changes' : 'Publish car'} ${I.arrow}</button>
        ${editId ? `<a class="btn btn-ghost btn-lg" href="/dashboard/cars">Cancel</a>` : ''}<span class="hint" id="progress"></span></div>
      ${cityDatalist()}
    </form>
    <div class="photo-panel">
      <h3 style="margin:0">Photos <span class="hint" id="photoCount"></span></h3>
      <p class="hint" style="margin:0">Add up to 8 real photos of your car: front, back, sides and interior. The first photo is the cover.</p>
      <label class="dropzone" id="dropzone">${I.sparkle.replace('<svg', '<svg width="28" height="28"')}
        <b>Click to add photos</b><span>or drag &amp; drop · JPG, PNG, WEBP</span>
        <input type="file" id="photoInput" accept="image/jpeg,image/png,image/webp" multiple hidden></label>
      <div class="photo-grid" id="photoGrid"></div>
    </div>
  </div>`;
  const form = $('#carForm');
  const setColor = (h, n) => { form.color.value = h; if (n) form.colorName.value = n; $('#customColor').value = h; $$('#colors button').forEach(b => b.classList.toggle('on', b.dataset.h === h)); };
  $$('#colors button').forEach(b => b.onclick = () => setColor(b.dataset.h, b.dataset.n));
  $('#customColor').oninput = e => setColor(e.target.value, null);
  const drv = () => { $('#drvField').hidden = form.driveMode.value === 'self'; };
  form.driveMode.onchange = drv; drv();

  function drawPhotos() {
    const all = [...saved.map(u => ({ src: u, saved: true })), ...pending.map((d, i) => ({ src: d, saved: false, i }))];
    $('#photoCount').textContent = all.length ? `(${all.length}/8)` : '';
    $('#photoGrid').innerHTML = all.map((p, k) => `<div class="photo-item">
      <img src="${esc(p.src)}" alt="Photo ${k + 1}" onerror="this.closest('.photo-item').classList.add('broken')">
      ${k === 0 ? '<span class="cover-tag">Cover</span>' : ''}
      <div class="photo-actions">
        ${k && p.saved ? `<button type="button" data-cover="${esc(p.src)}">Make cover</button>` : ''}
        <button type="button" ${p.saved ? `data-del="${esc(p.src)}"` : `data-drop="${p.i}"`}>Remove</button></div>
      ${p.saved ? '' : '<span class="new-tag">New</span>'}</div>`).join('');
    $$('[data-drop]').forEach(b => b.onclick = () => { pending.splice(+b.dataset.drop, 1); drawPhotos(); });
    $$('[data-del]').forEach(b => b.onclick = async () => {
      try { const r = await api(`/owner/cars/${editId}/photos/delete`, { method: 'POST', data: { url: b.dataset.del } }); saved = r.car.photos; drawPhotos(); toast('Photo removed.'); }
      catch (e) { toast(e.message, 'bad'); }
    });
    $$('[data-cover]').forEach(b => b.onclick = async () => {
      try { const r = await api(`/owner/cars/${editId}/photos/cover`, { method: 'POST', data: { url: b.dataset.cover } }); saved = r.car.photos; drawPhotos(); toast('Cover photo updated.', 'ok'); }
      catch (e) { toast(e.message, 'bad'); }
    });
  }
  async function addFiles(files) {
    for (const f of [...files]) {
      if (saved.length + pending.length >= 8) { toast('A car can have at most 8 photos.', 'bad'); break; }
      try { pending.push(await resizePhoto(f)); } catch (e) { toast(e.message, 'bad'); }
    }
    $('#err').hidden = true;
    drawPhotos();
  }
  $('#photoInput').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  const dz = $('#dropzone');
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', e => addFiles(e.dataTransfer.files));
  drawPhotos();

  form.onsubmit = async e => {
    e.preventDefault();
    $('#err').hidden = true;
    if (!editId && !pending.length) { $('#err').textContent = 'Please add at least one real photo of your car.'; $('#err').hidden = false; $('#dropzone').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const data = Object.fromEntries(new FormData(form));
    if (!data.hourlyRate) data.hourlyRate = 0;
    const btn = $('#saveBtn'); btn.disabled = true;
    try {
      const r = editId ? await api(`/owner/cars/${editId}/update`, { method: 'POST', data }) : await api('/owner/cars', { method: 'POST', data });
      const id = r.car.id;
      for (let i = 0; i < pending.length; i++) {
        $('#progress').textContent = `Uploading photo ${i + 1} of ${pending.length}…`;
        await api(`/owner/cars/${id}/photos`, { method: 'POST', data: { image: pending[i] } });
      }
      toast(editId ? 'Changes saved.' : 'Your car is live on Aero!', 'ok');
      location.href = '/car/' + id;
    } catch (ex) { $('#err').textContent = ex.message; $('#err').hidden = false; btn.disabled = false; $('#progress').textContent = ''; }
  };
}

// ------------------------------------------------------------- help / about --
function contactCard() {
  const ct = state.meta?.contact || { email: 'jamiulalampial@gmail.com', phones: ['+92 321 4587309', '+92 333 5172046'] };
  return `<aside class="contact-card"><h3 style="margin:0">Still need help?</h3><p class="hint" style="margin:0">Our team replies within a few hours, 9 AM to 9 PM every day.</p>
    <a class="contact-line" href="mailto:${esc(ct.email)}"><span class="icon">${I.mail}</span><span><small>Email</small><b>${esc(ct.email)}</b></span></a>
    ${ct.phones.map((p, i) => `<a class="contact-line" href="tel:${esc(p.replace(/\s/g, ''))}"><span class="icon">${I.phone}</span><span><small>${i ? 'Phone' : 'Phone / WhatsApp'}</small><b>${esc(p)}</b></span></a>`).join('')}
    <a class="contact-line" href="/rules"><span class="icon">${I.shield}</span><span><small>Read</small><b>Rules &amp; regulations</b></span></a></aside>`;
}
function pageHelp() {
  app.innerHTML = `<div class="wrap page-head"><span class="kicker">Help centre</span><h1>Questions &amp; answers</h1><p>Everything you need to know about renting and listing on Aero.</p></div>
  <div class="wrap help-layout"><div class="faq">${FAQ.map(([q, a], i) => `<details ${i === 0 ? 'open' : ''}><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>${contactCard()}</div>`;
}
function pageRules() {
  app.innerHTML = `<div class="wrap page-head"><span class="kicker">Rules &amp; regulations</span><h1>Aero community rules</h1><p>Every member accepts these rules when they register.</p></div>
  <div class="wrap help-layout"><div class="rules-box" style="max-height:none;padding:30px 34px;font-size:16px">${RULES_HTML}</div>${contactCard()}</div>`;
}
function pageAbout() {
  app.innerHTML = `<div class="wrap page-head"><span class="kicker">About Aero</span><h1>Rent cars from people you trust.</h1><p>A peer-to-peer car rental marketplace made in Pakistan.</p></div>
  <section class="section" style="padding-top:20px"><div class="wrap about-grid">
    <div class="prose">
      <p>Most people cannot afford to own a car, and renting one for a few days through an agency is expensive and full of paperwork. At the same time, private cars stand parked most of the day, and their owners have no simple, trusted way to earn from them.</p>
      <p>Informal deals in social-media groups have no availability check, no clear price and no record of the agreement. <b>Aero fixes that.</b></p>
      <h3>How Aero works</h3>
      <p>Renters search by city and exact time, see a clear price set by the owner, and send a request, with or without a driver. The owner approves or declines. Our system checks every booking so the same car can never be confirmed twice for overlapping times.</p>
      <h3>Built with C++</h3>
      <p>The whole Aero backend, from the web server to bookings, pricing, suggestions and data storage, is written in C++ as our university project at NUST.</p>
    </div>
    <div class="coverflow reveal" id="coverflow"><div class="cf-track" id="cfTrack"></div>
      <div class="cf-info"><b id="cfTitle">Loading cars…</b><span id="cfPrice"></span></div>
      <div class="cf-bar"><i id="cfBar"></i></div></div>
  </div></section>
  <section class="section alt"><div class="wrap"><div class="section-head"><div><span class="kicker">Team</span><h2>The people behind Aero</h2></div></div>
    <div class="team">
      <div class="owner-card"><span class="avatar">AR</span><div><b>Abdur Rafey</b><div class="meta">Project lead, C++ core, WebAssembly &amp; deployment</div></div></div>
      <div class="owner-card"><span class="avatar">MA</span><div><b>Muhammad Toufik Junayed Abir</b><div class="meta">Accounts, search &amp; booking</div></div></div>
      <div class="owner-card"><span class="avatar">JP</span><div><b>Jamiul Alam Pial</b><div class="meta">Owner tools, dashboard &amp; data storage</div></div></div>
    </div></div></section>`;
  mountCoverflow();
  after();
}

// Cover-flow of cars from the site (About page)
async function mountCoverflow() {
  let cars = [];
  try { cars = byFeatured((await api('/cars?sort=popular')).results.filter(c => c.photos.length)); } catch {}
  const track = $('#cfTrack');
  if (!track || !cars.length) return;
  // one car per model, so the animation shows many different cars
  const seen = new Set();
  cars = cars.filter(c => { const k = c.brand + c.model.split(' ')[0]; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 12);
  track.innerHTML = cars.map((c, i) => `<a class="cf-card" href="/car/${c.id}" data-i="${i}"><img src="${esc(c.photos[0])}" alt="${esc(c.title)}" draggable="false"></a>`).join('');
  const cards = $$('.cf-card', track), n = cards.length;
  let cur = 0, timer = null, paused = false;
  const show = () => {
    cards.forEach((card, i) => {
      let off = i - cur;
      if (off > n / 2) off -= n; if (off < -n / 2) off += n;
      const a = Math.abs(off), sgn = Math.sign(off);
      card.style.transform = `translateX(${off * 46}%) translateZ(${-a * 150}px) rotateY(${-sgn * Math.min(a, 1) * 42}deg) scale(${a ? 0.92 : 1})`;
      card.style.zIndex = 100 - a;
      card.style.opacity = a > 2 ? 0 : 1;
      card.style.filter = `brightness(${a ? 0.55 : 1})`;
      card.classList.toggle('center', a === 0);
      card.tabIndex = a === 0 ? 0 : -1;
    });
    const c = cars[cur];
    $('#cfTitle').textContent = c.title;
    $('#cfPrice').textContent = `${c.city} · ${c.driveMode === 'driver' ? 'with driver ' + pkr(c.dailyRate + c.driverRate) : 'from ' + pkr(c.dailyRate)}/day`;
    const bar = $('#cfBar'); bar.classList.remove('run'); void bar.offsetWidth; if (!paused) bar.classList.add('run');
  };
  const go = i => { cur = (i + n) % n; show(); };
  const start = () => { clearInterval(timer); timer = setInterval(() => { if (!paused) go(cur + 1); }, 2800); };
  cards.forEach(card => card.addEventListener('click', e => {
    const i = +card.dataset.i;
    if (i !== cur) { e.preventDefault(); go(i); start(); }
  }));
  const box = $('#coverflow');
  box.addEventListener('mouseenter', () => { paused = true; $('#cfBar').classList.remove('run'); });
  box.addEventListener('mouseleave', () => { paused = false; show(); start(); });
  let sx = null;
  box.addEventListener('pointerdown', e => { sx = e.clientX; });
  box.addEventListener('pointerup', e => { if (sx !== null && Math.abs(e.clientX - sx) > 40) { go(cur + (e.clientX < sx ? 1 : -1)); start(); } sx = null; });
  show(); start();
  disposers.push(() => clearInterval(timer));
}

// ------------------------------------------------------------------ router ---
async function route() {
  disposers.forEach(fn => { try { fn(); } catch {} });
  disposers = [];
  $('#navLinks').classList.remove('open');
  // old #/ links still work: turn them into real addresses
  if (location.hash.startsWith('#/')) { location.replace(location.hash.slice(1)); return; }
  const path = location.pathname || '/';
  const qs = location.search.slice(1);
  const params = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean);
  const top = parts[0] || 'home';
  $$('.nav-links a').forEach(a => a.classList.toggle('active', a.dataset.nav === (top === 'car' ? 'cars' : (top === 'dashboard' && parts[1] === 'list') ? 'list-car' : top)));
  window.scrollTo({ top: 0, behavior: 'instant' });

  if (top === 'cars') {
    // remember the search so a car page can reuse the same dates
    if (params.get('start')) sessionStorage.setItem('aero-search', JSON.stringify({ start: params.get('start'), end: params.get('end'), hourly: params.get('hourly') === '1', driver: params.get('driver') || '' }));
  }
  if (top === 'home') return pageHome();
  if (top === 'cars') return pageCars(params);
  if (top === 'car' && parts[1]) return pageCar(parts[1]);
  if (top === 'login') return pageLogin();
  if (top === 'register') return pageRegister();
  if (top === 'dashboard') return pageDashboard(parts[1] === 'list' ? 'list' : parts[1], params);
  if (top === 'list-car') return pageDashboard('list', params);
  if (top === 'help') return pageHelp();
  if (top === 'rules') return pageRules();
  if (top === 'about') return pageAbout();
  app.innerHTML = `<div class="wrap page-head" style="padding-bottom:120px"><h1>Page not found</h1><p>The page you are looking for doesn't exist.</p><p style="margin-top:20px"><a class="btn btn-primary" href="/">Go home</a></p></div>`;
}

// -------------------------------------------------------------------- start --
async function init() {
  $('#year').textContent = new Date().getFullYear();
  try { state.token = localStorage.getItem('aero-token'); } catch {}
  renderNav();
  BACKEND = await detectBackend();
  if (BACKEND === 'wasm') {
    try { wasmMod = await import('./wasm-api.js'); await wasmMod.initWasmBackend(); }
    catch (e) { console.error(e); app.innerHTML = '<div class="wrap page-head"><h1>Could not start</h1><p>Your browser could not run the Aero engine. Please use a recent Chrome, Safari or Edge.</p></div>'; return; }
  }
  const meta = api('/meta').then(r => { state.meta = r; }).catch(() => {});
  if (state.token) {
    try { const r = await api('/me'); state.user = r.user; renderNav(); refreshPending(); }
    catch { setSession(null, null); }
  }
  await Promise.race([meta, new Promise(r => setTimeout(r, 1200))]);
  route();
  setInterval(refreshPending, 60000);
}
init();
