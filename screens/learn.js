// Apprendre (2026-12-14, refait le 2026-12-23 avec l'utilisateur : « la première page n'a rien d'attrayant ») : débuter, un
// geste à la fois, et se débloquer (« comment je fais pour… »). La page : la prochaine leçon en grand, avec son film, puis
// tous les gestes en tuiles ; la loupe les cherche. Une leçon : Regarde (le film), À toi (le même geste, dans l'espace
// d'exercice), « Ça va où ? » là où on confond, puis pour de vrai, dans son carnet.
// « À toi » : l'app elle-même, avec les données d'exercice (store.enterPractice) ; la consigne reste en haut, au-dessus des
// feuilles, et le bon bouton s'éclaire quand on hésite ou qu'on touche à côté (screens/guide.js), sans jamais bloquer.
// Quitter ou réussir ramène l'espace de l'utilisateur, tel qu'il était. Ni pièces ni points.
import { icon, catIcon } from '../core/icons.js';
import { buzz, toast, $, $$, closeAllSheets, afterSheets, reducedMotion } from '../core/ui.js';
import { topbarHTML, wireBack } from './parts.js';
import { LESSONS, lessonOf, practiceCommands } from '../domain/lessons.js';
import { pref, enterPractice, leavePractice, inPractice, transactions, accounts, account, balances, subscribe } from '../core/store.js';
import { today, money, esc } from '../core/format.js';
import { pauseCloud, resumeCloud } from '../core/cloud.js';
import { pauseCopies, resumeCopies } from '../core/backup.js';
import { currentSpace } from '../core/spaces.js';
import { spaceHead } from '../core/avatar.js';
import { filmHTML, filmSay, playFilm } from './film.js';
import { nextStep, reachable } from './guide.js';

/** @typedef {import('../domain/lessons.js').Lesson} Lesson */
/** @typedef {{ go: (h: string, o?: any) => void, back: (f?: string) => void, openEntry: (o?: any) => void }} Ctx */
/** @typedef {'film'|'try'|'sort'|'real'} Stage */

/** @returns {string[]} */
const learned = () => pref('learned') || [];
/** @param {string} id */
const markLearned = id => { const l = learned(); if (!l.includes(id)) pref('learned', [...l, id]); };
/** La prochaine leçon à faire, après celle-ci d'abord. @param {string} [after] */
export function nextLesson(after = '') {
  const done = learned(), k = LESSONS.findIndex(l => l.id === after) + 1;
  return [...LESSONS.slice(k), ...LESSONS.slice(0, k)].find(l => !done.includes(l.id)) || null;
}
/** @param {Lesson} L @returns {Stage[]} */
const stages = L => ['film', 'try', ...(L.sort ? [/** @type {Stage} */ ('sort')] : []), 'real'];
/** L'adresse d'une leçon, à une étape (#/apprendre/lecon?id=noter&s=2). @param {string} id @param {number} [s] */
export const lessonHash = (id, s = 0) => `#/apprendre/lecon?id=${id}${s ? `&s=${s}` : ''}`;
const headHTML = (cls = '') => `<span class="ln-head${cls ? ` ${cls}` : ''}" aria-hidden="true">${spaceHead(currentSpace())}</span>`;

// ---------- la page ----------
const fold = (/** @type {string} */ t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ');

export const pathScreen = {
  /** @param {HTMLElement} app @param {Ctx} ctx */
  render(app, { back, go }) {
    const done = learned(), next = nextLesson();
    const n = LESSONS.filter(l => done.includes(l.id)).length;
    const tile = (/** @type {Lesson} */ l) => `<button type="button" class="ln-tile" data-lesson="${l.id}" style="--c:var(--${l.tint})">${icon(l.icon)}${
      done.includes(l.id) ? `<span class="ln-ok">${icon('check')}<span class="sr">Fait</span></span>` : ''}<b>${l.title}</b></button>`;
    app.innerHTML = `<div class="screen no-tabs learn-screen">
      ${topbarHTML({ title: 'Apprendre', right: `<button type="button" class="iconbtn" data-find aria-label="Chercher un geste" aria-expanded="false">${icon('magnifying-glass')}</button>` })}
      <div class="search ln-find" data-findbox hidden>${icon('magnifying-glass')}<input type="search" data-q placeholder="Comment je fais pour…" enterkeyhint="search" autocomplete="off" aria-label="Comment je fais pour…"></div>
      ${next ? `<button type="button" class="ln-hero" data-lesson="${next.id}"><span class="ln-hero-t"><b>${next.title}</b><small>1 minute</small><span class="ln-cta">Regarder</span></span>${filmHTML(next.id)}</button>` : ''}
      <div class="ln-ch"><h2>Les bases</h2><span>${n} sur ${LESSONS.length}</span></div>
      <div class="ln-grid">${LESSONS.map(tile).join('')}</div>
      <p class="muted ln-none" data-none hidden>Pas encore de leçon pour ça.</p>
    </div>`;
    wireBack(app, () => back('#/'));
    $$('[data-lesson]', app).forEach(b => (b.onclick = () => { buzz(6); go(lessonHash(b.dataset.lesson)); }));
    const film = $('.film', app);
    if (film) playFilm(film);
    // la loupe : les gestes qui répondent, le reste s'efface
    const btn = $('[data-find]', app), box = $('[data-findbox]', app), q = /** @type {HTMLInputElement} */ ($('[data-q]', app));
    const paint = () => {
      const words = fold(q.value).split(/\s+/).filter(Boolean), on = !box.hidden && words.length > 0;
      let hits = 0;
      LESSONS.forEach(l => {
        const text = fold(`${l.title} ${l.find}`), ok = !on || words.every(w => text.includes(w));
        if (ok) hits++;
        $(`.ln-tile[data-lesson="${l.id}"]`, app).hidden = !ok;
      });
      $$('.ln-hero, .ln-ch', app).forEach(e => { e.hidden = on; });
      $('[data-none]', app).hidden = hits > 0;
    };
    btn.onclick = () => { buzz(6); box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) q.focus(); else q.value = ''; paint(); };
    q.oninput = paint;
  },
};

// ---------- une leçon ----------
export const lessonScreen = {
  /** @param {HTMLElement} app @param {Ctx} ctx */
  render(app, ctx) {
    const p = new URLSearchParams(location.hash.split('?')[1] || '');
    const L = lessonOf(p.get('id') || '');
    if (!L) { ctx.go('#/apprendre', { replace: true }); return; }
    const all = stages(L), i = Math.min(Math.max(0, Number(p.get('s')) || 0), all.length - 1);
    // « À toi » n'a pas de page à lui : c'est l'app, dans l'espace d'exercice
    const at = all[i] === 'try' ? 'film' : all[i], k = all.indexOf(at);
    app.innerHTML = `<div class="screen no-tabs lesson-screen">
      <div class="ln-top"><button type="button" class="iconbtn edge-l" data-close aria-label="Fermer la leçon">${icon('x')}</button>
        <div class="ln-seg" role="img" aria-label="Étape ${k + 1} sur ${all.length}">${all.map((_, j) => `<i${j <= k ? ' class="on"' : ''}></i>`).join('')}</div></div>
      <div class="ln-body" data-body></div>
    </div>`;
    $('[data-close]', app).onclick = () => { buzz(6); ctx.back('#/apprendre'); };
    const body = $('[data-body]', app);
    if (at === 'film') paintFilm(body, L, ctx);
    else if (at === 'sort') paintSort(body, L, () => ctx.go(lessonHash(L.id, k + 1), { replace: true }));
    else paintReal(body, L, ctx);
  },
};

/** Regarde. @param {HTMLElement} body @param {Lesson} L @param {Ctx} ctx */
function paintFilm(body, L, ctx) {
  body.innerHTML = `<h1 class="sr">${L.title}. ${filmSay(L.id)}.</h1>
    <div class="ln-stage">${filmHTML(L.id)}</div>
    <p class="ln-cap" data-cap aria-hidden="true"></p>
    <button type="button" class="btn primary" data-try>À toi</button>`;
  const cap = $('[data-cap]', body);
  let last = '';
  playFilm($('.film', body), say => {
    const t = say || `${L.end}.`;
    if (t === last) return;
    last = t;
    cap.innerHTML = `<span>${t}</span>`;
  });
  const btn = /** @type {HTMLButtonElement} */ ($('[data-try]', body));
  btn.onclick = () => { buzz(8); btn.disabled = true; startTry(L, ctx).then(ok => { if (!ok) btn.disabled = false; }); };
}

const KINDS = /** @type {const} */ ([['expense', 'Dépense', 'arrow-up'], ['transfer', 'Virement', 'arrows-left-right'], ['income', 'Revenu', 'arrow-down']]);
/** Ça va où ? Des situations à ranger, d'un toucher ou en les faisant glisser. @param {HTMLElement} body @param {Lesson} L @param {() => void} next */
function paintSort(body, L, next) {
  const list = L.sort || [];
  let i = 0;
  const card = (/** @type {import('../domain/lessons.js').Situation|undefined} */ q, /** @type {string} */ cls) =>
    (q ? `<div class="ln-card ${cls}" style="--c:var(--${q.tint})">${catIcon(q.icon)}<b>${q.text}</b></div>` : '');
  const paint = () => {
    if (i >= list.length) { next(); return; }
    const q = list[i];
    body.innerHTML = `<h1 class="ln-ask">Ça va où ?</h1>
      <div class="ln-deck">${card(list[i + 1], 'next')}${card(q, 'cur')}</div>
      <p class="ln-why" data-why aria-live="polite"></p>
      <div class="ln-bins">${KINDS.map(([k, t, ic]) => `<button type="button" data-bin="${k}">${icon(ic)}${t}</button>`).join('')}</div>`;
    const c = $('.ln-card.cur', body), bins = $$('[data-bin]', body), why = $('[data-why]', body);
    let settled = false;
    const pick = (/** @type {string} */ k) => {
      if (settled) return;
      const bin = bins.find(b => b.dataset.bin === k);
      if (k !== q.to) {
        buzz([10, 40, 10]);
        c.style.transform = '';
        c.classList.remove('no'); void c.offsetWidth; c.classList.add('no');
        why.innerHTML = `<span><b>Pas là.</b> ${q.why}</span>`;
        return;
      }
      settled = true;
      buzz(12);
      bin.classList.add('good');
      const a = c.getBoundingClientRect(), b = bin.getBoundingClientRect();
      c.style.transform = `translate(${b.x + b.width / 2 - a.x - a.width / 2}px, ${b.y + b.height / 2 - a.y - a.height / 2}px) scale(.2)`;
      c.style.opacity = '0';
      why.innerHTML = `<span>${q.why}</span>`;
      setTimeout(() => { if (!c.isConnected) return; i++; paint(); }, 1700);
    };
    bins.forEach(b => (b.onclick = () => pick(b.dataset.bin)));
    // glisser : à gauche Dépense, vers le bas Virement, à droite Revenu, comme les boutons
    let drag = false, sx = 0, sy = 0;
    const over = (/** @type {number} */ x, /** @type {number} */ y) => (y > 90 && Math.abs(x) < 60 ? 'transfer' : x < -60 ? 'expense' : x > 60 ? 'income' : '');
    c.onpointerdown = e => { if (settled) return; drag = true; sx = e.clientX; sy = e.clientY; c.setPointerCapture(e.pointerId); c.style.transition = 'none'; };
    c.onpointermove = e => {
      if (!drag) return;
      const x = e.clientX - sx, y = e.clientY - sy, k = over(x, y);
      c.style.transform = `translate(${x}px, ${y}px) rotate(${x / 18}deg)`;
      bins.forEach(b => b.classList.toggle('hot', b.dataset.bin === k));
    };
    c.onpointerup = c.onpointercancel = e => {
      if (!drag) return;
      drag = false;
      c.style.transition = '';
      bins.forEach(b => b.classList.remove('hot'));
      const k = e.type === 'pointerup' ? over(e.clientX - sx, e.clientY - sy) : '';
      if (k) pick(k); else c.style.transform = '';
    };
  };
  paint();
}

/** Et pour de vrai : la leçon est faite ; le même geste, dans son carnet. @param {HTMLElement} body @param {Lesson} L @param {Ctx} ctx */
function paintReal(body, L, ctx) {
  markLearned(L.id);
  const { title, say, label, act } = L.real;
  body.innerHTML = `<div class="ln-real">${headHTML('big')}<h1>${title}</h1><p>${say}</p></div>
    <div class="ln-foot"><button type="button" class="btn secondary" data-later>Plus tard</button><button type="button" class="btn primary" data-go-real>${label}</button></div>`;
  $('[data-later]', body).onclick = () => { buzz(6); ctx.go('#/apprendre', { replace: true }); };
  $('[data-go-real]', body).onclick = () => {
    buzz(8);
    if (act === 'journal' || act === 'soldes') { ctx.go(act === 'journal' ? '#/operations' : '#/soldes'); return; }
    // la saisie s'ouvre sur l'accueil : on y voit ce qu'on vient de noter
    window.addEventListener('hashchange', () => ctx.openEntry({ type: act }), { once: true });
    ctx.go('#/');
  };
}

// ---------- À toi, dans l'espace d'exercice ----------
const HESITATE = 3500, ASTRAY = 500; // ms avant d'éclairer le bon bouton : on hésite ; on a touché à côté
/** @type {{ L: Lesson, ctx: Ctx, won: boolean, stop: () => void } | null} */
let trying = null;

/** @param {Lesson} L @param {Ctx} ctx @returns {Promise<boolean>} ouvert ou non */
async function startTry(L, ctx) {
  try {
    // la synchro et les copies de l'espace de l'utilisateur s'arrêtent le temps du geste
    await pauseCloud();
    await pauseCopies();
    await enterPractice(practiceCommands(today()));
  } catch (e) {
    console.error(e);
    resumeCopies(); resumeCloud();
    toast('L’espace d’exercice n’a pas pu s’ouvrir.');
    return false;
  }
  const before = new Map(transactions().map(t => [t.id, t])), was = { ...balances() };
  // la consigne a sa place en haut : l'app et ses feuilles descendent d'autant (html.learning)
  document.documentElement.classList.add('learning');
  const bar = document.createElement('div');
  bar.className = 'ln-goal';
  bar.innerHTML = `${headHTML()}<p><b>${L.goal}</b><span data-say hidden></span></p><button type="button" class="iconbtn" data-quit aria-label="Quitter l’exercice">${icon('x')}</button>`;
  const halo = document.createElement('div');
  halo.className = 'ln-halo';
  document.body.append(halo, bar);
  $('[data-quit]', bar).onclick = () => { buzz(6); endTry(); };

  const say = $('[data-say]', bar);
  /** @type {any} */ let timer = null;
  /** @type {any} */ let follow = null;
  const dark = () => { clearTimeout(timer); clearInterval(follow); halo.classList.remove('on'); say.hidden = true; };
  /** Éclaire le prochain bouton, et le suit s'il bouge. */
  const light = () => {
    const to = nextStep(L);
    if (!to) { arm(ASTRAY); return; }
    if (!reachable(to.el)) to.el.scrollIntoView({ block: 'center' });
    const place = () => {
      const n = nextStep(L);
      if (!n) { arm(ASTRAY); return; }
      const r = n.el.getBoundingClientRect(), m = 6;
      Object.assign(halo.style, { left: `${r.x - m}px`, top: `${r.y - m}px`, width: `${r.width + 2 * m}px`, height: `${r.height + 2 * m}px`, borderRadius: `${Math.min(28, r.height / 2 + m)}px` });
      if (say.textContent !== n.say) say.textContent = n.say;
    };
    place();
    halo.classList.add('on'); say.hidden = false;
    clearInterval(follow);
    follow = setInterval(place, 200);
  };
  const arm = (/** @type {number} */ ms) => { dark(); timer = setTimeout(light, ms); };
  const onTap = (/** @type {Event} */ e) => {
    if (bar.contains(/** @type {Node} */ (e.target))) return;
    const n = nextStep(L);
    arm(n && n.el.contains(/** @type {Node} */ (e.target)) ? HESITATE : ASTRAY);
  };
  document.addEventListener('click', onTap, true);
  arm(HESITATE);

  const off = subscribe(() => {
    if (!trying || trying.won || !L.done({ txs: transactions(), before, wallets: accounts() })) return;
    trying.won = true;
    document.removeEventListener('click', onTap, true);
    dark();
    // la saisie finit son mouvement, puis la réussite
    setTimeout(() => {
      if (!trying) return;
      closeAllSheets();
      afterSheets(() => { if (trying) paintWin(L, was); });
    }, reducedMotion() ? 300 : 1100);
  });
  trying = {
    L, ctx, won: false,
    stop() { off(); dark(); document.removeEventListener('click', onTap, true); bar.remove(); halo.remove(); $$('.ln-win, .ln-cf').forEach(e => e.remove()); document.documentElement.classList.remove('learning'); },
  };
  ctx.go('#/', { replace: true });
  return true;
}

/** Réussi : les soldes que le geste a changés, qui comptent jusqu'à leur nouvelle valeur. @param {Lesson} L @param {Record<string, number>} was */
function paintWin(L, was) {
  document.getElementById('toast')?.classList.remove('show');
  const now = balances();
  const rows = L.won.map(id => ({ a: account(id), from: was[id] || 0, to: now[id] || 0 })).filter(r => r.a);
  const amt = (/** @type {number} */ v, /** @type {any} */ a) => money(v, { cur: a.currency });
  const win = document.createElement('div');
  win.className = 'ln-win';
  win.innerHTML = `<div class="ln-win-s" role="dialog" aria-modal="true" aria-label="${L.end}">${headHTML('mid')}<h2>${L.end}</h2>
    ${rows.map((r, k) => `<div class="ln-bal"><span>${esc(r.a.name)}</span><b data-n="${k}">${amt(r.from, r.a)}</b></div>`).join('')}
    <button type="button" class="btn primary" data-next>Continuer</button></div>`;
  document.body.append(win);
  buzz(25);
  const next = $('[data-next]', win);
  next.onclick = () => { buzz(6); endTry(); };
  next.focus({ preventScroll: true });
  const nums = $$('[data-n]', win), t0 = performance.now(), D = reducedMotion() ? 1 : 900;
  const tick = (/** @type {number} */ t) => {
    if (!win.isConnected) return;
    const p = Math.min(1, Math.max(0, (t - t0 - 350) / D)), e = 1 - (1 - p) ** 3;
    rows.forEach((r, k) => { nums[k].textContent = amt(p < 1 ? Math.round((r.from + (r.to - r.from) * e) / 25) * 25 : r.to, r.a); });
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  if (reducedMotion()) return;
  const tints = ['--accent-text', '--gain', '--c3', '--c5', '--ink'];
  for (let k = 0; k < 26; k++) {
    const c = document.createElement('i'), a = Math.random() * 6.28, d = 90 + Math.random() * 170;
    c.className = 'ln-cf';
    c.style.cssText = `background:var(${tints[k % 5]});--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d - 60}px;--r:${Math.random() * 700}deg`;
    document.body.append(c);
    setTimeout(() => c.remove(), 1200);
  }
}

/** Sortir d'« À toi » : réussi, à la suite de la leçon ; sinon, de nouveau au film. Appelée aussi par Retour. */
export async function endTry() {
  if (!trying) return;
  const { L, ctx, won, stop } = trying;
  trying = null;
  stop();
  closeAllSheets({ silent: true });
  await leavePractice();
  resumeCopies();
  resumeCloud();
  ctx.go(lessonHash(L.id, won ? 2 : 0), { replace: true });
}
export const trialOpen = () => !!trying && inPractice();
/** Le geste est réussi : Retour continue la leçon, où qu'on soit dans l'app. */
export const trialWon = () => trialOpen() && trying.won;
