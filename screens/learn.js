// Apprendre (2026-12-14, refait le 2026-12-23, puis le 2026-12-27 avec l'utilisateur : « est-ce qu'on répond à des questions de
// l'utilisateur ? », « notre format force trop la personne à faire l'action »). La page : ce que les gens se disent, dans leurs
// mots — des soucis (« Ça te parle ? »), en cartes, le prochain ouvert avec son film ; des moments (« Ça vient d'arriver ? »), en
// lignes ; la loupe les cherche. Une leçon : Regarde (le film et la réponse), J'essaie, « Ça va où ? » là où on confond, puis pour
// de vrai, dans son carnet.
// « J'essaie » : la liste d'abord, comme un menu (où aller, quoi toucher), et « OK, j'y vais » ouvre l'app elle-même avec les
// données d'exercice (store.enterPractice). La liste reste en haut, au-dessus des feuilles, en cases qui se cochent d'après ce que
// l'écran montre (domain/lessons.js, ticks) : aucun ordre, aucune valeur imposés, on touche partout, rien ne s'éclaire tout seul.
// Toucher une case montre où c'est. Tout coché : « Continuer » attend qu'on ait fini de regarder.
// Quitter ou continuer ramène l'espace de l'utilisateur, tel qu'il était. Ni pièces ni points.
import { icon, catIcon } from '../core/icons.js';
import { buzz, toast, $, $$, openSheet, closeAllSheets, settleSheets, afterSheets, reducedMotion } from '../core/ui.js';
import { topbarHTML, wireBack, rowHTML } from './parts.js';
import { LESSONS, lessonOf, practiceCommands, ticks } from '../domain/lessons.js';
import { pref, enterPractice, leavePractice, inPractice, transactions, accounts, balances, schedules, budgetReport } from '../core/store.js';
import { today, money, esc } from '../core/format.js';
import { pauseCloud, resumeCloud } from '../core/cloud.js';
import { pauseCopies, resumeCopies } from '../core/backup.js';
import { currentSpace } from '../core/spaces.js';
import { spaceHead } from '../core/avatar.js';
import { filmHTML, filmSay, playFilm } from './film.js';
import { screenNow, whereIs, reachable } from './guide.js';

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
/** Le compte d'une rubrique, « 1 sur 3 ». @param {Lesson[]} list */
const doneOf = list => `${list.filter(l => learned().includes(l.id)).length} sur ${list.length}`;
/** L'adresse d'une leçon, à une étape (#/apprendre/lecon?id=noter&s=2). @param {string} id @param {number} [s] */
export const lessonHash = (id, s = 0) => `#/apprendre/lecon?id=${id}${s ? `&s=${s}` : ''}`;
const headHTML = (cls = '') => `<span class="ln-head${cls ? ` ${cls}` : ''}" aria-hidden="true">${spaceHead(currentSpace())}</span>`;

// ---------- la page ----------
const fold = (/** @type {string} */ t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ');

const KINDS = /** @type {const} */ ([['souci', 'Ça te parle ?'], ['moment', 'Ça vient d’arriver ?']]);

export const pathScreen = {
  /** @param {HTMLElement} app @param {Ctx} ctx */
  render(app, { back, go }) {
    const done = learned(), next = nextLesson();
    const ok = (/** @type {Lesson} */ l) => (done.includes(l.id) ? `<span class="ln-ok">${icon('check')}<span class="sr">Fait</span></span>` : '');
    // la prochaine, ouverte à sa place dans sa rubrique ; un souci, une carte ; un moment, une ligne
    const hero = (/** @type {Lesson} */ l) => `<button type="button" class="ln-hero" data-lesson="${l.id}"><span class="ln-hero-t"><b>${l.ask}</b><small>1 minute</small><span class="ln-cta">Regarder</span></span>${filmHTML(l.id)}</button>`;
    const card = (/** @type {Lesson} */ l) => `<button type="button" class="ln-tile" data-lesson="${l.id}" style="--c:var(--${l.tint})"><b>${l.ask}</b>${icon(l.icon)}${ok(l)}</button>`;
    const line = (/** @type {Lesson} */ l) => rowHTML({ attrs: `data-lesson="${l.id}"`, pill: `<span class="pill" style="--c:var(--${l.tint})">${icon(l.icon)}</span>`, title: l.ask, end: ok(l) || `<span class="end">${icon('caret-right')}</span>` });
    const part = (/** @type {string} */ kind, /** @type {string} */ title) => {
      const all = LESSONS.filter(l => l.kind === kind), list = all.map(l => (l === next ? '' : (kind === 'souci' ? card : line)(l))).join('');
      return `<div class="ln-ch"><h2>${title}</h2><span>${doneOf(all)}</span></div>${next?.kind === kind ? hero(next) : ''}
        <div class="${kind === 'souci' ? 'ln-cards' : 'group plain-list ln-lines'}">${list}</div>`;
    };
    app.innerHTML = `<div class="screen no-tabs learn-screen">
      ${topbarHTML({ title: 'Apprendre', right: `<button type="button" class="iconbtn" data-find aria-label="Chercher" aria-expanded="false">${icon('magnifying-glass')}</button>` })}
      <div class="search ln-find" data-findbox hidden>${icon('magnifying-glass')}<input type="search" data-q placeholder="Comment je fais pour…" enterkeyhint="search" autocomplete="off" aria-label="Comment je fais pour…"></div>
      ${KINDS.map(([k, t]) => part(k, t)).join('')}
      <p class="muted ln-none" data-none hidden>Pas encore de leçon pour ça.</p>
    </div>`;
    wireBack(app, () => back('#/'));
    $$('[data-lesson]', app).forEach(b => (b.onclick = () => { buzz(6); go(lessonHash(b.dataset.lesson)); }));
    const film = $('.film', app);
    if (film) playFilm(film);
    // la loupe : les leçons qui répondent, le reste s'efface
    const btn = $('[data-find]', app), box = $('[data-findbox]', app), q = /** @type {HTMLInputElement} */ ($('[data-q]', app));
    const paint = () => {
      const words = fold(q.value).split(/\s+/).filter(Boolean), on = !box.hidden && words.length > 0;
      let hits = 0;
      LESSONS.forEach(l => {
        const text = fold(`${l.ask} ${l.answer} ${l.find}`), yes = !on || words.every(w => text.includes(w));
        if (yes) hits++;
        $(`[data-lesson="${l.id}"]`, app).hidden = !yes;
      });
      $$('.ln-ch', app).forEach(e => { e.hidden = on; });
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
    // « J'essaie » n'a pas de page à lui : c'est l'app, dans l'espace d'exercice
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

/** Regarde : ce qu'on se dit, le film (les consignes y sont, à côté du doigt), la réponse. @param {HTMLElement} body @param {Lesson} L @param {Ctx} ctx */
function paintFilm(body, L, ctx) {
  body.innerHTML = `<h1 class="ln-ask">«&nbsp;${L.ask}&nbsp;»</h1>
    <button type="button" class="ln-stage" data-stage aria-label="Arrêter le film">${filmHTML(L.id)}<span class="ln-play">${icon('play')}</span></button>
    <p class="ln-ans">${L.answer}<span class="sr"> ${filmSay(L.id)}.</span></p>
    <button type="button" class="btn primary" data-try>J’essaie</button>`;
  // toucher le film l'arrête, le toucher encore le relance ; il attend un toucher s'il ne peut pas partir seul
  const stage = $('[data-stage]', body);
  const film = playFilm($('.film', body), off => { stage.classList.toggle('off', off); stage.setAttribute('aria-label', off ? 'Lancer le film' : 'Arrêter le film'); });
  stage.onclick = () => { buzz(4); film.toggle(); };
  $('[data-try]', body).onclick = () => { buzz(8); openMenu(L, ctx); };
}

/** Avant l'écran : où aller et quoi toucher, comme un menu ; « OK, j'y vais » ouvre l'app. @param {Lesson} L @param {Ctx} ctx */
function openMenu(L, ctx) {
  const s = openSheet(`<div class="ln-menu"><h2 class="sheet-title">Où aller</h2>
    <ol>${L.steps.map(x => `<li><span class="pill ${x.icon === 'plus' ? 'ln-plus' : 'acc'}">${icon(x.icon)}</span>${x.say}</li>`).join('')}</ol>
    <p>Tu peux toucher partout : rien ne compte ici.</p>
    <button type="button" class="btn primary" data-ok>OK, j’y vais</button></div>`, { label: 'Où aller' });
  const ok = /** @type {HTMLButtonElement} */ ($('[data-ok]', s.el));
  ok.onclick = () => { buzz(8); ok.disabled = true; s.close(); afterSheets(() => startTry(L, ctx)); };
}

const BINS = /** @type {const} */ ([['expense', 'Dépense', 'arrow-up'], ['transfer', 'Virement', 'arrows-left-right'], ['income', 'Revenu', 'arrow-down']]);
/** Ça va où ? Des situations à ranger, d'un toucher ou en les faisant glisser. @param {HTMLElement} body @param {Lesson} L @param {() => void} next */
function paintSort(body, L, next) {
  const list = L.sort || [];
  let i = 0;
  const card = (/** @type {import('../domain/lessons.js').Situation|undefined} */ q, /** @type {string} */ cls) =>
    (q ? `<div class="ln-card ${cls}" style="--c:var(--${q.tint})">${catIcon(q.icon)}<b>${q.text}</b></div>` : '');
  const paint = () => {
    if (i >= list.length) { next(); return; }
    const q = list[i];
    body.innerHTML = `<h1 class="ln-q">Ça va où ?</h1>
      <div class="ln-deck">${card(list[i + 1], 'next')}${card(q, 'cur')}</div>
      <p class="ln-why" data-why aria-live="polite"></p>
      <div class="ln-bins">${BINS.map(([k, t, ic]) => `<button type="button" data-bin="${k}">${icon(ic)}${t}</button>`).join('')}</div>`;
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

/** Et pour de vrai : la leçon est faite, ce qu'elle a changé, et le même geste dans son carnet. @param {HTMLElement} body @param {Lesson} L @param {Ctx} ctx */
function paintReal(body, L, ctx) {
  markLearned(L.id);
  const { title, say, label, act } = L.real;
  const rows = made?.id === L.id ? made.rows : [];
  made = null;
  body.innerHTML = `<div class="ln-real">${headHTML('big')}
      ${rows.length ? `<div class="ln-got"><p>${icon('check')}${L.end}</p>${rows.map((r, k) => `<div class="ln-bal"><span>${esc(r.name)}</span><b data-n="${k}">${money(r.from, { cur: r.cur })}</b></div>`).join('')}</div>` : ''}
      <h1>${title}</h1><p>${say}</p></div>
    <div class="ln-foot"><button type="button" class="btn secondary" data-later>Plus tard</button><button type="button" class="btn primary" data-go-real>${label}</button></div>`;
  countTo($$('[data-n]', body), rows);
  $('[data-later]', body).onclick = () => { buzz(6); ctx.go('#/apprendre', { replace: true }); };
  $('[data-go-real]', body).onclick = () => {
    buzz(8);
    const page = { journal: '#/operations', soldes: '#/soldes', rapport: '#/rapport' }[/** @type {string} */ (act)];
    if (page) { ctx.go(page); return; }
    // la saisie s'ouvre sur l'accueil : on y voit ce qu'on vient de noter
    window.addEventListener('hashchange', () => ctx.openEntry(act === 'plan' ? { plan: {} } : { type: act }), { once: true });
    ctx.go('#/');
  };
}

/** Les montants comptent jusqu'à leur nouvelle valeur. @param {HTMLElement[]} els @param {Row[]} rows */
function countTo(els, rows) {
  const t0 = performance.now(), D = reducedMotion() ? 1 : 900;
  const tick = (/** @type {number} */ t) => {
    if (!els[0]?.isConnected) return;
    const p = Math.min(1, Math.max(0, (t - t0 - 450) / D)), e = 1 - (1 - p) ** 3;
    rows.forEach((r, k) => { els[k].textContent = money(p < 1 ? Math.round((r.from + (r.to - r.from) * e) / 25) * 25 : r.to, { cur: r.cur }); });
    if (p < 1) requestAnimationFrame(tick);
  };
  if (rows.length) requestAnimationFrame(tick);
}

// ---------- J'essaie, dans l'espace d'exercice ----------
/** Après tant de temps sans rien cocher, la prochaine case bat. */
const IDLE = 9000;
/** @typedef {{ name: string, from: number, to: number, cur: string }} Row un solde que le geste a changé */
/** Ce que le geste vient de changer, pour la dernière page. @type {{ id: string, rows: Row[] }|null} */
let made = null;
/** @type {{ L: Lesson, ctx: Ctx, won: boolean, rows: () => Row[], stop: () => void } | null} */
let trying = null;

let opening = false;
/** @param {Lesson} L @param {Ctx} ctx */
async function startTry(L, ctx) {
  if (opening || trying) return; // un second toucher pendant que la synchro finit
  opening = true;
  const slow = setTimeout(() => toast('Un instant, la synchro finit…'), 400);
  try {
    // la synchro et les copies de l'espace de l'utilisateur s'arrêtent le temps du geste ; une synchro qui ne finit pas garde
    // la place : ce qu'elle a à dire irait dans l'exercice, et serait perdu
    if (!(await pauseCloud())) { resumeCloud(); toast('La synchro n’a pas fini. Réessaie dans un instant.'); return; }
    await pauseCopies();
    await enterPractice(practiceCommands(today()));
  } catch (e) {
    console.error(e);
    resumeCopies(); resumeCloud();
    toast('L’espace d’exercice n’a pas pu s’ouvrir.');
    return;
  } finally { clearTimeout(slow); opening = false; }
  // comme en changeant d'espace : la période et les filtres choisis dans le vrai carnet n'y sont pas
  window.dispatchEvent(new Event('bougette:space'));
  const before = new Map(transactions().map(t => [t.id, t])), was = { ...balances() }, free = budgetReport().available;
  // les cases ont leur place en haut : l'app et ses feuilles descendent d'autant (html.learning)
  const root = document.documentElement;
  root.classList.add('learning');
  const box = document.createElement('div');
  box.className = 'ln-box';
  const cols = L.steps.length > 4 ? 3 : 2;
  box.innerHTML = `<div class="ln-cases" role="group" aria-label="À faire, dans l’ordre que tu veux" style="--n:${cols}">${L.steps.map((x, i) =>
    `<button type="button" class="ln-case${i < cols ? ' top' : ''}" data-i="${i}" aria-pressed="false" aria-label="${x.say}"><i>${icon('check')}</i><span>${x.box}</span></button>`).join('')}</div>
    <button type="button" class="iconbtn" data-quit aria-label="Quitter l’exercice">${icon('x')}</button>`;
  const halo = document.createElement('div');
  halo.className = 'ln-halo';
  document.body.append(halo, box);
  $('[data-quit]', box).onclick = () => { buzz(6); endTry(); };
  const cases = $$('.ln-case', box);

  // toucher une case montre où c'est, de bouton en bouton jusqu'à elle ; toucher ailleurs l'arrête
  /** @type {{ i: number, el: HTMLElement|null, timer: any }|null} */
  let help = null;
  const dark = () => { if (help) clearInterval(help.timer); help = null; halo.classList.remove('on'); };
  const place = () => {
    if (!help) return;
    const el = whereIs(L.steps[help.i]);
    if (!el) { halo.classList.remove('on'); return; }
    if (el !== help.el) { help.el = el; if (!reachable(el)) el.scrollIntoView({ block: 'center' }); }
    const r = el.getBoundingClientRect(), m = 6;
    Object.assign(halo.style, { left: `${r.x - m}px`, top: `${r.y - m}px`, width: `${r.width + 2 * m}px`, height: `${r.height + 2 * m}px`, borderRadius: `${Math.min(28, r.height / 2 + m)}px` });
    halo.classList.add('on');
  };
  const show = (/** @type {number} */ i) => { dark(); help = { i, el: null, timer: setInterval(place, 100) }; place(); };
  const onTap = (/** @type {Event} */ e) => {
    const t = /** @type {Node} */ (e.target);
    if (help && !box.contains(t) && !help.el?.contains(t)) dark();
  };
  document.addEventListener('click', onTap, true);
  cases.forEach((c, i) => (c.onclick = () => { buzz(6); if (!on[i]) show(i); }));

  // rien ne se coche depuis un moment : la prochaine case bat doucement (la toucher montre où c'est), l'écran reste libre
  const idle = () => cases.forEach((c, i) => c.classList.toggle('beat', Date.now() - last > IDLE && i === on.indexOf(false)));
  let last = Date.now();
  /** @type {boolean[]} */
  let on = L.steps.map(() => false);
  const look = () => {
    if (!trying || trying.won) return;
    const t = ticks(L, screenNow(), { txs: transactions(), before, wallets: accounts(), dues: schedules() }, on);
    t.on.forEach((v, i) => {
      if (v === on[i]) return;
      cases[i].classList.toggle('on', v);
      cases[i].setAttribute('aria-pressed', String(v));
      if (v) { buzz(8); if (help?.i === i) dark(); }
      last = Date.now();
    });
    on = t.on;
    idle();
    if (t.done) win();
  };
  const watch = setInterval(look, 120);

  const win = () => {
    if (!trying) return;
    trying.won = true;
    clearInterval(watch);
    dark();
    // la saisie finit son mouvement ; puis les cases laissent la place à « Continuer », et on regarde tant qu'on veut
    setTimeout(() => {
      if (!trying) return;
      buzz(25);
      box.classList.add('done');
      box.innerHTML = `<span class="ln-ok">${icon('check')}</span><b role="status">${L.end}</b><button type="button" class="btn" data-next>Continuer</button>`;
      $('[data-next]', box).onclick = () => { buzz(6); endTry(); };
      confetti(box);
    }, reducedMotion() ? 300 : 1100);
  };
  trying = {
    L, ctx, won: false,
    rows() {
      const now = balances();
      /** @type {Row[]} */
      const list = accounts().filter(a => (was[a.id] || 0) !== (now[a.id] || 0)).map(a => ({ name: a.name, from: was[a.id] || 0, to: now[a.id] || 0, cur: a.currency }));
      const left = budgetReport().available;
      return list.length || left === free ? list : [{ name: 'Disponible', from: free, to: left, cur: 'XOF' }];
    },
    stop() { clearInterval(watch); dark(); document.removeEventListener('click', onTap, true); box.remove(); halo.remove(); $$('.ln-cf').forEach(e => e.remove()); root.classList.remove('learning'); },
  };
  ctx.go('#/', { replace: true });
}

/** @param {HTMLElement} from */
function confetti(from) {
  if (reducedMotion()) return;
  const r = from.getBoundingClientRect(), tints = ['--accent-text', '--gain', '--c3', '--c5', '--ink'];
  for (let k = 0; k < 26; k++) {
    const c = document.createElement('i'), a = Math.random() * 3.14, d = 90 + Math.random() * 190;
    c.className = 'ln-cf';
    c.style.cssText = `left:${r.x + r.width / 2}px;top:${r.bottom - 12}px;background:var(${tints[k % 5]});--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d}px;--r:${Math.random() * 700}deg`;
    document.body.append(c);
    setTimeout(() => c.remove(), 1200);
  }
}

/** Sortir de l'exercice : réussi, à la suite de la leçon ; sinon, de nouveau au film. Appelée aussi par Retour. */
export async function endTry() {
  if (!trying) return;
  const { L, ctx, won, stop, rows } = trying;
  made = won ? { id: L.id, rows: rows() } : null;
  trying = null;
  stop();
  // ce qu'une feuille note en se fermant (« à répartir », un écart) reste dans l'exercice : elle finit avant qu'on en sorte
  closeAllSheets({ silent: true });
  settleSheets();
  $('#toast')?.remove(); // « Voir », « Annuler » parlent de l'exercice : ils partent avec lui
  await leavePractice();
  window.dispatchEvent(new Event('bougette:space'));
  resumeCopies();
  resumeCloud();
  ctx.go(lessonHash(L.id, won ? 2 : 0), { replace: true });
}
export const trialOpen = () => !!trying && inPractice();
/** Le geste est réussi : Retour continue la leçon, où qu'on soit dans l'app. */
export const trialWon = () => trialOpen() && trying.won;
