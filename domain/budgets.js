// Budgets par répartition (D11 revu) : un budget = une catégorie de dépenses, un montant, et un rythme (2026-12-01, avec
// l'utilisateur) : chaque mois (ses périodes sont les mois de l'app, selon le début du mois ACTUEL : changer le début du
// mois redécoupe tout, passé compris), chaque semaine (7 jours à partir de son début) ou personnalisé (un début et une fin,
// une seule fois). Un seul budget à la fois par catégorie. Changer le montant vaut à partir de la période en cours ; les
// périodes d'avant gardent le leur (amountAt). Le journal n'efface jamais rien (2026-12-01, avec l'utilisateur) : un
// budget supprimé reste, marqué supprimé ; l'historique d'une catégorie, ce sont ses périodes finies, tous budgets
// confondus, chacune avec le budget et le montant en vigueur à ses dates (historyOf). Tout est une lecture : la période en cours, ce qui y a été dépensé, le
// reste, ce qui est réservé et « Disponible » se recalculent à chaque fois depuis le journal ; rien n'est stocké à part.
// Fonctions pures : aucune dépendance au DOM, au stockage ni à l'horloge (« aujourd'hui » est toujours passé).
// Famille (tranché le 2026-11-11, D13 revu) : un budget sur une catégorie principale compte la principale et toutes
// ses sous-catégories ; un budget sur une sous-catégorie ne compte qu'elle. Les deux peuvent coexister : le budget de la
// sous-catégorie est une part de celui de la principale (une dépense au Marché fait avancer Marché et Alimentation).
import { shiftDay, daysBetween, habitPace, typical, PACE_SAME } from './pace.js';
import { reservesOf } from './reserves.js';
import { upStepOf, stepOf, shortDate } from './format.js';
import { monthSpan } from './month-start.js';
import { settingsOf, walletBalances } from './queries.js';
import { UNTRACKED } from './defaults.js';
import { duesOf, drawsCurrent, dueCategories, isCurrent, addMonthsClamped } from './dues.js';

/** @typedef {import('./projection.js').State} State */
/** @typedef {import('./projection.js').Row} Row */
/**
 * Rythme d'un budget (2026-12-01, avec l'utilisateur) ; null : un ancien budget qui se répète sur une autre durée (30 jours…),
 * lu comme avant (currentWindow) jusqu'à ce qu'on le modifie ou l'arrête.
 * @typedef {'month'|'week'|'custom'|null} Period
 */
/**
 * Budget résolu. legacy : ancien budget mensuel (`budget.set`), lu comme un budget qui se répète chaque mois, à partir
 * du mois de budget (selon le début du mois réglé) où il a été fixé. repeat : il se répète encore (un budget « chaque
 * mois » ou « chaque semaine » arrêté ne se répète plus : end est la fin de sa dernière période). Chaque mois : start et
 * end sont relus selon le début du mois réglé (monthStart) ; startOn, endOn : ses dates telles qu'enregistrées.
 * amounts : les montants d'avant ({ date : montant en vigueur avant cette date }), ou null.
 * cut (2026-12-01, avec l'utilisateur) : chaque mois coupé en cours de période (Remplacer l'actuel, changer de rythme) —
 * 'start' : sa première période commence à startOn ; 'end' : sa dernière finit à endOn ; 'both' ; null : ses dates se
 * relisent en mois de l'app. deletedOn : le jour où il a été supprimé (seul l'historique le lit), ou null.
 * @typedef {{ id: string, category: string, amount: number, currency: string, start: string, end: string, repeat: boolean, legacy: boolean, from?: string|null,
 *   period?: Period, amounts?: Record<string, number>|null, monthStart?: number|string, startOn?: string|null, endOn?: string|null,
 *   cut?: Cut, deletedOn?: string|null }} Budget
 */
/** @typedef {'start'|'end'|'both'|null} Cut */
/** @typedef {{ start: string, end: string }} Span  dates « AAAA-MM-JJ », bornes comprises */
/**
 * Dépense payée : catégorie exacte, sa catégorie principale (top : elle-même si c'est une principale ; absente, la
 * dépense ne compte que pour sa catégorie exacte), montant entier positif, date, devise.
 * @typedef {{ id: string, categoryId: string, top?: string, amount: number, date: string, cur: string }} Spend
 */
/**
 * État d'un budget à une date : sa période en cours, son montant pour elle (amountAt), dépensé, reste (négatif =
 * dépassement).
 * @typedef {{ budget: Budget, window: Span, amount: number, spent: number, remaining: number, over: boolean }} BudgetStatus
 */

const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** @param {number} y @param {number} m mois 0…11 (peut déborder) @param {number} d */
function ymd(y, m, d) {
  const t = new Date(Date.UTC(y, m, d));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
/** @param {string} d */
const parts = d => [Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))];

/**
 * Mois de budget qui contient une date, selon la règle du début du mois (month-start.js : un jour de 1 à 31, « le 2e
 * lundi », « le dernier vendredi »…) : de son début au jour d'avant le début suivant.
 * @param {string} date @param {number|string} [monthStart]
 * @returns {Span}
 */
export const budgetMonth = (date, monthStart = 1) => monthSpan(date, monthStart);

/**
 * Fin du mois de budget en cours (raccourci « Fin du mois » de la feuille d'un budget).
 * @param {string} date @param {number} [monthStart]
 */
export const monthEnd = (date, monthStart = 1) => budgetMonth(date, monthStart).end;

/** Même jour, n mois plus tard ; un mois qui n'a pas ce jour : son dernier jour (le 31 janvier + 1 : le 28 février). @param {string} date @param {number} n */
function addMonths(date, n) {
  const [y, m, d] = parts(date);
  return ymd(y, m + n, Math.min(d, new Date(Date.UTC(y, m + n + 1, 0)).getUTCDate()));
}

/**
 * Une période d'un mois exactement (du 25 au 24, du 1er au 30…) : sa répétition suit les mois, pas un nombre de jours
 * (un mois de 30 jours suivi d'un mois de 31). Un départ le 29, 30 ou 31 compte aussi (2026-11-27 : le début du mois
 * va jusqu'au 31) : un mois plus court s'arrête à son dernier jour, comme le début du mois.
 * @param {string} start @param {string} end
 */
export function isMonthly(start, end) {
  return end === shiftDay(addMonths(start, 1), -1);
}

/**
 * Le rythme d'un budget d'avant, lu de ses dates (2026-12-01, avec l'utilisateur) : qui se répète sur exactement un mois,
 * chaque mois ; sur 7 jours, chaque semaine ; qui ne se répète pas, personnalisé ; qui se répète sur une autre durée
 * (30 jours…), null — il se lit comme avant jusqu'à ce qu'on le modifie ou l'arrête.
 * @param {{ start: string, end: string, repeat: boolean }} b
 * @returns {Period}
 */
export function periodOfDates(b) {
  if (!b.repeat) return 'custom';
  if (!DAY.test(b.start) || !DAY.test(b.end)) return null;
  return isMonthly(b.start, b.end) ? 'month' : daysBetween(b.start, b.end) === 6 ? 'week' : null;
}

/** Son début est-il un jour exact (pas relu en mois de l'app) ? @param {{ cut?: Cut }} b */
export const cutStart = b => b.cut === 'start' || b.cut === 'both';
/** Sa fin est-elle un jour exact ? @param {{ cut?: Cut }} b */
export const cutEnd = b => b.cut === 'end' || b.cut === 'both';
/** Ses bornes coupées, en changeant un côté : coupé (on) ou non. @param {Cut|undefined} cut @param {'start'|'end'} side @param {boolean} [on] @returns {Cut} */
export function withCut(cut, side, on = true) {
  const st = side === 'start' ? on : cutStart({ cut }), en = side === 'end' ? on : cutEnd({ cut });
  return st && en ? 'both' : st ? 'start' : en ? 'end' : null;
}

/**
 * Début et fin d'un budget « chaque mois », relus en mois de l'app selon le début du mois réglé (2026-12-01, avec
 * l'utilisateur) : le début du mois qui contient son début ; s'il se répète, la fin de ce premier mois ; arrêté, la fin du
 * mois qui contient sa fin. Une borne coupée (cut) reste le jour enregistré : la période coupée est plus courte.
 * @param {string} startOn @param {string} endOn @param {boolean} repeat @param {Cut|undefined} cut @param {number|string} monthStart
 */
export function monthBounds(startOn, endOn, repeat, cut, monthStart) {
  const start = cutStart({ cut }) ? startOn : budgetMonth(startOn, monthStart).start;
  const end = repeat ? budgetMonth(startOn, monthStart).end : cutEnd({ cut }) ? endOn : budgetMonth(endOn, monthStart).end;
  return { start, end };
}

/**
 * Période en cours d'un budget à une date, ou null s'il est fini. Avant son début, c'est sa première période.
 * Chaque mois (2026-12-01, avec l'utilisateur) : le mois de l'app qui contient la date, selon le début du mois réglé
 * (monthStart), à partir du mois qui contient son début, jusqu'à celui de son arrêt. Chaque semaine : 7 jours à partir de
 * son début. Personnalisé : son début et sa fin. Un ancien budget qui se répète sur une autre durée (period absent ou null) :
 * la période suivante commence le lendemain de la fin, de même durée (un mois s'il couvre exactement un mois, sinon le
 * même nombre de jours). Tout est calculé à la lecture, sans rien enregistrer.
 * Coupé en cours de période (2026-12-01, avec l'utilisateur : Remplacer l'actuel, changer de rythme) : sa première
 * période ne commence pas avant son début, sa dernière finit à sa fin (une période plus courte).
 * @param {{ start: string, end: string, repeat: boolean, period?: Period, monthStart?: number|string }} b
 * @param {string} date
 * @returns {Span|null}
 */
export function currentWindow(b, date) {
  if ((b.period === 'month' || b.period === 'week') && !b.repeat && date > b.end) return null;
  if (b.period === 'month') {
    const w = budgetMonth(date < b.start ? b.start : date, b.monthStart ?? 1);
    return { start: w.start < b.start ? b.start : w.start, end: !b.repeat && w.end > b.end ? b.end : w.end };
  }
  if (b.period === 'week') {
    const start = date <= b.start ? b.start : shiftDay(b.start, Math.floor(daysBetween(b.start, date) / 7) * 7);
    const end = shiftDay(start, 6);
    return { start, end: !b.repeat && end > b.end ? b.end : end };
  }
  if (date <= b.end) return { start: b.start, end: b.end };
  if (!b.repeat) return null;
  if (isMonthly(b.start, b.end)) {
    const [y0, m0] = parts(b.start), [y1, m1] = parts(date);
    let k = (y1 - y0) * 12 + (m1 - m0);
    while (k > 0 && addMonths(b.start, k) > date) k--;
    while (addMonths(b.start, k + 1) <= date) k++;
    const start = addMonths(b.start, k);
    return { start, end: shiftDay(addMonths(b.start, k + 1), -1) };
  }
  const len = daysBetween(b.start, b.end) + 1;
  const k = Math.floor(daysBetween(b.start, date) / len);
  const start = shiftDay(b.start, k * len);
  return { start, end: shiftDay(start, len - 1) };
}

/**
 * Une dépense compte-t-elle pour cette catégorie : la catégorie elle-même, ou sa principale (famille, 2026-11-11).
 * @param {Spend} x @param {string} category
 */
export const inFamily = (x, category) => x.categoryId === category || x.top === category;

/**
 * Dépensé dans une période : les opérations payées de la catégorie du budget — une principale avec ses
 * sous-catégories, une sous-catégorie seule — dans sa devise, entre les deux dates comprises.
 * @param {Spend[]} spends @param {{ category: string, currency: string }} b @param {Span} w
 */
export function spentIn(spends, b, w) {
  let n = 0;
  for (const x of spends) if (inFamily(x, b.category) && x.cur === b.currency && x.date >= w.start && x.date <= w.end) n += x.amount;
  return n;
}

/** Dépensé de la catégorie exacte seule (sans ses sous-catégories). @param {Spend[]} spends @param {{ category: string, currency: string }} b @param {Span} w */
export function ownSpentIn(spends, b, w) {
  let n = 0;
  for (const x of spends) if (x.categoryId === b.category && x.cur === b.currency && x.date >= w.start && x.date <= w.end) n += x.amount;
  return n;
}

/**
 * Le montant d'un budget en vigueur à une date (2026-12-01, avec l'utilisateur : les montants ont une histoire). amounts
 * garde, pour chaque changement, le montant d'avant jusqu'au jour du changement (les budgets changés avant le
 * 2026-12-01 au soir : jusqu'au début de la période où il a changé) : le premier changement qui vient après la date
 * donne le montant d'alors ; sans changement après elle, le montant actuel.
 * @param {{ amount: number, amounts?: Record<string, number>|null }} b @param {string} date
 */
export function amountAt(b, date) {
  if (!b.amounts) return b.amount;
  for (const k of Object.keys(b.amounts).sort()) if (date < k) return b.amounts[k];
  return b.amount;
}

/**
 * Le montant d'une période pour Plan et Disponible : celui en vigueur à sa fin — un changement fait pendant la période
 * en cours vaut tout de suite pour elle entière. @param {Budget} b @param {Span} w
 */
export const periodAmount = (b, w) => amountAt(b, w.end);

/**
 * Le montant sur lequel l'historique juge une période finie (2026-12-01, avec l'utilisateur, choix A) : celui en vigueur
 * à son début. Relevé de 30 000 F à 50 000 F le 28 mai : mai se juge sur 30 000 F, juin sur 50 000 F ; changé le jour
 * même du début d'une période, c'est le montant de cette période. @param {Budget} b @param {Span} w
 */
export const startAmount = (b, w) => amountAt(b, w.start);

/**
 * État d'un budget à une date, ou null s'il est fini.
 * @param {Budget} b @param {Spend[]} spends @param {string} date
 * @returns {BudgetStatus|null}
 */
export function budgetStatus(b, spends, date) {
  const w = currentWindow(b, date);
  if (!w) return null;
  const spent = spentIn(spends, b, w);
  const amount = periodAmount(b, w);
  const remaining = amount - spent;
  return { budget: b, window: w, amount, spent, remaining, over: remaining < 0 };
}

/**
 * Les périodes passées d'un budget (2026-12-01, avec l'utilisateur ; l'écran d'historique viendra ensuite), la plus
 * récente d'abord, au plus n : chacune avec son montant (celui en vigueur alors) et ce qui y a été dépensé. Chaque mois :
 * les mois de l'app selon monthStart (le début du mois réglé aujourd'hui : il redécoupe le passé aussi). Seulement les
 * périodes finies avant aujourd'hui, chacune avec le montant en vigueur à son début (startAmount ; un budget coupé : sa dernière période, plus courte, finit à sa fin). L'historique
 * d'une catégorie, tous ses budgets confondus : historyOf.
 * @param {Budget} b @param {number|string} monthStart @param {string} today @param {number} [n] @param {Spend[]} [spends]
 * @returns {{ start: string, end: string, amount: number, spent: number }[]}
 */
export function periodsOf(b, monthStart, today, n = 12, spends = []) {
  const x = b.period === 'month'
    ? { ...b, monthStart, ...monthBounds(b.startOn || b.start, b.endOn || b.end, b.repeat, b.cut, monthStart) }
    : b;
  /** @type {{ start: string, end: string, amount: number, spent: number }[]} */
  const out = [];
  let w = currentWindow(x, today) || currentWindow(x, x.end);
  // la période en cours n'est pas encore passée : on part de celle d'avant
  if (w && w.end >= today) w = w.start > x.start ? currentWindow(x, shiftDay(w.start, -1)) : null;
  while (w && out.length < n) {
    out.push({ start: w.start, end: w.end, amount: startAmount(x, w), spent: spentIn(spends, x, w) });
    if (w.start <= x.start) break;
    const p = currentWindow(x, shiftDay(w.start, -1));
    if (!p || p.start >= w.start) break;
    w = p;
  }
  return out;
}

/**
 * L'historique d'une catégorie (2026-12-01, avec l'utilisateur ; l'écran viendra ensuite) : le journal n'efface jamais
 * rien, l'historique est une lecture des budgets de la catégorie (catégorie exacte), en cours, arrêtés, terminés et
 * supprimés. Ses périodes FINIES (fin < aujourd'hui), la plus récente d'abord, au plus n, chacune avec le budget et le
 * montant en vigueur à son début (startAmount, choix A) et ce qui y a été dépensé (spentIn : une principale avec ses
 * sous-catégories). Chaque mois : les mois de l'app selon le début du mois réglé aujourd'hui (il redécoupe le passé).
 * - un budget supprimé : seulement ses périodes finies AVANT le jour de la suppression (sa période d'alors ne finira
 *   jamais : elle n'y entre pas) ;
 * - un jour n'est jamais compté deux fois : si deux budgets couvrent un même jour (deux budgets d'avant en même temps,
 *   un budget arrêté relu en mois après un changement du début du mois), celui qui commence le plus tard le tient ;
 * - cut : la période est plus courte que son rythme (coupée par un arrêt, un remplacement, un changement de rythme, ou
 *   tenue en partie par un autre budget) ;
 * - valid : elle a un verdict (tenu, dépassé) — finie, ET le budget a existé chacun de ses jours, de son premier à son
 *   dernier : ni avant son début enregistré (un mois redécoupé qui commence avant lui ; un « chaque mois » créé le 10
 *   couvre tout son premier mois, son début est celui du mois), ni après son arrêt, sa coupe ou sa suppression, ni en
 *   partie tenue par un autre budget. Une période non valide reste listée avec son dépensé.
 * @param {State} s @param {string} categoryId @param {string} today @param {number} [n]
 * @returns {{ start: string, end: string, amount: number, spent: number, budgetId: string, period: Period, currency: string, cut: boolean, valid: boolean }[]}
 */
export function historyOf(s, categoryId, today, n = 12) {
  const ms = settingsOf(s).monthStart;
  const spends = spendsOf(s);
  // celui qui commence le plus tard d'abord : il tient ses jours
  const list = budgetsOf(s, true).filter(b => b.category === categoryId)
    .sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : a.id < b.id ? 1 : -1));
  /** @type {Span[]} */
  const taken = [];
  /** @type {ReturnType<typeof historyOf>} */
  const out = [];
  for (const b of list) {
    // les jours où il a existé : de son début enregistré à sa fin (arrêté, coupé, personnalisé) ou la veille de sa suppression
    const from = b.startOn || b.start;
    const ends = [b.repeat ? '9999-12-31' : b.endOn || b.end, b.deletedOn ? shiftDay(b.deletedOn, -1) : '9999-12-31'].sort()[0];
    const before = b.deletedOn && b.deletedOn < today ? b.deletedOn : today;
    /** @type {Span[]} */
    const mine = [];
    for (const p of periodsOf(b, ms, before, Infinity)) {
      // sa période pleine selon son rythme
      const full = b.period === 'month' ? budgetMonth(p.start, ms) : b.period === 'week' ? { start: p.start, end: shiftDay(p.start, 6) } : p;
      let pieces = [{ start: p.start, end: p.end }];
      for (const t of taken) {
        pieces = pieces.flatMap(x => (t.end < x.start || t.start > x.end ? [x] : [
          ...(t.start > x.start ? [{ start: x.start, end: shiftDay(t.start, -1) }] : []),
          ...(t.end < x.end ? [{ start: shiftDay(t.end, 1), end: x.end }] : []),
        ]));
      }
      const whole = pieces.length === 1 && pieces[0].start === p.start && pieces[0].end === p.end;
      const lived = whole && full.start >= from && full.end <= ends && !(b.period === 'custom' && cutEnd(b));
      for (const x of pieces) {
        out.push({ start: x.start, end: x.end, amount: p.amount, spent: spentIn(spends, b, x), budgetId: b.id, period: b.period ?? null, currency: b.currency,
          cut: x.start !== full.start || x.end !== full.end || (b.period === 'custom' && cutEnd(b)), valid: lived });
        mine.push(x);
      }
    }
    taken.push(...mine);
  }
  out.sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0));
  return out.slice(0, n);
}

/**
 * Les mois d'avant ses budgets (2026-12-10, avec l'utilisateur : un budget créé ce mois-ci n'avait aucun passé à montrer,
 * alors que la catégorie en a un) : les mois de l'app finis avant until (le début de sa première période de budget, ou
 * aujourd'hui), depuis le mois de sa première dépense — ce qui a été dépensé, sans budget. Une principale compte ses
 * sous-catégories, comme son budget ; dans la devise de l'app. Les plus récents d'abord, comme historyOf. week : avant un
 * budget « chaque semaine », des semaines de 7 jours qui finissent la veille de until (les barres restent comparables).
 * @param {State} s @param {string} categoryId @param {string} until @param {boolean} [week]
 * @returns {{ start: string, end: string, spent: number, currency: string }[]}
 */
export function monthsBefore(s, categoryId, until, week = false) {
  const ms = settingsOf(s).monthStart, cur = settingsOf(s).currency;
  const spends = spendsOf(s).filter(x => inFamily(x, categoryId) && x.cur === cur);
  if (!spends.length) return [];
  const first = spends.reduce((d, x) => (x.date < d ? x.date : d), spends[0].date);
  /** @type {ReturnType<typeof monthsBefore>} */
  const out = [];
  if (week) {
    for (let end = shiftDay(until, -1); end >= first; end = shiftDay(end, -7)) {
      const w = { start: shiftDay(end, -6), end };
      out.push({ ...w, spent: spentIn(spends, { category: categoryId, currency: cur }, w), currency: cur });
    }
    return out;
  }
  for (let w = budgetMonth(first, ms); w.end < until; w = budgetMonth(shiftDay(w.end, 1), ms)) {
    out.push({ start: w.start, end: w.end, spent: spentIn(spends, { category: categoryId, currency: cur }, w), currency: cur });
  }
  return out.reverse();
}

/**
 * Changer de rythme sans perdre le passé (2026-12-01, avec l'utilisateur) : le jour où commence le nouveau budget, ou
 * null quand le budget change sur place (pas encore commencé ; un ancien budget sans rythme). Personnalisé : aujourd'hui
 * (il est coupé la veille) ; chaque mois, chaque semaine : le lendemain de sa période en cours (il s'arrête à sa fin).
 * @param {Budget} b @param {string} today
 */
export function switchDay(b, today) {
  if (b.period === 'custom') return today;
  if (!b.period) return null;
  const w = currentWindow(b, today);
  // encore dans sa première période : aucune période finie à garder, il change sur place (2026-12-01, avec l'utilisateur :
  // un rythme choisi par erreur ne doit pas courir jusqu'à la fin du mois)
  return !w || w.start > today || w.start <= (b.startOn || b.start) ? null : shiftDay(w.end, 1);
}

/**
 * Reprendre (2026-12-01, avec l'utilisateur) : un budget « chaque mois » ou « chaque semaine » arrêté dont la dernière
 * période n'est pas finie, sans autre budget de sa catégorie après lui (un seul à la fois), peut se répéter de nouveau.
 * @param {Budget[]} all @param {Budget} b @param {string} today
 */
export function resumable(all, b, today) {
  if (b.repeat || (b.period !== 'month' && b.period !== 'week') || b.end < today || b.deletedOn) return false;
  return !all.some(x => x.id !== b.id && x.category === b.category && meet(x, { ...b, repeat: true }, today));
}

/**
 * Budgets en cours (ceux qui ne sont pas finis, à venir compris), dans l'ordre reçu.
 * @param {Budget[]} budgets @param {Spend[]} spends @param {string} date
 * @returns {BudgetStatus[]}
 */
export function inProgress(budgets, spends, date) {
  /** @type {BudgetStatus[]} */
  const out = [];
  for (const b of budgets) { const st = budgetStatus(b, spends, date); if (st) out.push(st); }
  return out;
}

/**
 * Ce qu'un budget retient dans Disponible jusqu'à l'horizon (2026-12-01, avec l'utilisateur, comme D22 : Disponible ne
 * retient que ce dont le mois a besoin ; 2026-12-11, avec l'utilisateur : « Faire durer jusqu'au … », l'horizon peut aller
 * au-delà de la fin du mois) ; month : le mois de l'app, ou du début du mois à la date choisie ; promIn : ce qui est
 * promis (opérations programmées) sur une période, déjà compté à part.
 * - chaque mois (et un ancien budget) : le reste de sa période en cours ; avec une date choisie (full), plus le montant
 *   plein de chaque période suivante qui commence au plus tard à cette date ;
 * - chaque semaine : le reste de la semaine en cours, plus chaque semaine suivante qui commence avant l'horizon : sans
 *   date choisie, au prorata de ses jours dans le mois ; avec une date choisie (full), son montant plein ;
 * - personnalisé qui déborde l'horizon : max(0, min(reste, montant × jours de sa période jusqu'à l'horizon ÷ sa durée −
 *   déjà dépensé)) — le même prorata pour toute analyse du mois qui lit les budgets.
 * Une part au prorata s'arrondit au pas de la devise, vers le haut (2026-12-01, avec l'utilisateur : « 59 907 F » ne
 * se lisait pas ; on retient un peu plus plutôt qu'un peu moins) ; jamais plus que le reste, jamais moins de zéro.
 * @param {BudgetStatus} st @param {Span} month @param {(w: Span) => number} [promIn] @param {boolean} [full]
 */
export function monthShare(st, month, promIn = () => 0, full = false) {
  const b = st.budget, w = st.window;
  const now = Math.max(0, st.remaining - promIn(w));
  const p = stepOf(b.currency), up = (/** @type {number} */ v) => Math.ceil(v / p) * p;
  if (b.period === 'custom') {
    if (w.end <= month.end || w.start > month.end) return now;
    const part = up(st.amount * (daysBetween(w.start, month.end) + 1) / (daysBetween(w.start, w.end) + 1));
    return Math.max(0, Math.min(st.remaining, part - st.spent) - promIn(w));
  }
  if (!full && b.period !== 'week') return now;
  let n = now;
  // les périodes suivantes, telles que le budget les découpe (currentWindow), tant qu'elles commencent avant l'horizon
  for (let k = shiftDay(w.end, 1), wk = currentWindow(b, k); k <= month.end && wk && wk.start === k; k = shiftDay(wk.end, 1), wk = currentWindow(b, k)) {
    const amt = periodAmount(b, wk);
    const part = full ? amt : Math.min(amt, up(amt * (daysBetween(k, wk.end < month.end ? wk.end : month.end) + 1) / 7));
    n += Math.max(0, part - promIn(wk));
  }
  return n;
}

/**
 * Réservé : pour chaque budget en cours de cette devise, son montant moins ce qui y a déjà été dépensé, jamais moins
 * de zéro (un dépassement puise dans Disponible). Plusieurs budgets d'une même catégorie dont les périodes se recouvrent
 * (50 000 F ce mois et 100 000 F sur 3 mois, 2026-11-10) ne réservent pas deux fois : ce qu'on peut encore y dépenser
 * sans en dépasser aucun, c'est le plus petit de leurs restes.
 * Famille (2026-11-11) : parentOf donne la principale d'une sous-catégorie. Quand la principale a un budget, il couvre
 * déjà ses sous-catégories : la famille réserve le plus grand de « ce qui reste à la principale » et de « la somme de ce
 * qui reste à ses sous-catégories » (des budgets de sous-catégories plus gros que la principale réservent ce qu'ils
 * promettent ; jamais deux fois le même argent). Sans budget sur la principale, chaque sous-catégorie réserve le sien.
 * Échéances (D18, 2026-11-11) : dues = les échéances à payer qui font sortir de l'argent courant. Réservé = chacune une
 * fois, plus ce qu'on peut encore dépenser librement dans les budgets : chaque budget compte, sur son reste, ce qui y est
 * promis (les échéances qu'il comptera une fois confirmées à leur date : celles de sa catégorie, et de ses
 * sous-catégories pour une principale, dont la date tombe dans sa période) ; puis les règles d'avant (plus petit des
 * restes qui se recouvrent, famille). Confirmer une échéance à sa date retire la même somme de l'argent, de ce qui est
 * promis et du reste des budgets qui la comptent : Disponible ne bouge jamais.
 * month (2026-12-01, avec l'utilisateur) : le mois de l'app, ou du début du mois à la date choisie (2026-12-11, avec
 * l'utilisateur, full) ; chaque budget n'y retient alors que ce dont cette durée a besoin (monthShare) ; sans lui, le reste
 * de sa période.
 * @param {BudgetStatus[]} statuses @param {string} cur @param {(id: string) => string|null|undefined} [parentOf]
 * @param {{ kind: string, category: string|null, date: string, amount: number, currency: string }[]} [dues]
 * @param {Span|null} [month] @param {boolean} [full]
 */
export function reserved(statuses, cur, parentOf = () => null, dues = [], month = null, full = false) {
  const mine = statuses.filter(st => st.budget.currency === cur);
  // chaque échéance compte une fois dans le total
  let promised = 0;
  for (const d of dues) if (d.currency === cur) promised += d.amount;
  // ce qui est promis dans un budget sur une période : les échéances de dépense de sa catégorie (de ses
  // sous-catégories pour une principale) dont la date tombe dedans
  const promIn = (/** @type {BudgetStatus} */ st) => (/** @type {Span} */ w) => {
    const c = st.budget.category;
    let n = 0;
    for (const d of dues) {
      if (d.currency === cur && d.kind === 'expense' && d.category && (d.category === c || parentOf(d.category) === c) && w.start <= d.date && d.date <= w.end) n += d.amount;
    }
    return n;
  };
  // ce que chaque budget retient librement : le reste de sa période moins ce qui y est promis ; avec le mois de l'app
  // (2026-12-01, avec l'utilisateur), seulement ce dont le mois (ou la durée choisie) a besoin (monthShare)
  /** @type {Map<BudgetStatus, number>} */
  const freeOf = new Map(mine.map(st => [st, month ? monthShare(st, month, promIn(st), full) : Math.max(0, st.remaining - promIn(st)(st.window))]));
  // par famille (une principale et ses sous-catégories ; une catégorie seule est une famille d'une catégorie)
  /** @type {Map<string, BudgetStatus[]>} */
  const byFam = new Map();
  for (const st of mine) {
    const top = parentOf(st.budget.category) || st.budget.category;
    byFam.set(top, [...(byFam.get(top) || []), st]);
  }
  let free = 0;
  for (let [top, group] of byFam) {
    // par paquets de temps : ceux qui recouvrent la période qui finit le plus tôt, puis les suivants (deux périodes qui
    // ne se recouvrent pas s'additionnent) ; dans un paquet, le plus petit reste libre de chaque catégorie, puis la famille
    while (group.length) {
      const end = group.reduce((m, x) => (x.window.end < m ? x.window.end : m), group[0].window.end);
      const pack = group.filter(x => x.window.start <= end);
      /** @type {Map<string, number>} */
      const least = new Map();
      for (const x of pack) least.set(x.budget.category, Math.min(least.get(x.budget.category) ?? Infinity, freeOf.get(x) || 0));
      const main = least.get(top);
      let subs = 0;
      for (const [id, v] of least) if (id !== top) subs += v;
      free += main === undefined ? subs : Math.max(main, subs);
      group = group.filter(x => x.window.start > end);
    }
  }
  return promised + free;
}

/** Disponible = argent des portefeuilles comptés dans le total − réservé (peut être négatif). @param {number} total @param {number} res */
export const available = (total, res) => total - res;

/** Budgets dépassés. @param {BudgetStatus[]} statuses */
export const overBudgets = statuses => statuses.filter(st => st.over);

/**
 * Même rythme (2026-12-01, avec l'utilisateur : une sous-catégorie a la même base que sa principale) : chaque mois et
 * chaque mois ; chaque semaine et chaque semaine, sur les mêmes semaines ; personnalisé, les mêmes dates. Un ancien
 * budget sans rythme (30 jours…) n'en a aucun.
 * @param {{ start: string, end: string, period?: Period }} a @param {{ start: string, end: string, period?: Period }} b
 */
export function sameRhythm(a, b) {
  if (!a.period || a.period !== b.period) return false;
  if (a.period === 'week') return Math.abs(daysBetween(a.start, b.start)) % 7 === 0;
  if (a.period === 'custom') return a.start === b.start && a.end === b.end;
  return true;
}

/** Le rythme dit dans une phrase : « chaque mois », « chaque semaine », « du 1 au 30 nov ». @param {{ start: string, end: string, period?: Period }} b */
export function rhythmWords(b) {
  if (b.period === 'month') return 'chaque mois';
  if (b.period === 'week') return 'chaque semaine';
  if (b.period === 'custom') return b.start.slice(0, 7) === b.end.slice(0, 7) ? `du ${Number(b.start.slice(8))} au ${shortDate(b.end)}` : `du ${shortDate(b.start)} au ${shortDate(b.end)}`;
  return `sur ${daysBetween(b.start, b.end) + 1} jours`;
}

/**
 * Deux budgets couvrent-ils un même jour à partir d'aujourd'hui (quelle que soit leur durée) ? Un budget qui se répète
 * couvre tout depuis son début ; un budget fini ne gêne personne. Un seul budget à la fois par catégorie (2026-12-01, avec
 * l'utilisateur) : c'est la règle des commandes. @param {{ start: string, end: string, repeat: boolean }} a
 * @param {{ start: string, end: string, repeat: boolean }} b @param {string} today
 */
export function meet(a, b, today) {
  const from = [a.start, b.start, today].sort()[2];
  const ea = a.repeat ? '9999-12-31' : a.end, eb = b.repeat ? '9999-12-31' : b.end;
  return from <= (ea < eb ? ea : eb);
}

/** Durée d'un budget en jours (une période). @param {{ start: string, end: string }} b */
export const lengthOf = b => daysBetween(b.start, b.end) + 1;

// --- lectures sur l'état projeté ---

/**
 * Ligne de la projection → budget résolu, ou null (ancien budget global : il n'y a plus de « budget principal »).
 * Lecture des budgets déjà enregistrés (2026-12-01, avec l'utilisateur ; rien n'est réécrit) : sans rythme enregistré,
 * il se lit de ses dates (periodOfDates) — qui se répète sur un mois, chaque mois ; sur 7 jours, chaque semaine ; qui ne
 * se répète pas, personnalisé ; un ancien budget mensuel (`budget.set`), chaque mois depuis son mois. Chaque mois : ses
 * dates sont relues en mois de l'app selon le début du mois réglé (monthStart).
 * @param {Row} r @param {number|string} monthStart
 * @returns {Budget|null}
 */
export function budgetOfRow(r, monthStart) {
  if (r.start_on) {
    const repeat = !!r.repeats;
    const period = r.period ?? periodOfDates({ start: r.start_on, end: r.end_on, repeat });
    const cut = r.cut ?? null;
    const { start, end } = period === 'month' ? monthBounds(r.start_on, r.end_on, repeat, cut, monthStart) : { start: r.start_on, end: r.end_on };
    return { id: r.id, category: r.account_id, amount: r.amount, currency: r.currency, start, end, repeat, legacy: false, from: r.from_id ?? null,
      period, amounts: r.amounts ? JSON.parse(r.amounts) : null, monthStart, startOn: r.start_on, endOn: r.end_on, cut, deletedOn: r.deleted_on ?? null };
  }
  if (!r.account_id) return null;
  const w = budgetMonth(r.valid_from, monthStart);
  return { id: r.id, category: r.account_id, amount: r.amount, currency: r.currency, start: w.start, end: w.end, repeat: true, legacy: true,
    period: 'month', amounts: null, monthStart, startOn: null, endOn: null, cut: null, deletedOn: null };
}

/**
 * Budgets (résolus) dont la catégorie existe encore, dans l'ordre choisi des catégories (D13), puis par début. Un budget
 * supprimé (2026-12-01, avec l'utilisateur) ne compte plus nulle part : absent, sauf withDeleted (l'historique seul).
 * @param {State} s @param {boolean} [withDeleted]
 * @returns {Budget[]}
 */
export function budgetsOf(s, withDeleted = false) {
  const ms = settingsOf(s).monthStart;
  const order = expenseOrder(s);
  const rank = new Map(order.map((id, i) => [id, i]));
  /** @type {Budget[]} */
  const out = [];
  for (const r of s.budgets.values()) {
    const b = budgetOfRow(r, ms);
    const c = b && s.accounts.get(b.category);
    if (b && c && c.kind === 'expense' && !c.deleted_at && (withDeleted || !b.deletedOn)) out.push(b);
  }
  return out.sort((a, b) => (rank.get(a.category) ?? order.length) - (rank.get(b.category) ?? order.length)
    || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0) || (a.id < b.id ? -1 : 1));
}

/**
 * Budgets terminés (D11, revu le 2026-11-10) : finis, qui ne se répètent pas, les plus récents d'abord, avec ce qu'ils
 * ont dépensé et s'ils ont déjà été reconduits. Un budget « chaque mois » ou « chaque semaine » arrêté (2026-12-01, avec
 * l'utilisateur) : sa dernière période (ce qu'elle a dépensé, son montant d'alors : celui de son début, comme l'historique).
 * @param {State} s @param {string} today @param {number} [max]
 * @returns {{ budget: Budget, window: Span, amount: number, spent: number, reconducted: boolean }[]}
 */
export function finishedBudgets(s, today, max = 12) {
  const all = budgetsOf(s);
  const spends = spendsOf(s);
  const next = new Set(all.map(b => b.from).filter(Boolean));
  return all.filter(b => !b.repeat && !b.legacy && b.end < today)
    .sort((a, b) => (a.end < b.end ? 1 : a.end > b.end ? -1 : 0)).slice(0, max)
    .map(b => {
      const w = /** @type {Span} */ (currentWindow(b, b.end));
      return { budget: b, window: w, amount: startAmount(b, w), spent: spentIn(spends, b, w), reconducted: next.has(b.id) };
    });
}

/**
 * Budgets terminés, une ligne par catégorie (D11, revu le 2026-11-12 : un budget refait chaque mois en ferait douze par
 * an) : combien, et le plus récent (ce qu'il a dépensé, reconduit ou non) ; la catégorie dont le dernier a fini le plus
 * tard d'abord. Seulement les catégories qui n'ont plus de budget (fini sans être reconduit, ou catégorie archivée ;
 * revu le 2026-11-13 : avec peu de budgets en cours, rien d'autre n'y menait) ; une catégorie qui a encore un budget,
 * en cours ou à venir, a son historique sur sa page, que sa ligne ouvre déjà. Tous comptent (pas de coupe).
 * @param {State} s @param {string} today
 * @returns {{ category: string, count: number, last: ReturnType<typeof finishedBudgets>[number] }[]}
 */
export function finishedGroups(s, today) {
  /** @type {Map<string, { category: string, count: number, last: ReturnType<typeof finishedBudgets>[number] }>} */
  const by = new Map();
  const live = new Set(budgetsOf(s).filter(b => b.repeat || b.end >= today).map(b => b.category));
  for (const x of finishedBudgets(s, today, Infinity)) {
    if (!s.accounts.get(x.budget.category)?.archived_at && live.has(x.budget.category)) continue;
    const g = by.get(x.budget.category);
    if (g) g.count++;
    else by.set(x.budget.category, { category: x.budget.category, count: 1, last: x });
  }
  return [...by.values()];
}

/**
 * Catégories de dépenses dans l'ordre choisi : chaque principale suivie de ses sous-catégories (comme les listes).
 * @param {State} s
 * @returns {string[]}
 */
export function expenseOrder(s) {
  /** @param {Row} a @param {Row} b */
  const bySort = (a, b) => a.sort - b.sort || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const cats = [...s.accounts.values()].filter(a => a.kind === 'expense' && !a.deleted_at).sort(bySort);
  return cats.filter(a => !a.parent_id).flatMap(p => [p.id, ...cats.filter(c => c.parent_id === p.id).map(c => c.id)]);
}

/** Un portefeuille d'argent courant : ni épargne, ni « hors du total » (le même argent que Disponible ; défini avec les échéances). */
export { isCurrent };

/**
 * Dépenses payées (les prévues et les annulées ne comptent pas), par catégorie exacte, **payées depuis l'argent
 * courant** (revu le 2026-11-10) : un budget découpe le même argent que Disponible. Une dépense payée depuis une
 * épargne (sur une réserve ou sur l'épargne libre) ou depuis un portefeuille hors du total ne compte dans aucun budget :
 * elle était prévue ailleurs (la réserve est son enveloppe), et la compter ferait « exploser » le budget de sa
 * catégorie et monter Disponible à tort (le reste du budget baisse alors que l'argent courant ne bouge pas).
 * @param {State} s
 * @returns {Spend[]}
 */
export function spendsOf(s) {
  /** @type {Spend[]} */
  const out = [];
  for (const e of s.entries.values()) {
    if (e.status !== 'posted' || e.kind !== 'expense') continue;
    const lines = /** @type {Row[]} */ ((s.byEntry.get(e.id) || []).map(pid => s.postings.get(pid)).filter(Boolean));
    const from = lines.map(p => s.accounts.get(p.account_id)).find(a => a?.kind === 'wallet');
    if (!isCurrent(from)) continue;
    for (const p of lines) {
      const c = s.accounts.get(p.account_id);
      if (c?.kind === 'expense') out.push({ id: e.id, categoryId: p.account_id, top: c.parent_id || p.account_id, amount: p.amount, date: e.occurred_on, cur: p.currency });
    }
  }
  return out;
}

/**
 * Argent courant des portefeuilles comptés dans le total (actifs, ni archivés, ni « hors du total », ni épargne : D17,
 * l'épargne n'est jamais dans Disponible) dans une devise.
 * @param {State} s @param {string} cur
 */
export function countedTotal(s, cur) {
  const bal = walletBalances(s);
  let n = 0;
  for (const a of s.accounts.values()) {
    if (a.kind === 'wallet' && !a.deleted_at && !a.archived_at && !a.off_total && !a.savings && a.currency === cur) n += bal[a.id] || 0;
  }
  return n;
}

/** La principale d'une catégorie de dépenses (null pour une principale). @param {State} s */
export const parentOfIn = s => (/** @type {string} */ id) => s.accounts.get(id)?.parent_id || null;

/**
 * Jusqu'où regarde Disponible (2026-12-11, avec l'utilisateur : « Faire durer jusqu'au … », un salaire reçu en avance, un
 * revenu irrégulier qui doit tenir trois mois) : la date choisie (réglage holdUntil) si elle tombe après la fin du mois de
 * budget en cours ; sinon (aucune, ou déjà passée) la fin du mois. Le début du mois, le Rapport, les périodes des budgets
 * et l'analyse mois par mois ne changent pas.
 * @param {State} s @param {string} today @returns {string}
 */
export function horizonOf(s, today) {
  const st = settingsOf(s);
  const end = budgetMonth(today, st.monthStart).end;
  const h = /** @type {unknown} */ (st.holdUntil);
  return typeof h === 'string' && DAY.test(h) && h > end ? h : end;
}

/**
 * Les rentrées attendues d'ici l'horizon (2026-12-01, avec l'utilisateur ; la fin du mois de budget, ou la date choisie :
 * horizonOf, 2026-12-11) : les rentrées programmées vers l'argent courant, pas encore là, d'aujourd'hui à l'horizon (une
 * en retard ne compte pas : rien n'est confirmé ; celles d'après non plus). La Marge les ajoute (elle se lit jusqu'à
 * l'horizon, comme les habitudes estimées).
 * @param {State} s @param {string} today @param {string} cur
 */
export function incomingOf(s, today, cur) {
  const incomes = duesOf(s, today, horizonOf(s, today)).filter(d => d.kind === 'income' && !d.paused && d.date >= today && d.currency === cur
    && isCurrent(s.accounts.get(d.wallet)));
  return { incomes, amount: incomes.reduce((n, d) => n + d.amount, 0) };
}

/**
 * En attendant une rentrée (2026-12-01, avec l'utilisateur : le 1er du mois, avant le salaire du 2, Disponible criait en
 * rouge alors que tout allait bien). Seulement quand Disponible est sous zéro : les rentrées programmées vers l'argent
 * courant, pas encore là, attendues d'aujourd'hui à l'horizon (incomingOf : la fin du mois de budget ou la date choisie ;
 * une rentrée en retard ne compte pas : rien n'est confirmé ; celle d'après non plus). null sans elles, ou si même avec elles Disponible reste sous zéro
 * (le rouge reste). holds : l'argent courant tient-il jusqu'à la première d'entre elles ? Ce qui est à payer avant elle
 * (échéances) et ce que tu dépenses d'habitude entre aujourd'hui et ce jour-là (la valeur du milieu des 3 mêmes fenêtres
 * des mois d'avant, sans les opérations programmées, déjà comptées) ne doivent pas dépasser l'argent courant.
 * @param {State} s @param {string} today @param {ReturnType<typeof budgetReport>} r
 * @returns {{ incomes: import('./dues.js').Due[], amount: number, date: string, holds: boolean, need: number }|null}
 */
export function waitingFor(s, today, r) {
  if (r.available >= 0) return null;
  const { incomes, amount } = incomingOf(s, today, r.cur);
  if (!incomes.length || r.available + amount < 0) return null;
  const date = incomes[0].date;
  const before = r.dues.filter(d => d.date < date).reduce((n, d) => n + d.amount, 0);
  // d'habitude entre aujourd'hui et ce jour-là : les mêmes jours des 3 mois d'avant, hors opérations programmées
  const spends = spendsOf(s).filter(x => x.cur === r.cur && !s.entries.get(x.id)?.schedule_id);
  const usual = typical([1, 2, 3].map(k => {
    const a = addMonthsClamped(today, -k), b = addMonthsClamped(date, -k);
    return spends.reduce((n, x) => (x.date >= a && x.date < b ? n + x.amount : n), 0);
  }));
  const need = before + usual;
  return { incomes, amount, date, holds: r.total >= need, need };
}

/**
 * Tout ce que montrent l'écran Budget et l'accueil, à une date : budgets en cours, réservé, total des portefeuilles
 * comptés (« X restent dans tes budgets, sur Y au total »), Disponible, dépassés (monnaie principale pour les totaux).
 * Échéances (D18) : dues, celles à payer jusqu'à l'horizon (retards compris) qui font sortir de l'argent courant ; toPay,
 * leur total ; inBudgets, le reste de Réservé (ce qui reste dans les budgets, échéances à part) ; Disponible = total −
 * Réservé. L'horizon (until, 2026-12-11, avec l'utilisateur) : la fin du mois de budget, ou la date choisie (horizonOf ;
 * held : une date est choisie ; inMonth : toPay et inBudgets jusqu'à la fin du mois seulement).
 * @param {State} s @param {string} today
 */
export function budgetReport(s, today) {
  const st = settingsOf(s);
  const cur = st.currency;
  const list = inProgress(budgetsOf(s), spendsOf(s), today);
  const month = budgetMonth(today, st.monthStart);
  const until = horizonOf(s, today), held = until > month.end;
  const dues = duesOf(s, today, until).filter(d => d.currency === cur && drawsCurrent(s, d));
  // un budget qui commence après l'horizon ne retient rien encore (2026-11-13) : il se paiera avec l'argent de ses mois,
  // comme une échéance ne compte que jusqu'à l'horizon ; il reste dans la liste (« à partir du … »). Les autres ne
  // retiennent que ce dont la durée a besoin (2026-12-01, avec l'utilisateur : monthShare ; jusqu'à la date choisie, le
  // 2026-12-11)
  const res = reserved(list.filter(x => x.window.start <= until), cur, parentOfIn(s), dues, { start: month.start, end: until }, held);
  const total = countedTotal(s, cur);
  const toPay = dues.reduce((n, d) => n + d.amount, 0);
  // les mêmes chiffres pour le mois seul (inMonth) : ce que lisent les pages du mois (« Reste dans tes budgets », « Encore à
  // payer ce mois-ci ») et « Ton argent tient » de l'accueil, qui ne regardent pas plus loin que la fin du mois
  let inMonth = { toPay, inBudgets: res - toPay };
  if (held) {
    const mDues = dues.filter(d => d.date <= month.end);
    const mRes = reserved(list.filter(x => x.window.start <= month.end), cur, parentOfIn(s), mDues, month);
    const mPay = mDues.reduce((n, d) => n + d.amount, 0);
    inMonth = { toPay: mPay, inBudgets: mRes - mPay };
  }
  return { cur, list, reserved: res, total, available: available(total, res), over: overBudgets(list), dues, toPay, inBudgets: res - toPay, until, held, inMonth };
}

/** « Plus que d'habitude » : une dépense du mois au-delà de cette fois sa moyenne (bout de la barre de l'habitude). */
export const UNUSUAL = 1.5;

/**
 * Budgets par catégorie (revu le 2026-11-10 : l'écran Budget suit l'arbre des catégories) : chaque catégorie de dépenses
 * dans l'ordre rangé (principale puis ses sous-catégories), sauf « Non suivi » et les archivées sans budget en cours.
 * - budgets : ses budgets en cours, le plus court d'abord ; main : celui qu'on montre, une seule ligne par catégorie
 *   (un dépassé d'abord, le plus court s'ils le sont tous les deux, sinon le plus court) ;
 * - spent : dépensé ce mois de budget (une principale avec ses sous-catégories, comme son budget ; monnaie principale,
 *   argent courant seulement) ; average : d'habitude par mois — la médiane des 3 mois d'avant (typical), sur les mois que
 *   l'historique couvre, sans les dépenses prévues (2026-11-29, avec l'utilisateur : la même habitude que les rapports) ;
 *   habit : sur ces mêmes chiffres de famille ;
 * - own : les mêmes chiffres pour la catégorie exacte seule (une principale sans ses sous-catégories ; ce que la
 *   catégorie a elle-même, pour les totaux sans double compte et la Marge) ; covered : quelque chose la tient — un budget
 *   en cours (le sien, ou celui de sa principale : byParent), ou une échéance du mois (due, D18) ;
 * - habit : elle a une habitude — des dépenses dans au moins 2 des 3 mois d'avant (un historique trop court ne dit
 *   rien) ; sans budget, l'écran Budget montre alors la barre de l'habitude (trait = moyenne, bout = UNUSUAL × moyenne) ;
 * - unusual : sans budget, avec une habitude, elle dépense déjà nettement plus ce mois (plus de UNUSUAL × sa moyenne),
 *   sur ses chiffres à elle (own : 2026-11-27, avec l'utilisateur — compté en famille, une principale passait au rouge
 *   avec l'argent d'une sous-catégorie que son propre budget tient déjà, et « Tes habitudes », qui va par catégorie
 *   seule, ne la montrait pas) ;
 * - problem : un budget dépassé, ou unusual (toujours montré sur l'écran Budget).
 * @param {State} s @param {string} today
 */
export function categoryBoard(s, today) {
  const st = settingsOf(s);
  const cur = st.currency;
  const spends = spendsOf(s);
  const list = inProgress(budgetsOf(s), spends, today);
  const month = budgetMonth(today, st.monthStart);
  // les 3 mois de budget d'avant : combien chaque catégorie y a dépensé, et dans combien de ces mois
  const months = [];
  for (let m = budgetMonth(shiftDay(month.start, -1), st.monthStart); months.length < 3; m = budgetMonth(shiftDay(m.start, -1), st.monthStart)) months.push(m);
  const first = spends.reduce((d, x) => (x.cur === cur && x.date < d ? x.date : d), '9999-12-31');
  const covered = months.filter(m => m.end >= first).length;
  // par catégorie exacte (own) et par famille (une principale reçoit aussi ce de ses sous-catégories) : mois par mois
  /** @type {Map<string, Set<number>>} */
  const seen = new Map(), seenOwn = new Map();
  /** @type {Map<string, number[]>} */
  const sum = new Map(), sumOwn = new Map();
  const add = (/** @type {Map<string, Set<number>>} */ sn, /** @type {Map<string, number[]>} */ sm, /** @type {string} */ k, /** @type {number} */ i, /** @type {number} */ a) => {
    sn.set(k, (sn.get(k) || new Set()).add(i));
    const by = sm.get(k) || [0, 0, 0];
    by[i] += a;
    sm.set(k, by);
  };
  // les dépenses prévues ne font pas l'habitude
  const planned = reservedOf(s);
  for (const x of spends) {
    if (x.cur !== cur || planned.has(x.id)) continue;
    const i = months.findIndex(m => x.date >= m.start && x.date <= m.end);
    if (i < 0) continue;
    add(seenOwn, sumOwn, x.categoryId, i, x.amount);
    add(seen, sum, x.categoryId, i, x.amount);
    if (x.top && x.top !== x.categoryId) add(seen, sum, x.top, i, x.amount);
  }
  /** @typedef {{ spent: number, average: number, habit: boolean }} Figures */
  /** @type {{ id: string, parent: string|null, budgets: BudgetStatus[], main: BudgetStatus|null, spent: number, average: number, habit: boolean, unusual: boolean, problem: boolean, own: Figures & { toPay: number }, covered: boolean, byParent: boolean, due: boolean, fam?: (Figures & { skip: Set<string>, toPay: number })|null }[]} */
  const out = [];
  // couverte : un budget commencé, dans la monnaie principale (un budget à venir ou d'une autre devise ne couvre rien)
  const budgeted = new Set(list.filter(x => x.budget.currency === cur && x.window.start <= today).map(x => x.budget.category));
  // tenues par une échéance du mois (D18) : ni habitude dans la Marge, ni « Plus que d'habitude »
  const dueCats = dueCategories(s, month.start, month.end);
  // ce que les opérations programmées de dépense prendront encore ce mois, par catégorie (les mêmes que Disponible retient :
  // budgetReport) : une habitude ne compte que ce qui les dépasse (2026-12-10, avec l'utilisateur : Internet, 15 000 F
  // programmés et 5 000 F de recharges d'habitude, perdait ses 5 000 F)
  /** @type {Map<string, number>} */
  const toPayBy = new Map();
  for (const d of duesOf(s, today, month.end)) {
    if (d.kind !== 'expense' || !d.category || d.currency !== cur || !drawsCurrent(s, d)) continue;
    toPayBy.set(d.category, (toPayBy.get(d.category) || 0) + d.amount);
  }
  for (const id of expenseOrder(s)) {
    if (id === UNTRACKED.expense) continue;
    const a = /** @type {Row} */ (s.accounts.get(id));
    // le plus court d'abord : c'est lui qui a un problème le premier (il ne dépasse jamais le plus long)
    // un budget en cours avant celui qui prend sa suite (2026-12-09 : « Commencer après » ne doit pas montrer le suivant)
    const budgets = list.filter(x => x.budget.category === id)
      .sort((p, q) => Number(p.window.start > today) - Number(q.window.start > today) || lengthOf(p.window) - lengthOf(q.window) || (p.window.end < q.window.end ? -1 : p.window.end > q.window.end ? 1 : 0));
    if (a.archived_at && !budgets.length) continue;
    const spent = spentIn(spends, { category: id, currency: cur }, month);
    // d'habitude : la médiane des mois couverts (les plus récents d'abord), un mois sans dépense compte pour 0
    const usualOf = (/** @type {Map<string, number[]>} */ sm) => (covered ? typical((sm.get(id) || [0, 0, 0]).slice(0, covered)) : 0);
    const average = usualOf(sum);
    const habit = average > 0 && (seen.get(id)?.size || 0) >= 2;
    const ownAvg = usualOf(sumOwn);
    const own = { spent: ownSpentIn(spends, { category: id, currency: cur }, month), average: ownAvg, habit: ownAvg > 0 && (seenOwn.get(id)?.size || 0) >= 2, toPay: toPayBy.get(id) || 0 };
    // couverte : un budget (le sien ou celui de sa principale) ; une opération programmée ne la couvre plus (2026-12-10) :
    // son habitude garde ce qui dépasse ce qui est programmé (toPay)
    const byParent = !!a.parent_id && budgeted.has(a.parent_id), due = dueCats.has(id);
    const isCovered = budgets.length > 0 || byParent;
    // « Plus que d'habitude » : seulement hors de tout budget (une sous-catégorie dans le budget de sa principale non)
    const unusual = !isCovered && own.habit && own.spent > own.average * UNUSUAL;
    out.push({ id, parent: a.parent_id || null, budgets, main: budgets.find(x => x.over) || budgets[0] || null, spent, average, habit, unusual,
      problem: unusual || budgets.some(x => x.over), own, covered: isCovered, byParent, due });
  }
  // l'habitude d'une catégorie principale (2026-12-10, avec l'utilisateur : Alimentation disait 200 F sur la page Habitudes et
  // 1 700 F sur sa page, et ses sous-catégories, trop rares une à une, n'étaient comptées nulle part) : toute sa famille,
  // sauf les sous-catégories tenues par leur propre budget (jamais deux fois). fam : ses chiffres ; skip : ces
  // sous-catégories ; toPay : ce que les opérations programmées de la famille prendront encore ce mois (revu le 2026-12-10 :
  // une opération programmée ne retire plus sa sous-catégorie, l'habitude garde ce qui la dépasse). Une sous-catégorie n'a
  // pas d'habitude à elle : elle compte dans celle de sa principale.
  for (const x of out) {
    if (x.parent) { x.fam = null; continue; }
    const held = out.filter(y => y.parent === x.id && y.budgets.length > 0);
    const by = (sum.get(x.id) || [0, 0, 0]).slice();
    for (const y of held) { const o = sumOwn.get(y.id) || [0, 0, 0]; for (let i = 0; i < 3; i++) by[i] -= o[i]; }
    const used = covered ? by.slice(0, covered) : [];
    const average = covered ? typical(used) : 0;
    const kept = out.filter(y => (y.id === x.id || y.parent === x.id) && !held.includes(y));
    x.fam = { spent: x.spent - held.reduce((n, y) => n + y.own.spent, 0), average, habit: average > 0 && used.filter(v => v > 0).length >= 2, skip: new Set(held.map(y => y.id)),
      toPay: kept.reduce((n, y) => n + y.own.toPay, 0) };
  }
  return out;
}

/**
 * Ce que tes habitudes vont encore prendre ce mois (2026-11-10, « Marge » = Disponible moins ça) : pour chaque catégorie
 * qu'aucun budget en cours ne couvre (ni le sien, ni celui de sa principale) et qui a une habitude, sa moyenne moins ce
 * qu'elle a déjà dépensé ce mois, jamais moins de zéro (ce qui dépasse l'habitude est déjà sorti de Disponible). Chaque
 * catégorie principale compte avec sa famille (fam, revu le 2026-12-10 avec l'utilisateur : ses sous-catégories, sauf
 * celles qu'un budget ou une échéance tient) ; une sous-catégorie compte dans sa principale, jamais deux fois. Sans
 * habitude, rien : on ne peut pas la deviner. Une estimation, pas un fait.
 * @param {{ parent?: string|null, covered?: boolean, budgets: unknown[], own?: { habit: boolean, average: number, spent: number, toPay?: number }, fam?: { habit: boolean, average: number, spent: number, toPay?: number }|null, habit: boolean, average: number, spent: number, toPay?: number }[]} board
 */
export const habitsLeft = board => board.reduce((n, x) => {
  // une catégorie principale, sur sa famille (fam, 2026-12-10) ; une sous-catégorie compte dans sa principale
  if (x.parent) return n;
  const f = x.fam || x.own || x;
  // ce qui dépasse aussi les opérations programmées encore à payer ce mois (toPay, déjà dans Disponible ; 2026-12-10)
  return n + (!(x.covered ?? x.budgets.length > 0) && f.habit ? Math.max(0, f.average - f.spent - (f.toPay || 0)) : 0);
}, 0);

/**
 * Les habitudes estimées jusqu'à l'horizon (2026-12-11, avec l'utilisateur : « Faire durer jusqu'au … », la Marge) : ce
 * mois, habitsLeft (ce qu'elles vont encore prendre) ; puis, pour chaque mois de budget suivant qui commence au plus tard
 * à l'horizon, les mêmes catégories (sans budget, avec une habitude : la même condition que habitsLeft) comptent leur
 * habitude d'un mois entier, moins ce que leurs opérations programmées prendront ce mois-là (comme toPay), jamais moins de
 * zéro ; un mois coupé par l'horizon compte au prorata de ses jours jusqu'à l'horizon (règle simple : la dépense
 * d'habitude se répartit également sur les jours du mois). Sans date choisie : habitsLeft seul.
 * @param {State} s @param {string} today @param {ReturnType<typeof categoryBoard>} [board]
 */
export function habitsUntil(s, today, board = categoryBoard(s, today)) {
  const st = settingsOf(s), cur = st.currency;
  const until = horizonOf(s, today);
  let n = habitsLeft(board);
  const month = budgetMonth(today, st.monthStart);
  if (until <= month.end) return n;
  const dues = duesOf(s, today, until).filter(d => d.kind === 'expense' && d.category && d.currency === cur && drawsCurrent(s, d) && d.date > month.end);
  const tops = board.filter(x => !x.parent && !x.covered && (x.fam || x.own || x).habit);
  let more = 0;
  for (let m = budgetMonth(shiftDay(month.end, 1), st.monthStart); m.start <= until; m = budgetMonth(shiftDay(m.end, 1), st.monthStart)) {
    const last = m.end < until ? m.end : until;
    const share = (daysBetween(m.start, last) + 1) / (daysBetween(m.start, m.end) + 1);
    for (const x of tops) {
      const f = /** @type {{ average: number, skip?: Set<string> }} */ (x.fam || x.own || x);
      // les opérations programmées de ce mois dans sa famille (sauf les sous-catégories tenues par leur budget)
      const toPay = dues.filter(d => d.date >= m.start && d.date <= m.end && (d.category === x.id || (parentOfIn(s)(/** @type {string} */ (d.category)) === x.id && !f.skip?.has(/** @type {string} */ (d.category)))))
        .reduce((k, d) => k + d.amount, 0);
      more += Math.max(0, f.average - toPay) * share;
    }
  }
  return n + Math.round(more);
}

/**
 * Les 3 périodes de même longueur juste avant une période, la plus récente d'abord (2026-11-27, avec l'utilisateur : un
 * budget se compare à d'habitude sur SA période). Une période de mois entiers (1, 3, 12…) recule du même nombre de mois (les mêmes
 * bornes que la répétition d'un budget, currentWindow), sinon du même nombre de jours.
 * @param {Span} w @param {number} [n]
 * @returns {{ start: string, end: string, days: number }[]}
 */
export function previousPeriods(w, n = 3) {
  let k = 0; // combien de mois entiers elle couvre (0 : pas un nombre de mois)
  for (let m = 1; m <= 24 && !k; m++) if (w.end === shiftDay(addMonths(w.start, m), -1)) k = m;
  const len = daysBetween(w.start, w.end) + 1;
  const out = [];
  for (let j = 1; j <= n; j++) {
    const start = k ? addMonths(w.start, -k * j) : shiftDay(w.start, -j * len);
    const end = k ? shiftDay(addMonths(w.start, -k * (j - 1)), -1) : shiftDay(start, len - 1);
    out.push({ start, end, days: daysBetween(start, end) + 1 });
  }
  return out;
}

/** Marge de « comme d'habitude » : un écart de 10 % de l'habitude au plus (définie dans pace.js). */
export { PACE_SAME };

/**
 * Où l'on en est face à d'habitude, au même stade de la période (2026-11-27, avec l'utilisateur) : habitPace sur les
 * dépenses (argent courant, dans la monnaie) que `match` retient, la période en cours face aux périodes d'avant que le
 * journal entier couvre (since : sa première dépense). Moins de 2 périodes couvertes : null, pas de repère.
 * usual : dépensé d'habitude au même jour ; now : dépensé ; diff : now − usual ; verdict : 'same' (écart d'au plus 10 %
 * de usual), 'above' ou 'below' ; values, tone, but : voir habitPace (2026-11-30, avec l'utilisateur : le ton et le « mais »).
 * @param {{ spends: Spend[], match: (x: Spend) => boolean, cur: string, today: string, current: Span, previous: { start: string, end: string, days: number }[], since: string, skip?: Set<string>|null }} o
 * @returns {{ now: number, usual: number, diff: number, verdict: 'same'|'above'|'below', months: number, values: { start: string, end: string, days: number, value: number }[], tone: 'same'|'soft'|'strong', but: 'less'|'more'|null }|null}
 */
export function paceOf({ spends, match, cur, today, current, previous, since, skip = null }) {
  const moves = spends.filter(x => x.cur === cur && match(x)).map(x => ({ id: x.id, type: 'expense', amount: x.amount, date: x.date }));
  const h = habitPace({ moves, today, current: { ...current, days: daysBetween(current.start, current.end) + 1 }, previous, since, skip });
  if (h.months < 2) return null;
  const diff = h.now - h.usual;
  return { now: h.now, usual: h.usual, diff, verdict: Math.abs(diff) <= h.usual * PACE_SAME ? 'same' : diff > 0 ? 'above' : 'below', months: h.months, values: h.values, tone: h.tone, but: h.but };
}

/** La première dépense du journal dans une monnaie (ce qui dit quelles périodes d'avant il couvre). @param {Spend[]} spends @param {string} cur */
const journalStart = (spends, cur) => spends.reduce((d, x) => (x.cur === cur && x.date < d ? x.date : d), '9999-12-31');

/**
 * Le repère d'un budget : sa période en cours face aux 3 d'avant, au même stade ; null s'il n'a pas commencé ou sans
 * historique ; skip : les dépenses prévues (elles ne font pas l'habitude).
 * @param {BudgetStatus} st @param {Spend[]} spends @param {string} today @param {string} since @param {Set<string>|null} [skip]
 */
export function budgetPace(st, spends, today, since, skip = null) {
  const b = st.budget;
  if (st.window.start > today) return null;
  // chaque mois (2026-12-01, avec l'utilisateur) : les mois de l'app d'avant, selon le début du mois réglé
  const previous = b.period === 'month' ? previousMonths(st.window, b.monthStart ?? 1) : previousPeriods(st.window);
  return paceOf({ spends, match: x => inFamily(x, b.category), cur: b.currency, today, current: st.window, previous, since, skip });
}

/**
 * Les n mois de l'app juste avant un mois, le plus récent d'abord (selon le début du mois réglé).
 * @param {Span} month @param {number|string} monthStart @param {number} [n]
 * @returns {{ start: string, end: string, days: number }[]}
 */
export function previousMonths(month, monthStart, n = 3) {
  const out = [];
  for (let m = budgetMonth(shiftDay(month.start, -1), monthStart); out.length < n; m = budgetMonth(shiftDay(m.start, -1), monthStart)) out.push({ ...m, days: daysBetween(m.start, m.end) + 1 });
  return out;
}

/**
 * Ce que montrent la page Budgets et Plan (2026-11-27, avec l'utilisateur : « d'habitude, à ce stade » ; remplace l'anneau et
 * la liste unique) :
 * - rows : une par catégorie qui a un budget (celui de board : main), les dépassés d'abord puis les plus entamés ; pace :
 *   son repère (paceOf) ou null ; over : dépassé ; bad : dépassé ou au-dessus de son habitude à ce stade ;
 * - watch : les catégories sans budget (la catégorie seule, own) ni échéance (covered) qui dépensent ce mois-ci au-dessus de
 *   leur habitude à ce stade, de plus de 10 % ET d'au moins le pas d'une proposition de la devise (upStepOf : pas de
 *   « 100 F de plus » pour 500 F de frais), du plus gros écart au plus petit ; spent : leur dépensé du mois.
 * @param {State} s @param {string} today
 */
export function budgetView(s, today) {
  const st = settingsOf(s), cur = st.currency;
  const spends = spendsOf(s);
  const since = journalStart(spends, cur);
  const skip = reservedOf(s);
  const board = categoryBoard(s, today);
  const used = (/** @type {{ main: BudgetStatus }} */ r) => r.main.spent / r.main.amount;
  const rows = board.flatMap(x => {
    const main = x.main;
    if (!main) return [];
    const pace = budgetPace(main, spends, today, since, skip);
    return [{ id: x.id, x, main, pace, over: main.over, bad: main.over || pace?.verdict === 'above' }];
  }).sort((p, q) => used(q) - used(p));
  const month = budgetMonth(today, st.monthStart);
  // « à surveiller » : les habitudes au-dessus de d'habitude à ce stade, celles de la page Habitudes (2026-12-10 : la même
  // base partout, la catégorie principale et sa famille)
  const watch = habitView(s, today).rows.filter(h => h.above).map(h => ({ id: h.id, x: h.x, pace: /** @type {any} */ (h.pace), spent: h.spent, usual: h.usual, above: true }));
  return { month, rows, watch, list: familyRows(rows) };
}

/**
 * Une ligne par famille (2026-12-10, avec l'utilisateur : voir Transport et Zem l'un sous l'autre, « majoritairement ce n'est
 * pas bien ») : quand une catégorie principale a un budget, ses sous-catégories budgétées ne font pas de ligne à elles — on
 * y descend depuis la page de la principale. Rien de grave (bad : dépassé ou au-dessus de d'habitude) : la principale seule ;
 * seule une sous-catégorie grave : elle, à la place de la principale (c'est elle qui demande l'attention) ; la principale
 * grave : la principale (elle englobe tout, la régler règle le reste). Une sous-catégorie dont la principale n'a pas de
 * budget garde sa ligne. L'ordre reçu est gardé.
 * @template {{ id: string, x: { parent: string|null }, bad: boolean }} R
 * @param {R[]} rows @returns {R[]}
 */
export function familyRows(rows) {
  const ids = new Set(rows.map(r => r.id));
  const out = [];
  for (const r of rows) {
    const p = r.x.parent;
    if (p && ids.has(p)) {
      // une sous-catégorie dont la principale a un budget : seulement si elle est grave et pas la principale
      const parent = /** @type {R} */ (rows.find(q => q.id === p));
      if (r.bad && !parent.bad) out.push(r);
      continue;
    }
    // une principale : cachée si l'une de ses sous-catégories grave la remplace (et qu'elle-même ne l'est pas)
    if (!r.bad && rows.some(q => q.x.parent === r.id && q.bad)) continue;
    out.push(r);
  }
  return out;
}

/**
 * Les habitudes (2026-12-09, avec l'utilisateur : leur page, celle qu'ouvre « Habitudes estimées › » de Plan) : les
 * catégories sans budget ni échéance (covered) où l'on dépense chaque mois (own.habit : 2 des 3 mois d'avant). Pour
 * chacune : usual, d'habitude par mois (la médiane, own.average) ; spent, déjà dépensé ce mois-ci ; left, ce qui ira
 * sans doute encore (usual − spent, jamais moins de 0 : leur somme est le total de Plan, habitsLeft) ; pace, le repère au
 * même stade du mois ; above, au-dessus de d'habitude à ce stade (même seuil que « à surveiller » : plus de 10 % et au
 * moins le pas d'une proposition). Celles au-dessus d'abord (du plus gros écart au plus petit), puis les plus grosses.
 * @param {State} s @param {string} today
 */
export function habitView(s, today) {
  const st = settingsOf(s), cur = st.currency;
  const spends = spendsOf(s);
  const since = journalStart(spends, cur);
  const skip = reservedOf(s);
  const board = categoryBoard(s, today);
  const month = budgetMonth(today, st.monthStart);
  const previous = previousMonths(month, st.monthStart);
  const need = upStepOf(cur);
  const rows = [];
  for (const x of board) {
    // une catégorie principale, sur sa famille sans ses sous-catégories tenues ailleurs (fam, 2026-12-10)
    const f = x.fam;
    if (x.parent || x.covered || !f || !f.habit) continue;
    const usual = f.average, spent = f.spent;
    const pace = spent ? paceOf({ spends, match: o => (o.categoryId === x.id || o.top === x.id) && !f.skip.has(o.categoryId), cur, today, current: month, previous, since, skip }) : null;
    const above = !!pace && pace.verdict === 'above' && pace.diff >= need;
    rows.push({ id: x.id, x, usual, spent, toPay: f.toPay, left: Math.max(0, usual - spent - f.toPay), pace, above });
  }
  rows.sort((p, q) => Number(q.above) - Number(p.above) || (p.above ? (q.pace?.diff || 0) - (p.pace?.diff || 0) : q.usual - p.usual));
  return { month, rows, total: rows.reduce((n, r) => n + r.left, 0) };
}

/**
 * Les lignes de la section Budgets de Plan, de la même vue que la page (2026-11-27, avec l'utilisateur) : ce qui va mal
 * d'abord (un budget dépassé du plus dépassé au moins, puis au-dessus de son habitude du plus fort au plus faible, puis
 * les catégories « à surveiller »), puis les autres budgets dans l'ordre de la page, jusqu'à max ; les budgets qui vont mal
 * sont toujours montrés.
 * @param {ReturnType<typeof budgetView>} v @param {number} max
 * @returns {({ kind: 'budget' } & ReturnType<typeof budgetView>['rows'][number] | { kind: 'watch' } & ReturnType<typeof budgetView>['watch'][number])[]}
 */
export function planRows(v, max) {
  const ratio = (/** @type {ReturnType<typeof budgetView>['rows'][number]} */ r) => (r.over ? 1e9 + r.main.spent / r.main.amount : r.pace && r.pace.usual > 0 ? r.pace.diff / r.pace.usual : 1e6);
  // une ligne par famille (familyRows, 2026-12-10)
  const rows = v.list || v.rows;
  const bad = rows.filter(r => r.bad).sort((p, q) => ratio(q) - ratio(p));
  const list = [
    ...bad.map(r => ({ kind: /** @type {const} */ ('budget'), ...r })),
    ...v.watch.map(w => ({ kind: /** @type {const} */ ('watch'), ...w })),
    ...rows.filter(r => !r.bad).map(r => ({ kind: /** @type {const} */ ('budget'), ...r })),
  ];
  return list.slice(0, Math.max(max, bad.length));
}

/**
 * Budgets de sous-catégories plus gros que celui de leur principale (2026-11-11 : on prévenait). Depuis le 2026-12-01
 * (avec l'utilisateur), les commandes le refusent ; il ne reste que des budgets d'avant. Pour chaque budget en cours d'une
 * principale, la somme des budgets en cours de ses sous-catégories de même rythme qui couvrent un même jour (montants de
 * la période en cours). La première principale concernée par cette catégorie (elle-même ou sa principale), ou null.
 * @param {State} s @param {string} today @param {string} categoryId
 * @returns {{ main: Budget, subs: number, amount: number }|null}
 */
export function subsOver(s, today, categoryId) {
  const top = s.accounts.get(categoryId)?.parent_id || categoryId;
  const all = budgetsOf(s).filter(b => currentWindow(b, today));
  const now = (/** @type {Budget} */ b) => periodAmount(b, /** @type {Span} */ (currentWindow(b, today)));
  for (const m of all.filter(b => b.category === top)) {
    const subs = all.filter(b => b.category !== top && s.accounts.get(b.category)?.parent_id === top && b.currency === m.currency && sameRhythm(b, m) && meet(b, m, today))
      .reduce((n, b) => n + now(b), 0);
    if (subs > now(m)) return { main: m, subs, amount: now(m) };
  }
  return null;
}

/**
 * Les budgets d'une catégorie pas encore finis à une date (en cours ou à venir).
 * @param {Budget[]} all @param {string} category @param {string} today
 */
export const liveBudgets = (all, category, today) => all.filter(b => b.category === category && (b.repeat || b.end >= today));

/**
 * Le rythme imposé à un nouveau budget de cette catégorie (2026-12-01, avec l'utilisateur : une principale et ses
 * sous-catégories ont la même base), ou null : une sous-catégorie prend celui du budget de sa principale ; une principale,
 * celui des budgets de ses sous-catégories (mixed : ils n'ont pas tous le même, refusé). start, end : ses dates
 * (chaque semaine : le début de la semaine en cours ; personnalisé : les mêmes dates). except : le budget qu'on modifie.
 * @param {State} s @param {string} categoryId @param {string} today @param {string|null} [except]
 * @returns {{ by: 'parent'|'subs', name: string, period: Period, start: string, end: string, mixed: boolean }|null}
 */
export function rhythmRule(s, categoryId, today, except = null) {
  const c = s.accounts.get(categoryId);
  if (!c) return null;
  const all = budgetsOf(s).filter(b => b.id !== except);
  const at = (/** @type {Budget} */ b) => {
    const w = currentWindow(b, today) || { start: b.start, end: b.end };
    return { period: b.period ?? null, start: b.period === 'custom' ? b.start : w.start, end: b.period === 'custom' ? b.end : w.end };
  };
  if (c.parent_id) {
    const p = liveBudgets(all, c.parent_id, today)[0];
    return p ? { by: 'parent', name: s.accounts.get(c.parent_id)?.name || '', ...at(p), mixed: false } : null;
  }
  const kids = all.filter(b => s.accounts.get(b.category)?.parent_id === c.id && (b.repeat || b.end >= today));
  if (!kids.length) return null;
  return { by: 'subs', name: c.name, ...at(kids[0]), mixed: kids.some(b => !sameRhythm(b, kids[0])) };
}

/**
 * Ce que fait une dépense qu'on saisit (2026-11-11, D4) : sur le budget le plus court de sa catégorie qui couvre sa date
 * (celui que montre Plan), sinon sur celui de sa principale (famille, 2026-11-11), sinon, à défaut de budget, sur son
 * habitude du mois, ou à défaut sur celle de sa principale (sa famille, 2026-11-12 : le même ordre que les budgets ;
 * name dit alors la principale) — le bout de la barre de l'habitude,
 * UNUSUAL × la moyenne). ratio : la part remplie après elle (0..1, plafonnée) ; over : elle fait dépasser (ou allume
 * « Plus que d'habitude ») ; by : de combien on dépasse alors. null : rien à dire (pas d'argent courant, autre devise,
 * ni budget ni habitude, ou une habitude hors du mois en cours). except : l'opération qu'on modifie (son ancien montant
 * ne compte plus). Montant 0 : où en est la catégorie avant la dépense. @param {State} s @param {string} today
 * @param {{ categoryId: string, accountId: string, amount: number, date: string, except?: string|null }} d
 * @returns {{ kind: 'budget'|'habit', ratio: number, over: boolean, by: number, name: string }|null}
 */
export function spendImpact(s, today, { categoryId, accountId, amount, date, except = null }) {
  const a = s.accounts.get(accountId);
  if (!isCurrent(a) || !categoryId || !(amount >= 0)) return null;
  const cur = /** @type {Row} */ (a).currency;
  const spends = spendsOf(s).filter(x => x.id !== except);
  const parent = s.accounts.get(categoryId)?.parent_id;
  const name = /** @type {Row} */ (s.accounts.get(categoryId))?.name || '';
  const mine = coveringBudget(s, categoryId, cur, date);
  if (mine) {
    const { b, w } = mine;
    const spent = spentIn(spends, b, w) + amount;
    const bname = /** @type {Row} */ (s.accounts.get(b.category))?.name || name;
    const total = periodAmount(b, w);
    return { kind: 'budget', ratio: Math.min(1, spent / total), over: spent > total, by: Math.max(0, spent - total), name: bname };
  }
  const st = settingsOf(s);
  const month = budgetMonth(today, st.monthStart);
  if (cur !== st.currency || date < month.start || date > month.end) return null;
  const board = categoryBoard(s, today);
  const x = board.find(y => y.id === categoryId);
  if (!x || x.budgets.length) return null;
  // son habitude, sinon celle de sa principale (sa famille), comme pour les budgets
  const p = !x.habit && parent ? board.find(y => y.id === parent) : null;
  const h = x.habit ? x : p && !p.budgets.length && p.habit ? p : null;
  if (!h) return null;
  const limit = h.average * UNUSUAL;
  const spent = spentIn(spends, { category: h.id, currency: cur }, month) + amount;
  const hname = h === x ? name : /** @type {Row} */ (s.accounts.get(h.id))?.name || name;
  return { kind: 'habit', ratio: Math.min(1, spent / limit), over: spent > limit, by: Math.max(0, spent - limit), name: hname };
}

/**
 * Le budget où compte une dépense à une date (2026-11-13) : le plus court de sa catégorie en cours à cette date, sinon
 * celui de sa principale — le même que la jauge de la saisie (spendImpact). @param {State} s @param {string} categoryId
 * @param {string} cur @param {string} date @returns {{ b: Budget, w: Span }|null}
 */
export function coveringBudget(s, categoryId, cur, date) {
  const covering = (/** @type {string} */ cat) => budgetsOf(s).filter(b => b.category === cat && b.currency === cur)
    .map(b => { const w = currentWindow(b, date); return w && w.start <= date && date <= w.end ? { b, w } : null; })
    .filter(x => !!x)
    .sort((p, q) => lengthOf(/** @type {any} */ (p).w) - lengthOf(/** @type {any} */ (q).w));
  const parent = s.accounts.get(categoryId)?.parent_id;
  let mine = covering(categoryId);
  if (!mine.length && parent) mine = covering(parent);
  return /** @type {{ b: Budget, w: Span }|null} */ (mine[0] || null);
}

/** Les opérations qui ont utilisé une dépense prévue (D17) : elles ne font pas l'habitude. @param {State} s @returns {Set<string>} */
export const reservedOf = s => new Set(reservesOf(s).flatMap(r => r.uses));
