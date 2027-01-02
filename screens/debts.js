// Prêts et dettes (D24, 2027-01-01, avec l'utilisateur). La page : ce qu'on te doit, ce que tu dois, et avec qui. La page de
// quelqu'un : où vous en êtes, ce qui est promis (sa règle sur une ligne, comme un budget), ce qui s'est passé entre vous comme
// une discussion, et ce qu'on peut faire — rendre, prêter encore, changer la date. Un crédit payé en plusieurs fois a la sienne :
// une case par paiement.
// Noter passe toujours par la saisie, onglet « Prêt/dette » (entry/loan.js) ; rien n'est écrit ici en direct.
import { debts, debtById, debtTalk, account, category, settings, scheduleById, promiseDebt } from '../core/store.js';
import { openSheet, afterSheets, splitAmount, fitText, fabHTML, buzz, $, $$ } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { money, esc, today, addDays, parse, shortDate, unitDec } from '../core/format.js';
import { spaceHead } from '../core/avatar.js';
import { currentSpace } from '../core/spaces.js';
import { DEBTS, totalsOf, inParts, partsOf, planFor, planOf } from '../domain/debts.js';
import { daysBetween } from '../domain/pace.js';
import { topbarHTML, wireBack, rowHTML, sectionHTML, emptyState, endedHTML, sheetHead } from './parts.js';
import { debtPill } from './pickers.js';
import { openOperation } from './history.js';
import { day, longDay, debtHref, editWho, pickPlan, promiseWallet } from './debt-sheets.js';
import { rhythmPhrase } from './due-page.js';

/** @typedef {import('../domain/debts.js').Debt} Debt */
/** @typedef {import('../domain/debts.js').Talk} Talk */

/** « aujourd'hui », « demain », « le 5 janv ». @param {string} d */
const on = d => (d === today() ? 'aujourd’hui' : d === addDays(today(), 1) ? 'demain' : `le ${day(d)}`);
/** « rendus » entre personnes, « payés » à une boutique ou à un prêteur. @param {Debt} d */
const done = d => (d.kind === 'person' ? 'rendus' : 'payés');
const m = (/** @type {number} */ v, /** @type {Debt} */ d) => money(v, { cur: d.currency });

/** Ce qui compte maintenant avec quelqu'un, en une ligne courte. @param {Debt} d */
export function debtLine(d) {
  if (d.side === 'even') return d.last ? `Réglé le ${day(d.last)}` : 'Rien entre vous';
  if (d.late) return `En retard depuis le ${day(d.late)}`;
  const next = d.open[0];
  if (next && next.left !== d.amount) return `${m(next.left, d)} ${on(next.date)}`;
  if (next) return `Pour ${on(next.date)}${d.back ? ` · ${m(d.back, d)} ${done(d)}` : ''}`;
  if (d.back) return `${m(d.back, d)} ${done(d)} sur ${m(d.given, d)}`;
  return `${d.side === 'owe' && d.goods && d.kind !== 'person' ? 'À crédit depuis' : 'Depuis'} le ${day(d.since || today())}`;
}
/** Sa tête (ou son icône) dans l'anneau de ce qui a été rendu. @param {Debt} d */
function faceHTML(d) {
  const pct = d.given ? Math.min(100, Math.round((d.back * 100) / d.given)) : 0;
  return `<span class="dt-ring"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22.5"/>${pct ? `<circle class="on" cx="24" cy="24" r="22.5" pathLength="100" stroke-dasharray="${pct} 100"/>` : ''}</svg>${debtPill(/** @type {any} */ (account(d.id)))}</span>`;
}
/** @param {Debt} d */
const debtRow = d => rowHTML({ attrs: `data-who="${esc(d.id)}"`, pill: faceHTML(d), title: esc(d.name), sub: esc(debtLine(d)), subCls: d.late ? 'loss' : '', end: d.amount ? `<span class="amt">${m(d.amount, d)}</span>` : '' });

/** Les deux totaux et leur barre ; d'un seul côté, un seul chiffre. Une autre monnaie, une ligne dessous. @param {Debt[]} list */
function heroHTML(list) {
  const [t, ...others] = totalsOf(list, settings().currency);
  if (!t) return '';
  const one = (/** @type {string} */ label, /** @type {number} */ v, /** @type {string} */ cls) => `<div><div class="label">${label}</div><div class="big ${cls}">${splitAmount(v, { cur: t.cur })}</div></div>`;
  const more = [...others.filter(o => o.owed).map(o => `on te doit aussi ${money(o.owed, { cur: o.cur })}`), ...others.filter(o => o.owe).map(o => `tu dois aussi ${money(o.owe, { cur: o.cur })}`)].join(' · ');
  return `<section class="hero b-hero">${t.owed && t.owe
    ? `<div class="dt-two">${one(DEBTS.owed, t.owed, 'gain')}${one(DEBTS.owe, t.owe, 'loss')}</div><div class="dt-bar" aria-hidden="true"><i class="gain" style="flex:${t.owed}"></i><i class="loss" style="flex:${t.owe}"></i></div>`
    : t.owed ? one(DEBTS.owed, t.owed, 'gain') : one(DEBTS.owe, t.owe, 'loss')}
    ${more ? `<p class="dt-note">${more.charAt(0).toUpperCase() + more.slice(1)}</p>` : ''}</section>`;
}

/** @param {HTMLElement} app @param {any} ctx */
export function render(app, ctx) {
  const list = debts(), rows = (/** @type {string} */ side) => list.filter(d => d.side === side).map(debtRow);
  const owed = rows('owed'), owe = rows('owe'), even = rows('even');
  const sec = (/** @type {string} */ title, /** @type {string[]} */ r) => (r.length ? sectionHTML({ title, body: `<div class="group">${r.join('')}</div>` }) : '');
  app.innerHTML = `<div class="screen month no-tabs has-fab">${topbarHTML({ title: DEBTS.name })}
    ${heroHTML(list)}${sec(DEBTS.owed, owed)}${sec(DEBTS.owe, owe)}
    ${owed.length || owe.length ? '' : sectionHTML({ body: emptyState(even.length ? 'Personne ne te doit rien, et tu ne dois rien.' : 'Un prêt, une dette, un achat à crédit : note-le ici, tu sauras toujours qui te doit et à qui tu dois.') })}
    ${endedHTML('Réglés', even)}</div>${fabHTML('Noter un prêt ou une dette')}`;
  wireBack(app, () => ctx.back('#/'));
  $('[data-add]', app).onclick = () => { buzz(6); ctx.openEntry({ type: 'loan', debts: 'sides' }); };
  $$('[data-who]', app).forEach(b => (b.onclick = () => { buzz(6); ctx.go(debtHref(b.dataset.who || '')); }));
  fitText(app, '.hero .big', 20);
  fitText(app, '[data-who] .s', 11); // une date et un montant : entiers, sur une ligne
}

// --- la page de quelqu'un ---
const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'short' });
/** Jusqu'à ce nombre de paiements, une case chacun ; au-delà, une barre. */
const MAX_TAB = 12;

/** Ce qu'une bulle dit. @param {Talk} t @param {string} name */
function bubbleText(t, name) {
  const a = { lend: 'Tu as prêté', back: `${name} a rendu`, borrow: `${name} t’a prêté`, repay: 'Tu as rendu', credit: 'Pris à crédit', cost: 'En plus, le crédit coûte', sale: 'Vendu, pas encore payé',
    before: t.me ? 'Tu avais prêté' : `${name} t’avait prêté` };
  return a[t.type];
}
/** Ce qui s'est passé entre vous, du plus ancien au plus récent ; les plus vieilles, repliées. @param {Debt} d */
function talkHTML(d, all = false) {
  const list = debtTalk(d.id), name = esc(d.name), hide = all || list.length <= 8 ? 0 : list.length - 6;
  return `<div class="dt-talk">${hide ? `<button type="button" class="link" data-older>Voir les ${hide} d’avant</button>` : ''}${list.slice(hide).map(t => {
    const where = t.type === 'before' ? 'Avant Bougette' : t.category ? category(t.category)?.name : account(t.wallet)?.name;
    return `<button type="button" class="dt-msg${t.me ? ' me' : ''}" data-op="${esc(t.id)}">${t.me ? '' : debtPill(/** @type {any} */ (account(d.id)), 'sm')}<span class="b">${bubbleText(t, name)} <b>${m(t.amount, d)}</b><small>${[day(t.date), where, t.note].filter(Boolean).map(x => esc(x)).join(' · ')}</small></span></button>`;
  }).join('')}</div>`;
}

/** Une case par paiement : payée, la prochaine (son jour), à venir. @param {Debt} d */
function partsHTML(d) {
  const { paid, times } = partsOf(d), next = d.plan.find(p => p.left), last = d.plan[d.plan.length - 1];
  const label = `${paid} payé${paid > 1 ? 's' : ''} sur ${times}`;
  // un paiement par mois : le mois suffit sous la case ; sinon le jour aussi
  const monthly = new Set(d.plan.map(p => p.date.slice(0, 7))).size === times;
  const under = (/** @type {string} */ x) => (monthly ? MONTH.format(parse(x)).replace('.', '') : shortDate(x));
  return `${times > MAX_TAB ? `<span class="bar thick"><i style="width:${Math.round((paid * 100) / times)}%"></i></span>`
    : `<div class="dt-tab" role="img" aria-label="${label}">${d.plan.map(p => `<div class="${!p.left ? 'ok' : p === next ? `next${p.date < today() ? ' late' : ''}` : ''}"><i>${!p.left ? icon('check') : p === next ? Number(p.date.slice(8)) : ''}</i>${under(p.date)}</div>`).join('')}</div>`}
    <p class="dt-note">${label} · se termine le ${longDay(last.date)}</p>`;
}
/** Ce qui a été rendu, et depuis quand c'est en retard : une info par ligne (D0). @param {Debt} d */
function progressHTML(d) {
  return `<div class="dt-prog"><span class="bar thick"><i style="width:${d.given ? Math.round((d.back * 100) / d.given) : 0}%"></i></span>
    <span class="bp-ln">${d.back ? `${m(d.back, d)} ${done(d)} sur ${m(d.given, d)}` : `Depuis le ${day(d.since || today())}`}</span>${d.late ? `<span class="bp-ln loss">En retard depuis le ${day(d.late)}</span>` : ''}</div>`;
}
/**
 * Ce qui est promis, sa règle sur une ligne entre l'état et les actions, comme un budget ou une opération programmée (D0) :
 * « 5 000 F · toutes les 2 semaines le jeudi », « 6 000 F · une seule fois · le 6 janv », « Sans date ». Une ligne par promesse.
 * @param {Debt} d
 */
function ruleHTML(d) {
  const lines = [...new Set(d.open.map(p => p.schedule))].map(id => {
    const p = /** @type {import('../domain/dues.js').Promised} */ (d.open.find(x => x.schedule === id)), r = /** @type {import('../domain/dues.js').Schedule} */ (scheduleById(id));
    return p.times > 1 ? `${m(r.amount, d)} · ${rhythmPhrase(r)}` : `${m(p.left, d)} · ${rhythmPhrase(r)} · ${on(p.date)}`;
  });
  if (d.undated) lines.push(lines.length ? `${m(d.undated, d)} · sans date` : 'Sans date');
  return `<p class="bp-rule">${lines.join('<br>')}</p>`;
}
/** « dans 4 jours », « en retard de 3 jours »… @param {string} x */
function inDays(x) {
  const n = daysBetween(today(), x);
  return n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : n < 0 ? `En retard depuis le ${day(x)}` : `Le ${day(x)}, dans ${n} jours`;
}

/** La page de quelqu'un. */
export const personScreen = {
  /** @param {HTMLElement} app @param {any} ctx */
  render(app, ctx) {
    const id = new URLSearchParams(location.hash.split('?')[1] || '').get('p') || '';
    const d = debtById(id);
    if (!d) { ctx.go('#/dettes', { replace: true }); return; }
    const owe = d.side === 'owe', owed = d.side === 'owed', even = d.side === 'even', person = d.kind === 'person', parts = inParts(d), name = esc(d.name);
    const next = d.open[0];
    // le haut : vos deux têtes et ce qu'il y a entre vous ; une boutique ou un prêteur, le reste à payer
    const head = person ? `<div class="dt-duo"><div class="dt-who">${debtPill(/** @type {any} */ (account(d.id)), 'xl')}<span>${name}</span></div>
        <div class="dt-way">${even ? '<div class="label">vous êtes</div><div class="big">quittes</div>' : `<div class="label">${owed ? 'te doit' : 'tu dois'}</div><div class="big ${owed ? 'gain' : 'loss'}">${splitAmount(d.amount, { cur: d.currency })}</div>`}</div>
        <div class="dt-who"><span class="dt-head xl">${spaceHead(currentSpace())}</span><span>Toi</span></div></div>`
      : `<section class="hero b-hero"><div class="label">${even ? 'Tout est réglé' : owed ? 'Reste à recevoir' : 'Reste à payer'}</div><div class="big">${splitAmount(d.amount, { cur: d.currency })}</div></section>`;
    const act = (/** @type {string} */ key, /** @type {string} */ ic, /** @type {string} */ title, sub = '', subCls = '') => rowHTML({ cls: 'menu-row', attrs: `data-do="${key}"`, pill: `<span class="pill acc">${icon(ic)}</span>`, title, sub, subCls });
    const info = (/** @type {string} */ ic, /** @type {string} */ title, /** @type {string} */ sub, /** @type {string} */ end, subCls = '') => rowHTML({ tag: 'div', pill: `<span class="pill acc">${icon(ic)}</span>`, title, sub, subCls, end });
    const talk = debtTalk(id).length;
    const more = owed || (even && person) ? act('lend', 'arrow-up-right', even ? 'Prêter' : 'Prêter encore') : '';
    const borrow = owe || even ? (d.kind === 'shop' ? act('credit', 'storefront', even ? 'Acheter à crédit' : 'Acheter encore à crédit') : act('borrow', 'arrow-down-left', even ? 'Emprunter' : 'Emprunter encore')) : '';
    const when = even ? '' : act('date', 'calendar-blank', !next ? 'Mettre une date' : d.open.length > 1 ? 'Changer les dates' : 'Changer la date');
    const edit = act('edit', 'pencil-simple', 'Modifier');
    const group = (/** @type {string} */ html) => (html ? `<section class="section"><div class="group">${html}</div></section>` : '');
    const body = parts && !person
      // un crédit : la prochaine fois, ce qu'il coûte, puis ce qu'on peut faire
      ? group((next ? info('calendar-check', owe ? 'Prochain paiement' : 'Prochaine rentrée', inDays(next.date), `<span class="amt">${m(next.left, d)}</span>`, next.date < today() ? 'loss' : '') : '')
          + (d.cost ? info('coins', 'Ce crédit te coûte', `${m(d.given, d)} au lieu de ${m(d.given - d.cost, d)}`, `<span class="amt out">${m(d.cost, d)}</span>`, 'wrap') : ''))
        + ruleHTML(d) + `<div class="group bp-acts">${act('pay', 'check', owe ? 'Payer maintenant' : 'J’ai reçu de l’argent', next && next.date > today() ? `Sans attendre ${on(next.date)}` : '') + act('talk', 'list-bullets', 'Voir les opérations', `${talk} opération${talk > 1 ? 's' : ''}`) + when + edit}</div>`
      : `${even ? '' : `${ruleHTML(d)}<button type="button" class="btn primary dt-pay" data-do="pay">${icon('check')}${owed ? (person ? `${name} m’a rendu de l’argent` : 'J’ai reçu de l’argent') : person ? 'J’ai rendu de l’argent' : 'J’ai payé'}</button>`}
        ${talk ? sectionHTML({ title: person ? 'Entre vous' : 'Les opérations', body: talkHTML(d) }) : ''}
        ${group(more + borrow + when + edit)}`;
    app.innerHTML = `<div class="screen month no-tabs">${topbarHTML({ title: name })}
      ${head}${even ? '' : parts ? partsHTML(d) : progressHTML(d)}${body}</div>`;
    wireBack(app, () => ctx.back('#/dettes'));
    fitText(app, '.dt-way .big, .hero .big', 18);

    // rendre ou recevoir : la prochaine fois promise, sinon tout ; la saisie garde le portefeuille de la promesse
    const pay = () => ctx.openEntry({ type: 'loan', debts: 'title', who: id, owe: owed, amount: next ? next.left : d.amount });
    /** @type {Record<string, () => any>} */
    const acts = {
      pay, edit: async () => { if ((await editWho(id)) === '') ctx.go('#/dettes', { replace: true }); },
      lend: () => ctx.openEntry({ type: 'loan', debts: 'title', who: id, owe: false }),
      borrow: () => ctx.openEntry({ type: 'loan', debts: 'title', who: id, owe: true }),
      credit: () => ctx.openEntry({ type: 'expense', accountId: id }),
      date: () => changeDate(d),
      talk: () => { const s = openSheet(`${sheetHead({ title: 'Les opérations' })}${talkHTML(d, true)}`, { label: 'Les opérations' }); wireTalk(s.el, ctx, s); },
    };
    $$('[data-do]', app).forEach(b => (b.onclick = () => { buzz(6); acts[b.dataset.do || '']?.(); }));
    const older = $('[data-older]', app);
    if (older) older.onclick = () => { buzz(6); const box = /** @type {HTMLElement} */ (older.closest('.dt-talk')); box.outerHTML = talkHTML(d, true); wireTalk(app, ctx); };
    wireTalk(app, ctx);
  },
};

/** Toucher une bulle ouvre son opération ; sheet : la feuille où elle est, qui part d'abord. @param {HTMLElement} root @param {any} ctx @param {{ close: () => void }|null} [sheet] */
function wireTalk(root, ctx, sheet = null) {
  $$('[data-op]', root).forEach(b => (b.onclick = () => {
    buzz(6);
    const opId = b.dataset.op || '';
    if (sheet) sheet.close();
    afterSheets(() => openOperation(opId, ctx.go));
  }));
}

/** « Rendu quand ? » pour tout ce qui reste, à la place de ce qui était promis. @param {Debt} d */
async function changeDate(d) {
  const p = d.open[0], rule = p ? scheduleById(p.schedule) : null;
  const got = await pickPlan({ plan: planOf(d.open, rule), total: d.amount, cur: d.currency, owe: d.side === 'owe', min: d.since || today() });
  if (got === undefined) return;
  await promiseDebt(d.id, (rule && (d.side === 'owed' ? rule.to : rule.wallet)) || promiseWallet(d.currency), planFor(got, d.amount, 10 ** unitDec(d.currency)));
}
