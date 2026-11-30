// Rapports (2026-11-27, reproduits de Money Lover ; resserrés et racontés les 2026-11-28 et 29 avec l'utilisateur : quatre
// pages qui racontaient la même chose, des listes qui répétaient le dessin, on s'y perdait) :
//   #/rapport             le solde et le portefeuille, la période, puis en étapes, chacune une phrase avant son dessin :
//                         Combien (gardé ou puisé, reçu et dépensé contre d'habitude), Quand (barres par sous-période),
//                         Où (Sorties | Entrées | Virements, l'anneau qui se touche), Ce qui a bougé, Bilan
//   #/rapport/categorie   une catégorie : Combien, Quand, Sur quoi (ses sous-catégories), Combien de fois, et ses opérations
//                         qui s'ouvrent et se ferment sur place
//   #/rapport/operations  les opérations d'un trajet de virements, à lire seulement : la fin du parcours
// #/rapport/net et #/rapport/detail (anciennes adresses) ouvrent #/rapport.
// Même barre d'onglets de période que le Journal (period-bar.js), le calendrier en haut à droite choisit l'échelle. La
// période, le portefeuille, le type et la catégorie vivent dans l'adresse (?acc=&from=&to=&type=&cat=). Une seule devise :
// celle du portefeuille choisi, sinon la principale. Les calculs sont dans src/domain/report.js, les dessins dans
// report-charts.js.
import { settings, moves, account, category, topOf, txCur, balances, totalBalance, otherTotals, reservedEntries, inTotalIds, savingsAccounts, savingsReport } from '../core/store.js';
import { money, esc, today, windowOf, windowFor, shortDate, addDays, approx } from '../core/format.js';
import { icon } from '../core/icons.js';
import { buzz, afterSheets, openSheet, seg, wireSeg, chip, splitAmount, fitText, $, $$ } from '../core/ui.js';
import { pickAccount, pickCategory, pickDate } from './pickers.js';
import { topbarHTML, wireBack, sheetHead, rowHTML, sectionHTML } from './parts.js';
import { txRow } from './common.js';
import { UNITS, tabsFor, tabHTML, centerTab, swipePeriods, reportHref, reportState } from './period-bar.js';
import { flows, byCategory, routes, inside, gaps, trends, percents, perDay, previousSpans, compare, subPeriods, spanDays, usualBySub, oftenPrice, aside, savingsMoves } from '../domain/report.js';
import { habitTone } from '../domain/pace.js';
import { habitInfoHTML } from './habit.js';
import { RES } from '../domain/words.js';
import { donutHTML, barsHTML, badged } from './report-charts.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// le découpage des barres selon l'échelle : une semaine en jours, un mois en semaines, un trimestre, une année et « Tout »
// en mois (2026-11-28, avec l'utilisateur) ; des dates choisies : en jours jusqu'à une semaine, en semaines jusqu'à deux mois,
// puis en mois ; « Tout » et des dates choisies passent en années au-delà de deux ans
/** @type {Record<string, 'day'|'week'|'month'>} */
const GRAIN = { week: 'day', month: 'week', quarter: 'month', year: 'month', all: 'month' };

/** Filtres lus dans l'adresse ; un portefeuille ou une catégorie disparus sont ignorés. La catégorie est une catégorie principale. */
function readFilters() {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const acc = q.get('acc'), cat = q.get('cat'), from = q.get('from'), to = q.get('to'), type = q.get('type');
  const span = !!(from && to && DAY.test(from) && DAY.test(to) && from <= to);
  return {
    acc: acc && account(acc) ? acc : null, cat: cat && category(cat) ? topOf(cat) : null,
    type: type === 'income' || type === 'expense' || type === 'transfer' ? type : null, from: span ? from : null, to: span ? to : null,
  };
}

/**
 * Le squelette d'un écran de rapport : la barre du haut (retour, titre, calendrier), ce qui précède les onglets (pre), les
 * onglets de période, puis le corps — body(env) rend { html, wire }, redessiné sur place quand env.paint() est appelé.
 * @param {HTMLElement} app @param {any} ctx
 * @param {{ route: string, title: string, back: string, head?: boolean, pre?: (env: any) => string, wirePre?: (env: any) => void, body: (env: any) => { html: string, wire?: (el: HTMLElement) => void } }} o
 */
function screen(app, ctx, { route, title, back, head = false, pre = () => '', wirePre = () => {}, body }) {
  const fl = readFilters();
  const ms = settings().monthStart;
  const w = fl.from ? windowFor(fl.from, fl.to, ms) : windowOf(reportState.unit === 'custom' ? 'month' : reportState.unit, today(), ms);
  if (fl.from) reportState.unit = w.unit;
  const acc = fl.acc ? account(fl.acc) : null;
  const cur = acc ? acc.currency : settings().currency;
  const list = moves();
  // la première opération (toutes) borne la barre d'onglets et « Tout »
  const first = list.reduce((m, x) => (!x.void && x.date < m ? x.date : m), today());
  const span = { start: w.start || first, end: w.end || today() };
  // jusqu'à aujourd'hui pour une période en cours : pas de semaines à venir à zéro
  const shown = span.end > today() && span.start <= today() ? { start: span.start, end: today() } : span;
  // sans portefeuille choisi, le même argent que l'accueil : les portefeuilles comptés dans le total (2026-11-30, avec l'utilisateur)
  const sc = { cur, curOf: txCur, acc: fl.acc, top: topOf, only: fl.acc ? null : inTotalIds() };
  const setFilters = (/** @type {any} */ patch) => {
    buzz(6);
    afterSheets(() => {
      const h = reportHref(route, { ...fl, ...patch });
      if (h !== location.hash) history.replaceState(history.state, '', h);
      ctx.refresh();
    });
  };
  const env = { sel: /** @type {number|null} */ (null), barsLeft: /** @type {number|undefined} */ (undefined), app, fl, w, ms, acc, cur, list, first, span, shown, sc, route, ctx, setFilters, paint: () => {}, setPeriod: (/** @type {any} */ nw) => {} };
  /** Le choix d'une échelle ou de dates : « Tout » n'a pas de dates dans l'adresse (period-bar.js). */
  env.setPeriod = nw => {
    reportState.unit = nw.unit;
    setFilters({ from: nw.start || null, to: nw.end || null });
  };

  app.innerHTML = `<div class="screen rep no-tabs">
    ${topbarHTML({ title, right: `<button type="button" class="iconbtn" data-cal aria-label="Choisir la période">${icon('calendar-blank')}</button>` })}
    ${head ? balanceHTML(env) : ''}${pre(env)}
    <div data-period></div>
    <div data-body></div>
  </div>`;
  wireBack(app, () => ctx.back(back));
  fitText(app, '.topbar .title', 18);
  const perEl = $('[data-period]', app), bodyEl = $('[data-body]', app);

  // les onglets de période, comme le Journal
  const built = tabsFor(w, ms, false, first);
  perEl.innerHTML = `<div class="ops-tabs" role="tablist" aria-label="Période">${built.further ? `<button type="button" class="ops-further" data-further>${icon('caret-left')}Plus loin</button>` : ''}${built.tabs.map(x => tabHTML(x,
    (x.w.start || null) === (w.start || null) && (x.w.end || null) === (w.end || null))).join('')}</div>`;
  const bar = $('.ops-tabs', perEl);
  bar.onclick = e => {
    if (e.target.closest('[data-further]')) { openPeriod(env, addDays(built.tabs[0].w.start, -1)); return; }
    const b = e.target.closest('.ops-tab');
    if (!b) return;
    const nw = built.tabs.find(x => (x.w.start || '') === b.dataset.from && (x.w.end || '') === b.dataset.to)?.w;
    if (nw) env.setPeriod(nw);
  };
  bar.onkeydown = e => {
    const btns = $$('.ops-tab', bar), i = btns.indexOf(document.activeElement);
    const j = e.key === 'ArrowLeft' ? i - 1 : e.key === 'ArrowRight' ? i + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? btns.length - 1 : null;
    if (i < 0 || j === null || !btns[j]) return;
    e.preventDefault();
    btns[j].focus();
    btns[j].click();
  };
  centerTab(bar);
  $('[data-cal]', app).onclick = () => openPeriod(env, null);

  env.paint = () => {
    const r = body(env);
    bodyEl.innerHTML = r.html;
    $$('[data-go]', bodyEl).forEach(b => (b.onclick = () => { buzz(6); ctx.go(b.dataset.go); }));
    fitText(bodyEl, '.rp-big, .rp-mid b, .rp-col b', 11);
    r.wire?.(bodyEl);
  };
  env.paint();
  wirePre(env);
  swipePeriods($('.screen', app), perEl, () => [bodyEl]);
  return null;
}

/** Le solde et le portefeuille, en tête (comme le Journal : ops-bal, data-wal). @param {any} env */
function balanceHTML({ acc, cur }) {
  const bal = acc ? balances()[acc.id] || 0 : totalBalance();
  const others = acc ? [] : otherTotals();
  return `<section class="ops-bal">
      <div class="eyebrow">Solde</div>
      <div class="big${bal < 0 ? ' neg' : ''}">${splitAmount(Math.abs(bal), { cur, neg: bal < 0 })}</div>
      ${others.length ? `<div class="sub">et ${others.length} autre${others.length > 1 ? 's' : ''} devise${others.length > 1 ? 's' : ''}</div>` : ''}
      <button type="button" class="ops-wal" data-wal>${acc ? '' : icon('wallet')}<span>${esc(acc ? acc.name : 'Tous les portefeuilles')}</span>${icon('caret-down')}</button>
    </section>`;
}
/** Branche le choix du portefeuille et ajuste le grand solde. @param {any} env */
function wireWallet(env) {
  fitText(env.app, '.ops-bal .big');
  $('[data-wal]', env.app).onclick = async () => {
    const id = await pickAccount({ current: env.fl.acc, all: true, title: 'Portefeuille' });
    if (id) env.setFilters({ acc: id === '*' ? null : id });
  };
}

/**
 * La feuille de période (le calendrier en haut à droite, comme Money Lover) : Jour, Semaine, Mois, Trimestre, Année, Tout
 * (un toucher et c'est fait), Personnalisé (deux dates, puis Voir). further : ouverte depuis « Plus loin », la veille du
 * plus ancien onglet.
 * @param {any} env @param {string|null} further
 */
function openPeriod(env, further) {
  buzz(6);
  const { w, ms } = env;
  const pick = { from: w.unit === 'custom' ? w.start : null, to: w.unit === 'custom' ? w.end : null, custom: !!further || w.unit === 'custom' };
  const s = openSheet(`<div class="flt">
    <div class="e-head">${sheetHead({ title: 'Période' })}<button type="button" class="iconbtn soft close" data-close aria-label="Fermer">${icon('x')}</button></div>
    <div class="flt-sec"><div class="flt-opts">${UNITS.map(([k, l]) => `<button type="button" class="fchip${k === w.unit || (k === 'custom' && pick.custom) ? ' on' : ''}" data-u="${k}">${l}</button>`).join('')}</div>
      <div class="flt-dates" data-range ${pick.custom ? '' : 'hidden'}>
        <button type="button" class="flt-date" data-from><span>Du</span><b data-fromv></b></button>
        <button type="button" class="flt-date" data-to><span>Au</span><b data-tov></b></button></div>
      ${further ? '<p class="flt-hint">Pour remonter plus loin, choisis tes dates ou une période plus longue.</p>' : ''}</div>
    <div class="flt-acts" data-acts ${pick.custom ? '' : 'hidden'}><button type="button" class="btn primary" data-apply>Voir</button></div>
  </div>`, { label: 'Période' });
  const el = s.el;
  const paintDates = () => {
    $('[data-fromv]', el).textContent = pick.from ? shortDate(pick.from) : 'Choisir';
    $('[data-tov]', el).textContent = pick.to ? shortDate(pick.to) : 'Choisir';
  };
  const askFrom = async () => {
    const d = await pickDate({ current: pick.from || further || today(), title: 'Du' });
    if (!d) return;
    pick.from = d;
    if (!pick.to || pick.to < d) pick.to = d;
    paintDates();
  };
  const askTo = async () => {
    const d = await pickDate({ current: pick.to || pick.from || today(), title: 'Au' });
    if (!d) return;
    if (pick.from && d < pick.from) [pick.from, pick.to] = [d, pick.from]; else pick.to = d;
    if (!pick.from) pick.from = d;
    paintDates();
  };
  $$('[data-u]', el).forEach(b => (b.onclick = () => {
    const unit = b.dataset.u;
    if (unit === 'custom') {
      // « Personnalisé » part de la période affichée (aujourd'hui pour « Tout »), à ajuster
      pick.custom = true;
      if (!pick.from) { pick.from = w.start && w.start <= today() ? w.start : today(); pick.to = w.start && w.end < today() ? w.end : today(); }
      $$('[data-u]', el).forEach(x => x.classList.toggle('on', x === b));
      $('[data-range]', el).hidden = false;
      $('[data-acts]', el).hidden = false;
      paintDates();
      buzz(6);
      return;
    }
    s.close();
    env.setPeriod(windowOf(unit, today(), ms));
  }));
  $('[data-from]', el).onclick = askFrom;
  $('[data-to]', el).onclick = askTo;
  $('[data-close]', el).onclick = () => { buzz(6); s.close(); };
  $('[data-apply]', el).onclick = async () => {
    if (!pick.from) await askFrom();
    if (!pick.from) return;
    s.close();
    env.setPeriod(windowFor(pick.from, pick.to, ms));
  };
  paintDates();
  if (further) askFrom();
}

// ---------- morceaux communs ----------
const cls = (/** @type {number} */ v) => (v > 0 ? 'gain' : v < 0 ? 'loss' : '');
/** La pastille d'une catégorie principale (ou « Sans catégorie »). @param {string|null} id */
const pillOf = id => (id === XFER ? `<span class="pill acc">${icon('arrows-left-right')}</span>` : id ? chip(category(id)) : `<span class="pill acc">${icon('tag')}</span>`);
// la part « Virements » de l'anneau, avec un portefeuille choisi
const XFER = '~virements';
const nameOf = (/** @type {string|null} */ id) => (id ? category(id)?.name || 'Sans catégorie' : 'Sans catégorie');
/** Une opération dans une autre devise est-elle dans la période ? (la note « Sans les opérations dans une autre devise ») @param {any} env */
const hasForeign = ({ list, span, fl, cur }) => list.some((/** @type {any} */ t) => !t.void && !t.planned && t.date >= span.start && t.date <= span.end
  && txCur(t) !== cur && (!fl.acc || t.accountId === fl.acc || t.toAccountId === fl.acc));
const foreignNote = (/** @type {any} */ env) => (hasForeign(env) ? '<p class="ops-note rp-note">Sans les opérations dans une autre devise.</p>' : '');
/** Les opérations derrière un chiffre, sur la période : la fin du parcours (#/rapport/operations). @param {any} env @param {{ type?: string|null, cat?: string|null, acc?: string|null, dest?: string|null }} p */
const opsTo = (env, p) => reportHref('operations', { acc: p.acc ?? env.fl.acc, dest: p.dest || null, from: env.span.start, to: env.span.end, type: p.type || null, cat: p.cat || null });
/**
 * Les parts de l'anneau d'un type. Avec un portefeuille choisi, ses virements y sont une part « Virements » (2026-11-28,
 * avec l'utilisateur : pour lui, l'argent qui arrive est une entrée ; l'anneau et le revenu net disent alors la même chose).
 * @param {any} env @param {'expense'|'income'} type
 */
function partsOf(env, type) {
  const { rows, total } = byCategory(env.list, env.span, env.sc, type);
  const parts = rows.map(r => { const c = r.id ? category(r.id) : null; return { id: r.id, amount: r.amount, tint: c?.color || 'c0', name: nameOf(r.id), cat: c }; });
  if (!env.fl.acc) return { total, parts };
  const f = flows(env.list, env.span, env.sc), moved = (type === 'income' ? f.inc : f.out) - total;
  if (moved > 0) parts.push({ id: XFER, amount: moved, tint: 'c0', name: 'Virements', cat: null });
  return { total: total + Math.max(0, moved), parts: parts.sort((a, b) => b.amount - a.amount) };
}
/**
 * À ce stade (2026-11-28, avec l'utilisateur : la courbe cumulée et son Afficher/Masquer répétaient les barres ; il en
 * reste « globalement au-dessus ou en dessous », et un montant suffit, dit comme la Marge de Plan) : l'écart avec
 * d'habitude au même jour de la période (moyenne des périodes d'avant, arrondie : approx), rouge quand c'est moins bien
 * (plus de sorties, moins d'entrées), vert quand c'est mieux, sans couleur à 10 % près (PACE_SAME) ; « Sur la période »
 * quand elle est finie.
 * @param {any} env @param {'expense'|'income'} type @param {string|null} cat
 */
function compareHTML(env, type, cat) {
  const p = paceOf(env, type, cat);
  if (!p) return '';
  const { cur } = env;
  // une ligne comme la Marge de Plan : le nom, l'écart signé (rouge quand c'est moins bien), « sur X d'habitude » ; sans
  // habitude (0), pas d'écart à donner (2026-11-29, avec l'utilisateur : « 3 475 F dépensés, 3 500 F de plus que
  // d'habitude » ne collait pas)
  const when = p.end ? 'Sur la période' : 'À ce stade';
  if (!p.usual) return `<div class="b-marge rp-pace"><span>${when}</span><span class="of">pas encore d’habitude ici</span></div>`;
  return `<div class="b-marge rp-pace"><span>${when}</span><b class="${p.cls}">${p.gap > 0 ? '+' : ''}${esc(money(p.gap, { cur }))}</b><span class="of">sur ${esc(money(p.usual, { cur }))} d’habitude${habitInfoHTML(p, p.day, cur)}</span></div>`;
}
/**
 * L'écart avec d'habitude au même jour de la période (la médiane des périodes d'avant, arrondie), null sans période d'avant.
 * cls : '' à 10 % près (PACE_SAME), sinon selon le ton (2026-11-30, avec l'utilisateur : habitTone) — du mauvais côté (plus de
 * sorties, moins d'entrées) 'loss' si c'est plus que jamais, 'warn' si une période d'avant a fait pire ; du bon côté 'gain' si
 * c'est mieux que jamais, '' sinon. values : les périodes d'avant à ce jour, day : ce jour (pour le ⓘ).
 * @param {any} env @param {'expense'|'income'} type @param {string|null} cat
 */
function paceOf(env, type, cat) {
  const { w, ms, span, cur } = env;
  if (!w.start) return null;
  // les dépenses prévues ne comptent ni dans d'habitude ni dans la période : prévues, elles ne sont pas un écart
  const c = compare({ list: env.list, span, prev: previousSpans(w, 3, ms), sc: { ...env.sc, cat, skip: reservedEntries() }, type, today: today(), first: env.first });
  if (!c || c.upto < 1) return null;
  const now = c.now[c.upto - 1] || 0, usual = approx(c.usual[c.upto - 1] || 0, cur), diff = now - usual;
  const { tone } = habitTone({ now, usual, values: c.values });
  const bad = type === 'income' ? diff < 0 : diff > 0;
  const cls = tone === 'same' ? '' : bad ? (tone === 'strong' ? 'loss' : 'warn') : (tone === 'strong' ? 'gain' : '');
  return { now, usual, gap: approx(diff, cur), tone, cls, values: c.values, day: addDays(span.start, c.upto - 1), end: c.upto >= spanDays(span) };
}
/**
 * Des barres par sous-période, et sous elles les montants exacts de celle qu'on touche (la dernière d'abord : 2026-11-28,
 * avec l'utilisateur, l'axe donne l'ordre de grandeur, pas le niveau atteint). pair : entrées et sorties côte à côte.
 * @param {any} env @param {{ cat?: string|null, type?: 'expense'|'income', pair?: boolean }} o
 */
/**
 * Le découpage des barres et son grain. « Tout » et Personnalisé : en mois jusqu'à deux ans, en années au-delà
 * (2026-11-28, avec l'utilisateur : sinon le nombre de barres grandit sans fin).
 * @param {any} env @returns {{ subs: ReturnType<typeof subPeriods>, grain: 'day'|'week'|'month'|'year'|undefined }}
 */
function cutOf(env) {
  const free = env.w.unit === 'all' || env.w.unit === 'custom';
  /** @type {'day'|'week'|'month'|'year'|undefined} */
  let grain = GRAIN[env.w.unit] || (free && spanDays(env.shown) > 62 ? 'month' : undefined);
  let subs = subPeriods(env.shown, env.ms, grain);
  if (free && subs.length > 24) { grain = 'year'; subs = subPeriods(env.shown, env.ms, grain); }
  return { subs, grain };
}
function barsBlock(env, { cat = null, type = 'expense', pair = false }) {
  const { subs, grain } = cutOf(env);
  if (subs.length < 2) return '';
  // d'habitude : les mêmes rangs des 3 périodes d'avant (pas pour « Tout »)
  const usual = usualBySub({ list: env.list, prev: previousSpans(env.w, 3, env.ms), sc: { ...env.sc, cat, skip: reservedEntries() }, first: env.first, ms: env.ms, grain, count: subs.length });
  // sans les dépenses prévues, comme d'habitude (2026-11-30, avec l'utilisateur : une semaine où l'on paie une dépense préparée
  // paraissait au-dessus de ses habitudes) ; elles sont dites dans la ligne Épargne
  const rows = subs.map((s, i) => { const f = flows(env.list, s, { ...env.sc, cat, skip: reservedEntries() }); return { s, inc: f.inc, out: f.out, u: usual[i] }; });
  const sel = env.sel !== null && env.sel < rows.length ? env.sel : rows.length - 1;
  const r = rows[sel], m = (/** @type {number} */ v) => esc(money(v, { cur: env.cur }));
  // le net de la sous-période aussi (2026-11-28, avec l'utilisateur : la Vue d'ensemble d'hier le donnait)
  const net = r.inc - r.out, u = r.u;
  const sn = (/** @type {number} */ v) => esc(money(v, { cur: env.cur, sign: v > 0 }));
  // sous chaque montant, d'habitude au même rang
  // une moyenne s'arrondit (« d’hab. 5 800 », pas 5 817 : 2026-11-28, avec l'utilisateur)
  const hab = (/** @type {number} */ v, /** @type {boolean} */ sign = false) => (u ? `<i>d’hab. ${esc(money(approx(v, env.cur), { cur: env.cur, sign: sign && v > 0 }))}</i>` : '');
  const read = pair ? `<span class="in">Entrées <b>${m(r.inc)}</b>${hab(u?.inc || 0)}</span><span class="out">Sorties <b>${m(r.out)}</b>${hab(u?.out || 0)}</span><span class="${net > 0 ? 'in' : net < 0 ? 'out' : ''}">Net <b>${sn(net)}</b>${hab((u?.inc || 0) - (u?.out || 0), true)}</span>`
    : `<span class="${type === 'income' ? 'in' : 'out'}"><b>${m(type === 'income' ? r.inc : r.out)}</b>${hab((type === 'income' ? u?.inc : u?.out) || 0)}</span>`;
  const items = rows.map(x => (pair ? { short: x.s.short, up: x.inc, down: x.out, upN: x.u?.inc, downN: x.u?.out }
    : { short: x.s.short, up: type === 'income' ? x.inc : x.out, upN: type === 'income' ? x.u?.inc : x.u?.out }));
  return `<div class="rp-barsbox" data-barsbox>${barsHTML(items, { cur: env.cur, upCls: type === 'income' || pair ? 'gain' : 'loss', sel })}
    <div class="rp-read${pair ? ' three' : ''}"><span class="rp-readl">${esc(r.s.label)}</span>${read}</div></div>`;
}
/**
 * Un toucher sur une sous-période en lit les montants : seul le bloc des barres se redessine (2026-11-28, avec
 * l'utilisateur : tout redessiner rejouait l'animation des autres barres de la page pour rien).
 * @param {any} env @param {HTMLElement} el @param {{ cat?: string|null, type?: 'expense'|'income', pair?: boolean }} o
 */
function wireBars(env, el, o) {
  const sc = /** @type {HTMLElement|null} */ ($('[data-barsbox] [data-scroll]', el));
  if (!sc) return;
  // les montants en colonnes, rapetissés s'il le faut ; s'ils ne tiennent toujours pas (7 chiffres et plus sur un petit
  // écran), un par ligne (2026-11-28, avec l'utilisateur)
  const read = $('[data-barsbox] .rp-read', el);
  fitText(read, '.rp-read b', 11);
  // « d’hab. » compte aussi : coupé, il ne dirait plus rien
  if ($$('b, i', read).some(b => b.scrollWidth > b.clientWidth + 1)) { read.classList.add('stack'); $$('b', read).forEach(b => (b.style.fontSize = '')); }
  // la dernière sous-période en vue d'abord, puis le défilement reste où on l'a laissé
  sc.scrollLeft = env.barsLeft ?? sc.scrollWidth;
  // qu'il y a d'autres barres à côté : le bord fondu du côté où ça continue (2026-11-28, avec l'utilisateur : sans ça, on
  // ne devine pas que ça défile)
  const edges = () => {
    sc.classList.toggle('more-l', sc.scrollLeft > 2);
    sc.classList.toggle('more-r', sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 2);
  };
  sc.onscroll = edges;
  edges();
  $$('[data-i]', sc).forEach(b => (b.onclick = () => { env.sel = Number(/** @type {HTMLElement} */ (b).dataset.i); env.barsLeft = sc.scrollLeft; buzz(6);
    const box = /** @type {HTMLElement} */ ($('[data-barsbox]', el));
    box.outerHTML = barsBlock(env, o);
    wireBars(env, el, o);
  }));
}

// ---------- #/rapport ----------
function mainBody(env) {
  const { list, span, sc, cur, acc } = env;
  const t = flows(list, span, sc);
  const bal = (/** @type {string} */ d) => (acc ? balances(d)[acc.id] || 0 : totalBalance(d, cur));
  const line = (/** @type {string} */ label, /** @type {string} */ v) => `<div class="rp-line"><span>${label}</span><b>${v}</b></div>`;
  const max = Math.max(t.inc, t.out, 1);
  const bar = (/** @type {string} */ label, /** @type {number} */ v, /** @type {string} */ tone, /** @type {string} */ text) => `<div class="rp-hb"><div class="rp-hl"><span>${label}</span><b class="${tone}">${esc(text)}</b></div>
    <div class="rp-track"><i class="${tone}" style="width:${v ? Math.max(2, Math.round((v / max) * 100)) : 0}%"></i></div></div>`;
  const net = barsBlock(env, { pair: true });
  const type = env.fl.type || 'expense';
  const html = `${sectionHTML({ cls: 'rp-first', body: `${line('Solde au début', esc(money(bal(addDays(span.start, -1)), { cur })))}${line('Solde à la fin', esc(money(bal(span.end), { cur })))}` })}
    ${sectionHTML({ title: 'Revenu net', body: `<div data-net><div class="big s${t.net < 0 ? ' neg' : ''} rp-big">${splitAmount(Math.abs(t.net), { cur, neg: t.net < 0 })}</div>
      ${bar('Entrées', t.inc, 'gain', money(t.inc, { cur, sign: t.inc > 0 }))}${bar('Sorties', t.out, 'loss', money(-t.out, { cur }))}${asideHTML(env)}${net}</div>` })}
    ${savingsHTML(env)}
    ${movedHTML(env)}
    ${sectionHTML({ title: 'Par catégorie', body: `<div class="rp-seg">${seg([['expense', 'Sorties'], ['income', 'Entrées'], ['transfer', 'Virements']], type, 'rp-type')}</div>
      <div data-type>${type === 'transfer' ? transfersHTML(env) : shareHTML(env, type)}</div>` })}
    ${foreignNote(env)}`;
  return {
    html,
    wire(el) {
      wireDonut(env, el);
      wireBars(env, el, { pair: true });
      const sv = $('[data-savings]', el);
      if (sv) sv.onclick = () => { buzz(6); openSavingsSheet(env); };
      wireSeg($('.rp-type', el), v => {
        env.fl.type = v === 'expense' ? null : v;
        history.replaceState(history.state, '', reportHref(env.route, env.fl));
        env.paint();
      });
    },
  };
}
/**
 * Mis de côté, repris (2026-11-30, avec l'utilisateur) : ce qui est parti vers un portefeuille hors du total ou en est revenu ;
 * avec elles, solde au début + revenu net = solde à la fin. Rien quand tout est dans le total.
 * @param {any} env
 */
function asideHTML(env) {
  const a = aside(env.list, env.span, env.sc), cur = env.cur;
  if (!a.out && !a.back) return '';
  const l = (/** @type {string} */ label, /** @type {string} */ v) => `<div class="rp-line"><span>${label}</span><b>${v}</b></div>`;
  return `<div class="rp-lines rp-aside">${a.out ? l('Mis de côté', esc(money(-a.out, { cur }))) : ''}${a.back ? l('Repris', esc(money(a.back, { cur, sign: true }))) : ''}</div>`;
}
/** L'épargne de la période regardée : ses portefeuilles d'épargne, ce qui s'y est passé (savingsMoves). @param {any} env */
function savingsOf(env) {
  if (env.fl.acc) return null;
  // les épargnes du total seulement : une épargne hors du total se tait (inTotalIds) ; ce qui y part est « Mis de côté »
  const wallets = new Set(savingsAccounts().filter(a => a.currency === env.cur && !a.excluded).map(a => a.id));
  if (!wallets.size) return null;
  const s = savingsMoves(env.list, env.span, env.sc, wallets, reservedEntries());
  return s.into || s.from || s.paid.length ? { ...s, wallets } : null;
}
/** @param {string} s */
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
/** Le nom d'une dépense prévue payée : sa note, sinon sa catégorie. @param {any} t */
const paidName = t => t.note || category(t.categoryId || '')?.name || RES.One;
/**
 * Une ligne « Épargne » (2026-11-30, avec l'utilisateur : peu de texte, le détail au toucher) : ce qui y est allé, et les
 * dépenses prévues payées avec une réserve. Rien s'il ne s'y est rien passé.
 * @param {any} env
 */
function savingsHTML(env) {
  const s = savingsOf(env);
  if (!s) return '';
  const net = s.into - s.from, parts = [];
  if (net) parts.push(money(net, { cur: env.cur, sign: true }));
  if (s.paid.length) parts.push(s.paid.length === 1 ? `${paidName(s.paid[0])} ${RES.adj('payé')}` : `${RES.count(s.paid.length)} ${RES.adj('payés', 'payées')}`);
  // une section à elle seule : le même écart au-dessus et en dessous (2026-11-30, avec l'utilisateur : collée aux barres, un
  // grand vide dessous)
  return `<div class="section"><div class="group plain-list rp-sav">${rowHTML({ pill: `<span class="pill acc">${icon('piggy-bank')}</span>`, title: 'Épargne', sub: esc(parts.join(' · ')), attrs: 'data-savings', end: `<span class="end">${icon('caret-right')}</span>` })}</div></div>`;
}
/** Le détail de l'épargne sur la période : versé, repris, les dépenses prévues payées, ce qui est de côté à la fin. @param {any} env */
function openSavingsSheet(env) {
  const s = savingsOf(env);
  if (!s) return;
  const { cur, span } = env, m = (/** @type {number} */ v) => esc(money(v, { cur }));
  const end = span.end < today() ? span.end : today(), b = balances(end);
  const kept = [...s.wallets].reduce((n, id) => n + (b[id] || 0), 0);
  // la part des réserves : seulement pour aujourd'hui (elle se calcule depuis le solde du jour)
  const now = span.end >= today() ? [...s.wallets].map(id => savingsReport(id)) : [];
  const held = now.reduce((n, r) => n + r.held, 0), free = now.reduce((n, r) => n + r.free, 0);
  const li = (/** @type {string} */ a, /** @type {string} */ v) => `<li><span>${a}</span><span>${v}</span></li>`;
  openSheet(`<div class="acc-sheet hb-sheet"><h2 class="sheet-title">Épargne</h2>
    ${s.into ? `<p class="hb-line">Versé : <b>${m(s.into)}</b></p>` : ''}
    ${s.from ? `<p class="hb-line">Repris : <b>${m(s.from)}</b></p>` : ''}
    ${s.paid.length ? `<p class="hb-line">${cap(RES.many)} payées :</p><ul class="hb-list">${s.paid.map((/** @type {any} */ t) => li(esc(paidName(t)), m(t.amount))).join('')}</ul>` : ''}
    <p class="hb-line">De côté ${span.end < today() ? 'à la fin' : 'aujourd’hui'} : <b>${m(kept)}</b></p>
    ${now.length && held > 0 && free > 0 ? `<ul class="hb-list">${li(`pour ${RES.yourMany}`, m(held))}${li('libres', m(free))}</ul>` : now.length && held > 0 ? `<p class="hb-line">Tout pour ${RES.yourMany}.</p>` : ''}
  </div>`, { label: 'Épargne' });
}
/**
 * Ce qui a bougé (2026-11-28, avec l'utilisateur ; seuils : MOVED dans domain/report.js), en phrases simples, une par
 * ligne : une catégorie qui part en vrille ce mois (ou baisse nettement) ; sur la période en cours, ce qui monte doucement
 * depuis 3 mois, et les dépenses qui suivent les revenus. Rien de détecté : pas de section. Une ligne de catégorie ouvre
 * son rapport. Les dépenses prévues sont laissées de côté (prévues, elles ne sont pas un écart).
 * @param {any} env
 */
function movedHTML(env) {
  const { list, span, w, ms, cur } = env;
  const sc = { ...env.sc, skip: reservedEntries() };
  const cats = [...new Set(list.filter((/** @type {any} */ t) => t.type === 'expense' && t.categoryId).map((/** @type {any} */ t) => topOf(t.categoryId)))];
  const m = (/** @type {number} */ v) => esc(money(approx(Math.abs(v), cur), { cur }));
  const name = (/** @type {string} */ id) => esc(category(id)?.name || '?');
  const rows = [];
  if (w.start) {
    for (const g of gaps({ list, span, prev: previousSpans(w, 3, ms), sc, today: today(), first: env.first, cats })) {
      rows.push(rowHTML({ pill: pillOf(g.id), title: `${name(g.id)} : <b class="${g.diff > 0 ? 'loss' : 'gain'}">${m(g.diff)} de ${g.diff > 0 ? 'plus' : 'moins'}</b> que d’habitude${habitInfoHTML(g, g.day, cur)}`, titleCls: 'wrap',
        attrs: `data-go="${esc(catHref(env, g.id))}" data-moved="gap"`, end: `<span class="end">${icon('caret-right')}</span>` }));
    }
  }
  // ce qui monte doucement : seulement sur la période en cours (c'est l'histoire des derniers mois, pas celle d'une période passée)
  if (span.start <= today() && today() <= span.end) {
    const t = trends({ list, months: previousSpans(windowOf('month', today(), ms), 6, ms), sc, first: env.first, cats });
    // une tendance s'ouvre sur ses 6 mois et le mois en cours, en barres par mois : on y voit la marche, jusqu'à maintenant
    const six = previousSpans(windowOf('month', today(), ms), 6, ms);
    for (const r of t.rising) {
      rows.push(rowHTML({ pill: pillOf(r.id), title: `${name(r.id)} : depuis 3 mois, <b class="loss">${m(r.diff)} de plus par mois</b> qu’avant`, titleCls: 'wrap',
        attrs: `data-go="${esc(reportHref('categorie', { acc: env.fl.acc, cat: r.id, from: six[5].start, to: windowOf('month', today(), ms).end }))}" data-moved="trend"`, end: `<span class="end">${icon('caret-right')}</span>` }));
    }
    if (t.follows) {
      rows.push(rowHTML({ tag: 'div', pill: `<span class="pill acc">${icon('trend-up')}</span>`, titleCls: 'wrap', attrs: 'data-moved="follows"',
        title: `Tu gagnes <b>${m(t.follows.inc)} de plus</b> par mois qu’avant, et tu dépenses <b class="loss">${m(t.follows.out)} de plus</b> : presque tout ce que tu gagnes en plus repart.` }));
    }
  }
  return rows.length ? sectionHTML({ title: 'Ce qui a bougé', body: `<div class="group plain-list rp-moved">${rows.join('')}</div>` }) : '';
}
/**
 * Les virements de la période, trajet par trajet (2026-11-28, avec l'utilisateur : une ligne « Virements » répétait le mot
 * sans rien dire) : « Banque → Wave », combien de fois, la somme ; une ligne ouvre ses opérations (la fin du parcours).
 * @param {any} env
 */
function transfersHTML(env) {
  const list = routes(env.list, env.span, env.sc);
  if (!list.length) return '<p class="muted rp-none">Aucun virement sur cette période.</p>';
  const nm = (/** @type {string} */ id) => esc(account(id)?.name || '?');
  return `<div class="group plain-list rp-xfer">${list.map(r => rowHTML({ tag: 'button', attrs: `data-go="${esc(opsTo(env, { acc: r.from, dest: r.to, type: 'transfer' }))}" data-xfer`,
    title: `${nm(r.from)}<span class="rp-arrow">${icon('arrow-right')}</span>${nm(r.to)}`, sub: `${r.count} fois`,
    end: `<span class="end"><span class="amt">${esc(money(r.amount, { cur: env.cur }))}</span>${icon('caret-right')}</span>` })).join('')}</div>`;
}
/**
 * Plus souvent, plus cher (2026-11-30, avec l'utilisateur : « par opération, en moyenne » ne disait rien seul, et
 * 15 000 + 1 000 donnaient « 8 000 » que rien ne ressemble) : une phrase qui dit pourquoi le total a bougé. Le titre en
 * gras (« Plus souvent », « Plus cher chaque fois », « Plus souvent et moins cher », « Comme d'habitude »), puis les
 * chiffres : « 22 fois au lieu de 15 ⓘ, toujours autour de 900 F ». « Autour de » seulement quand les montants se
 * ressemblent (typicalAmount) ; sans période d'avant, les chiffres seuls. Couleur du titre : orange quand c'est du
 * mauvais côté (plus de sorties, moins d'entrées), rouge si le nombre dépasse toutes les périodes d'avant, vert du bon côté.
 * @param {any} env @param {'expense'|'income'} type @param {string} cat
 */
function oftenHTML(env, type, cat) {
  const { cur } = env;
  const o = oftenPrice({ list: env.list, span: env.span, prev: env.w.start ? previousSpans(env.w, 3, env.ms) : [], sc: { ...env.sc, cat, skip: reservedEntries() }, type, today: today(), first: env.first });
  // rien ce mois-ci ni d'habitude (ses seules opérations étaient prévues) : rien à dire
  if (!o || (!o.count && !o.usualCount)) return '';
  const m = (/** @type {number} */ v) => esc(money(v, { cur }));
  const info = o.usualCount !== null ? habitInfoHTML({ now: o.count, usual: o.usualCount, values: o.values }, o.day, cur, { times: true }) : '';
  const times = o.often && o.often !== 'same' ? `${o.count} fois au lieu de ${o.usualCount}${info}` : o.often === 'same' ? `${o.count} fois comme d’habitude${info}` : `${o.count} fois`;
  const price = o.price === null ? '' : o.pricey && o.pricey !== 'same' ? `autour de ${m(o.price)} au lieu de ${m(/** @type {number} */ (o.usualPrice))}`
    : o.pricey === 'same' ? `toujours autour de ${m(o.price)}` : `autour de ${m(o.price)}`;
  const oftenW = o.often === 'more' ? 'plus souvent' : o.often === 'less' ? 'moins souvent' : '';
  const priceW = o.pricey === 'more' ? 'plus cher' : o.pricey === 'less' ? 'moins cher' : '';
  let title = '', rest = '';
  if (oftenW && priceW) { title = `${oftenW} et ${priceW}`; rest = `${times}, ${price}`; }
  else if (oftenW) { title = oftenW; rest = price ? `${times}, ${price}` : times; }
  else if (priceW) { title = `${priceW} chaque fois`; rest = `${price}, ${times}`; }
  else if (o.often === 'same') { title = 'comme d’habitude'; rest = `${o.count} fois${info}${o.price !== null ? `, autour de ${m(o.price)}` : ''}`; }
  else rest = price ? `${times}, ${price}` : times;
  // le bon et le mauvais côté : plus de sorties (souvent ou cher) est mauvais, plus d'entrées est bon
  const sign = (/** @type {string|null} */ d) => (d === 'more' ? 1 : d === 'less' ? -1 : 0) * (type === 'income' ? -1 : 1);
  const s = [sign(o.often), sign(o.pricey)], bad = s.some(v => v > 0), good = s.some(v => v < 0);
  const top = o.often && o.often !== 'same' && (o.often === 'more' ? o.count > Math.max(...o.values.map(v => v.value)) : o.count < Math.min(...o.values.map(v => v.value)));
  const cls = bad && !good ? (top && sign(o.often) > 0 ? 'loss' : 'warn') : good && !bad ? 'gain' : '';
  return `<p class="rp-often">${title ? `<b class="${cls}">${esc(title.charAt(0).toUpperCase() + title.slice(1))}</b> : ` : ''}${rest}</p>`;
}
const OPS_OPEN = 5; // jusque-là, les opérations d'une catégorie se montrent sans « Voir les… »
/** Sorties ou entrées par catégorie : le grand anneau (ses parts se touchent), les petites parts en liste, la moyenne par jour, comparé à d'habitude. @param {any} env @param {'expense'|'income'} type */
function shareHTML(env, type) {
  const { parts, total } = partsOf(env, type);
  if (!total) return `<p class="muted rp-none">Aucune ${type === 'income' ? 'entrée' : 'sortie'} sur cette période.</p>`;
  const pct = percents(parts.map(p => p.amount));
  const big = new Set(badged(parts).map(b => b.i));
  const tone = type === 'income' ? 'in' : 'out';
  const small = parts.map((p, i) => ({ p, i })).filter(x => !big.has(x.i));
  return `${donutHTML(parts, { big: true, total, cur: env.cur })}
    ${small.length ? `<div class="group plain-list rp-list">${small.map(({ p, i }) => rowHTML({ cls: 'rp-cat', attrs: p.id ? `data-go="${esc(p.id === XFER ? opsTo(env, { type: 'transfer' }) : catHref(env, p.id))}" data-cat="${esc(p.id)}"` : 'data-cat=""', tag: p.id ? 'button' : 'div',
      pill: pillOf(p.id), title: esc(p.name), sub: `${pct[i]} %`, end: `<span class="end"><span class="amt ${tone}">${esc(money(p.amount, { cur: env.cur }))}</span>${p.id ? icon('caret-right') : ''}</span>` })).join('')}</div>` : ''}
    <div class="rp-line rp-perday"><span>Moyenne par jour</span><b>${esc(money(perDay(total, env.span, today()), { cur: env.cur }))}</b></div>
    ${compareHTML(env, type, null)}`;
}
const catHref = (/** @type {any} */ env, /** @type {string} */ id) => reportHref('categorie', { ...env.fl, type: null, cat: id });
/** Un toucher sur une part de l'anneau (ou sa pastille) ouvre le rapport de sa catégorie. @param {any} env @param {HTMLElement} el */
function wireDonut(env, el) {
  const d = $('.rp-donut.big', el);
  if (!d) return;
  d.onclick = e => {
    const t = /** @type {Element} */ (e.target);
    const id = t.closest('[data-part]')?.getAttribute('data-id') ?? /** @type {HTMLElement|null} */ (t.closest('[data-badge]'))?.dataset.badge;
    if (!id) return;
    buzz(6);
    env.ctx.go(id === XFER ? opsTo(env, { type: 'transfer' }) : catHref(env, id));
  };
}

// ---------- #/rapport/categorie ----------
function categoryBody(env) {
  const cat = env.fl.cat, c = cat ? category(cat) : null;
  if (!c) return { html: '<p class="muted rp-none">Choisis une catégorie pour voir son rapport.</p>' };
  const type = c.type === 'income' ? 'income' : 'expense';
  const { cur } = env;
  const x = inside(env.list, env.span, env.sc, cat, type);
  // des étapes sans phrases (2026-11-29, avec l'utilisateur : les dessins et les chiffres suffisent, comme le Rapport)
  const step = (/** @type {string} */ title, /** @type {string} */ show) => `<section class="rp-step"><span class="eyebrow">${title}</span>${show}</section>`;
  // Combien : le total, et à ce stade face à d'habitude
  let html = step('Combien', `<div class="big s rp-big rp-cattotal">${splitAmount(x.total, { cur })}</div>${compareHTML(env, type, cat)}`);
  // Quand : les barres
  const { subs } = cutOf(env);
  if (subs.length > 1) html += step('Quand', `<div class="rp-trend">${barsBlock(env, { cat, type })}</div>`);
  if (x.count) {
    // Sur quoi : les sous-catégories, quand il y en a au moins deux
    if (x.subs.length > 1) {
      const top = x.subs[0];
      html += step('Sur quoi', `<div class="rp-subs">${x.subs.map(r => { const sc = category(r.id); return `<div class="rp-sub" style="--c:var(--${sc?.color || c.color || 'c0'})"><span class="rp-subl"><span class="t">${esc(r.id === cat ? `${c.name}, sans précision` : sc?.name || '?')}</span><b>${esc(money(r.amount, { cur }))}</b></span>
        <span class="bar"><i style="width:${Math.max(2, (r.amount / top.amount) * 100).toFixed(1)}%"></i></span></div>`; }).join('')}</div>`);
    }
    const ops = env.list.filter((/** @type {any} */ t) => t.type === type && !t.void && !t.planned && t.date >= env.span.start && t.date <= env.span.end
      && txCur(t) === cur && topOf(t.categoryId) === cat && (!env.fl.acc || t.accountId === env.fl.acc))
      .sort((/** @type {any} */ a, /** @type {any} */ b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    // Combien de fois : pourquoi le total a bougé, plus souvent ou plus cher (oftenHTML)
    const often = oftenHTML(env, type, cat);
    if (often) html += step('Combien de fois', often);
    // ses opérations, à lire seulement : la fin du parcours. Jusqu'à 5, tout de suite (2026-11-30, avec l'utilisateur :
    // « Voir / Masquer » pour si peu, un toucher de trop) ; au-delà, elles s'ouvrent et se ferment sur place (2026-11-29)
    const few = ops.length <= OPS_OPEN;
    html += `<div class="rp-opsx">${few ? '' : `<div class="group plain-list rp-ops">${rowHTML({ title: `Voir les ${ops.length} opérations`, attrs: 'data-ops aria-expanded="false"', end: `<span class="end">${icon('caret-down')}</span>` })}</div>`}
      <div class="group plain-list rp-opslist" data-opslist ${few ? '' : 'hidden'}>${ops.map((/** @type {any} */ t) => txRow(t, { date: true })).join('')}</div></div>`;
    html += foreignNote(env);
    return {
      html,
      wire(el) {
        wireBars(env, el, { cat, type });
        const b = /** @type {HTMLElement|null} */ ($('[data-ops]', el)), box = /** @type {HTMLElement} */ ($('[data-opslist]', el));
        if (!b) return;
        b.onclick = () => {
          const open = box.hidden;
          box.hidden = !open;
          b.setAttribute('aria-expanded', String(open));
          $('.t', b).textContent = open ? 'Masquer les opérations' : `Voir les ${ops.length} opérations`;
          buzz(6);
        };
      },
    };
  }
  return { html, wire: el => wireBars(env, el, { cat, type }) };
}
/** La catégorie en haut, en gélule : un toucher ouvre le choix. @param {any} env */
const catPre = env => {
  const c = env.fl.cat ? category(env.fl.cat) : null;
  return `<div class="rp-pick"><button type="button" class="rp-catpick" data-pickcat>${c ? chip(c, 'sm') : `<span class="pill sm acc">${icon('squares-four')}</span>`}<span>${esc(c ? c.name : 'Choisir une catégorie')}</span>${icon('caret-down')}</button></div>`;
};

// ---------- les écrans ----------
// le Journal ouvert d'un rapport garde son retour : go() empile, back() revient
export function render(app, ctx) {
  return screen(app, ctx, { route: '', title: 'Rapport', back: '#/', head: true, body: mainBody, wirePre: wireWallet });
}
export const categoryScreen = {
  /** @param {HTMLElement} app @param {any} ctx */
  render: (app, ctx) => categoryRender(app, ctx),
};
/** @param {HTMLElement} app @param {any} ctx */
const categoryRender = (app, ctx) => screen(app, ctx, { route: 'categorie', title: 'Rapport d’une catégorie', back: '#/rapport', pre: catPre, body: categoryBody,
    wirePre: env => {
      $('[data-pickcat]', env.app).onclick = async () => {
        const id = await pickCategory({ type: 'any', current: env.fl.cat, title: 'Catégorie', subs: false });
        if (id && id !== '*') env.setFilters({ cat: topOf(id) });
      };
    } });

// ---------- #/rapport/operations ----------
// La fin du parcours (2026-11-28, avec l'utilisateur : « Voir les opérations » menait au Journal, avec ses filtres et le
// menu du bas : on pouvait repartir partout, sans fin) : la liste des opérations derrière un chiffre du rapport, sur sa
// période, à lire seulement ; pas de filtre, pas d'onglet de période, pas de menu ; on revient en arrière pour changer.
export const opsScreen = {
  /** @param {HTMLElement} app @param {any} ctx */
  render(app, ctx) {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const fl = readFilters(), dest = q.get('vers');
    const acc = fl.acc ? account(fl.acc) : null;
    const cur = acc ? acc.currency : settings().currency;
    const from = fl.from || '0000-01-01', to = fl.to || today();
    const c = fl.cat ? category(fl.cat) : null;
    const list = moves().filter(t => !t.void && !t.planned && t.date >= from && t.date <= to && txCur(t) === cur
      && (!fl.type || t.type === fl.type) && (!fl.cat || topOf(t.categoryId) === fl.cat)
      && (dest ? t.type === 'transfer' && t.toAccountId === dest && (!fl.acc || t.accountId === fl.acc) : !fl.acc || t.accountId === fl.acc || t.toAccountId === fl.acc))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const what = dest ? `${account(fl.acc || '')?.name || '?'} → ${account(dest)?.name || '?'}` : c ? c.name : fl.type === 'transfer' ? 'Virements' : 'Opérations';
    const total = list.reduce((n, t) => n + t.amount, 0);
    const when = fl.from ? (fl.from === fl.to ? shortDate(fl.from) : `${shortDate(fl.from)} – ${shortDate(fl.to)}`) : 'Depuis le début';
    app.innerHTML = `<div class="screen rep no-tabs">
      ${topbarHTML({ title: esc(what) })}
      <p class="rp-opsh"><span>${esc(when)} · ${list.length} opération${list.length > 1 ? 's' : ''}</span><b>${esc(money(total, { cur }))}</b></p>
      ${list.length ? `<div class="group plain-list rp-opslist">${list.map(t => txRow(t, { date: true })).join('')}</div>` : '<p class="muted rp-none">Aucune opération.</p>'}
    </div>`;
    wireBack(app, () => ctx.back('#/rapport'));
    fitText(app, '.topbar .title', 18);
    return null;
  },
};

