
const R = window.__RECIPES__;
const $ = s => document.querySelector(s);
const grid = $('#grid'), dlg = $('#dlg'), dlgBody = $('#dlgBody');

// The filter bar sticks right under the header, whatever height the header wraps to.
// (touch-action:manipulation in the CSS stops a quick double tap on a control from zooming.)
const hdr = $('header');
const pinFilters = () => document.documentElement.style.setProperty(
  '--hdr', Math.floor(hdr.getBoundingClientRect().height) + 'px');
pinFilters();
if (window.ResizeObserver) new ResizeObserver(pinFilters).observe(hdr);

function opts(sel, vals, label){
  sel.innerHTML = `<option value="">${label}</option>` +
    vals.map(v => `<option>${v}</option>`).join('');
}
opts($('#fCuisine'), [...new Set(R.map(r=>r.cuisine))].sort(), 'All cuisines 全部菜式');
opts($('#fCourse'), window.__COURSES__.filter(c=>R.some(r=>r.course===c)), 'All courses 全部類別');
opts($('#fDiet'), [...new Set(R.flatMap(r=>r.diets))].sort(), 'Any diet 任何飲食');

function stars(n){ return n ? '★'.repeat(Math.round(n)) : ''; }

// Photos live in bundles of 25, keyed by recipe id; r.image names the bundle.
// A bundle is fetched the first time one of its photos scrolls near the
// screen; after that every photo in it is ready.
const PICS = new Map(), BUNDLES = new Map();
function loadBundle(name){
  return fetch(`img/${name}.bin?v=${window.SITE_V}`)
    .then(res => { if (!res.ok) throw new Error(res.status); return res.arrayBuffer(); })
    .then(unseal)
    .then(buf => {
      const n = new DataView(buf).getUint32(0, true);
      const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
      let at = 4 + n;
      for (const [id, len] of head) {
        PICS.set(id, URL.createObjectURL(
          new Blob([new Uint8Array(buf, at, len)], {type: 'image/jpeg'})));
        at += len;
      }
    });
}
function bundle(name){
  if (!BUNDLES.has(name))
    BUNDLES.set(name, loadBundle(name).catch(() => BUNDLES.delete(name)));  // a later scroll retries
  return BUNDLES.get(name);
}
function showPic(img){
  const id = img.dataset.pic;
  if (PICS.has(id)) { img.src = PICS.get(id); return; }
  bundle(img.dataset.b).then(() => { if (PICS.has(id)) img.src = PICS.get(id); });
}
const picWatch = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { picWatch.unobserve(e.target); showPic(e.target); }
}), {rootMargin: '800px 0px'});
function hydrate(root){
  root.querySelectorAll('img[data-pic]:not([src])').forEach(i => picWatch.observe(i));
}
function imgTag(r){ return `<img data-pic="${r.id}" data-b="${r.image}" alt="">`; }

function card(r){
  const img = r.image ? imgTag(r)
                      : `<div class="noimg"></div>`;
  const rating = r.rating
    ? `<div class="rating">${r.rating.toFixed(1)}★ <small>(${(r.reviews||0).toLocaleString()})</small></div>` : '';
  const t = r.totalTime ? `<div class="meta">${r.totalTime}</div>` : '';
  return `<div class="card" data-id="${r.id}">${img}<div class="body">
    <h3>${r.title}${r.zh&&r.zh.title?`<span class="zht">${r.zh.title}</span>`:''}</h3>${rating}${t}
    <div class="badges"><span class="badge cui">${r.cuisine}</span>
    <span class="badge">${r.course}</span>
    <span class="badge lang">${({'en':'EN','zh-Hant':'繁','zh-Hans':'简'})[r.langGroup]||''}</span></div></div></div>`;
}

// Render matches in chunks so a tablet never has to build 2,000+ cards at once.
const CHUNK = 120;
let matched = [], shown = 0;

function renderMore(){
  const next = matched.slice(shown, shown + CHUNK);
  grid.insertAdjacentHTML('beforeend', next.map(card).join(''));
  hydrate(grid);
  shown += next.length;
}

function apply(){
  const c = $('#fCuisine').value, co = $('#fCourse').value, d = $('#fDiet').value;
  const mr = parseFloat($('#fRating').value) || 0;
  const q = $('#fSearch').value.trim().toLowerCase();
  const tm = $('#fTm').value, lg = $('#fLang').value;
  matched = R.filter(r =>
    (!c || r.cuisine===c) && (!co || r.course===co) &&
    (!d || r.diets.includes(d)) && ((r.rating||0) >= mr) &&
    (!tm || (r.tmVersions||[]).includes(tm)) &&
    (!lg || r.langGroup===lg) &&
    (!q || r.title.toLowerCase().includes(q) ||
       (r.zh && r.zh.title && r.zh.title.includes(q)) ||
       (r.zh && r.zh.ingredients && r.zh.ingredients.some(pr=>(pr[0]||'').includes(q))) ||
       r.ingredientGroups.some(g=>g.items.some(i=>(i.name||'').toLowerCase().includes(q)))));
  picWatch.disconnect();
  grid.innerHTML = matched.length ? '' :
    '<p style="color:#8b847a">Nothing matches those filters.</p>';
  shown = 0;
  renderMore();
  $('#count').textContent = `${matched.length} of ${R.length} recipes`;
}

window.addEventListener('scroll', () => {
  if (shown < matched.length &&
      window.innerHeight + window.scrollY > document.body.offsetHeight - 900) renderMore();
}, {passive: true});

grid.addEventListener('click', e => {
  const el = e.target.closest('.card'); if(!el) return;
  const r = R.find(x=>x.id===el.dataset.id);
  const facts = [
    r.rating ? `<b>${r.rating.toFixed(1)}★</b> (${(r.reviews||0).toLocaleString()} ratings)` : '',
    r.activeTime ? `Active ${r.activeTime}` : '', r.totalTime ? `Total ${r.totalTime}` : '',
    r.serves ? `Serves ${r.serves}` : '', r.difficulty || '',
    r.cuisine, r.course,
    ({'en':'English','zh-Hant':'繁體中文','zh-Hans':'简体中文'})[r.langGroup]
      + (r.language ? ` (${r.language})` : ''),
    ...(r.diets||[])
  ].filter(Boolean).join(' &nbsp;·&nbsp; ');
  const scaler = r.servesQty ? `<div class="scaler">
      <label>Serves 份量</label>
      <button data-step="-1">−</button>
      <input id="portions" type="number" min="0.25" step="0.25" value="${r.servesQty}">
      <span class="unit">${r.servesUnit}</span>
      <button data-step="1">+</button>
      <span class="hint">scales ingredients only 只調整食材份量 — times/temps/speeds unchanged 時間溫度速度不變</span>
    </div>` : '';
  curR = r; curMode = r.zh ? 'bi' : 'orig'; curPortions = r.servesQty || 0;
  const langBar = r.zh ? `<div class="langbar">
      <button data-m="orig" class="lb">English</button>
      <button data-m="zh" class="lb">中文</button>
      <button data-m="bi" class="lb on">EN+中文</button>
      <span class="mt">中文為機器翻譯 machine translation</span></div>` : '';
  dlgBody.innerHTML = `<button class="close" onclick="dlg.close()">✕</button>
    ${r.image?imgTag(r):''}
    <h2>${r.title}${r.zh&&r.zh.title?`<div class="zsub">${r.zh.title}</div>`:''}</h2>
    <div class="facts">${facts}</div>${awakeBar()}${langBar}
    <h4>Ingredients 食材</h4>${scaler}<div id="ingBox"></div>
    <h4>Method 步驟</h4><div id="stepBox"></div>
    ${r.devices.length?`<h4>Devices 器具</h4><p>${r.devices.join(', ')}</p>`:''}
    ${notesHtml(r)}
    <div class="src">Source: ${r.url}</div>`;
  dlgBody.querySelectorAll('img[data-pic]').forEach(showPic);
  renderIngredients(); renderSteps();
  const pi = document.getElementById('portions');
  if (pi) {
    pi.addEventListener('input', () => { curPortions = parseFloat(pi.value); renderIngredients(); });
    dlgBody.querySelectorAll('.scaler button').forEach(b =>
      b.addEventListener('click', () => {
        // Serving units vary wildly (4 portions vs 200 g), so step proportionally.
        const sv = r.servesQty;
        const step = sv >= 20 ? Math.max(1, Math.round(sv / 8)) : (sv >= 4 ? 1 : 0.5);
        pi.value = Math.max(0.25, (parseFloat(pi.value) || r.servesQty) +
          step * parseInt(b.dataset.step));
        curPortions = parseFloat(pi.value); renderIngredients();
      }));
  }
  dlgBody.querySelectorAll('.langbar .lb').forEach(b =>
    b.addEventListener('click', () => {
      curMode = b.dataset.m;
      dlgBody.querySelectorAll('.langbar .lb').forEach(x=>x.classList.toggle('on', x===b));
      renderIngredients(); renderSteps();
    }));
  dlg.showModal(); dlgBody.parentElement.scrollTop = 0; awakeWire();
});

function notesHtml(r){
  if(!r.notes.length) return '';
  const zh = (r.zh && r.zh.notes) || [];
  return '<h4>Notes 備註</h4>' + r.notes.map((x,i) =>
    `<p>${x}${zh[i] && curMode!=='orig' ? `<span class="zhl">${zh[i]}</span>` : ''}</p>`).join('');
}

// Round to something a cook can actually measure.
function pretty(n){
  if (!isFinite(n)) return '';
  const a = Math.abs(n);
  if (a >= 100) return String(Math.round(n));
  if (a >= 10)  return String(Math.round(n * 2) / 2);
  if (a >= 1)   return String(Math.round(n * 4) / 4);
  return String(Math.round(n * 100) / 100);
}

let curR = null, curMode = 'orig', curPortions = 0;

function renderIngredients(){
  const r = curR, base = r.servesQty || 0;
  const f = (base && curPortions) ? curPortions / base : 1;
  const box = document.getElementById('ingBox');
  if (!box) return;
  const zh = (r.zh && r.zh.ingredients) || null;
  let k = 0;
  box.innerHTML = r.ingredientGroups.map(g => {
    const items = g.items.map(i => {
      const z = zh ? zh[k] : null; k++;
      let amount = '';
      if (i.qty) amount = (pretty(i.qty * f) + ' ' + (i.unit || '')).trim();
      let en = (amount + ' ' + i.name).trim();
      if (i.prep) en += '，、,。;；'.includes(i.prep[0]) ? i.prep : ', ' + i.prep;
      if (i.optional) en += ' (optional)';
      let zl = '';
      if (z && z[0]) zl = (amount + ' ' + z[0]).trim() + (z[1] ? '，' + z[1] : '');
      let txt;
      if (!z || curMode === 'orig') txt = en;
      else if (curMode === 'zh') txt = zl || en;
      else txt = en + (zl ? `<span class="zhl">${zl}</span>` : '');
      const changed = i.qty && Math.abs(f - 1) > 0.001 ? ' class="scaled"' : '';
      return `<li${changed}>${txt}</li>`;
    }).join('');
    return (g.title ? `<b>${g.title}</b>` : '') + `<ul>${items}</ul>`;
  }).join('');
}

function renderSteps(){
  const r = curR;
  const box = document.getElementById('stepBox');
  if (!box) return;
  const zh = (r.zh && r.zh.steps) || null;
  let n = 0, k = 0;
  box.innerHTML = r.stepGroups.map(g => {
    const start = n + 1;
    const inner = g.steps.map(s => {
      const z = zh ? zh[k] : null; k++; n++;
      let txt;
      if (!z || curMode === 'orig') txt = s;
      else if (curMode === 'zh') txt = z || s;
      else txt = s + (z ? `<span class="zhl">${z}</span>` : '');
      return `<li>${txt}</li>`;
    }).join('');
    return (g.title ? `<b>${g.title}</b>` : '') + `<ol start="${start}">${inner}</ol>`;
  }).join('');
}
dlg.addEventListener('click', e => { if(e.target===dlg) dlg.close(); });
['#fCuisine','#fCourse','#fDiet','#fRating','#fSearch','#fTm','#fLang']
  .forEach(s => $(s).addEventListener('input', apply));
apply();

// Keep the screen on while a recipe is open, so it doesn't lock mid-cooking.
// On by default; the choice is remembered on this device. Screen Wake Lock API:
// iPadOS 16.4+ in Safari/Chrome, 18.4+ when opened from a Home Screen icon.
// The system drops the lock whenever the page is hidden, so it is taken again
// on return, or on the next tap if the browser wants a tap first.
const AWAKE_KEY = window.SITE_NS + '-awake';
let awakeWanted = (() => { try { return localStorage.getItem(AWAKE_KEY) !== 'off'; } catch (e) { return true; } })();
let awakeLock = null, awakeBusy = false, awakeAgain = false;

function awakeBar(){
  if (!('wakeLock' in navigator))
    return `<div class="awakebar"><span class="awakeHint">To keep the screen on while cooking, set Settings › Display &amp; Brightness › Auto-Lock to Never. 如需螢幕常亮，請把「自動鎖定」設為「永不」。</span></div>`;
  return `<div class="awakebar"><button type="button" id="awakeBtn" class="awake${awakeWanted ? ' on' : ''}"
    aria-pressed="${awakeWanted}">☀︎ Keep screen on 保持螢幕常亮</button><span class="awakeHint" id="awakeHint"></span></div>`;
}
function awakeSay(t){ const h = document.getElementById('awakeHint'); if (h) h.textContent = t; }

async function awakeSync(){
  if (!('wakeLock' in navigator)) return;
  if (awakeBusy) { awakeAgain = true; return; }
  awakeBusy = true;
  try {
    do {
      awakeAgain = false;
      const want = awakeWanted && dlg.open && document.visibilityState === 'visible';
      if (want && !awakeLock) {
        try {
          const lock = await navigator.wakeLock.request('screen');
          lock.addEventListener('release', () => { if (awakeLock === lock) awakeLock = null; });
          awakeLock = lock;
          awakeSay('');
        } catch (err) {
          awakeSay('Screen may still lock: tap the recipe to retry. 螢幕或會鎖定，請輕觸重試');
        }
      } else if (!want && awakeLock) {
        const lock = awakeLock; awakeLock = null;
        try { await lock.release(); } catch (e) { /* already released */ }
      }
    } while (awakeAgain);
  } finally { awakeBusy = false; }
}

function awakeWire(){
  const b = document.getElementById('awakeBtn');
  if (b) b.addEventListener('click', () => {
    awakeWanted = !awakeWanted;
    b.classList.toggle('on', awakeWanted);
    b.setAttribute('aria-pressed', awakeWanted);
    try { localStorage.setItem(AWAKE_KEY, awakeWanted ? 'on' : 'off'); } catch (e) { /* not kept */ }
    awakeSay('');
    awakeSync();
  });
  awakeSync();
}
dlg.addEventListener('close', awakeSync);
dlg.addEventListener('pointerdown', () => { if (awakeWanted && !awakeLock) awakeSync(); });
document.addEventListener('visibilitychange', awakeSync);
