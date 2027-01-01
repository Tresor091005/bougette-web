// Rapports (2026-11-27, avec l'utilisateur : reproduit de Money Lover) : les lectures pures derrière les écrans de
// src/screens/report.js — entrées et sorties d'une période, totaux par catégorie principale, sous-périodes (semaines,
// mois, années), cumul jour par jour et moyenne des périodes d'avant. Aucune dépendance au DOM, au magasin ni à l'horloge :
// les écrans passent les opérations (moves()), la monnaie, le portefeuille et la fonction qui donne la catégorie
// principale (topOf).
import { daysBetween, shiftDay, typical } from './pace.js';
export { typical };
import { period, shiftWindow, parse, shortDate } from './format.js';

/** @typedef {{ start: string, end: string }} Span  dates « AAAA-MM-JJ », bornes comprises */
/** @typedef {{ cur: string, curOf: (t: any) => string, acc?: string|null, cat?: string|null, top?: (id: string) => string, skip?: Set<string>, only?: Set<string>|null, debts?: Set<string>|null }} Scope
 * cur : la devise comptée (les autres ne s'additionnent pas) ; curOf : la devise d'une opération ; acc : un portefeuille ;
 * cat : une catégorie principale (avec ses sous-catégories) ; top : la catégorie principale d'une catégorie ; skip : des
 * opérations à laisser de côté (les dépenses prévues, pour comparer à d'habitude). only (2026-11-30, avec l'utilisateur) : les
 * portefeuilles comptés dans le total, sans portefeuille choisi : le rapport regarde le même argent que l'accueil ; les entrées
 * et sorties des autres n'y comptent pas, ce qui passe vers eux est « mis de côté » (aside). debts (D24, 2027-01-01, avec
 * l'utilisateur) : à qui tu prêtes et à qui tu dois — un achat à crédit est une dépense du jour de l'achat ; prêter, rendre,
 * emprunter ne sont ni des dépenses, ni des revenus, ni de l'argent mis de côté (debtFlow). */

/** Nombre de jours d'une période. @param {Span} s */
export const spanDays = s => daysBetween(s.start, s.end) + 1;

/** Une opération compte-t-elle ? Ni annulée, ni prévue, dans la devise, et dans le portefeuille s'il y en a un. @param {any} t @param {Scope} sc */
export function counted(t, sc) {
  if (t.void || t.planned || sc.curOf(t) !== sc.cur || sc.skip?.has(t.id)) return false;
  if (!sc.acc && sc.only && t.type !== 'transfer' && !sc.only.has(t.accountId) && !sc.debts?.has(t.accountId)) return false;
  if (!sc.acc && t.type === 'transfer' && withDebt(t, sc)) return false;
  return !sc.acc || t.accountId === sc.acc || t.toAccountId === sc.acc;
}
/** Un virement avec quelqu'un de « Prêts et dettes » ? @param {any} t @param {Scope} sc */
const withDebt = (t, sc) => !!sc.debts && (sc.debts.has(t.accountId) || sc.debts.has(t.toAccountId));
const inSpan = (/** @type {any} */ t, /** @type {Span} */ s) => t.date >= s.start && t.date <= s.end;
const topOfCat = (/** @type {Scope} */ sc, /** @type {string|null|undefined} */ id) => (id ? (sc.top ? sc.top(id) : id) : null);

/**
 * Entrées, sorties et net d'une période. Un virement n'est ni une entrée ni une sortie (moved : la somme déplacée), sauf
 * avec un portefeuille : ce qui y entre, ce qui en sort (comme le Journal). Avec une catégorie : ses opérations seulement
 * (sous-catégories comprises), jamais de virement.
 * @param {any[]} list @param {Span} span @param {Scope} sc
 */
export function flows(list, span, sc) {
  let inc = 0, out = 0, moved = 0;
  for (const t of list) {
    if (!inSpan(t, span) || !counted(t, sc)) continue;
    if (sc.cat && (t.type === 'transfer' || topOfCat(sc, t.categoryId) !== sc.cat)) continue;
    if (t.type === 'income') inc += t.amount;
    else if (t.type === 'expense') out += t.amount;
    else if (t.type === 'transfer') {
      if (sc.acc) { if (t.toAccountId === sc.acc) inc += t.amount; if (t.accountId === sc.acc) out += t.amount; } else moved += t.amount;
    }
  }
  return { inc, out, net: inc - out, moved };
}

/**
 * Mis de côté et repris (2026-11-30, avec l'utilisateur : avec une épargne hors du total, le solde baissait sans que rien ne
 * le dise) : les virements entre l'argent regardé (only) et les portefeuilles hors du total. Ainsi : solde au début + net
 * − out + back = solde à la fin. Rien sans only ou avec un portefeuille choisi.
 * @param {any[]} list @param {Span} span @param {Scope} sc
 */
export function aside(list, span, sc) {
  let out = 0, back = 0;
  if (!sc.only || sc.acc) return { out, back };
  for (const t of list) {
    if (t.type !== 'transfer' || !inSpan(t, span) || t.void || t.planned || sc.curOf(t) !== sc.cur || withDebt(t, sc)) continue;
    const a = sc.only.has(t.accountId), b = sc.only.has(t.toAccountId);
    if (a && !b) out += t.amount; else if (!a && b) back += t.amount;
  }
  return { out, back };
}

/**
 * Mis de côté et repris, portefeuille par portefeuille (2026-12-10, avec l'utilisateur : la fiche de « Mis de côté ») : pour
 * chaque portefeuille hors de l'argent regardé (only) — une épargne ou un portefeuille hors du total —, ce qui y est parti
 * (out) et ce qui en est revenu (back). Rien sans only ou avec un portefeuille choisi.
 * @param {any[]} list @param {Span} span @param {Scope} sc
 * @returns {Map<string, { out: number, back: number }>}
 */
export function asideBy(list, span, sc) {
  /** @type {Map<string, { out: number, back: number }>} */
  const by = new Map();
  if (!sc.only || sc.acc) return by;
  for (const t of list) {
    if (t.type !== 'transfer' || !inSpan(t, span) || t.void || t.planned || sc.curOf(t) !== sc.cur || withDebt(t, sc)) continue;
    const a = sc.only.has(t.accountId), b = sc.only.has(t.toAccountId);
    if (a === b) continue;
    const id = a ? t.toAccountId : t.accountId, x = by.get(id) || { out: 0, back: 0 };
    if (a) x.out += t.amount; else x.back += t.amount;
    by.set(id, x);
  }
  return by;
}

/**
 * Prêts et dettes sur une période (D24) : par personne, l'effet sur l'argent regardé (only) de ce qui n'est ni une dépense ni
 * un revenu. Prêter et rembourser le font baisser ; être remboursé et emprunter le font monter ; un achat à crédit compte dans
 * les dépenses sans qu'aucun portefeuille n'ait payé : la même somme revient ici. Ainsi : solde au début + net − out + back
 * + net des dettes = solde à la fin.
 * @param {any[]} list @param {Span} span @param {Scope} sc @returns {{ net: number, by: Map<string, number> }}
 */
export function debtFlow(list, span, sc) {
  /** @type {Map<string, number>} */
  const by = new Map();
  let net = 0;
  if (!sc.only || !sc.debts || sc.acc) return { net, by };
  for (const t of list) {
    if (!inSpan(t, span) || t.void || t.planned || sc.curOf(t) !== sc.cur) continue;
    const from = sc.debts.has(t.accountId), to = t.type === 'transfer' && sc.debts.has(t.toAccountId);
    if (!from && !to) continue;
    const mine = t.type !== 'transfer' || sc.only.has(from ? t.toAccountId : t.accountId);
    if (!mine) continue; // entre un portefeuille hors du total et quelqu'un : l'argent regardé n'a pas bougé
    const n = (t.type === 'income' || to ? -1 : 1) * t.amount, who = from ? t.accountId : t.toAccountId;
    by.set(who, (by.get(who) || 0) + n);
    net += n;
  }
  return { net, by };
}

/**
 * L'épargne sur une période (2026-11-30, avec l'utilisateur) : ce qui y est versé et ce qui en est repris (virements entre
 * un portefeuille d'épargne et un autre), et les dépenses prévues payées avec une réserve (uses : leurs opérations), dans
 * la devise regardée.
 * @param {any[]} list @param {Span} span @param {Scope} sc @param {Set<string>} wallets @param {Set<string>} uses
 */
export function savingsMoves(list, span, sc, wallets, uses) {
  let into = 0, from = 0;
  const paid = [];
  for (const t of list) {
    if (!inSpan(t, span) || t.void || t.planned || sc.curOf(t) !== sc.cur) continue;
    if (t.type === 'transfer') {
      const a = wallets.has(t.accountId), b = wallets.has(t.toAccountId);
      if (b && !a) into += t.amount; else if (a && !b) from += t.amount;
    } else if (t.type === 'expense' && uses.has(t.id)) paid.push(t);
  }
  return { into, from, paid };
}

/**
 * La somme des virements d'une période (ce qui change de portefeuille : ni une entrée ni une sortie) ; avec un
 * portefeuille, ceux qui y entrent ou en sortent.
 * @param {any[]} list @param {Span} span @param {Scope} sc
 */
export function transferred(list, span, sc) {
  return list.reduce((s, t) => (t.type === 'transfer' && inSpan(t, span) && counted(t, sc) ? s + t.amount : s), 0);
}

/**
 * Les trajets des virements (2026-11-28, avec l'utilisateur : une ligne « Virements » ne disait rien ; les trajets disent
 * comment l'argent circule et ce qui part à l'abri) : par portefeuille de départ et d'arrivée, la somme et le nombre de
 * fois, les plus gros d'abord.
 * @param {any[]} list @param {Span} span @param {Scope} sc
 * @returns {{ from: string, to: string, amount: number, count: number }[]}
 */
export function routes(list, span, sc) {
  const m = new Map();
  for (const t of list) {
    if (t.type !== 'transfer' || !inSpan(t, span) || !counted(t, sc)) continue;
    const k = `${t.accountId}>${t.toAccountId}`;
    const r = m.get(k) || { from: t.accountId, to: t.toAccountId, amount: 0, count: 0 };
    r.amount += t.amount; r.count++;
    m.set(k, r);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount);
}

/**
 * Une catégorie principale vue de près (2026-11-28, avec l'utilisateur : « sur quoi, exactement ») : ses opérations d'un
 * type sur la période — combien de fois, la plus grosse, et la part de chaque sous-catégorie (id : la principale
 * elle-même quand l'opération n'a pas de sous-catégorie), les plus grosses d'abord.
 * @param {any[]} list @param {Span} span @param {Scope} sc @param {string} cat @param {'expense'|'income'} type
 * @returns {{ count: number, total: number, max: { amount: number, date: string } | null, subs: { id: string, amount: number, count: number }[] }}
 */
export function inside(list, span, sc, cat, type) {
  const m = new Map();
  let count = 0, total = 0, max = /** @type {{ amount: number, date: string } | null} */ (null);
  for (const t of list) {
    if (t.type !== type || !inSpan(t, span) || !counted(t, sc) || topOfCat(sc, t.categoryId) !== cat) continue;
    count++; total += t.amount;
    if (!max || t.amount > max.amount) max = { amount: t.amount, date: t.date };
    const id = t.categoryId || cat;
    const r = m.get(id) || { id, amount: 0, count: 0 };
    r.amount += t.amount; r.count++;
    m.set(id, r);
  }
  return { count, total, max, subs: [...m.values()].sort((a, b) => b.amount - a.amount) };
}

/**
 * Les totaux par catégorie principale d'un type (expense ou income), les plus gros d'abord ; id null : sans catégorie.
 * @param {any[]} list @param {Span} span @param {Scope} sc @param {'expense'|'income'} type
 * @returns {{ rows: { id: string|null, amount: number }[], total: number }}
 */
export function byCategory(list, span, sc, type) {
  const m = new Map();
  let total = 0;
  for (const t of list) {
    if (t.type !== type || !inSpan(t, span) || !counted(t, sc)) continue;
    const id = topOfCat(sc, t.categoryId);
    m.set(id, (m.get(id) || 0) + t.amount);
    total += t.amount;
  }
  const rows = [...m].map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount || String(a.id).localeCompare(String(b.id)));
  return { rows, total };
}

/**
 * Des pourcents entiers qui font toujours 100 (plus fort reste) ; tout à zéro si le total est nul.
 * @param {number[]} values
 */
export function percents(values) {
  const total = values.reduce((s, v) => s + v, 0);
  if (!total) return values.map(() => 0);
  const raw = values.map(v => (v / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((s, v) => s + v, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (left <= 0) break; out[i]++; left--; }
  return out;
}

/**
 * Le total d'un type jour par jour : un montant par jour de la période (le premier jour d'abord).
 * @param {any[]} list @param {Span} span @param {Scope} sc @param {'expense'|'income'} type
 */
export function dailySums(list, span, sc, type) {
  const a = Array(spanDays(span)).fill(0);
  for (const t of list) {
    if (t.type !== type || !inSpan(t, span) || !counted(t, sc)) continue;
    if (sc.cat && topOfCat(sc, t.categoryId) !== sc.cat) continue;
    a[daysBetween(span.start, t.date)] += t.amount;
  }
  return a;
}

/** Le cumul d'une suite (les n premiers jours). @param {number[]} a @param {number} [n] */
export function cumulate(a, n = a.length) {
  const out = [];
  let s = 0;
  for (let i = 0; i < Math.min(n, a.length); i++) out.push((s += a[i]));
  return out;
}

/**
 * Les périodes d'avant, de même échelle, la plus proche d'abord : un mois, une semaine… ; une période libre se décale
 * de sa durée ; « Tout » n'en a pas.
 * @param {{ unit: string, start: string|null, end: string|null }} w @param {number} k @param {number} [ms] le jour de début du mois
 * @returns {Span[]}
 */
export function previousSpans(w, k, ms = 1) {
  if (!w.start || !w.end || w.unit === 'all') return [];
  const out = [];
  if (w.unit === 'custom') {
    const n = spanDays({ start: w.start, end: w.end });
    let end = shiftDay(w.start, -1);
    for (let i = 0; i < k; i++) { const start = shiftDay(end, -(n - 1)); out.push({ start, end }); end = shiftDay(start, -1); }
    return out;
  }
  let cur = /** @type {any} */ (w);
  for (let i = 0; i < k; i++) { cur = shiftWindow(cur, -1, ms); out.push({ start: cur.start, end: cur.end }); }
  return out;
}


/**
 * La courbe ordinaire de courbes cumulées, jour par jour sur `length` jours (typical à chaque jour) ; une courbe plus
 * courte garde sa dernière valeur (un mois de 28 jours face à un de 31).
 * @param {number[][]} curves @param {number} length
 */
export function typicalCurve(curves, length) {
  if (!curves.length) return [];
  return Array.from({ length }, (_, i) => typical(curves.map(c => (c.length ? c[Math.min(i, c.length - 1)] : 0))));
}

/**
 * La période contre d'habitude (les périodes d'avant, leur valeur ordinaire : typical) : le cumul jour par jour jusqu'à
 * aujourd'hui, la courbe d'habitude sur toute la période, et le total d'habitude. Seules comptent les périodes
 * d'avant qui touchent l'historique (finissent après la première opération) ; rien à comparer, ou un seul jour : null.
 * @param {{ list: any[], span: Span, prev: Span[], sc: Scope, type: 'expense'|'income', today: string, first: string }} o
 * values (2026-11-30, avec l'utilisateur : le ton et le ⓘ) : la valeur de chaque période d'avant retenue au dernier jour
 * regardé (upto), la plus récente d'abord, avec ses dates.
 * @returns {{ n: number, now: number[], usual: number[], usualTotal: number, upto: number, values: { start: string, end: string, days: number, value: number }[] }|null}
 */
export function compare({ list, span, prev, sc, type, today, first }) {
  const used = prev.filter(p => p.end >= first);
  const n = spanDays(span);
  if (!used.length || n < 2) return null;
  const upto = today < span.start ? 0 : Math.min(n, daysBetween(span.start, today) + 1);
  const now = cumulate(dailySums(list, span, sc, type), upto);
  const curves = used.map(p => cumulate(dailySums(list, p, sc, type)));
  return { n: used.length, now, usual: typicalCurve(curves, n), usualTotal: typical(curves.map(c => (c.length ? c[c.length - 1] : 0))), upto,
    values: used.map((p, k) => ({ start: p.start, end: p.end, days: spanDays(p), value: upto ? (curves[k][Math.min(upto - 1, curves[k].length - 1)] || 0) : 0 })) };
}

// Plus souvent, plus cher : les seuils (2026-11-30, avec l'utilisateur). near, share : un montant typique n'existe que si au
// moins 3 opérations sur 4 sont à 50 % près du montant du milieu ; same : à 10 % près, rien n'a changé ; gap : au moins 2
// fois d'écart pour dire « plus souvent ».
export const OFTEN = { near: 0.5, share: 0.75, same: 0.1, gap: 2 };

/**
 * Le montant autour duquel tournent des opérations : celui du milieu (de deux, entre les deux), seulement quand au moins
 * 3 sur 4 en sont proches (à 50 % près) ; null sinon (15 000 et 1 000 ne tournent autour de rien). @param {number[]} amts
 */
export function typicalAmount(amts) {
  if (!amts.length) return null;
  const v = [...amts].sort((a, b) => a - b), n = v.length;
  const mid = n % 2 ? v[(n - 1) / 2] : Math.round((v[n / 2 - 1] + v[n / 2]) / 2);
  return amts.filter(a => Math.abs(a - mid) <= mid * OFTEN.near).length >= OFTEN.share * n ? mid : null;
}

/**
 * Plus souvent ou plus cher (2026-11-30, avec l'utilisateur : « par opération, en moyenne » ne disait rien seul ; ce qui
 * compte, c'est pourquoi le total a bougé). count : le nombre d'opérations de la période jusqu'à aujourd'hui ; usualCount :
 * d'habitude au même jour (typical des périodes d'avant, comme compare), null sans période d'avant ; price, usualPrice : le
 * montant autour duquel elles tournent (typicalAmount), cette période et les périodes d'avant entières (le prix ne dépend
 * pas du jour). often, pricey : 'more' | 'less' | 'same', null quand on ne peut pas comparer. values, day : le nombre de
 * chaque période d'avant à ce jour, et ce jour (le ⓘ).
 * @param {{ list: any[], span: Span, prev: Span[], sc: Scope, type: 'expense'|'income', today: string, first: string }} o
 */
export function oftenPrice({ list, span, prev, sc, type, today, first }) {
  const n = spanDays(span);
  const upto = today < span.start ? 0 : Math.min(n, daysBetween(span.start, today) + 1);
  if (!upto) return null;
  /** les montants des opérations d'une période, ses `k` premiers jours @param {Span} p @param {number} k */
  const amounts = (p, k) => list.filter(t => t.type === type && inSpan(t, p) && counted(t, sc) && (!sc.cat || topOfCat(sc, t.categoryId) === sc.cat)
    && daysBetween(p.start, t.date) < k).map(t => Math.abs(t.amount));
  const now = amounts(span, upto);
  const used = prev.filter(p => p.end >= first);
  const atDay = used.map(p => amounts(p, upto)), whole = used.map(p => amounts(p, Infinity));
  const count = now.length, usualCount = used.length ? typical(atDay.map(a => a.length)) : null;
  const price = typicalAmount(now), usualPrice = used.length ? typicalAmount(whole.flat()) : null;
  const often = usualCount === null ? null
    : Math.abs(count - usualCount) >= OFTEN.gap && Math.abs(count - usualCount) > usualCount * OFTEN.same ? (count > usualCount ? 'more' : 'less') : 'same';
  const pricey = price === null || usualPrice === null ? null
    : Math.abs(price - usualPrice) > usualPrice * OFTEN.same ? (price > usualPrice ? 'more' : 'less') : 'same';
  return { count, usualCount, price, usualPrice, often, pricey, day: shiftDay(span.start, upto - 1),
    values: used.map((p, k) => ({ start: p.start, end: p.end, days: spanDays(p), value: atDay[k].length })) };
}

/**
 * D'habitude, sous-période par sous-période (2026-11-28, avec l'utilisateur : comparer la 1re semaine à ta 1re semaine
 * d'avant, pas aux autres semaines du mois, où tombent souvent les charges fixes ; sans aller voir la période d'avant) :
 * pour le rang i, la valeur ordinaire (typical) des entrées et des sorties du rang i des périodes d'avant (celles où il y avait déjà des
 * opérations). null pour un rang qu'aucune période d'avant n'a.
 * @param {{ list: any[], prev: Span[], sc: any, first: string, ms?: number, grain?: 'day'|'week'|'month'|'year', count: number }} o
 * @returns {({ inc: number, out: number } | null)[]}
 */
export function usualBySub({ list, prev, sc, first, ms = 1, grain = undefined, count }) {
  const seen = Array.from({ length: count }, () => ({ inc: /** @type {number[]} */ ([]), out: /** @type {number[]} */ ([]) }));
  for (const p of prev.filter(x => x.end >= first)) {
    subPeriods(p, ms, grain).slice(0, count).forEach((s, i) => {
      const f = flows(list, s, sc);
      seen[i].inc.push(f.inc); seen[i].out.push(f.out);
    });
  }
  return seen.map(x => (x.inc.length ? { inc: typical(x.inc), out: typical(x.out) } : null));
}

// Ce qui a bougé (2026-11-28, avec l'utilisateur) : les seuils
export const MOVED = { gap: 0.25, trend: 0.2, share: 0.05, income: 0.1, follow: 0.75, max: 3 };

/**
 * Ce qui a bougé, sur la période regardée : les catégories de sortie qui, à ce stade, s'écartent nettement de d'habitude
 * (médiane des périodes d'avant) — d'au moins 25 % et d'au moins 5 % des sorties d'habitude à ce stade (pas pour 600 F
 * de café). Les hausses d'abord, puis les baisses, chacune de la plus grosse à la plus petite ; 3 au plus.
 * @param {{ list: any[], span: Span, prev: Span[], sc: Scope, today: string, first: string, cats: string[] }} o
 * values, day : les périodes d'avant à ce jour, et ce jour (le ⓘ).
 * @returns {{ id: string, now: number, usual: number, diff: number, values: { start: string, end: string, days: number, value: number }[], day: string }[]}
 */
export function gaps({ list, span, prev, sc, today, first, cats }) {
  const all = compare({ list, span, prev, sc, type: 'expense', today, first });
  if (!all || all.upto < 1) return [];
  const floor = (all.usual[all.upto - 1] || 0) * MOVED.share;
  const out = [];
  for (const cat of cats) {
    const c = compare({ list, span, prev, sc: { ...sc, cat }, type: 'expense', today, first });
    if (!c) continue;
    const now = c.now[c.upto - 1] || 0, usual = c.usual[c.upto - 1] || 0, diff = now - usual;
    if (Math.abs(diff) >= Math.max(floor, 1) && Math.abs(diff) >= usual * MOVED.gap) out.push({ id: cat, now, usual, diff, values: c.values, day: shiftDay(span.start, c.upto - 1) });
  }
  const up = out.filter(x => x.diff > 0).sort((a, b) => b.diff - a.diff), down = out.filter(x => x.diff < 0).sort((a, b) => a.diff - b.diff);
  return [...up, ...down].slice(0, MOVED.max);
}

/**
 * Ce qui monte doucement : les 3 derniers mois terminés contre les 3 d'avant (médiane de chaque bloc). recent et older :
 * les 6 mois, du plus récent au plus ancien (previousSpans) ; il faut que le plus ancien touche l'historique (sinon rien).
 * - rising : les catégories de sortie qui ont monté d'au moins 20 % et d'au moins 5 % des sorties d'avant, chacun des 3
 *   derniers mois au-dessus d'avant ; 3 au plus ;
 * - follows : les revenus ont monté d'au moins 10 % et les sorties d'au moins les ¾ de cette hausse — presque tout ce
 *   qu'on gagne en plus repart.
 * @param {{ list: any[], months: Span[], sc: Scope, first: string, cats: string[] }} o
 * @returns {{ rising: { id: string, before: number, after: number, diff: number }[], follows: { inc: number, out: number } | null }}
 */
export function trends({ list, months, sc, first, cats }) {
  if (months.length < 6 || months[5].end < first) return { rising: [], follows: null };
  const recent = months.slice(0, 3), older = months.slice(3, 6);
  const block = (/** @type {Span[]} */ ms, /** @type {(f: Span) => number} */ v) => typical(ms.map(v));
  const outOf = (/** @type {Span} */ m, /** @type {string|null} */ cat = null) => flows(list, m, { ...sc, cat }).out;
  const before = block(older, m => outOf(m)), after = block(recent, m => outOf(m));
  const floor = Math.max(before * MOVED.share, 1);
  // chacun des 3 derniers mois au-dessus d'avant : une marche, pas deux achats isolés (2026-11-28, avec l'utilisateur :
  // 15 000 en août, rien en septembre, 30 000 en octobre passaient pour une hausse)
  const rising = cats.map(id => ({ id, before: block(older, m => outOf(m, id)), after: block(recent, m => outOf(m, id)), low: Math.min(...recent.map(m => outOf(m, id))) }))
    .map(x => ({ id: x.id, before: x.before, after: x.after, diff: x.after - x.before, low: x.low }))
    .filter(x => x.diff >= floor && x.diff >= x.before * MOVED.trend && x.low > x.before)
    .map(({ low, ...x }) => x)
    .sort((a, b) => b.diff - a.diff).slice(0, MOVED.max);
  const incB = block(older, m => flows(list, m, sc).inc), incA = block(recent, m => flows(list, m, sc).inc);
  const incUp = incA - incB, outUp = after - before;
  const follows = incB > 0 && incUp >= incB * MOVED.income && outUp >= incUp * MOVED.follow ? { inc: incUp, out: outUp } : null;
  return { rising, follows };
}

/**
 * La moyenne par jour : le total sur les jours écoulés (jusqu'à aujourd'hui pour une période en cours), au moins un.
 * @param {number} total @param {Span} span @param {string} today
 */
export function perDay(total, span, today) {
  const days = today < span.start ? 1 : Math.max(1, Math.min(spanDays(span), daysBetween(span.start, today) + 1));
  return Math.round(total / days);
}

const wd = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });
const mon = new Intl.DateTimeFormat('fr-FR', { month: 'short' });
const monLong = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
const cap = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);
const rangeOf = (/** @type {string} */ a, /** @type {string} */ b) => (a === b ? shortDate(a) : `${shortDate(a)} – ${shortDate(b)}`);

/**
 * Les sous-périodes d'une période, pour les barres et les listes : des jours jusqu'à une semaine, des semaines (lundi →
 * dimanche, coupées aux bords de la période) jusqu'à deux mois, des mois jusqu'à environ deux ans, puis des années.
 * label : pour une liste (« 2 nov – 8 nov », « Novembre 2026 ») ; short : sous une barre (« 02/11 », « nov. », « 2026 »).
 * grain force le découpage (2026-11-28, avec l'utilisateur : un trimestre en cours, coupé à aujourd'hui, tombait en
 * semaines ; il se lit en mois) : 'day', 'week', 'month' ou 'year' ; sans lui, selon la durée.
 * @param {Span} span @param {number} [ms] le jour de début du mois @param {'day'|'week'|'month'|'year'} [grain]
 * @returns {{ start: string, end: string, label: string, short: string }[]}
 */
export function subPeriods(span, ms = 1, grain = undefined) {
  const n = spanDays(span);
  const g = grain || (n > 800 ? 'year' : n > 62 ? 'month' : n > 7 ? 'week' : 'day');
  const out = [];
  const clip = (/** @type {string} */ a, /** @type {string} */ b) => ({ start: a < span.start ? span.start : a, end: b > span.end ? span.end : b });
  if (g === 'year') {
    for (let y = parse(span.start).getFullYear(); y <= parse(span.end).getFullYear(); y++) {
      const c = clip(`${y}-01-01`, `${y}-12-31`);
      out.push({ ...c, label: String(y), short: String(y) });
    }
  } else if (g === 'month') {
    for (let ref = span.start; ref <= span.end;) {
      const p = period(ref, ms);
      const c = clip(p.start, p.end);
      const named = parse(ms === 1 ? p.start : p.end);
      const whole = c.start === p.start && c.end === p.end;
      out.push({ ...c, label: whole ? (ms === 1 ? cap(monLong.format(named)) : rangeOf(c.start, c.end)) : rangeOf(c.start, c.end), short: mon.format(named) });
      ref = shiftDay(p.end, 1);
    }
  } else if (g === 'week') {
    const dow = (/** @type {string} */ d) => (parse(d).getDay() + 6) % 7;
    for (let a = shiftDay(span.start, -dow(span.start)); a <= span.end; a = shiftDay(a, 7)) {
      const c = clip(a, shiftDay(a, 6));
      const d = parse(c.start);
      out.push({ ...c, label: rangeOf(c.start, c.end), short: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` });
    }
  } else {
    for (let d = span.start; d <= span.end; d = shiftDay(d, 1)) out.push({ start: d, end: d, label: cap(wd.format(parse(d)).replace('.', '')) + ' ' + shortDate(d), short: wd.format(parse(d)).replace('.', '') });
  }
  return out;
}

/**
 * L'axe d'un graphique en barres : un pas rond tel que le plus haut tienne en 3 pas, puis ce qui monte (hi) et ce qui
 * descend (lo) en multiples du pas ; jamais 0 des deux côtés.
 * @param {number} maxUp le plus haut vers le haut @param {number} maxDown le plus haut vers le bas
 */
export function axisFor(maxUp, maxDown) {
  const m = Math.max(maxUp, maxDown);
  if (m <= 0) return { step: 1, hi: 1, lo: 0 };
  const raw = m / 3, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(k => k * p).find(s => s >= raw) || 10 * p;
  return { step, hi: Math.ceil(maxUp / step) * step, lo: Math.ceil(maxDown / step) * step };
}
