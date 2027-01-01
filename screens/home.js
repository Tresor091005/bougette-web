// Accueil (D3, D1 revu le 2026-11-21 avec l'utilisateur : la même structure dans les deux styles, celle essayée d'abord
// dans « Protofinance ») : une grille de tuiles, un chiffre par tuile (« 26 / 30 nov ») ; chaque style y garde ses
// couleurs, ses polices et ses coins (src/core/proto.css, .pf-*). Jusqu'où tient l'argent (src/domain/pace.js (runway)),
// Disponible, les dépenses du mois jour par jour face à d'habitude, les échéances à payer, qui te doit et à qui tu dois (D24), les
// portefeuilles, les dernières opérations.
import { inPractice, pref, settings, byDateDesc, seenInAll, accounts, countedAccounts, inTotalIds, waitingFor, balances, transactions, budgetReport, txCur, reservedEntries, soldesState, incoming, onCredit, debts, debtTotals, account } from '../core/store.js';
import { DUE, RES } from '../domain/words.js';
import { period, today, money, moneyShort, esc, parse, shortDate, stepOf } from '../core/format.js';
import { buzz, toast, dockTip, reducedMotion, openSheet, $, $$ } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { runway, daysBetween, habitPace, PACE_SAME } from '../domain/pace.js';
import { axisFor } from '../domain/report.js';
import { habitSay, habitLinesHTML } from './habit.js';
import { unread } from '../core/inbox.js';
import { openInboxSheet } from './backup.js';
import { soldesSay } from './soldes.js';
import { flagDot, debtPill } from './pickers.js';
import { dueTitle } from './due-page.js';
import { day as shortDay, openReminder } from './debt-sheets.js';
import { DEBTS } from '../domain/debts.js';
import { openAccountSheet } from './accounts.js';
import { currentSpace } from '../core/spaces.js';
import { spaceAvatar } from '../core/avatar.js';
import { openSpacesSheet } from './spaces.js';
import { txRow, wireTxList } from './common.js';
import { filmHTML, playFilm } from './film.js';
import { nextLesson } from './learn.js';

// L'ouverture (2026-11-21, avec l'utilisateur) : au premier rendu de l'accueil, ses tuiles se lèvent l'une après l'autre,
// comme l'écran Bienvenue ; une fois par ouverture de l'app, jamais avec « réduire les animations ». Verrouillée, l'app
// tient le mouvement en pause sous le code (proto.css, html.locked) : il se joue au déverrouillage. Passer à un autre
// espace (D19) est une ouverture : elles se lèvent de nouveau.
let risen = false;
window.addEventListener('bougette:space', () => { risen = false; });

const fmtHead = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
/** Un montant sans son symbole (la tuile dit « F » à part). @param {number} v */
const amt = v => esc(money(v)).replace(/\s*(F|FCFA)$/, '');

/**
 * Le détail du rythme en colonnes (2026-12-12, avec l'utilisateur : comme la tuile, dayCols, plutôt qu'une courbe et ses
 * pointillés) : une colonne par jour de la période, le cumul ; d'habitude large et sombre derrière, ce mois-ci fin devant
 * (orange au-dessus de d'habitude, PACE_SAME ; de la couleur du texte aujourd'hui). Des repères en hauteur (2026-11-29 :
 * sans eux, le dessin ne disait pas combien), une ligne et son montant à chaque pas de l'axe ; la date de début,
 * aujourd'hui et la fin dessous.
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
  for (let i = 0; i < n; i++) {
    const yu = h.months ? Math.min(H - pad - 2, y(h.curveUsual[i] || 0)) : H - pad - 2;
    s += `<rect class="u" x="${f(x(i))}" y="${f(yu)}" width="${f(cw)}" height="${f(H - pad - yu)}" rx="1.5"/>`;
    if (i > last || !(h.curveNow[i] > 0)) continue;
    const cls = i === last ? 'today' : h.months && h.curveNow[i] > h.curveUsual[i] * (1 + PACE_SAME) ? 'over' : '';
    const w = h.months ? cw * 0.6 : cw, yn = y(h.curveNow[i]);
    s += `<rect class="n ${cls}" x="${f(x(i) + (cw - w) / 2)}" y="${f(yn)}" width="${f(w)}" height="${f(H - pad - yn)}" rx="1"/>`;
  }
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
 * Les dépenses jour par jour, sur la tuile (2026-12-11, avec l'utilisateur : les pointillés de d'habitude n'étaient pas
 * beaux, les barres par semaine plaisaient) : une colonne par jour de la période, le cumul. Derrière, large et sombre,
 * d'habitude à cette date ; devant, fine, ce mois-ci — bleue, orange au-dessus de d'habitude (plus de 10 %, PACE_SAME),
 * de la couleur du texte aujourd'hui. Sans habitude, les colonnes seules, pleine largeur ; les jours à venir, un trait.
 * @param {ReturnType<typeof habitPace>} h
 */
function dayCols(h) {
  const W = 148, H = 62, n = Math.max(1, h.curveUsual.length);
  const gap = n > 29 ? 1.2 : 1.6, cw = (W - gap * (n - 1)) / n;
  const max = Math.max(1, ...(h.months ? h.curveUsual : []), ...h.curveNow);
  const last = h.curveNow.length - 1;
  const f = (/** @type {number} */ v) => v.toFixed(2);
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = i * (cw + gap);
    const hu = h.months ? Math.max(2, (h.curveUsual[i] / max) * H) : 2;
    s += `<rect class="u" x="${f(x)}" y="${f(H - hu)}" width="${f(cw)}" height="${f(hu)}" rx="1.2"/>`;
    if (i > last) continue;
    const hn = ((h.curveNow[i] || 0) / max) * H;
    if (hn <= 0) continue;
    const cls = i === last ? 'today' : h.months && h.curveNow[i] > h.curveUsual[i] * (1 + PACE_SAME) ? 'over' : '';
    const w = h.months ? cw * 0.6 : cw, ox = h.months ? cw * 0.2 : 0;
    s += `<rect class="n ${cls}" x="${f(x + ox)}" y="${f(H - hn)}" width="${f(w)}" height="${f(hn)}" rx="1"/>`;
  }
  return `<svg class="pf-cols" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${s}</svg>`;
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

export function render(app, { go }) {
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
  const availCls = report.available >= 0 ? '' : !wait ? ' loss' : wait.holds ? '' : ' warn';
  // « Ton argent tient » jusqu'à la date du Disponible (2026-12-11, avec l'utilisateur : « Faire durer jusqu'au 4 févr »
  // et la tuile disait « 28 / 31 déc », elle mentait) : la fin du mois, ou la date choisie ; les opérations programmées
  // d'ici là sont promises et les rentrées attendues comptent, chacune à son jour
  const span = report.held ? { ...p, end: report.until, days: daysBetween(p.start, report.until) + 1 } : p;
  const run = report.held
    ? runway({ base: report.total, moves, today: t, period: span, step: stepOf(main),
      events: [...report.dues.map(d => ({ date: d.date, amount: -d.amount })), ...incoming().incomes.map(i => ({ date: i.date, amount: i.amount }))] })
    : runway({ base: report.total - report.inMonth.toPay, moves, today: t, period: span, step: stepOf(main) });
  const day = (/** @type {string} */ d) => String(Number(d.slice(8)));
  const end = shortDate(span.end);

  // tuile bleue : jusqu'où tient l'argent ; la date entière en gros, une seule ligne dessous (2026-12-11, avec
  // l'utilisateur : « 27 » puis « déc / 4 févr » se lisait mal) — ce qui restera, ou de combien baisser par jour ; si
  // aucune baisse n'y suffit (un paiement avant la rentrée : cut 0, pace.js), qu'on n'y arrivera pas même sans dépenser
  const hold = run.state === 'whole' ? { v: end, d: run.leftover > 0 ? `il restera ${amt(run.leftover)} F` : 'tout juste' }
    : run.state === 'short' ? { v: shortDate(run.until), d: run.cut ? `−${amt(run.cut)} F/j pour le ${end}` : `même à 0 F/j, pas le ${end}` }
      : run.state === 'empty' ? { v: '0', d: 'plus rien de libre' }
        : { v: '—', d: 'note tes dépenses' };

  // dépenses du mois (sans les prévues)
  let spent = 0;
  for (const m of spends) if (m.type === 'expense' && !m.planned && m.date >= p.start && m.date <= p.end) spent += m.amount;

  // le rythme face à d'habitude (2026-11-23, avec l'utilisateur) : dépensé depuis le début de la période, face à d'habitude
  // au même jour (la médiane des 3 d'avant, typical) ; la phrase est celle de partout (habit.js, 2026-11-30), sans ⓘ :
  // toucher la tuile ouvre déjà sa fiche
  const habit = habitPace({ moves: spends, today: t, current: p, previous: [1, 2, 3].map(k => period(t, st.monthStart, -k)), skip: reservedEntries() });
  const habitS = habit.pct == null ? esc(habit.months ? 'Rien d’habitude à cette date' : 'Pas encore d’habitude')
    : habitSay(habit, { cur: main, day: t, info: false, bare: true });

  // échéances à payer d'ici la fin du mois, ou la date choisie (« Faire durer jusqu'au … », 2026-12-11, avec l'utilisateur)
  const dues = report.dues;
  const next = dues[0];
  const dueName = next ? dueTitle(next) : '';

  // prêts et dettes (D24, 2027-01-01, avec l'utilisateur) : ce qu'on te doit, ce que tu dois, et les têtes de chaque côté ;
  // rien tant qu'il n'y a rien. Celui qui te doit depuis trop longtemps, en bas : on lui écrit d'un toucher
  const people = debts().filter(d => d.amount), sums = debtTotals();
  const lateOne = people.find(d => d.side === 'owed' && d.late);
  // (une dette dans une autre monnaie a sa ligne)
  const side = (/** @type {'owed'|'owe'} */ k) => sums.filter(t => t[k]).map(t => {
    const list = people.filter(d => d.side === k && d.currency === t.cur);
    return `<span class="pf-wl"><span class="pf-who">${DEBTS[k]}<span class="pf-stack">${list.slice(0, 4).map(d => debtPill(/** @type {any} */ (account(d.id)), 'sm')).join('')}${list.length > 4 ? `<small>+${list.length - 4}</small>` : ''}</span></span><span class="${k === 'owed' ? 'gain' : 'loss'}">${t.cur === main ? amt(t[k]) : esc(money(t[k], { cur: t.cur }))}</span></span>`;
  }).join('');

  // seulement les portefeuilles comptés dans le total (2026-11-18, avec l'utilisateur) ; les autres restent dans Portefeuilles.
  // Aucun portefeuille (D10) : la tuile ouvre la fiche de création.
  const wallets = countedAccounts().filter(a => !a.archived);
  const anyWallet = accounts().some(a => !a.archived);
  const sold = soldesState();
  const bal = balances();
  // le nom de l'espace ouvert, pour le premier aussi (2026-11-26, avec l'utilisateur : « Bougette » à la place de son nom,
  // ce n'était pas bien)
  // pendant un défi d'Apprendre (2026-12-14) : « Exercice », et la liste des espaces ne s'ouvre pas
  const head = inPractice() ? 'Exercice' : currentSpace().name;
  const n = unread();
  // les dernières opérations notées (2026-12-12, avec l'utilisateur : le vide sous Portefeuilles) : sans les prévues ni
  // celles à venir, ni celles d'un portefeuille hors du total (comme le Journal sur « Tous ») ; jusqu'à 8, puis autant que la place le permet sans faire défiler (3 au moins), plus bas
  const recent = all.filter(x => !x.planned && x.date <= t && seenInAll(x, inTotal)).sort(byDateDesc).slice(0, 8);

  // Apprendre (2026-12-23, avec l'utilisateur : « le plus facilement accessible possible ») : la prochaine leçon joue en tête
  // de l'accueil tant qu'il en reste ; sa croix la range pour de bon ; la toque, à côté de la cloche, reste toujours
  const lesson = inPractice() || pref('learnTile') === false ? null : nextLesson();

  const rise = !risen && !reducedMotion();
  risen = true;
  app.innerHTML = `<div class="screen home pf-home${rise ? ' pf-rise' : ''}">
    <div class="pf-top">
      <button type="button" class="pf-brand sp-go" data-spaces aria-label="Espace : ${esc(currentSpace().name)}, changer d’espace"><span class="pf-ava" aria-hidden="true">${spaceAvatar(currentSpace())}</span><span class="pf-name">${esc(head)}</span>${icon('caret-down')}</button>
      <span class="pf-date">${esc(fmtHead.format(parse(t)).replace(/\./g, ''))}</span>
      <button type="button" class="iconbtn round" data-learn="" aria-label="Apprendre Bougette">${icon('graduation-cap')}</button>
      <button type="button" class="iconbtn round bell" data-inbox aria-label="Notifications${n ? ` (${n} nouvelle${n > 1 ? 's' : ''})` : ''}">${icon('bell')}${n ? '<i class="dot" aria-hidden="true"></i>' : ''}</button>
    </div>
    <div class="pf-grid">
      ${lesson ? `<div class="pf-t w pf-learn"><button type="button" class="pf-lgo" data-learn="${lesson.id}">${filmHTML(lesson.id)}<span class="pf-lt"><span class="pf-l">Apprendre</span><b>${lesson.ask}</b><span class="pf-s">1 minute</span></span></button>
        <button type="button" class="iconbtn pf-lx" data-learn-off aria-label="Ranger les leçons">${icon('x')}</button></div>` : ''}
      <button type="button" class="pf-t blue" data-go="#/mois"><span class="pf-l">Ton argent tient<i>:</i></span>
        <span class="pf-col pf-hold"><b class="pf-v sm">${esc(hold.v)}</b><span class="pf-s">${hold.d}</span></span></button>
      <button type="button" class="pf-t" data-go="#/mois"><span class="pf-l">Disponible<i>:</i></span>
        <span class="pf-row"><span class="pf-col"><b class="pf-v ${amt(report.available).length > 7 ? 'md' : 'sm'}${availCls}">${amt(report.available)}</b></span><span class="pf-d pf-u">F</span></span></button>

      ${/* Dépenses et Rythme en une tuile (2026-12-11, avec l'utilisateur) : le total, une colonne par jour face à d'habitude,
        la phrase dessous ; toucher ouvre le détail du rythme */ ''}
      <button type="button" class="pf-t w spend" data-habit><span class="pf-l">Dépenses · ${esc(p.label)}<i>:</i></span>
        <span class="pf-row"><b class="pf-v${amt(spent).length > 7 ? " sm" : ""}">${amt(spent)}</b>${dayCols(habit)}</span>
        <span class="pf-s pf-say">${habitS}</span></button>

      ${/* À payer en montant (2026-12-11, avec l'utilisateur : « 39 » ne disait rien) : le nombre en petit, le prochain à droite */ ''}
      <button type="button" class="pf-t w pay" data-go="#/mois/echeances"><span class="pf-l">À payer d’ici le ${esc(end)}<i>${dues.length}</i></span>
        <span class="pf-row"><b class="pf-v md">${amt(report.toPay)} <small>F</small></b>
          <span class="pf-d pf-next">${next ? `prochain<br><b>${esc(`${dueName} · ${shortDate(next.date)}`)}</b>` : 'rien à payer'}</span></span></button>

      ${people.length ? `<div class="pf-t w list">
        <button type="button" class="pf-wbody" data-go="#/dettes"><span class="pf-l">${DEBTS.name}<i>${people.length}</i></span>${side('owed')}${side('owe')}</button>
        ${lateOne ? `<button type="button" class="pf-foot loss" data-write><span><i class="dot pf-dot" aria-hidden="true"></i>${esc(lateOne.name)} en retard depuis le ${shortDay(/** @type {string} */ (lateOne.late))}</span><span>Lui écrire ›</span></button>` : ''}
      </div>` : ''}

      ${/* Mes soldes dans Portefeuilles (2026-12-11, avec l'utilisateur) : une ligne en bas de la tuile, son point dit l'état
        — sûrs, à vérifier, un écart — et la ligne se colore quand il faut agir ; elle mène à Mes soldes */ ''}
      ${anyWallet ? `<div class="pf-t w list">
        <button type="button" class="pf-wbody" data-go="#/portefeuilles"><span class="pf-l">Portefeuilles<i>${wallets.length}</i></span>
        ${wallets.length ? wallets.slice(0, 4).map(a => `<span class="pf-wl"><span>${esc(a.name)}${flagDot(a.id)}</span><span>${amt(bal[a.id] || 0)}</span></span>`).join('')
          : '<span class="pf-wl"><span>Aucun dans ton solde</span><span>Voir</span></span>'}</button>
        <button type="button" class="pf-foot ${sold.state}" data-go="#/soldes"><span><i class="dot pf-dot" aria-hidden="true"></i>${esc(soldesSay(sold))}</span><span>Mes soldes ›</span></button>
      </div>`
      : `<button type="button" class="pf-t w list" data-new-wallet><span class="pf-l">Portefeuilles<i>0</i></span>
        <span class="pf-wl"><span>Pas encore de portefeuille</span><span>Ajouter</span></span></button>`}

      ${/* les dernières opérations (2026-12-12, avec l'utilisateur) : les lignes du Journal ; une ligne ouvre sa fiche,
        l'en-tête mène au Journal */ ''}
      ${recent.length ? `<div class="pf-t w recent">
        <button type="button" class="pf-rhead" data-go="#/operations"><span class="pf-l">Dernières opérations<i>Journal ›</i></span></button>
        <div class="group plain-list pf-ops">${recent.map(x => txRow(x, { date: true, dateLabel: true })).join('')}</div>
      </div>` : ''}
    </div>
  </div>`;

  $$('[data-go]', app).forEach(b => (b.onclick = () => { buzz(6); go(b.dataset.go); }));
  // une seule ligne sous « Ton argent tient » (2026-12-11, avec l'utilisateur : pas de retour à la ligne) : un peu plus
  // petite quand « −12 300 F/j pour le 30 sept » ne tient pas dans la tuile, jusqu'à 10 px
  const line = /** @type {HTMLElement|null} */ (app.querySelector('.pf-hold .pf-s'));
  if (line) for (let f = parseFloat(getComputedStyle(line).fontSize); line.scrollWidth > line.clientWidth && f > 10;) { f -= 0.5; line.style.fontSize = `${f}px`; }

  if (lesson) {
    playFilm($('.pf-learn .film', app));
    $('[data-learn-off]', app).onclick = () => { buzz(6); pref('learnTile', false); toast('Les leçons restent dans la toque, en haut.'); $('.pf-learn', app).remove(); };
  }

  const ops = /** @type {HTMLElement|null} */ (app.querySelector('.pf-ops'));
  if (ops) {
    wireTxList(ops);
    // sans faire défiler : les dernières lignes se cachent tant que l'écran dépasse (la mise en page, pas l'animation) ;
    // refait quand la fenêtre change de taille (le téléphone tourné), tant que cet accueil est affiché
    const screen = /** @type {HTMLElement} */ (app.querySelector('.pf-home'));
    const rows = /** @type {HTMLElement[]} */ ([...ops.children]);
    const fit = () => {
      rows.forEach(r => { r.hidden = false; });
      for (let n = rows.length; n > 3 && screen.offsetTop + screen.offsetHeight > window.innerHeight; n--) rows[n - 1].hidden = true;
    };
    fit();
    const refit = () => (screen.isConnected ? fit() : window.removeEventListener('resize', refit));
    window.addEventListener('resize', refit);
  }
  $('[data-habit]', app).onclick = () => { buzz(6); openHabitSheet(habit, day(t), main, { start: shortDate(p.start), end: shortDate(p.end), today: 'aujourd’hui' }, t); };
  $('[data-inbox]', app).onclick = () => { buzz(6); openInboxSheet(); };
  // la tête de l'espace (D19, 2026-11-21) : un toucher ouvre la liste des espaces
  $('[data-spaces]', app).onclick = () => { buzz(6); if (inPractice()) return; openSpacesSheet({ go: h => { location.hash = h; } }); };
  const write = $('[data-write]', app);
  if (write && lateOne) write.onclick = () => { buzz(6); openReminder(lateOne); };
  const nw = $('[data-new-wallet]', app);
  if (nw) nw.onclick = () => { buzz(6); openAccountSheet(null, { savings: false }); };
}
