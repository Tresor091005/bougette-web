// Accueil (D3, refait le 2027-01-02 avec l'utilisateur : trop d'éléments, des tuiles toutes pareilles) : la première chose
// qu'on voit, la même dans les deux styles (src/core/proto.css, .pf-*). En tête, sur le bleu : jusqu'où tient l'argent
// (src/domain/pace.js, runway), les dépenses du mois jour par jour face à d'habitude, ce qu'il reste à payer. Dessous, une
// case : ce qui t'attend, sinon « Rien à payer avant le … ». Puis le solde et Disponible, les portefeuilles, et une ligne
// pour les prêts et dettes (D24). Tout tient sur un écran : ce qui est nombreux défile de côté.
import { inPractice, settings, accounts, account, countedAccounts, inTotalIds, waitingFor, balances, totalBalance, transactions, budgetReport, txCur, reservedEntries, incoming, onCredit, debts, debtTotals, debtOfDue, dueItems, nextToPay, soldesState } from '../core/store.js';
import { DUE } from '../domain/words.js';
import { period, today, money, moneyShort, num, esc, parse, shortDate, stepOf } from '../core/format.js';
import { buzz, reducedMotion, openSheet, fitText, $, $$ } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { runway, daysBetween, habitPace, PACE_SAME } from '../domain/pace.js';
import { axisFor } from '../domain/report.js';
import { habitLinesHTML } from './habit.js';
import { unread } from '../core/inbox.js';
import { openInboxSheet } from './backup.js';
import { soldesToSee, soldesWord } from './soldes.js';
import { accountPill, flagDot } from './pickers.js';
import { duePill, wireDues } from './dues-ui.js';
import { dueTitle, dueMoney, openConfirm } from './due-page.js';
import { debtHref } from './debt-sheets.js';
import { DEBTS } from '../domain/debts.js';
import { openAccountSheet, walletMenu } from './accounts.js';
import { currentSpace } from '../core/spaces.js';
import { spaceAvatar } from '../core/avatar.js';
import { openSpacesSheet } from './spaces.js';
import { titleLink } from './parts.js';

// L'ouverture (2026-11-21, avec l'utilisateur) : au premier rendu de l'accueil, ses morceaux se lèvent l'un après l'autre,
// comme l'écran Bienvenue ; une fois par ouverture de l'app, jamais avec « réduire les animations ». Verrouillée, l'app
// tient le mouvement en pause sous le code (proto.css, html.locked) : il se joue au déverrouillage. Passer à un autre
// espace (D19) est une ouverture : ils se lèvent de nouveau.
let risen = false;
window.addEventListener('bougette:space', () => { risen = false; });

const fmtHead = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
/** « 21 janvier », « 1er février ». @param {string} d */
const longDate = d => fmtDay.format(parse(d)).replace(/^1 /, '1er ');

/**
 * Une colonne par jour de la période, le cumul des dépenses (2027-01-02, avec l'utilisateur) : pâle, d'habitude à cette
 * date ; devant, ce que tu as dépensé, et en orange ce qui passe au-dessus de d'habitude (plus de 10 %, PACE_SAME). Sans
 * habitude, un trait pour les jours à venir. Le même dessin sur l'accueil et, en grand, dans le détail du rythme.
 * @param {ReturnType<typeof habitPace>} h
 * @param {{ x: (i: number) => number, w: number, y: (v: number) => number, base: number }} o base : le bas des colonnes
 */
function dayBars(h, { x, w, y, base }) {
  const f = (/** @type {number} */ v) => v.toFixed(2);
  const bar = (/** @type {string} */ cls, /** @type {number} */ i, /** @type {number} */ v) => { const top = Math.min(base - 2.5, y(v)); return `<rect class="${cls}" style="--i:${i}" x="${f(x(i))}" y="${f(top)}" width="${f(w)}" height="${f(base - top)}" rx="1.8"/>`; };
  const n = Math.max(1, h.curveUsual.length);
  let s = '';
  for (let i = 0; i < n; i++) {
    const usual = h.months ? h.curveUsual[i] || 0 : 0, now = h.curveNow[i] || 0;
    s += bar('u', i, usual);
    if (now <= 0) continue;
    // un dépassement trop mince pour se voir ne se marque pas
    const over = h.months && now > usual * (1 + PACE_SAME) && Math.min(base - 2.5, y(usual)) - y(now) >= 2;
    s += over ? bar('n over', i, now) + (usual > 0 ? bar('n', i, usual) : '') : bar('n', i, now);
  }
  return s;
}

/**
 * Le détail du rythme en colonnes (2026-12-12, avec l'utilisateur : comme sur l'accueil, dayBars, plutôt qu'une courbe et
 * ses pointillés). Des repères en hauteur (2026-11-29 : sans eux, le dessin ne disait pas combien), une ligne et son montant
 * à chaque pas de l'axe ; la date de début, aujourd'hui et la fin dessous.
 * @param {ReturnType<typeof habitPace>} h @param {{ start: string, end: string, today: string }} dates
 */
function habitChart(h, { start, end, today: now }) {
  if (!h.months && !h.now) return '';
  const W = 320, H = 120, pad = 4, L = 40;
  const n = Math.max(1, h.curveUsual.length), slot = (W - L - pad) / n, gap = n > 29 ? 1.4 : 2, cw = slot - gap;
  const { step, hi } = axisFor(Math.max(1, ...(h.months ? h.curveUsual : []), ...h.curveNow), 0);
  const x = (/** @type {number} */ i) => L + i * slot + gap / 2;
  const y = (/** @type {number} */ v) => H - pad - (v / hi) * (H - 2 * pad);
  const f = (/** @type {number} */ v) => v.toFixed(1);
  const short = (/** @type {number} */ v) => esc(moneyShort(v).replace(/\s*(F|FCFA)$/, ''));
  let s = '';
  for (let v = step; v <= hi; v += step) s += `<line class="grid" x1="${L}" x2="${W - pad}" y1="${f(y(v))}" y2="${f(y(v))}"/><text class="ax" x="${L - 6}" y="${f(y(v) + 4)}" text-anchor="end">${short(v)}</text>`;
  const last = h.curveNow.length - 1;
  s += dayBars(h, { x, w: cw, y, base: H - pad });
  // en grand, de quoi suivre le doigt (2026-12-10, avec l'utilisateur : lire les deux montants à n'importe quel jour)
  const scrub = `<g class="scrub" visibility="hidden"><rect class="sband" y="${pad}" width="${f(slot)}" height="${H - 2 * pad}" rx="2"/></g>`;
  // « aujourd'hui » sous la colonne du jour (cachée trop près d'un bord, où la date du début ou de la fin le dit)
  const at = ((x(last) + cw / 2) / W) * 100;
  return `<svg class="hb-cols" viewBox="0 0 ${W} ${H}" aria-hidden="true" data-w="${W}" data-l="${L}" data-pad="${pad}" data-n="${n}">
    ${scrub}${s}
    <line class="base" x1="${L}" x2="${W - pad}" y1="${H - pad}" y2="${H - pad}"/><text class="ax" x="${L - 6}" y="${H - pad + 4}" text-anchor="end">0</text>
  </svg><div class="hb-axis"><span>${esc(start)}</span>${at > 18 && at < 82 ? `<span class="today" style="left:${at.toFixed(1)}%">${esc(now)}</span>` : ''}<span>${esc(end)}</span></div>`;
}

/**
 * Les dépenses du mois dans la tête de l'accueil (2027-01-02, avec l'utilisateur) : les colonnes sur toute la largeur, leurs
 * dates, puis ce que dit chaque couleur, avec son montant à ce jour. Rien tant qu'il n'y a ni dépense ni habitude.
 * @param {ReturnType<typeof habitPace>} h @param {{ start: string, end: string, cur: string }} o start, end : les dates des bouts
 */
function paceHTML(h, { start, end, cur }) {
  if (!h.months && !h.now) return '';
  const W = 320, H = 100, n = Math.max(1, h.curveUsual.length), gap = n > 29 ? 3 : 4, w = (W - gap * (n - 1)) / n;
  // sans habitude, rien ne dit la hauteur du mois : les colonnes montent avec les jours, un tiers de la place au moins
  const max = h.months ? Math.max(1, ...h.curveUsual, ...h.curveNow) : h.now / Math.max(.35, h.curveNow.length / n);
  const at = (((h.curveNow.length - 1) * (w + gap) + w / 2) / W) * 100;
  const pos = at < 5 ? 'left:0' : at > 95 ? 'right:0' : `left:${at.toFixed(1)}%;transform:translateX(-50%)`;
  // la date d'un bout se tait quand « auj. » arrive dessus (en %, une lettre ≈ 2)
  const clear = (/** @type {string} */ d, /** @type {number} */ gap) => gap > 7 + 2.2 * d.length;
  const key = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {number} */ v) => `<span><i class="${cls}"></i>${name} <b>${esc(money(v, { cur }))}</b></span>`;
  return `<button type="button" class="pf-pace" data-habit>
      <svg class="pf-cols" viewBox="0 0 ${W} ${H}" aria-hidden="true">${dayBars(h, { x: i => i * (w + gap), w, y: v => H - (v / max) * H, base: H })}</svg>
      <span class="pf-ax" aria-hidden="true">${clear(start, at) ? `<span>${esc(start)}</span>` : ''}<span class="on" style="${pos}">auj.</span>${clear(end, 100 - at) ? `<span style="right:0">${esc(end)}</span>` : ''}</span>
      <span class="pf-key">${key(h.months && h.now > h.usual * (1 + PACE_SAME) ? 'n over' : 'n', 'Dépensé', h.now)}${h.months ? key('u', 'D’habitude', h.usual) : ''}</span></button>`;
}

/** Le détail du rythme : les deux chiffres, les colonnes en grand, d'où vient « d'habitude ». @param {ReturnType<typeof habitPace>} h @param {string} day @param {string} cur @param {{ start: string, end: string, today: string }} dates @param {string} dayIso le jour comparé (AAAA-MM-JJ ; d'où vient d'habitude : les mêmes lignes que le ⓘ, habit.js, 2026-11-30, avec l'utilisateur) */
function openHabitSheet(h, day, cur, dates, dayIso) {
  const s = openSheet(`<div class="acc-sheet hb-sheet">
    <h2 class="sheet-title">Ce mois-ci face à d’habitude</h2>
    <div class="hb-nums"><div><span class="hb-l"><i class="hb-k now"></i>Ce mois-ci, <span data-hd>au ${esc(day)}</span></span><b data-hnow>${esc(money(h.now, { cur }))}</b></div>
      <div><span class="hb-l"><i class="hb-k usual"></i>D’habitude, <span data-hd>au ${esc(day)}</span></span><b data-husual>${h.months ? esc(money(h.usual, { cur })) : '—'}</b></div></div>
    ${habitChart(h, dates)}
    <div class="hb-from">${habitLinesHTML(h, dayIso, cur)}</div>
    <p class="hb-line hb-note">Les dépenses des portefeuilles comptés dans ton solde, ${DUE.theMany} comprises, sans les opérations à venir.</p>
  </div>`, { label: 'Rythme' });
  wireScrub(s.el, h, cur, dayIso);
}

/**
 * Glisser le doigt sur les colonnes (2026-12-10, avec l'utilisateur : « je n'ai que l'info de ma date ») : la colonne du
 * jour sous le doigt s'éclaire, et les deux chiffres du haut disent ce jour-là — ce mois-ci (jusqu'à aujourd'hui, « — »
 * après) et d'habitude. Lâcher garde le jour choisi ; toucher en dehors du dessin ne change rien.
 * @param {HTMLElement} root @param {ReturnType<typeof habitPace>} h @param {string} cur @param {string} dayIso aujourd'hui
 */
function wireScrub(root, h, cur, dayIso) {
  const svg = /** @type {SVGSVGElement|null} */ (root.querySelector('svg.hb-cols'));
  if (!svg || !svg.dataset.n) return;
  const W = Number(svg.dataset.w), L = Number(svg.dataset.l), pad = Number(svg.dataset.pad), n = Number(svg.dataset.n);
  const slot = (W - L - pad) / n;
  const last = h.curveNow.length - 1;
  const g = /** @type {SVGGElement} */ (svg.querySelector('.scrub'));
  const band = /** @type {SVGRectElement} */ (g.querySelector('.sband'));
  const start = new Date(Date.parse(dayIso + 'T00:00:00Z') - last * 864e5);
  const labelOf = (/** @type {number} */ i) => { const d = new Date(start.getTime() + i * 864e5); return String(d.getUTCDate()); };
  let shown = -1;
  const show = (/** @type {number} */ i) => {
    if (i === shown) return;
    shown = i;
    g.setAttribute('visibility', 'visible');
    band.setAttribute('x', (L + i * slot).toFixed(1));
    const nowV = i <= last ? h.curveNow[i] || 0 : null, usualV = h.months ? h.curveUsual[i] || 0 : null;
    root.querySelectorAll('[data-hd]').forEach(e => { e.textContent = `au ${labelOf(i)}`; });
    const a = root.querySelector('[data-hnow]'), b = root.querySelector('[data-husual]');
    if (a) a.textContent = nowV === null ? '—' : money(nowV, { cur });
    if (b) b.textContent = usualV === null ? '—' : money(usualV, { cur });
    buzz(3);
  };
  const at = (/** @type {PointerEvent} */ e) => {
    const r = svg.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    show(Math.max(0, Math.min(n - 1, Math.floor((vx - L) / slot))));
  };
  let down = false;
  svg.addEventListener('pointerdown', e => { down = true; try { svg.setPointerCapture(e.pointerId); } catch { /* sans capture, le glissé reste suivi */ } at(e); });
  svg.addEventListener('pointermove', e => { if (down) at(e); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) svg.addEventListener(t, () => { down = false; });
}

/**
 * La réponse en tête : une étiquette, le mot en grand, une ligne. La date entière (2026-12-11, avec l'utilisateur : « 27 »
 * puis « déc / 4 févr » se lisait mal) ; de combien baisser par jour pour tenir, ou, si aucune baisse n'y suffit (un
 * paiement avant la rentrée : cut 0, pace.js), qu'on n'y arrivera pas même sans dépenser.
 * @param {ReturnType<typeof runway>} run @param {ReturnType<typeof budgetReport>} report
 * @param {{ today: string, end: string, have: number, wallets: boolean }} o have : tout ce qu'on a, épargnes comprises
 */
function answer(run, report, { today: t, end, have, wallets }) {
  const m = (/** @type {number} */ v) => esc(money(v));
  // le mois de la fin seulement s'il n'est pas celui dont on parle : « jusqu'au 31 », « jusqu'au 4 févr »
  const till = (/** @type {string} */ d) => (d.slice(0, 7) === end.slice(0, 7) ? String(Number(end.slice(8))) : esc(shortDate(end)));
  if (!wallets) return { l: 'Tu as', v: m(0), s: '' };
  if (run.state === 'whole') return { l: report.held ? 'Ton argent tient jusqu’au' : 'Ton argent tient', v: report.held ? longDate(end) : 'tout le mois', s: run.leftover > 0 ? `il restera environ ${m(run.leftover)} le ${till(t)}` : 'tout juste' };
  if (run.state === 'short') return { l: 'Ton argent tient jusqu’au', v: longDate(run.until), s: run.cut ? `${m(run.cut)} de moins par jour, et tu tiens jusqu’au ${till(run.until)}` : `même sans dépenser, pas le ${till(run.until)}` };
  if (run.state === 'empty' && report.toPay) return { l: report.held ? `D’ici le ${esc(shortDate(end))}` : 'D’ici la fin du mois', v: 'plus rien de libre',
    s: `${have === report.total ? `tu as ${m(report.total)}` : `${m(report.total)} hors épargne`}, et ${m(report.toPay)} à payer` };
  // rien à faire durer, ou rien ne dit encore à quel rythme ça part : ce qu'on a (all), et quoi faire ensuite
  return { l: 'Tu as', v: m(have), all: true, s: run.state === 'unknown' ? 'note tes dépenses : tu sauras jusqu’à quand ça tient'
    : have > 0 ? 'tout est dans ton épargne' : run.rate ? '' : 'note ce que tu reçois, puis ce que tu dépenses' };
}

/** Une case : une pastille, ce que c'est, une ligne, et ce qu'on peut faire. @param {{ attrs: string, pill: string, title: string, say?: string, cls?: string, act?: string }} o cls : la couleur de la ligne ; act : le bouton */
const caseHTML = ({ attrs, pill, title, say = '', cls = '', act = '' }) => `<div class="pf-case"><button type="button" class="pf-go" ${attrs}>${pill}<span class="pf-ct"><b>${title}</b>${say ? `<span class="${cls}">${say}</span>` : ''}</span></button>${act}</div>`;

/**
 * Ce qui t'attend (2027-01-02, avec l'utilisateur : « à payer d'ici » et la prochaine dépense programmée vont ensemble),
 * une case à la fois, la suivante dépasse à droite : l'accueil garde la même hauteur. Dans l'ordre : ce qui est à régler (en
 * retard ou du jour) ; qui te rend de l'argent aujourd'hui (D24) ; quand rien n'est à régler, « Rien à payer avant le … » et le
 * prochain paiement (sans paiement prévu, la rentrée attendue) ; un solde à vérifier (D9) ; qui est en retard pour te rendre ;
 * et, s'il n'y a rien de tout ça, « Rien de programmé ». Toucher une case ouvre sa page ; son bouton fait la chose.
 * @param {string} t aujourd'hui
 */
function waitingHTML(t) {
  const items = dueItems(), out = /** @type {string[]} */ ([]);
  const btn = (/** @type {string} */ attrs, /** @type {string} */ label, kind = 'primary') => `<button type="button" class="btn sm ${kind}" ${attrs}>${label}</button>`;
  // un prêteur ou une boutique dit déjà de quoi il s'agit : « Crédit téléphone », pas « Payer Crédit téléphone »
  const name = (/** @type {any} */ d) => { const w = debtOfDue(d)?.who; return esc(w && w.kind !== 'person' ? w.name : dueTitle(d)); };

  const todo = items.filter(d => !d.paused && (d.state === 'late' || d.state === 'today') && debtOfDue(d)?.dir !== 'in');
  for (const d of todo) out.push(caseHTML({ attrs: `data-due-go="${esc(d.key)}"`, pill: duePill(d), title: name(d), cls: d.state === 'late' ? 'loss' : '',
    say: `${esc(dueMoney(d))} · ${d.state === 'today' ? 'aujourd’hui' : d.lateCount > 1 ? `${d.lateCount} retards` : 'en retard'}`, act: btn(`data-due-ok="${esc(d.key)}"`, 'Confirmer') }));

  const people = debts().filter(d => d.amount && d.side === 'owed');
  const person = (/** @type {any} */ d, /** @type {number} */ left, /** @type {{ title: string, when: string, cls?: string, act: string }} */ o) => caseHTML({ attrs: `data-go="${esc(debtHref(d.id))}"`, pill: accountPill(account(d.id) || d), title: o.title,
    say: `${esc(money(left, { cur: d.currency }))} · ${o.when}`, cls: o.cls, act: o.act });
  // le lendemain du jour promis, c'est un retard
  for (const d of people) if (!d.late && d.open[0]?.date === t) out.push(person(d, d.open[0].left, { title: `${esc(d.name)} te rend`, when: 'aujourd’hui', act: btn(`data-back="${esc(d.id)}"`, 'Confirmer') }));

  const calm = !todo.length && items.length > 0, pay = calm ? nextToPay() : null;
  const next = pay || (calm ? items.find(d => d.state === 'soon' && !d.paused && d.kind === 'income' && !debtOfDue(d)) : null);
  if (calm) out.push(caseHTML({ attrs: next ? `data-due-go="${esc(next.key)}"` : 'data-all-dues', pill: `<span class="pill" style="--c:var(--c8)">${icon('check')}</span>`,
    title: pay ? `Rien à payer avant le ${esc(shortDate(pay.date))}` : 'Rien à payer', say: next ? `${name(next)} · ${esc(dueMoney(next))}${pay ? '' : ` le ${esc(shortDate(next.date))}`}` : '' }));

  const sold = soldesState(), see = soldesToSee(sold);
  if (see) out.push(caseHTML({ attrs: `data-go-soldes="${esc(see.id)}"`, pill: accountPill(sold.worst?.a || { kind: 'cash' }), title: esc(see.name), say: esc(see.say), cls: sold.state, act: btn(`data-go-soldes="${esc(see.id)}"`, see.id ? 'Vérifier' : 'Voir', 'secondary') }));

  for (const d of people) {
    if (d.late) out.push(person(d, d.open.filter((/** @type {any} */ o) => o.date < t).reduce((/** @type {number} */ n, /** @type {any} */ o) => n + o.left, 0), { title: `${esc(d.name)} te doit`, when: 'en retard', cls: 'loss', act: btn(`data-go="${esc(debtHref(d.id))}"`, 'Voir', 'secondary') }));
  }
  if (!out.length) out.push(caseHTML({ attrs: 'data-new-due', pill: `<span class="pill acc">${icon('calendar-blank')}</span>`, title: 'Rien de programmé', act: btn(`data-new-due aria-label="${DUE.New}"`, 'Ajouter', 'secondary') }));
  return { html: `<div class="pf-cases${out.length > 1 ? ' many' : ''}" data-side="cases">${out.join('')}</div>`, dues: next ? [next] : todo };
}

export function render(app, { go, openEntry }) {
  const st = settings();
  const main = st.currency;
  const t = today();
  const p = period(t, st.monthStart);
  const all = transactions();
  // le même argent que le total (2026-11-30, avec l'utilisateur) : les dépenses d'un portefeuille hors du total ne comptent
  // ni dans « Ton argent tient », ni dans les dépenses du mois, ni dans le rythme (comme le rapport ; les budgets aussi les
  // laissent de côté, avec l'épargne : spendsOf, budgets.js)
  const inTotal = inTotalIds();
  const moves = all.filter(x => txCur(x) === main && (x.type !== 'expense' || inTotal.has(x.accountId)));
  // un achat à crédit (D24) est une dépense du jour, comme dans le Rapport ; mais aucun portefeuille n'a payé : il ne compte
  // pas dans « Ton argent tient »
  const spends = [...moves, ...all.filter(x => txCur(x) === main && x.type === 'expense' && onCredit(x))];
  const report = budgetReport();
  // sous zéro en attendant une rentrée du mois (2026-12-01, avec l'utilisateur) : sans couleur si l'argent tient jusque-là,
  // orange sinon ; rouge sans rentrée attendue (month.js, waitingText)
  const wait = waitingFor();
  const availCls = report.available >= 0 ? '' : !wait ? ' class="loss"' : wait.holds ? '' : ' class="warn"';
  // « Ton argent tient » jusqu'à la date du Disponible (2026-12-11, avec l'utilisateur : « Faire durer jusqu'au 4 févr »
  // et l'accueil disait « 28 / 31 déc », il mentait) : la fin du mois, ou la date choisie ; les opérations programmées
  // d'ici là sont promises et les rentrées attendues comptent, chacune à son jour
  const span = report.held ? { ...p, end: report.until, days: daysBetween(p.start, report.until) + 1 } : p;
  const run = report.held
    ? runway({ base: report.total, moves, today: t, period: span, step: stepOf(main),
      events: [...report.dues.map(d => ({ date: d.date, amount: -d.amount })), ...incoming().incomes.map(i => ({ date: i.date, amount: i.amount }))] })
    : runway({ base: report.total - report.inMonth.toPay, moves, today: t, period: span, step: stepOf(main) });

  // le rythme face à d'habitude (2026-11-23, avec l'utilisateur) : dépensé depuis le début de la période, face à d'habitude
  // au même jour (la médiane des 3 d'avant, typical)
  const habit = habitPace({ moves: spends, today: t, current: p, previous: [1, 2, 3].map(k => period(t, st.monthStart, -k)), skip: reservedEntries() });
  // les dates des bouts : le jour seul quand le mois commence le 1er, sinon « 25 déc » et « 24 janv »
  const edge = (/** @type {string} */ d) => (st.monthStart === 1 ? String(Number(d.slice(8))) : shortDate(d));

  // seulement les portefeuilles comptés dans le total (2026-11-18, avec l'utilisateur) ; les autres restent dans Portefeuilles
  const wallets = countedAccounts().filter(a => !a.archived), bal = balances(), have = totalBalance();
  const anyWallet = accounts().some(a => !a.archived);
  const say = answer(run, report, { today: t, end: span.end, have, wallets: wallets.length > 0 });
  const waiting = waitingHTML(t);
  // où en est le solde, à côté de son nom : l'accès à Mes soldes, toujours là (D9 ; 2027-01-02, avec l'utilisateur : en
  // refaisant l'accueil, il avait disparu quand tout est vérifié)
  const sold = soldesState();
  const sure = (/** @type {string} */ name, /** @type {string} */ ok) => `<button type="button" class="pf-sure ${sold.state}" data-go-soldes>${name}<span class="pf-st">${sold.state === 'ok' ? `✓ ${ok}` : `<i class="wflag ${sold.state}" aria-hidden="true"></i>${soldesWord(sold)}`}</span>${icon('caret-right')}</button>`;

  // prêts et dettes (D24) : une ligne, les deux totaux ; une autre monnaie s'ajoute à la suite ; rien tant qu'il n'y a rien
  const sums = debtTotals();
  const side = (/** @type {'owed'|'owe'} */ k) => { const l = sums.filter(x => x[k]); return l.length ? `<span>${DEBTS[k]} <b>${l.map(x => esc(money(x[k], { cur: x.cur }))).join(' + ')}</b></span>` : ''; };
  const debtLine = side('owed') + side('owe');

  // le nom de l'espace ouvert, pour le premier aussi (2026-11-26, avec l'utilisateur : « Bougette » à la place de son nom,
  // ce n'était pas bien) ; pendant un défi d'Apprendre (2026-12-14) : « Exercice », et la liste des espaces ne s'ouvre pas
  const head = inPractice() ? 'Exercice' : currentSpace().name;
  const n = unread();
  // un espace neuf : tout ce qu'on a est libre, et la tête le dit déjà ; les deux mêmes montants ne se répètent pas dessous
  const same = !!say.all && report.available === have;

  const rise = !risen && !reducedMotion();
  risen = true;
  app.innerHTML = `<div class="screen home pf-home${rise ? ' pf-rise' : ''}">
    <div class="pf-blue">
      <div class="pf-top">
        <button type="button" class="pf-brand sp-go" data-spaces aria-label="Espace : ${esc(currentSpace().name)}, changer d’espace"><span class="pf-ava" aria-hidden="true">${spaceAvatar(currentSpace())}</span><span class="pf-name">${esc(head)}</span>${icon('caret-down')}</button>
        <span class="pf-date">${esc(fmtHead.format(parse(t)).replace(/\./g, ''))}</span>
        <button type="button" class="iconbtn round" data-learn="" aria-label="Apprendre Bougette">${icon('graduation-cap')}</button>
        <button type="button" class="iconbtn round bell" data-inbox aria-label="Notifications${n ? ` (${n} nouvelle${n > 1 ? 's' : ''})` : ''}">${icon('bell')}${n ? '<i class="dot" aria-hidden="true"></i>' : ''}</button>
      </div>
      <button type="button" class="pf-hold" data-go="#/mois"><span class="pf-l">${say.l}</span><b class="pf-v">${say.v}</b>${say.s ? `<span class="pf-s">${say.s}</span>` : ''}</button>
      ${paceHTML(habit, { start: edge(p.start), end: edge(p.end), cur: main })}
      <button type="button" class="pf-pay" data-go="#/mois/echeances"><span>À payer d’ici le ${esc(shortDate(span.end))}</span><b>${esc(money(report.toPay))}</b></button>
    </div>
    ${anyWallet ? waiting.html : ''}
    ${!wallets.length ? `<div class="pf-cases">${anyWallet ? caseHTML({ attrs: 'data-go="#/portefeuilles"', pill: accountPill({ kind: 'cash' }), title: 'Aucun portefeuille dans ton solde', act: '<button type="button" class="btn sm secondary" data-go="#/portefeuilles">Voir</button>' })
      : caseHTML({ attrs: 'data-new-wallet', pill: accountPill({ kind: 'cash' }), title: 'Pas encore de portefeuille', act: '<button type="button" class="btn sm primary" data-new-wallet>Ajouter</button>' })}</div>`
      : `${same ? `<div class="section-h pf-h">${titleLink('Portefeuilles', 'data-go="#/portefeuilles"')}${sure('', 'vérifiés')}</div>`
        : `<div class="pf-duo">${sure('<span>Solde</span>', 'vérifié')}<button type="button" data-go="#/portefeuilles" aria-label="Solde : ${esc(money(have))}"><b${have < 0 ? ' class="loss"' : ''}>${esc(money(have))}</b></button>
      <button type="button" data-go="#/mois"><span>Disponible</span><b${availCls}>${esc(money(report.available))}</b></button></div>`}
    <div class="pf-wal${wallets.length > 4 ? ' many' : ''}" data-side="wallets">${wallets.map(a => { const b = bal[a.id] || 0; return `<button type="button" class="pf-w" data-wallet="${esc(a.id)}">${accountPill(a)}<b${b < 0 ? ' class="loss"' : ''}>${esc(a.currency === main ? num(b) : money(b, { cur: a.currency }))}</b><span><span>${esc(a.name)}</span>${flagDot(a.id)}</span></button>`; }).join('')}</div>
`}
    ${debtLine ? `<button type="button" class="pf-debts" data-go="#/dettes">${icon('handshake')}<span class="pf-dl">${debtLine}</span>${icon('caret-right')}</button>` : ''}
  </div>`;

  // une ligne reste une ligne : un peu plus petite quand le montant ou le nom est long
  const home = /** @type {HTMLElement} */ ($('.pf-home', app));
  fitText(home, '.pf-v', 28); fitText(home, '.pf-s, .pf-key, .pf-ct > *, .pf-dl', 10); fitText(home, '.pf-pay span, .pf-pay b, .pf-duo b, .pf-w b', 11);

  $$('[data-go]', app).forEach(b => (b.onclick = () => { buzz(6); go(b.dataset.go); }));
  wireDues(home, waiting.dues, { go, openEntry });
  $$('[data-due-ok]', app).forEach(b => (b.onclick = () => { buzz(6); const d = waiting.dues.find(x => x.key === b.dataset.dueOk); if (d) openConfirm(d, openEntry, go); }));
  $$('[data-back]', app).forEach(b => (b.onclick = () => { buzz(6); const d = debts().find(x => x.id === b.dataset.back); if (d?.open[0]) openEntry({ type: 'loan', debts: 'title', who: d.id, owe: true, amount: d.open[0].left }); }));
  $$('[data-wallet]', app).forEach(b => (b.onclick = () => { buzz(6); const a = account(b.dataset.wallet || ''); if (a) walletMenu(a, { openEntry, go }); }));
  $$('[data-new-wallet]', app).forEach(b => (b.onclick = () => { buzz(6); openAccountSheet(null, { savings: false }); }));
  const pace = $('[data-habit]', app);
  if (pace) pace.onclick = () => { buzz(6); openHabitSheet(habit, String(Number(t.slice(8))), main, { start: shortDate(p.start), end: shortDate(p.end), today: 'aujourd’hui' }, t); };
  $('[data-inbox]', app).onclick = () => { buzz(6); openInboxSheet(); };
  // la tête de l'espace (D19, 2026-11-21) : un toucher ouvre la liste des espaces
  $('[data-spaces]', app).onclick = () => { buzz(6); if (inPractice()) return; openSpacesSheet({ go: h => { location.hash = h; } }); };
}
