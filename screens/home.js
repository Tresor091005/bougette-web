// Accueil (D3, D1 revu le 2026-11-21 avec l'utilisateur : la même structure dans les deux styles, celle essayée d'abord
// dans « Protofinance ») : une grille de tuiles, un chiffre par tuile (« 26 / 30 nov ») ; chaque style y garde ses
// couleurs, ses polices et ses coins (src/core/proto.css, .pf-*). Jusqu'où tient l'argent (src/domain/pace.js (runway)),
// Disponible, les dépenses du mois par semaine, le rythme face à d'habitude, les échéances à payer, les portefeuilles, la saisie.
import { settings, accounts, countedAccounts, inTotalIds, waitingFor, balances, transactions, budgetReport, txCur, category, reservedEntries, soldesState, incoming } from '../core/store.js';
import { DUE, RES } from '../domain/words.js';
import { period, today, money, moneyShort, esc, parse, shortDate, stepOf, approx } from '../core/format.js';
import { buzz, dockTip, reducedMotion, openSheet, $, $$ } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { runway, daysBetween, habitPace } from '../domain/pace.js';
import { axisFor } from '../domain/report.js';
import { habitSay, habitLinesHTML } from './habit.js';
import { unread } from '../core/inbox.js';
import { openInboxSheet } from './backup.js';
import { soldesSay } from './soldes.js';
import { flagDot } from './pickers.js';
import { openAccountSheet } from './accounts.js';
import { currentSpace } from '../core/spaces.js';
import { spaceAvatar } from '../core/avatar.js';
import { openSpacesSheet } from './spaces.js';
import { smoothPath } from './report-charts.js';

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
 * La courbe du rythme (revue le 2026-11-23, avec l'utilisateur) : d'habitude en trait fin pointillé sur toute la période,
 * ce mois-ci en trait plein avec une aire légère dessous, un point sur aujourd'hui ; lissée (courbe de Bézier entre les
 * jours). big : la feuille du détail, avec la date de début, aujourd'hui et la fin dessous. Des repères en hauteur
 * (2026-11-29, avec l'utilisateur : sans eux, la courbe ne disait pas combien) : en grand, une ligne et son montant à
 * chaque pas de l'axe ; sur la tuile, rien (trop petite pour qu'un montant y dise quelque chose).
 * @param {ReturnType<typeof habitPace>} h @param {string} cls @param {{ big?: boolean, start?: string, end?: string, today?: string }} [o]
 */
function habitCurve(h, cls, { big = false, start = '', end = '', today: now = '' } = {}) {
  if (!h.months && !h.now) return '';
  const W = big ? 320 : 140, H = big ? 120 : 58, pad = 4, L = big ? 40 : pad;
  const n = Math.max(2, h.curveUsual.length);
  const { step, hi } = axisFor(Math.max(1, ...h.curveUsual, ...h.curveNow), 0);
  const max = hi;
  const x = (/** @type {number} */ i) => L + (i / (n - 1)) * (W - L - pad);
  const y = (/** @type {number} */ v) => H - pad - (v / max) * (H - 2 * pad);
  const short = (/** @type {number} */ v) => esc(moneyShort(v).replace(/\s*(F|FCFA)$/, ''));
  let grid = '';
  if (big) for (let v = step; v <= hi; v += step) grid += `<line class="grid" x1="${L}" x2="${W - pad}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${short(v)}</text>`;
  /** une courbe lissée par les points (report-charts.js) @param {number[]} c */
  const path = c => smoothPath(c.map((v, i) => [x(i), y(v)]));
  const last = h.curveNow.length - 1;
  const nowLine = path(h.curveNow);
  const area = h.curveNow.length > 1 ? `${nowLine} L${x(last).toFixed(1)},${(H - pad).toFixed(1)} L${x(0).toFixed(1)},${(H - pad).toFixed(1)} Z` : '';
  const gid = `hg-${cls}`;
  // en grand, de quoi suivre le doigt (2026-12-10, avec l'utilisateur : lire les deux montants à n'importe quel jour)
  const scrub = big ? `<g class="scrub" visibility="hidden"><line class="sline" y1="${pad}" y2="${H - pad}"/><circle class="sdot usual" r="3.5"/><circle class="sdot now" r="4"/></g>` : '';
  return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" aria-hidden="true"${big ? ` data-w="${W}" data-h="${H}" data-l="${L}" data-pad="${pad}" data-n="${n}" data-max="${max}"` : ''}>
    <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--accent-text)" stop-opacity=".38"/><stop offset="1" stop-color="var(--accent-text)" stop-opacity="0"/></linearGradient></defs>
    ${grid}
    <line class="base" x1="${L}" x2="${W - pad}" y1="${H - pad}" y2="${H - pad}"/>${big ? `<text class="ax" x="${L - 6}" y="${H - pad + 4}" text-anchor="end">0</text>` : ''}
    ${big ? `<line class="tick" x1="${x(last).toFixed(1)}" x2="${x(last).toFixed(1)}" y1="${pad}" y2="${H - pad}"/>` : ''}
    ${h.months ? `<path class="usual" d="${path(h.curveUsual)}"/>` : ''}
    ${area ? `<path class="area" d="${area}" fill="url(#${gid})"/>` : ''}
    <path class="now" d="${nowLine}"/>
    <circle class="dot" cx="${x(last).toFixed(1)}" cy="${y(h.curveNow[last] || 0).toFixed(1)}" r="${big ? 4 : 3}"/>
    ${scrub}
  </svg>${big ? (() => {
    // « aujourd'hui » sous le point du jour (caché trop près d'un bord, où la date du début ou de la fin le dit)
    const at = (x(last) / W) * 100;
    return `<div class="hb-axis"><span>${esc(start)}</span>${at > 18 && at < 82 ? `<span class="today" style="left:${at.toFixed(1)}%">${esc(now)}</span>` : ''}<span>${esc(end)}</span></div>`;
  })() : ''}`;
}

/** Le détail du rythme : les deux chiffres, la courbe en grand, d'où vient « d'habitude ». @param {ReturnType<typeof habitPace>} h @param {string} day @param {string} cur @param {{ start: string, end: string, today: string }} dates @param {string} dayIso le jour comparé (AAAA-MM-JJ ; d'où vient d'habitude : les mêmes lignes que le ⓘ, habit.js, 2026-11-30, avec l'utilisateur) */
function openHabitSheet(h, day, cur, dates, dayIso) {
  const s = openSheet(`<div class="acc-sheet hb-sheet">
    <h2 class="sheet-title">Ce mois-ci face à d’habitude</h2>
    <div class="hb-nums"><div><span class="hb-l"><i class="hb-k now"></i>Ce mois-ci, <span data-hd>au ${esc(day)}</span></span><b data-hnow>${esc(money(h.now, { cur }))}</b></div>
      <div><span class="hb-l"><i class="hb-k usual"></i>D’habitude, <span data-hd>au ${esc(day)}</span></span><b data-husual>${h.months ? esc(money(h.usual, { cur })) : '—'}</b></div></div>
    ${habitCurve(h, 'hb-curve', { big: true, ...dates })}
    <div class="hb-from">${habitLinesHTML(h, dayIso, cur)}</div>
    <p class="hb-line hb-note">Les dépenses des portefeuilles comptés dans ton solde, ${DUE.theMany} comprises, sans les opérations à venir.</p>
  </div>`, { label: 'Rythme' });
  wireScrub(s.el, h, cur, dayIso);
}

/**
 * Glisser le doigt sur la courbe (2026-12-10, avec l'utilisateur : « je n'ai que l'info de ma date ») : un trait suit le
 * doigt, et les deux chiffres du haut disent ce jour-là — ce mois-ci (jusqu'à aujourd'hui, « — » après) et d'habitude.
 * Lâcher garde le jour choisi ; toucher en dehors de la courbe ne change rien.
 * @param {HTMLElement} root @param {ReturnType<typeof habitPace>} h @param {string} cur @param {string} dayIso aujourd'hui
 */
function wireScrub(root, h, cur, dayIso) {
  const svg = /** @type {SVGSVGElement|null} */ (root.querySelector('svg.hb-curve'));
  if (!svg || !svg.dataset.n) return;
  const W = Number(svg.dataset.w), H = Number(svg.dataset.h), L = Number(svg.dataset.l), pad = Number(svg.dataset.pad);
  const n = Number(svg.dataset.n), max = Number(svg.dataset.max);
  const x = (/** @type {number} */ i) => L + (i / (n - 1)) * (W - L - pad);
  const y = (/** @type {number} */ v) => H - pad - (v / max) * (H - 2 * pad);
  const last = h.curveNow.length - 1;
  const g = /** @type {SVGGElement} */ (svg.querySelector('.scrub'));
  const line = /** @type {SVGLineElement} */ (g.querySelector('.sline'));
  const dNow = /** @type {SVGCircleElement} */ (g.querySelector('.sdot.now')), dUsual = /** @type {SVGCircleElement} */ (g.querySelector('.sdot.usual'));
  const start = new Date(Date.parse(dayIso + 'T00:00:00Z') - last * 864e5);
  const labelOf = (/** @type {number} */ i) => { const d = new Date(start.getTime() + i * 864e5); return String(d.getUTCDate()); };
  let shown = -1;
  const show = (/** @type {number} */ i) => {
    if (i === shown) return;
    shown = i;
    const cx = x(i).toFixed(1);
    g.setAttribute('visibility', 'visible');
    line.setAttribute('x1', cx); line.setAttribute('x2', cx);
    const nowV = i <= last ? h.curveNow[i] || 0 : null, usualV = h.months ? h.curveUsual[i] || 0 : null;
    dNow.setAttribute('visibility', nowV === null ? 'hidden' : 'visible');
    if (nowV !== null) { dNow.setAttribute('cx', cx); dNow.setAttribute('cy', y(nowV).toFixed(1)); }
    dUsual.setAttribute('visibility', usualV === null ? 'hidden' : 'visible');
    if (usualV !== null) { dUsual.setAttribute('cx', cx); dUsual.setAttribute('cy', y(usualV).toFixed(1)); }
    root.querySelectorAll('[data-hd]').forEach(e => { e.textContent = `au ${labelOf(i)}`; });
    const a = root.querySelector('[data-hnow]'), b = root.querySelector('[data-husual]');
    if (a) a.textContent = nowV === null ? '—' : money(nowV, { cur });
    if (b) b.textContent = usualV === null ? '—' : money(usualV, { cur });
    buzz(3);
  };
  const at = (/** @type {PointerEvent} */ e) => {
    const r = svg.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    show(Math.max(0, Math.min(n - 1, Math.round(((vx - L) / (W - L - pad)) * (n - 1)))));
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
  // un autre mois que la fin, le jour seul ne suffit plus : « 28 janv / 4 févr »
  const upTo = (/** @type {string} */ d) => (d.slice(0, 7) !== span.end.slice(0, 7) ? `${shortDate(d).replace(/^\d+\s*/, '')} / ${end}` : `/ ${end}`);

  // tuile bleue : jusqu'où tient l'argent
  const hold = run.state === 'whole' ? { v: day(span.end), d: upTo(span.end) }
    : run.state === 'short' ? { v: day(run.until), d: upTo(run.until) }
      : run.state === 'empty' ? { v: '0', d: 'rien de libre' }
        : { v: '—', d: 'note tes dépenses' };

  // dépenses du mois, par semaine de la période (la semaine en cours en bleu)
  const weeks = Math.ceil(p.days / 7);
  const perWeek = Array(weeks).fill(0);
  let spent = 0;
  for (const m of moves) {
    if (m.type !== 'expense' || m.planned || m.date < p.start || m.date > p.end) continue;
    perWeek[Math.min(weeks - 1, Math.floor(daysBetween(p.start, m.date) / 7))] += m.amount;
    spent += m.amount;
  }
  const nowWeek = Math.max(0, Math.min(weeks - 1, Math.floor(daysBetween(p.start, t) / 7)));
  const maxW = Math.max(1, ...perWeek);

  // anneau : le rythme par jour ; plein quand l'argent tient tout le mois
  // le rythme face à d'habitude (2026-11-23, avec l'utilisateur : l'anneau « F / jour » se lisait comme ce qu'on a le droit
  // de dépenser) : dépensé depuis le début de la période, face à d'habitude au même jour (la médiane des 3 d'avant, typical)
  const habit = habitPace({ moves, today: t, current: p, previous: [1, 2, 3].map(k => period(t, st.monthStart, -k)), skip: reservedEntries() });
  // l'écart en francs (2026-11-29, avec l'utilisateur : en début de mois un % s'affole — +200 % pour 2 000 F), arrondi ;
  // comme d'habitude à 10 % près (PACE_SAME, habitTone), comme ailleurs ; la phrase est celle de partout (habit.js, 2026-11-30,
  // avec l'utilisateur), sans ⓘ : toucher la tuile ouvre déjà sa fiche
  const gap = approx(habit.now - habit.usual, main);
  const same = habit.pct != null && habit.tone === 'same';
  const habitV = habit.pct == null ? '—' : same ? '=' : `${gap > 0 ? '+' : '−'}${amt(Math.abs(gap))}`;
  const habitS = habit.pct == null ? esc(habit.months ? 'Rien d’habitude à cette date' : 'Pas encore d’habitude')
    : habitSay(habit, { cur: main, day: t, info: false, bare: true });
  const habitCls = habit.pct == null || same ? '' : gap > 0 ? (habit.tone === 'strong' ? ' loss' : ' warn') : (habit.tone === 'strong' ? ' gain' : '');

  // échéances à payer d'ici la fin du mois, ou la date choisie (« Faire durer jusqu'au … », 2026-12-11, avec l'utilisateur)
  const dues = report.dues;
  const next = dues[0];
  const dueName = next ? (next.note || category(next.category || '')?.name || DUE.One) : '';

  // seulement les portefeuilles comptés dans le total (2026-11-18, avec l'utilisateur) ; les autres restent dans Portefeuilles.
  // Aucun portefeuille (D10) : la tuile ouvre la fiche de création.
  const wallets = countedAccounts().filter(a => !a.archived);
  const anyWallet = accounts().some(a => !a.archived);
  const sold = soldesState();
  const bal = balances();
  // le nom de l'espace ouvert, pour le premier aussi (2026-11-26, avec l'utilisateur : « Bougette » à la place de son nom,
  // ce n'était pas bien)
  const head = currentSpace().name;
  const n = unread();

  const rise = !risen && !reducedMotion();
  risen = true;
  app.innerHTML = `<div class="screen home pf-home${rise ? ' pf-rise' : ''}">
    <div class="pf-top">
      <button type="button" class="pf-brand sp-go" data-spaces aria-label="Espace : ${esc(currentSpace().name)}, changer d’espace"><span class="pf-ava" aria-hidden="true">${spaceAvatar(currentSpace())}</span><span class="pf-name">${esc(head)}</span>${icon('caret-down')}</button>
      <span class="pf-date">${esc(fmtHead.format(parse(t)).replace(/\./g, ''))}</span>
      <button type="button" class="iconbtn round bell" data-inbox aria-label="Notifications${n ? ` (${n} nouvelle${n > 1 ? 's' : ''})` : ''}">${icon('bell')}${n ? '<i class="dot" aria-hidden="true"></i>' : ''}</button>
    </div>
    <div class="pf-grid">
      <button type="button" class="pf-t blue" data-go="#/mois"><span class="pf-l">Ton argent tient<i>:</i></span>
        <span class="pf-row"><b class="pf-v">${hold.v}</b><span class="pf-d">${hold.d}</span></span></button>
      <button type="button" class="pf-t" data-go="#/mois"><span class="pf-l">Disponible<i>:</i></span>
        <span class="pf-row"><span class="pf-col"><b class="pf-v ${amt(report.available).length > 7 ? 'md' : 'sm'}${availCls}">${amt(report.available)}</b></span><span class="pf-d pf-u">F</span></span></button>

      <button type="button" class="pf-t w tall" data-go="#/rapport"><span class="pf-l">Dépenses · ${esc(p.label)}<i>${perWeek.map((_, i) => `<em class="${i === nowWeek ? 'on' : ''}">S${i + 1}</em>`).join(' ')}</i></span>
        <span class="pf-row"><span class="pf-col"><span class="pf-s">${esc(shortDate(t))}</span><b class="pf-v">${amt(spent)}</b></span>
          <span class="pf-bars" aria-hidden="true">${perWeek.map((v, i) => `<i class="${i === nowWeek ? 'on' : ''}" style="height:${Math.max(4, Math.round((v / maxW) * 100))}%"></i>`).join('')}</span></span></button>

      <button type="button" class="pf-t habit" data-habit><span class="pf-l">Rythme<i>:</i></span>
        ${habitCurve(habit, 'pf-curve')
          ? `<b class="pf-v xs${habitCls}">${habitV}</b>${habitCurve(habit, 'pf-curve')}`
          // rien à tracer encore : le chiffre en bas, comme À payer à côté (2026-11-24, avec l'utilisateur)
          : `<span class="pf-row"><b class="pf-v">${habitV}</b></span>`}
        <span class="pf-s pf-say">${habitS}</span></button>

      <button type="button" class="pf-t" data-go="#/mois/echeances"><span class="pf-l">À payer<i>:</i></span>
        <span class="pf-row"><b class="pf-v">${dues.length}</b><span class="pf-d">/ ${amt(report.toPay)} F</span></span>
        <span class="pf-s pf-next">${next ? esc(`${dueName} · ${shortDate(next.date)}`) : (report.held ? `Rien d’ici le ${shortDate(report.until)}` : 'Rien d’ici la fin du mois')}</span></button>

      ${wallets.length ? `<button type="button" class="pf-t w list" data-go="#/portefeuilles"><span class="pf-l">Portefeuilles<i>${wallets.length}</i></span>
        ${wallets.slice(0, 4).map(a => `<span class="pf-wl"><span>${esc(a.name)}${flagDot(a.id)}</span><span>${amt(bal[a.id] || 0)}</span></span>`).join('')}</button>`
      : anyWallet ? `<button type="button" class="pf-t w list" data-go="#/portefeuilles"><span class="pf-l">Portefeuilles<i>0</i></span>
        <span class="pf-wl"><span>Aucun dans ton solde</span><span>Voir</span></span></button>`
      : `<button type="button" class="pf-t w list" data-new-wallet><span class="pf-l">Portefeuilles<i>0</i></span>
        <span class="pf-wl"><span>Pas encore de portefeuille</span><span>Ajouter</span></span></button>`}

      ${/* Mes soldes (2026-12-11, avec l'utilisateur) : à la place de « Nouvelle opération », qui doublait le + du bas ; juste
        sous Portefeuilles, sa teinte dit l'état — sûrs, à vérifier (plus de 7 jours), un écart ouvert */ ''}
      ${anyWallet ? `<button type="button" class="pf-t w stone soldes ${sold.state}" data-go="#/soldes"><span class="pf-arr">${icon('arrow-up-right')}</span>
        <span class="pf-row"><b class="pf-v md">Mes<br>soldes</b><span class="pf-d pf-sd">${esc(soldesSay(sold))}</span></span></button>` : ''}
    </div>
  </div>`;

  $$('[data-go]', app).forEach(b => (b.onclick = () => { buzz(6); go(b.dataset.go); }));

  $('[data-habit]', app).onclick = () => { buzz(6); openHabitSheet(habit, day(t), main, { start: shortDate(p.start), end: shortDate(p.end), today: 'aujourd’hui' }, t); };
  $('[data-inbox]', app).onclick = () => { buzz(6); openInboxSheet(); };
  // la tête de l'espace (D19, 2026-11-21) : un toucher ouvre la liste des espaces
  $('[data-spaces]', app).onclick = () => { buzz(6); openSpacesSheet({ go: h => { location.hash = h; } }); };
  const nw = $('[data-new-wallet]', app);
  if (nw) nw.onclick = () => { buzz(6); openAccountSheet(null, { savings: false }); };
}
