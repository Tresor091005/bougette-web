// Prêts et dettes (D24, 2027-01-01, avec l'utilisateur) : qui te doit, à qui tu dois, ce qui a été rendu et ce qui est promis.
// Lectures pures sur l'état projeté. Quelqu'un (une personne, une boutique, un prêteur) est un portefeuille à part, hors du
// total : solde positif, on te doit ; négatif, tu dois ; zéro, vous êtes quittes. La même personne peut changer de côté.
// Ce qui reste promis, et quand, vient de promisesOf (dues.js) : rien n'est écrit quand un paiement arrive.
import { isDebtRow } from './defaults.js';
import { linesOf, isWallet } from './projection.js';
import { linesToMove } from './ledger.js';
import { promisesOf, nthDate, MAX_PROMISED } from './dues.js';
import { between, datesOfWhen } from './when.js';

/** @typedef {import('./projection.js').State} State */
/** @typedef {import('./projection.js').Row} Row */
/** @typedef {import('./dues.js').Promised} Promised */

/** Les mots du module, écrits une seule fois. */
export const DEBTS = { name: 'Prêts et dettes', owed: 'On te doit', owe: 'Tu dois' };

/**
 * Ce qui s'est passé entre toi et quelqu'un, dans l'ordre des dates. type : 'lend' (tu as prêté), 'back' (on t'a rendu),
 * 'borrow' (on t'a prêté), 'repay' (tu as remboursé), 'credit' (pris à crédit), 'cost' (ce que le crédit coûte en plus),
 * 'sale' (vendu, pas encore payé), 'before' (d'avant Bougette). me : ça vient de toi (à droite dans la discussion). wallet : ton
 * portefeuille ; after : où vous en êtes après.
 * @typedef {{ id: string, type: 'lend'|'back'|'borrow'|'repay'|'credit'|'cost'|'sale'|'before', me: boolean, amount: number,
 *   date: string, note: string, wallet: string|null, category: string|null, after: number }} Talk
 */
/**
 * Quelqu'un. side : 'owed' (on te doit), 'owe' (tu dois), 'even' (quittes) ; amount, toujours positif. Depuis la dernière fois
 * que vous étiez quittes : since (le premier jour), given (prêté ou emprunté), back (rendu), cost (ce que le crédit coûte en
 * plus, compris dans given). open : ce qui est promis et pas encore rendu, par date ; plan : les fois de ce prêt, rendues ou non ;
 * undated : ce qui n'a pas de date ; late : depuis quand c'est en retard. goods : la catégorie du premier achat à crédit (son
 * icône) ; moves : le nombre d'opérations ; last : le jour de la dernière.
 * @typedef {{ id: string, name: string, kind: string, currency: string, face: string, balance: number, side: 'owed'|'owe'|'even',
 *   amount: number, since: string|null, given: number, back: number, cost: number, open: Promised[], plan: Promised[], undated: number,
 *   late: string|null, goods: string|null, moves: number, last: string|null, sort: number }} Debt
 */

/** Une catégorie de frais : ce que coûte un crédit. @param {State} s @param {string|null|undefined} id */
const isCost = (s, id) => id === 'fees' || (id ? s.accounts.get(id)?.parent_id === 'fees' : false);

/** Les écritures qui touchent quelqu'un, par date puis dans l'ordre où elles ont été notées. @param {State} s @returns {Map<string, { e: Row, d: number }[]>} */
function entriesByDebt(s) {
  /** @type {Map<string, { e: Row, d: number }[]>} */
  const out = new Map();
  for (const a of s.accounts.values()) if (isDebtRow(a) && !a.deleted_at) out.set(a.id, []);
  if (!out.size) return out;
  for (const e of s.entries.values()) {
    if (e.status !== 'posted') continue;
    for (const l of linesOf(s, e.id)) out.get(l.account)?.push({ e, d: l.amount });
  }
  const key = (/** @type {Row} */ e) => `${e.occurred_on} ${e.created_at} ${e.id}`;
  for (const l of out.values()) l.sort((a, b) => (key(a.e) < key(b.e) ? -1 : 1));
  return out;
}

/** @param {State} s @param {Row} e @param {number} d @param {number} before @returns {Talk} */
function talkItem(s, e, d, before) {
  const mv = linesToMove(e.kind, linesOf(s, e.id), x => isWallet(s, x));
  /** @type {Talk} */
  const t = { id: e.id, type: 'before', me: d > 0, amount: Math.abs(d), date: e.occurred_on, note: e.note || '', wallet: null, category: null, after: before + d };
  if (e.kind === 'transfer' && mv) {
    t.type = d > 0 ? (before < 0 ? 'repay' : 'lend') : before > 0 ? 'back' : 'borrow';
    t.wallet = (d > 0 ? mv.accountId : mv.toAccountId) ?? null;
  } else if (mv) {
    t.category = mv.categoryId ?? null;
    t.type = e.kind === 'income' ? 'sale' : isCost(s, t.category) ? 'cost' : 'credit';
  }
  return t;
}

/** La discussion avec quelqu'un, de la plus ancienne à la plus récente. @param {State} s @param {string} id @returns {Talk[]} */
export function talkOf(s, id) {
  let bal = 0;
  return (entriesByDebt(s).get(id) || []).map(({ e, d }) => { const t = talkItem(s, e, d, bal); bal = t.after; return t; });
}

/**
 * Un « c'était avant » sous la forme d'une opération (sa fiche, sa correction dans la saisie) : il n'est dans aucune liste,
 * aucun portefeuille n'a bougé. Annulé compris ; null si ce n'en est pas un. @param {State} s @param {string} id
 */
export function beforeMove(s, id) {
  const e = s.entries.get(id);
  const l = e && e.kind === 'adjustment' ? linesOf(s, id).find(x => { const a = s.accounts.get(x.account); return !!a && isDebtRow(a); }) : null;
  if (!e || !l) return null;
  const owe = l.amount < 0;
  return { id, type: 'transfer', before: true, who: l.account, owe, amount: Math.abs(l.amount), accountId: owe ? l.account : null, toAccountId: owe ? null : l.account,
    date: e.occurred_on, note: e.note || '', planned: false, void: e.status === 'void', createdAt: Date.parse(e.created_at) || 0 };
}

/**
 * Tout le monde : en retard d'abord, puis par date promise, puis le plus récent ; les comptes réglés à la fin.
 * @param {State} s @param {string} today @returns {Debt[]}
 */
export function debtsOf(s, today) {
  /** @type {Map<string, Promised[]>} */
  const promised = new Map();
  for (const p of promisesOf(s).values()) if (!p.over && (p.left || p.paid)) promised.set(p.who, [...(promised.get(p.who) || []), p]);
  /** @type {Debt[]} */
  const out = [];
  for (const [id, list] of entriesByDebt(s)) {
    const a = /** @type {Row} */ (s.accounts.get(id));
    let bal = 0, given = 0, back = 0, cost = 0, since = null, goods = null;
    for (const { e, d } of list) {
      const before = bal, t = talkItem(s, e, d, before);
      bal = t.after;
      if (!goods && t.type === 'credit') goods = t.category;
      // quittes juste avant, ou on passe de l'autre côté : un nouveau compte commence
      if (!before || Math.abs(d) > Math.abs(before) && d > 0 !== before > 0) { given = Math.abs(bal); back = 0; cost = 0; since = e.occurred_on; }
      else if (d > 0 === before > 0) given += Math.abs(d);
      else back += Math.abs(d);
      if (t.type === 'cost') cost += t.amount;
    }
    const plan = (promised.get(id) || []).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0) || (x.key < y.key ? -1 : 1));
    const open = plan.filter(p => p.left);
    out.push({
      id, name: a.name, kind: a.subtype, currency: a.currency, face: a.identifier || '', balance: bal, side: bal > 0 ? 'owed' : bal < 0 ? 'owe' : 'even',
      amount: Math.abs(bal), since, given, back, cost, open, plan, undated: Math.abs(bal) - open.reduce((n, p) => n + p.left, 0),
      late: open.length && open[0].date < today ? open[0].date : null, goods, moves: list.length, last: list.length ? list[list.length - 1].e.occurred_on : null, sort: a.sort,
    });
  }
  const rank = (/** @type {Debt} */ d) => (d.side === 'even' ? 3 : d.late ? 0 : d.open.length ? 1 : 2);
  return out.sort((x, y) => rank(x) - rank(y)
    || (x.open.length && y.open.length && x.open[0].date !== y.open[0].date ? (x.open[0].date < y.open[0].date ? -1 : 1) : 0)
    || ((x.last || '') > (y.last || '') ? -1 : (x.last || '') < (y.last || '') ? 1 : 0) || y.sort - x.sort);
}

/** Les deux totaux, par devise : la tienne d'abord, et seulement celles où il y a quelque chose. @param {Debt[]} list @param {string} main @returns {{ cur: string, owed: number, owe: number }[]} */
export function totalsOf(list, main) {
  const sum = (/** @type {string} */ side, /** @type {string} */ cur) => list.reduce((n, d) => (d.side === side && d.currency === cur ? n + d.amount : n), 0);
  return [...new Set([main, ...list.map(d => d.currency)])].map(cur => ({ cur, owed: sum('owed', cur), owe: sum('owe', cur) })).filter(t => t.owed || t.owe);
}
/** Un crédit qui se rend en plusieurs fois (une case par paiement), pas une date ou rien. @param {Debt} d */
export const inParts = d => d.side !== 'even' && d.plan.some(p => p.times > 1);
/** Combien de fois sont payées, sur combien. @param {Debt} d */
export const partsOf = d => ({ paid: d.plan.filter(p => !p.left).length, times: d.plan.length });

/**
 * En plusieurs fois : combien de fois, et le montant de la dernière (elle prend le reste). null si ça ne fait qu'une fois ou rien.
 * @param {number} total @param {number} each
 */
export function splitIn(total, each) {
  if (!(total > 0) || !(each > 0) || each >= total) return null;
  const times = Math.ceil(total / each);
  return { times, last: total - each * (times - 1) };
}

/**
 * En n fois : combien à chaque fois. Des parts égales quand ça tombe juste (30 000 en 2 fois : 15 000) ; sinon un montant rond
 * qu'on donne vraiment (20 000 en 3 fois : 7 000, 7 000, 6 000, plutôt que 6 667), et la dernière prend le reste, pas moins de la
 * moitié des autres. unit : une unité de la devise (1 F, 100 centimes).
 * @param {number} total @param {number} n @param {number} [unit]
 */
export function eachFor(total, n, unit = 1) {
  if (n <= 1) return total;
  if (total % n === 0 && (total / n) % unit === 0) return total / n;
  for (const k of [10000, 5000, 1000, 500, 100, 50, 10, 5, 1]) {
    const each = Math.ceil(total / n / (k * unit)) * k * unit;
    if (Math.ceil(total / each) === n && (total - each * (n - 1)) * 2 >= each) return each;
  }
  return Math.ceil(total / n);
}

/**
 * Quand ce sera rendu, tel qu'on l'a choisi (2027-01-02, avec l'utilisateur : comme « Quand ? » d'une opération programmée, le
 * rythme et l'intervalle libres). Un jour ; des jours (days : en décalages depuis start), un paiement chacun ; ou un rythme, avec
 * un nombre de fois (times) ou une somme à chaque fois (amount) — l'un donne l'autre, et suit le total s'il change.
 * @typedef {{ start: string, days?: number[], every?: import('./dues.js').Every|null, interval?: number, times?: number, amount?: number }} Plan
 */
/**
 * En combien de fois, combien à chaque fois, et la dernière (elle prend le reste). Sans total (le montant n'est pas encore
 * tapé), seul le nombre compte. @param {Plan} plan @param {number} total @param {number} [unit]
 */
export function planParts(plan, total, unit = 1) {
  const days = (plan.days || []).length + 1;
  if (!plan.every) {
    const fits = (/** @type {number} */ v) => v > 0 && v * (days - 1) < total;
    const each = days === 1 ? total : [plan.amount || 0, eachFor(total, days, unit)].find(fits) ?? Math.floor(total / days);
    return { times: days, each, last: total - each * (days - 1) };
  }
  const times = Math.max(2, days, plan.times || 0);
  if (!total) return { times, each: 0, last: 0 };
  const each = plan.amount || eachFor(total, times, unit), s = splitIn(total, each);
  return s ? { times: s.times, each, last: s.last } : { times: 1, each: total, last: total };
}
/** Le nombre de fois juste au-dessus ou au-dessous que ce total permet (1 : en une fois) ; null s'il n'y en a pas. @param {number} total @param {number} times @param {1|-1} way @param {number} [unit] */
export function nextTimes(total, times, way, unit = 1) {
  for (let n = times + way; n >= 1 && n <= MAX_PROMISED; n += way) if (n === 1 || !total || splitIn(total, eachFor(total, n, unit))?.times === n) return n;
  return null;
}
/** Ce qui sera noté pour ce total : un jour, ou tant à chaque fois. @param {Plan|null} plan @param {number} total @param {number} [unit] @returns {Plan|null} */
export function planFor(plan, total, unit = 1) {
  if (!plan) return null;
  const { times, each } = planParts(plan, total, unit);
  return times < 2 ? { start: plan.start } : { start: plan.start, days: plan.days || [], every: plan.every || null, interval: plan.interval || 1, amount: each };
}
/**
 * Ce qui reste promis, relu comme un choix (« Changer les dates ») : son rythme, s'il redonne exactement ces dates, sinon ses
 * jours un par un. @param {Promised[]} open par date @param {import('./dues.js').Schedule|null} rule celle de la première @returns {Plan|null}
 */
export function planOf(open, rule) {
  const dates = [...new Set(open.map(p => p.date))], start = dates[0];
  if (dates.length < 2) return start ? { start } : null;
  const same = !!rule && open.every(p => p.schedule === rule.id);
  const gaps = (/** @type {string[]} */ list) => list.slice(1).map(d => between(start, d));
  if (same && rule.every) {
    const beat = { start, every: rule.every, interval: rule.interval || 1 }, next = /** @type {string} */ (nthDate(beat, 1));
    const plan = { ...beat, days: gaps(dates.filter(d => d < next)) };
    if (datesOfWhen(plan, dates.length).join() === dates.join()) return { ...plan, amount: rule.amount };
  }
  return { start, days: gaps(dates), ...(same ? { amount: rule.amount } : {}) };
}
