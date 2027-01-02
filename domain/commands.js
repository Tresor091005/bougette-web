// Commandes : toute écriture métier passe par ici. decide(état, commande) valide avec les règles du domaine
// et renvoie les événements à enregistrer ; si la validation échoue, une DomainError est levée et rien n'est écrit.
import { CURRENCIES, GROUPS, currencyOf, shortDate, money, stepChoices } from './format.js';
import { KINDS, DEBT_KINDS, isDebtRow, DEFAULT_CATEGORIES, SETTING_KEYS, initialSettings, UNTRACKED } from './defaults.js';
import { canonical } from './canonical.js';
import { DUE, RES } from './words.js';
import { txLines, balanceLines, MOVE_KINDS, linesToMove } from './ledger.js';
import { linesOf, isWallet, cloneState, apply } from './projection.js';
import { shiftDay } from './pace.js';
import { settingsOf, draftOf, walletBalances, moveCount, entriesOn, currencyLockCount } from './queries.js';
import { checkChange, blocksNegative } from './rules.js';
import { isPositiveAmount, MAX_AMOUNT } from './money.js';
import { isCatalogIcon, migratedIcon, FALLBACK_ICON } from './catalog.js';
import { reservesOf, allocationOf } from './reserves.js';
import { budgetsOf, meet, currentWindow, budgetMonth, periodOfDates, periodAmount, sameRhythm, rhythmWords, cutStart, cutEnd, withCut, switchDay, resumable } from './budgets.js';
import { isMonthStart, byOptions } from './month-start.js';
import {
  scheduleById, isDateOf, isPending, reserveFor, adjustedOn, rootOf, EVERY, MAX_INTERVAL, MAX_PROMISED, datesOf, addDays, doneOf, handledDates, dateAfter, schedulesOf, indexAt, nthDate,
  chainOf, ownCount, continueAt, confirmRange, nextOpenDate, settledIn, nextPending, stopErases, movedOn, moveBounds, staleMoves, pendingIn,
  amountOn, isDebt, debtOf, promiseId, costId, addedBy, promisesOf,
} from './dues.js';

/** @typedef {import('./projection.js').State} State */
/** @typedef {import('./projection.js').Row} Row */
/** @typedef {import('./events.js').NewEvent} NewEvent */
/** @typedef {import('./queries.js').Draft} Draft */
/** @typedef {import('./ledger.js').Tx} Tx */
/** @typedef {{ today: string, newId: () => string }} Ctx */
/** @typedef {{ type: string, [k: string]: any }} Command */

export class DomainError extends Error {
  /** @param {string} message @param {string} [code] @param {any} [detail] */
  constructor(message, code = 'invalid', detail = null) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}
/** @param {string} msg @param {string} [code] @param {any} [detail] @returns {never} */
const fail = (msg, code, detail) => { throw new DomainError(msg, code, detail); };

// Refus qui reviennent : une même situation donne toujours le même message.
const M = {
  noWallet: 'Ce portefeuille n’existe pas.',
  noCategory: 'Cette catégorie n’existe pas.',
  noEntry: 'Cette opération n’existe pas.',
  noReserve: `${RES.This} n’existe pas.`,
  noBudget: 'Ce budget n’existe pas.',
  period: 'Choisis un rythme : chaque mois, chaque semaine ou personnalisé.',
  noDue: `${DUE.This} n’existe pas.`,
  tooBig: 'Ce montant est trop grand.',
  amount: 'Indique un montant.',
  badDate: 'Date illisible.',
  name: 'Donne-lui un nom.',
  walletName: 'Un portefeuille porte déjà ce nom.',
  to: 'Choisis le portefeuille de destination.',
  sameWallet: 'Choisis deux portefeuilles différents.',
  currency: 'Les deux portefeuilles doivent avoir la même devise.',
  pickCategory: 'Choisis une catégorie.',
  pickExpenseCat: 'Choisis une catégorie de dépenses.',
  closed: `${RES.This} est ${RES.adj('clos', 'close')}.`,
  badBalance: 'Ce solde n’est pas un montant lisible.',
  negative: 'Le solde ne peut pas être négatif.',
  ident: 'L’identifiant ne peut contenir que des lettres, des chiffres, des espaces et . - /',
  icon: 'Choisis une icône parmi celles proposées.',
  sameKind: 'Choisis une catégorie du même type.',
  twoLevels: 'Une sous-catégorie ne peut pas avoir de sous-catégories.',
  settled: `${DUE.This} est déjà réglé${DUE.e}.`,
  notDateOf: `Cette date n’est pas une date de ${DUE.this}.`,
  notPlanned: 'Cette opération n’est pas prévue.',
  typeFixed: `${DUE.A} garde son type : une dépense reste une dépense.`,
  catFixed: `${DUE.A} garde sa catégorie : pour une autre, modifie ${DUE.the}.`,
  times: 'Indique un nombre de fois.',
  dueDate: `Choisis la date de ${DUE.this}.`,
  idTaken: 'Identifiant déjà utilisé.',
  badColor: 'Couleur inconnue.',
  badCurrency: 'Devise inconnue.',
  badWalletKind: 'Type de portefeuille inconnu.',
  badCatKind: 'Type de catégorie inconnu.',
  badKind: 'Type d’opération inconnu.',
  badOrder: 'Ordre invalide.',
  noDebt: 'Cette personne n’est pas dans Prêts et dettes.',
  debtApart: 'Ce que vous vous devez se note dans Prêts et dettes.',
  future: 'Cette date n’est pas encore arrivée : choisis aujourd’hui ou avant.',
};
/** @param {string} name */
const archivedWallet = name => `Le portefeuille ${name} est archivé.`;
/** @param {string} name */
const archivedCat = name => `La catégorie ${name} est archivée.`;
/** @param {string} name */
const openReserves = name => `${name} a des ${RES.many} ouvert${RES.e}s : clos-les d’abord.`;
/** Une dépense refusée sur une épargne (D17). @param {string} name */
const savingsNoSpend = name => `${name} est une épargne : on n’y dépense pas. Passe par ${RES.a}, ou active « Permettre les dépenses » dans sa fiche.`;
/** Une catégorie qui n'est pas du type de l'opération. @param {string} kind */
const catOfKind = kind => (kind === 'income' ? 'Choisis une catégorie de revenus.' : M.pickExpenseCat);
/** Une date qui ne peut pas être passée (« La fin », « La première date »…). @param {string} what */
const notPast = what => `${what} ne peut pas être passée.`;

// une teinte (c1…c10, c0 l'ancien neutre) et, depuis le 2026-12-11, une de ses nuances (-1, -2, -4, -5 ; la teinte est -3)
const COLORS = /^c(10|[0-9])(-[1245])?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const IDENT = /^[\p{L}\p{N} .\-/]*$/u;
// texte saisi : sans caractères de contrôle, espaces resserrés
/** @param {any} v @param {number} max */
// tronqué par caractère entier (un emoji n'est jamais coupé en deux)
const clean = (v, max) => Array.from(String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim();
/** @param {string} d */
const validDate = d => DATE.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

/** @param {State} s @param {string} id */
function wallet(s, id) {
  const a = s.accounts.get(id);
  if (!a || a.kind !== 'wallet' || a.deleted_at) fail(M.noWallet, 'not_found');
  return a;
}
/** Un portefeuille à soi : pas quelqu'un de « Prêts et dettes » (D24), qui a ses propres commandes. @param {State} s @param {string} id */
function ownWallet(s, id) {
  const a = wallet(s, id);
  if (isDebtRow(a)) fail(M.noWallet, 'not_found');
  return a;
}
/** Quelqu'un à qui on prête ou à qui on doit (D24). @param {State} s @param {string} id */
function debtWallet(s, id) {
  const a = s.accounts.get(id);
  if (!a || !isDebtRow(a) || a.deleted_at) fail(M.noDebt, 'not_found');
  return a;
}
/** @param {State} s @param {string} id */
function category(s, id) {
  const a = s.accounts.get(id);
  if (!a || (a.kind !== 'expense' && a.kind !== 'income') || a.deleted_at) fail(M.noCategory, 'not_found');
  return a;
}
/** Sous-catégories non supprimées d'une catégorie. @param {State} s @param {string} id */
const childrenOf = (s, id) => [...s.accounts.values()].filter(a => a.parent_id === id && !a.deleted_at);
// Une catégorie qui change de groupe (« Ranger dans », ou « Non suivi » sortie d'une catégorie archivée) passe en dernier
// de son nouveau groupe : l'ordre est une suite unique par type (principales et sous-catégories mêlées), garder sa place
// d'avant la poserait n'importe où parmi ses nouvelles voisines.
/** @param {State} s @param {string} kind @param {string} id */
const toEnd = (s, kind, id) => {
  const ids = [...s.accounts.values()].filter(a => a.kind === kind && a.id !== id)
    .sort((a, b) => a.sort - b.sort || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map(a => a.id);
  return { type: 'category.reordered', payload: { type: kind, ids: [...ids, id] } };
};
/** @param {State} s @param {string} id */
function entry(s, id) {
  const e = s.entries.get(id);
  if (!e) fail(M.noEntry, 'not_found');
  return e;
}
/** @param {State} s @param {string} kind @param {string} name @param {string|null} except */
function nameTaken(s, kind, name, except) {
  const n = name.toLowerCase();
  return [...s.accounts.values()].find(a => a.kind === kind && !a.deleted_at && a.id !== except && a.name.toLowerCase() === n) || null;
}
/** Le nom d'un portefeuille ou de quelqu'un (D24) : un seul à la fois, les deux confondus (« Espèces → Koffi » reste clair). @param {State} s @param {any} v @param {string|null} except */
function walletName(s, v, except) {
  const name = clean(v, 28);
  if (!name) fail(M.name, 'name');
  const o = nameTaken(s, 'wallet', name, except);
  if (o) fail(isDebtRow(o) ? `« ${o.name} » est déjà dans Prêts et dettes.` : M.walletName, 'name');
  return name;
}

/**
 * Un nom de catégorie est unique dans son type (dépenses ou revenus), principales et sous-catégories confondues
 * (2026-11-10) : le nom seul suffit partout, sans « Transport › ». Message de refus, ou null si le nom est libre.
 * @param {State} s @param {string} kind @param {string} name @param {string|null} except
 */
function catNameTaken(s, kind, name, except) {
  const n = name.toLowerCase();
  const o = [...s.accounts.values()].find(a => a.kind === kind && !a.deleted_at && !a.archived_at && a.id !== except
    && a.name.toLowerCase() === n);
  if (!o) return null;
  const p = o.parent_id ? s.accounts.get(o.parent_id) : null;
  return p ? `« ${o.name} » existe déjà, dans « ${p.name} ».` : `Une catégorie « ${o.name} » existe déjà.`;
}

/**
 * Message lisible pour un solde qui deviendrait négatif.
 * @param {State} s
 * @param {import('./rules.js').BalanceProblem} chk
 */
function negativeMessage(s, chk) {
  const name = s.accounts.get(chk.accountId)?.name || '?';
  if (chk.kind === 'past') return `Le ${shortDate(chk.date)}, ${name} passerait sous zéro.`;
  if (chk.kind === 'already') return `${name} est déjà dans le négatif.`;
  return `Il n’y a pas assez dans ${name}.`;
}
/** @param {State} s @param {Draft|null} oldD @param {Draft|null} newD */
function guardBalance(s, oldD, newD) {
  const chk = checkChange(s, oldD, newD);
  if (chk) fail(negativeMessage(s, chk), 'negative', chk);
}

/**
 * Réglages d'épargne d'un portefeuille (D17) : genre (épargne, choisi à la création, figé), « Permettre les dépenses », objectif (montant,
 * date facultative) et rôle « Fonds d'urgence » (un seul portefeuille à la fois). Rend les colonnes changées et les
 * événements à émettre avant (le fonds d'urgence retiré à l'ancien porteur).
 * @param {State} s @param {Row|null} w portefeuille existant, ou null à la création
 * @param {Record<string, any>} c @param {Ctx} ctx
 * @returns {{ ch: Record<string, any>, before: NewEvent[] }}
 */
function savingsChanges(s, w, c, ctx) {
  /** @type {Record<string, any>} */
  const ch = {};
  /** @type {NewEvent[]} */
  const before = [];
  const cur = { savings: !!w?.savings, spend_ok: !!w?.spend_ok, goal_amount: w?.goal_amount ?? null, goal_on: w?.goal_on ?? null, emergency: !!w?.emergency };
  // le genre (courant ou épargne) se choisit à la création et ne change plus (2026-11-10, D17)
  if (w && 'savings' in c && !!c.savings !== cur.savings) fail(`${w.name} reste ${cur.savings ? 'une épargne' : 'un portefeuille courant'} : crée un autre portefeuille.`, 'kind_locked');
  const savings = 'savings' in c ? !!c.savings : cur.savings;
  if (savings !== cur.savings) ch.savings = savings;
  if (!savings) {
    if (w && cur.savings && reservesOf(s, { wallet: w.id, open: true }).length) fail(openReserves(w.name), 'reserves');
    // plus une épargne : ses réglages d'épargne partent avec
    if ('spendOk' in c && c.spendOk || 'emergency' in c && c.emergency || c.goal) fail('Ce réglage est réservé aux portefeuilles d’épargne.', 'savings');
    if (cur.spend_ok) ch.spend_ok = false;
    if (cur.emergency) ch.emergency = false;
    if (cur.goal_amount != null) { ch.goal_amount = null; ch.goal_on = null; }
    return { ch, before };
  }
  if ('spendOk' in c && !!c.spendOk !== cur.spend_ok) ch.spend_ok = !!c.spendOk;
  if ('goal' in c) {
    const g = c.goal;
    if (g == null) {
      if (cur.goal_amount != null) { ch.goal_amount = null; ch.goal_on = null; }
    } else {
      if (Number.isSafeInteger(g.amount) && g.amount > MAX_AMOUNT) fail(M.tooBig, 'goal');
      if (!isPositiveAmount(g.amount)) fail('Indique le montant de l’objectif.', 'goal');
      const on = g.on || null;
      if (on !== null && !validDate(on)) fail(M.badDate, 'goal_date');
      if (on !== null && on !== cur.goal_on && on < ctx.today) fail(notPast('La date de l’objectif'), 'goal_date');
      // une épargne a des réserves ou un objectif, pas les deux (2026-11-20, avec l'utilisateur : deux calculs se
      // contredisaient) ; un ancien objectif posé avant ses réserves peut rester tel quel (il n'est plus suivi)
      if (w && (g.amount !== cur.goal_amount || on !== cur.goal_on) && reservesOf(s, { wallet: w.id, open: true }).length) fail(`${w.name} a des ${RES.many} : un objectif va dans une autre épargne.`, 'goal_reserves');
      if (g.amount !== cur.goal_amount) ch.goal_amount = g.amount;
      if (on !== cur.goal_on) ch.goal_on = on;
    }
  }
  if ('emergency' in c && !!c.emergency !== cur.emergency) {
    // un seul fonds d'urgence : tant qu'un portefeuille porte ce rôle, aucun autre ne le prend (le retirer d'abord)
    const holder = c.emergency ? [...s.accounts.values()].find(a => a.kind === 'wallet' && a.emergency && !a.deleted_at && a.id !== w?.id) : null;
    if (holder) fail(`${holder.name} est déjà ton fonds d’urgence.`, 'emergency_taken');
    // le fonds d'urgence est de l'argent libre pour les coups durs : pas de réserve dedans (2026-11-10)
    if (c.emergency && w && reservesOf(s, { wallet: w.id, open: true }).length) fail(`${w.name} a des ${RES.many} : il ne peut pas être ton fonds d’urgence.`, 'emergency_reserves');
    ch.emergency = !!c.emergency;
  }
  return { ch, before };
}

/**
 * Brouillon d'écriture d'après une opération de l'interface (contrôles de cohérence compris).
 * @param {State} s
 * @param {string} id
 * @param {Tx} tx
 * @param {Ctx} ctx
 * @param {Row|null} old écriture modifiée (les portefeuilles / catégories archivés qu'elle utilisait restent permis)
 * @returns {Draft}
 */
function moveDraft(s, id, tx, ctx, old) {
  if (!MOVE_KINDS.includes(tx.type)) fail(M.badKind);
  if (Number.isSafeInteger(tx.amount) && tx.amount > MAX_AMOUNT) fail(M.tooBig, 'amount');
  if (!isPositiveAmount(tx.amount)) fail(M.amount, 'amount');
  if (!validDate(tx.date)) fail(M.badDate, 'date');
  const oldLines = old ? linesOf(s, old.id) : [];
  const usedBefore = (/** @type {string} */ acc) => oldLines.some(l => l.account === acc);
  const w = wallet(s, tx.accountId);
  if (w.archived_at && !usedBefore(w.id)) fail(archivedWallet(w.name), 'archived');
  if (tx.type === 'transfer') {
    if (!tx.toAccountId) fail(M.to, 'to');
    if (tx.toAccountId === tx.accountId) fail(M.sameWallet, 'same_wallet');
    const t = wallet(s, tx.toAccountId);
    if (t.archived_at && !usedBefore(t.id)) fail(archivedWallet(t.name), 'archived');
    if (t.currency !== w.currency) fail(M.currency, 'currency');
    if (isDebtRow(w) && isDebtRow(t)) fail('Choisis un de tes portefeuilles.', 'same_wallet');
  } else {
    // épargne (D17) : pas de dépense directe, sauf « Permettre les dépenses » (une ancienne dépense reste modifiable)
    // une dépense qui utilise une réserve de ce portefeuille est toujours permise (utiliser une réserve = la dépenser)
    const viaReserve = tx.type === 'expense' && tx.reserve && reservesOf(s).some(r => r.id === tx.reserve && r.wallet === w.id && !r.closed);
    if (tx.type === 'expense' && w.savings && !w.spend_ok && !w.emergency && !usedBefore(w.id) && !viaReserve) fail(savingsNoSpend(w.name), 'savings');
    if (!tx.categoryId) fail(M.pickCategory, 'category');
    const c = category(s, tx.categoryId);
    if (c.kind !== tx.type) fail(catOfKind(tx.type), 'category');
    if (c.archived_at && !usedBefore(c.id)) fail(archivedCat(c.name), 'archived');
  }
  if (!tx.planned && tx.date > ctx.today) fail(M.future, 'future');
  return { id, kind: tx.type, occurred_on: tx.date, status: tx.planned ? 'planned' : 'posted', note: clean(tx.note, 120), lines: txLines(tx, w.currency) };
}

/**
 * Écriture de solde de départ (non annulée) d'un portefeuille, ou null.
 * @param {State} s
 * @param {string} walletId
 */
function openingOf(s, walletId) {
  for (const e of s.entries.values()) {
    if (e.kind === 'opening' && e.status !== 'void' && linesOf(s, e.id).some(l => l.account === walletId)) return e;
  }
  return null;
}

/**
 * Événements pour fixer le solde de départ d'un portefeuille à `amount`.
 * @param {State} s @param {Row} w @param {number} amount @param {Ctx} ctx
 * @returns {{ events: NewEvent[], oldD: Draft|null, newD: Draft|null }}
 */
function openingEvents(s, w, amount, ctx) {
  const op = openingOf(s, w.id);
  const lines = balanceLines(w.id, amount, w.currency);
  if (op) {
    const oldD = draftOf(s, op);
    if (!amount) return { events: [{ type: 'entry.voided', payload: { id: op.id, reason: 'solde de départ retiré' } }], oldD, newD: null };
    return { events: [{ type: 'entry.amended', payload: { id: op.id, changes: { lines } } }], oldD, newD: { ...oldD, lines } };
  }
  if (!amount) return { events: [], oldD: null, newD: null };
  const id = ctx.newId();
  const newD = { id, kind: 'opening', occurred_on: ctx.today, status: 'posted', note: '', lines };
  return { events: [{ type: 'entry.recorded', payload: { id, kind: 'opening', occurred_on: ctx.today, status: 'posted', note: '', lines } }], oldD: null, newD };
}

/** @param {any} fmt */
function validFmt(fmt) {
  return fmt && typeof fmt === 'object' && fmt.group in GROUPS && [0, 1, 2].includes(fmt.dec) && ['short', 'long', 'code'].includes(fmt.sym) && ['before', 'after'].includes(fmt.pos);
}
/** @type {Record<string, (v: any) => boolean>} */
const SETTING_CHECK = {
  currency: v => CURRENCIES.some(c => c.code === v),
  fmt: validFmt,
  blockNegative: v => typeof v === 'boolean',
  balancesSet: v => typeof v === 'boolean',
  monthStart: v => isMonthStart(v),
  theme: v => ['auto', 'light', 'dark'].includes(v),
  discreet: v => typeof v === 'boolean', // mode discret retiré le 2026-11-21 : gardé lisible (anciens journaux), plus lu
  haptics: v => typeof v === 'boolean',
  onboarded: v => typeof v === 'boolean',
  showVoided: v => typeof v === 'boolean',
  // « Faire durer jusqu'au … » (2026-12-11, avec l'utilisateur) : une date, ou null (la fin du mois)
  holdUntil: v => v === null || (typeof v === 'string' && validDate(v)),
  // arrondi des estimations par devise : un des pas proposés pour elle (D0)
  steps: v => !!v && typeof v === 'object' && !Array.isArray(v)
    && Object.entries(v).every(([code, n]) => CURRENCIES.some(c => c.code === code) && stepChoices(code).includes(/** @type {number} */ (n))),
};

/** @type {Record<string, (s: State, c: Command, ctx: Ctx) => NewEvent[]>} */
const DECIDERS = {
  // Premier lancement : réglages et catégories par défaut. Aucun portefeuille : l'utilisateur crée les siens (D10).
  // (les catégories sont des comptes du grand livre : s.accounts n'est jamais vide après un setup)
  setup(s, { currency }) {
    if (s.accounts.size) fail('Bougette est déjà prête.');
    const cur = SETTING_CHECK.currency(currency) ? currency : 'XOF';
    const { onboarded, ...changes } = initialSettings(cur);
    return [
      { type: 'settings.changed', payload: { changes } },
      ...DEFAULT_CATEGORIES.map(c => ({ type: 'category.created', payload: { id: c.id, type: c.type, name: c.name, icon: c.icon, emoji: null, color: c.color, ...(c.parent ? { parent: c.parent } : {}) } })),
    ];
  },

  'settings.change'(s, { changes }) {
    const cur = settingsOf(s);
    /** @type {Record<string, any>} */
    const out = {};
    /** @type {NewEvent[]} */
    const events = [];
    for (const k of Object.keys(changes || {})) {
      if (!SETTING_KEYS.includes(k)) fail(`Réglage inconnu : ${k}`);
      const v = changes[k];
      if (!SETTING_CHECK[k](v)) fail(`Valeur invalide pour ${k}`);
      if (canonical(v) === canonical(/** @type {any} */ (cur)[k])) continue;
      if (k === 'onboarded' && v === true) events.push({ type: 'app.onboarded', payload: {} });
      else out[k] = v;
    }
    if (Object.keys(out).length) events.unshift({ type: 'settings.changed', payload: { changes: out } });
    return events;
  },

  'wallet.create'(s, c, ctx) {
    const name = walletName(s, c.name, null);
    const subtype = KINDS.includes(c.subtype) ? c.subtype : fail(M.badWalletKind);
    const currency = SETTING_CHECK.currency(c.currency) ? c.currency : fail(M.badCurrency);
    const identifier = subtype === 'cash' ? '' : clean(c.identifier, 34);
    if (!IDENT.test(identifier)) fail(M.ident, 'ident');
    if (c.color != null && !COLORS.test(c.color)) fail(M.badColor);
    const balance = c.balance || 0;
    if (!Number.isSafeInteger(balance)) fail(M.badBalance, 'balance');
    if (balance < 0 && settingsOf(s).blockNegative && !c.allow_negative) fail(M.negative, 'negative');
    const id = c.id || ctx.newId();
    if (s.accounts.has(id)) fail(M.idTaken);
    // hors du total (D11), épargne (D17) : champs écrits seulement quand ils sont posés (un portefeuille ordinaire garde
    // l'événement d'avant)
    const sv = savingsChanges(s, null, c, ctx);
    const extra = Object.fromEntries(Object.entries(sv.ch).filter(([, v]) => v !== false && v !== null));
    /** @type {NewEvent[]} */
    const events = [...sv.before, { type: 'wallet.created', payload: { id, name, subtype, currency, identifier, color: c.color ?? null, allow_negative: !!c.allow_negative, ...(c.excluded ? { off_total: true } : {}), ...extra } }];
    if (balance) {
      events.push({ type: 'entry.recorded', payload: { id: ctx.newId(), kind: 'opening', occurred_on: ctx.today, status: 'posted', note: '', lines: balanceLines(id, balance, currency) } });
      if (!settingsOf(s).balancesSet) events.push({ type: 'settings.changed', payload: { changes: { balancesSet: true } } });
    }
    return events;
  },

  'wallet.update'(s, { id, changes = {} }, ctx) {
    const w = ownWallet(s, id);
    /** @type {Record<string, any>} */
    const ch = {};
    /** @type {NewEvent[]} */
    const events = [];
    if ('name' in changes) {
      const name = walletName(s, changes.name, id);
      if (name !== w.name) ch.name = name;
    }
    const subtype = 'kind' in changes ? changes.kind : changes.subtype;
    if (subtype !== undefined) {
      if (!KINDS.includes(subtype)) fail(M.badWalletKind);
      if (subtype !== w.subtype) ch.subtype = subtype;
    }
    const identIn = 'ident' in changes ? changes.ident : changes.identifier;
    if (identIn !== undefined || ch.subtype === 'cash') {
      const identifier = (ch.subtype || w.subtype) === 'cash' ? '' : clean(identIn ?? w.identifier, 34);
      if (!IDENT.test(identifier)) fail(M.ident, 'ident');
      if (identifier !== (w.identifier || '')) ch.identifier = identifier;
    }
    if ('color' in changes) {
      const color = changes.color || null;
      if (color != null && !COLORS.test(color)) fail(M.badColor);
      if (color !== w.color) ch.color = color;
    }
    const allow = 'allowNegative' in changes ? changes.allowNegative : changes.allow_negative;
    if (allow !== undefined && !!allow !== !!w.allow_negative) ch.allow_negative = !!allow;
    // « Compter dans le total » (D11) : excluded = hors du total
    if ('excluded' in changes && !!changes.excluded !== !!w.off_total) ch.off_total = !!changes.excluded;
    const sv = savingsChanges(s, w, changes, ctx);
    Object.assign(ch, sv.ch);
    events.push(...sv.before);
    if (changes.currency !== undefined && changes.currency !== w.currency) {
      if (!SETTING_CHECK.currency(changes.currency)) fail(M.badCurrency);
      // la devise ne change plus dès qu'une écriture autre que le solde de départ le touche, même supprimée
      // (ses montants changeraient de valeur, et la rétablir mélangerait deux devises)
      if (currencyLockCount(s, id)) fail('Ce portefeuille a des opérations : sa devise ne change plus.', 'currency_locked');
      // ni sous une échéance (D18) : ses montants sont dans l'ancienne devise
      if (schedulesOf(s).some(x => x.wallet === id || x.to === id)) fail(`Des ${DUE.many} utilisent ce portefeuille : sa devise ne change pas.`, 'currency_locked');
      ch.currency = changes.currency;
    }
    if (Object.keys(ch).length) events.push({ type: 'wallet.updated', payload: { id, changes: ch } });
    if (ch.currency) {
      // le solde de départ garde le même nombre affiché (5 000 F → 5 000,00 €), arrondi si la nouvelle devise a moins
      // de décimales
      const op = openingOf(s, id);
      const amount = op ? linesOf(s, op.id).find(l => l.account === id)?.amount || 0 : 0;
      const scaled = Math.round(amount * 10 ** (currencyOf(ch.currency).dec - currencyOf(w.currency).dec));
      if (op) events.push({ type: 'entry.amended', payload: { id: op.id, changes: { lines: balanceLines(id, scaled, ch.currency) } } });
    }
    if ('archived' in changes && !!changes.archived !== !!w.archived_at) {
      if (changes.archived && reservesOf(s, { wallet: id, open: true }).length) fail(openReserves(w.name), 'reserves');
      events.push({ type: changes.archived ? 'wallet.archived' : 'wallet.restored', payload: { id } });
    }
    return events;
  },

  'wallet.reorder'(s, { ids }) {
    if (!Array.isArray(ids)) fail(M.badOrder);
    ids.forEach(id => wallet(s, id));
    return [{ type: 'wallet.reordered', payload: { ids } }];
  },

  // Sans opération seulement. Son solde de départ et ses corrections sont annulés d'abord : le montant quitte
  // les totaux par une écriture visible dans le journal, pas en silence.
  'wallet.delete'(s, { id }) {
    const w = ownWallet(s, id);
    if (moveCount(s, id)) fail(`${w.name} a des opérations : archive-le plutôt.`, 'used');
    if (reservesOf(s, { wallet: id, open: true }).length) fail(openReserves(w.name), 'reserves');
    const live = entriesOn(s, id).filter(e => e.status !== 'void');
    return [
      ...live.map(e => ({ type: 'entry.voided', payload: { id: e.id, reason: 'portefeuille supprimé' } })),
      { type: 'wallet.deleted', payload: { id } },
    ];
  },

  // Solde de départ : écriture opening contre « Solde initial ».
  'wallet.setOpening'(s, { id, amount }, ctx) {
    const w = ownWallet(s, id);
    if (!Number.isSafeInteger(amount)) fail(M.badBalance);
    if (Math.abs(amount) > MAX_AMOUNT) fail('Ce solde est trop grand.');
    const { events, oldD, newD } = openingEvents(s, w, amount, ctx);
    guardBalance(s, oldD, newD);
    return events;
  },

  // Vérifier un portefeuille (D9) : actual = ce qu'il y a vraiment dessus. Sans autre opération que son solde de départ,
  // c'est ce solde qui est corrigé (une erreur à la création n'est pas un écart). Sinon, l'écart avec le solde de l'app
  // devient une opération ordinaire de catégorie « Non suivi » (dépense si l'argent manque, entrée s'il y en a plus),
  // datée du jour, modifiable ensuite comme toute opération ; la catégorie se crée la première fois, se rétablit si elle
  // a été archivée ou supprimée, et redevient principale si sa catégorie parente n'est plus active. Avec ou sans écart,
  // la vérification est notée (date de la dernière).
  'wallet.check'(s, { id, actual }, ctx) {
    const w = ownWallet(s, id);
    if (w.archived_at) fail(archivedWallet(w.name));
    if (!Number.isSafeInteger(actual)) fail(M.badBalance, 'balance');
    const current = walletBalances(s)[id] || 0;
    /** @type {NewEvent[]} */
    const events = [];
    const others = [...s.entries.values()].some(e => e.status !== 'void' && e.kind !== 'opening' && linesOf(s, e.id).some(l => l.account === id));
    if (actual !== current && !others) {
      if (actual < 0 && blocksNegative(s, id)) fail(M.negative, 'negative');
      const op = openingOf(s, id);
      const opening = op ? linesOf(s, op.id).find(l => l.account === id)?.amount || 0 : 0;
      const r = openingEvents(s, w, opening + actual - current, ctx);
      guardBalance(s, r.oldD, r.newD);
      events.push(...r.events);
    } else if (actual !== current) {
      if (actual < 0 && blocksNegative(s, id)) fail(M.negative, 'negative');
      const type = actual < current ? 'expense' : 'income';
      const cid = UNTRACKED[type];
      const c = s.accounts.get(cid);
      if (!c) events.push({ type: 'category.created', payload: { id: cid, type, name: 'Non suivi', icon: 'question', emoji: null, color: 'c0' } });
      else {
        if (c.kind !== type) fail('Catégorie « Non suivi » illisible.');
        if (c.deleted_at) events.push({ type: 'category.undeleted', payload: { id: cid } });
        if (c.archived_at) events.push({ type: 'category.restored', payload: { id: cid } });
        const p = c.parent_id ? s.accounts.get(c.parent_id) : null;
        if (p && (p.deleted_at || p.archived_at)) events.push({ type: 'category.updated', payload: { id: cid, changes: { parent: null } } }, toEnd(s, type, cid));
      }
      const eid = ctx.newId();
      const tx = { type, amount: Math.abs(actual - current), accountId: id, categoryId: cid, date: ctx.today, note: 'Écart constaté en vérifiant le solde', planned: false };
      const d = { id: eid, kind: type, occurred_on: ctx.today, status: 'posted', note: tx.note, lines: txLines(tx, w.currency) };
      guardBalance(s, null, d);
      events.push({ type: 'entry.recorded', payload: { id: eid, kind: d.kind, occurred_on: d.occurred_on, status: d.status, note: d.note, lines: d.lines } });
    }
    events.push({ type: 'wallet.checked', payload: { id } });
    return events;
  },

  // catType : « expense » ou « income » (le champ type désigne la commande elle-même)
  'category.create'(s, c, ctx) {
    if (c.catType !== 'expense' && c.catType !== 'income') fail(M.badCatKind);
    const name = clean(c.name, 28);
    if (!name) fail(M.name, 'name');
    if (c.color != null && !COLORS.test(c.color)) fail(M.badColor);
    if (c.emoji) fail(M.icon, 'icon');
    const icon = c.icon || FALLBACK_ICON;
    if (!isCatalogIcon(icon)) fail(M.icon, 'icon');
    // sous-catégorie : dans une catégorie principale du même type, encore active (deux niveaux seulement) ;
    // elle prend la teinte de sa catégorie
    let parent = null;
    if (c.parent) {
      parent = category(s, c.parent);
      if (parent.kind !== c.catType) fail(M.sameKind);
      if (parent.parent_id) fail(M.twoLevels);
      if (parent.archived_at) fail(archivedCat(parent.name));
    }
    const id = c.id || ctx.newId();
    if (s.accounts.has(id)) fail(M.idTaken);
    const taken = catNameTaken(s, c.catType, name, null);
    if (taken) fail(taken, 'name');
    const color = parent ? parent.color : c.color || 'c1';
    return [{ type: 'category.created', payload: { id, type: c.catType, name, icon, emoji: null, color, ...(parent ? { parent: parent.id } : {}) } }];
  },

  'category.update'(s, { id, changes = {} }) {
    const c = category(s, id);
    /** @type {Record<string, any>} */
    const ch = {};
    if ('name' in changes) {
      const name = clean(changes.name, 28);
      if (!name) fail(M.name, 'name');
      if (name !== c.name) ch.name = name;
    }
    for (const k of ['icon', 'emoji', 'color']) {
      if (!(k in changes)) continue;
      const v = changes[k] || null;
      if (k === 'color' && v != null && !COLORS.test(v)) fail(M.badColor);
      if (k === 'icon' && !isCatalogIcon(v)) fail(M.icon, 'icon');
      // un emoji peut seulement être retiré (D7 : plus d'emoji)
      if (k === 'emoji' && v != null) fail(M.icon, 'icon');
      if (v !== (c[k] ?? null)) ch[k] = v;
    }
    // choisir une icône remplace l'emoji d'avant
    if (ch.icon && c.emoji && !('emoji' in ch)) ch.emoji = null;
    // ranger ailleurs (fiche unique) : parent = une catégorie principale du même type, ou null (devient principale).
    // Deux niveaux seulement : une catégorie qui a des sous-catégories reste principale. Son budget la suit (devenue
    // sous-catégorie, il ne compte plus qu'elle ; ses dépenses comptent aussi dans le budget de sa nouvelle principale).
    // Une sous-catégorie prend la teinte de sa catégorie.
    if ('parent' in changes && (changes.parent || null) !== (c.parent_id || null)) {
      const to = changes.parent || null;
      if (to) {
        if (to === id) fail('Une catégorie ne peut pas se ranger dans elle-même.');
        const p = category(s, to);
        if (p.kind !== c.kind) fail(M.sameKind);
        if (p.parent_id) fail(M.twoLevels);
        if (p.archived_at) fail(archivedCat(p.name));
        if ([...s.accounts.values()].some(a => a.parent_id === id && !a.deleted_at)) fail(`« ${c.name} » a des sous-catégories : elle reste une catégorie principale.`);
        if (p.color !== (ch.color ?? c.color)) ch.color = p.color;
      }
      ch.parent = to;
    }
    // nom en double dans le type, après renommage ou en sortant des archives
    const restore = 'archived' in changes && !changes.archived && !!c.archived_at;
    if ('name' in ch || restore) {
      const taken = catNameTaken(s, c.kind, ch.name ?? c.name, id);
      if (taken) fail(taken, 'name');
    }
    /** @type {NewEvent[]} */
    const events = [];
    if (Object.keys(ch).length) events.push({ type: 'category.updated', payload: { id, changes: ch } });
    if ('parent' in ch) events.push(toEnd(s, c.kind, id));
    if ('archived' in changes && !!changes.archived !== !!c.archived_at) events.push({ type: changes.archived ? 'category.archived' : 'category.restored', payload: { id } });
    return events;
  },

  // Migration D7 (au démarrage) : chaque emoji, ou ancienne icône hors catalogue, devient l'icône Phosphor la plus
  // proche (sinon dots-three). Rien d'autre ne change. Idempotente : une fois faite, elle ne produit plus d'événement.
  'category.migrateIcons'(s) {
    /** @type {NewEvent[]} */
    const events = [];
    for (const a of [...s.accounts.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))) {
      if ((a.kind !== 'expense' && a.kind !== 'income') || a.deleted_at) continue;
      if (!a.emoji && isCatalogIcon(a.icon)) continue;
      /** @type {Record<string, any>} */
      const changes = {};
      const icon = migratedIcon(a);
      if (icon !== a.icon) changes.icon = icon;
      if (a.emoji) changes.emoji = null;
      events.push({ type: 'category.updated', payload: { id: a.id, changes } });
    }
    return events;
  },

  'category.reorder'(s, { catType, ids }) {
    if (catType !== 'expense' && catType !== 'income') fail(M.badCatKind);
    if (!Array.isArray(ids)) fail(M.badOrder);
    ids.forEach(id => { if (category(s, id).kind !== catType) fail('Catégorie d’un autre type.'); });
    return [{ type: 'category.reordered', payload: { type: catType, ids } }];
  },

  // Supprimer : seulement une catégorie sans sous-catégorie ni opération ; sinon on l'archive (le journal reste entier,
  // aucune opération n'est déplacée).
  'category.delete'(s, { id }) {
    const c = category(s, id);
    if (childrenOf(s, id).length) fail('Cette catégorie a des sous-catégories : supprime-les ou archive-la.', 'children');
    if (moveCount(s, id)) fail('Cette catégorie a des opérations : archive-la plutôt.', 'used');
    // une échéance s'y tient (D18) : supprimée, elle ne pourrait plus se confirmer (sa catégorie est figée)
    const held = schedulesOf(s).find(r => r.category === id);
    if (held) fail(`${DUE.The} « ${held.note || c.name} » utilise cette catégorie : archive la catégorie, ou supprime ${DUE.the}.`, 'due');
    return [{ type: 'category.deleted', payload: { id } }];
  },

  'entry.record'(s, { id, tx, created_at = null }, ctx) {
    const eid = id || ctx.newId();
    if (s.entries.has(eid)) fail(M.idTaken);
    // tx.reserve (D17) : une dépense depuis un portefeuille d'épargne qui utilise cette réserve
    if (tx.reserve != null) {
      const r = reservesOf(s).find(x => x.id === tx.reserve) || fail(M.noReserve, 'not_found');
      if (r.closed) fail(M.closed, 'closed');
      if (tx.type !== 'expense' || r.wallet !== tx.accountId || tx.planned) fail(`${RES.A} s’utilise par une dépense depuis son épargne.`, 'reserve');
      // revu le 2026-11-19 (avec l'utilisateur : chacun fait ce qu'il veut de son argent) : une réserve paie ce qu'on veut,
      // la seule limite est le solde de l'épargne ; la répartition (calculée) se refait d'elle-même. En une fois : seulement
      // quand l'épargne a de quoi la payer entièrement
      const need = r.amount - r.used;
      const rw = s.accounts.get(r.wallet);
      if (r.mode === 'once' && (walletBalances(s)[r.wallet] || 0) < need) fail(`${r.name} se paie en une fois : il faut ${money(need, { cur: rw?.currency })} dans ${rw?.name || 'son épargne'}.`, 'reserve_not_full');
      // pas plus que ce qu'elle vise encore (au-delà, ce n'est plus cette réserve)
      if (Number.isSafeInteger(tx.amount) && tx.amount > need) fail(`Au plus ${money(need, { cur: rw?.currency })} pour ${r.name}.`, 'reserve_over');
    }
    const d = moveDraft(s, eid, tx, ctx, null);
    guardBalance(s, null, d);
    /** @type {Record<string, any>} */
    const payload = { id: eid, kind: d.kind, occurred_on: d.occurred_on, status: d.status, note: d.note, lines: d.lines };
    if (created_at) payload.created_at = created_at;
    /** @type {NewEvent[]} */
    const events = [{ type: 'entry.recorded', payload }];
    if (tx.reserve != null) events.push({ type: 'reserve.used', payload: { id: tx.reserve, amount: tx.amount, on: ctx.today, entry: eid } });
    return events;
  },

  'entry.amend'(s, { id, tx }, ctx) {
    const e = entry(s, id);
    if (e.status === 'void') fail('Cette opération a été supprimée.', 'void');
    if (!MOVE_KINDS.includes(e.kind)) fail('Cette opération ne se modifie pas ici.');
    const oldD = draftOf(s, e);
    // l'opération d'une échéance (D18, revu le 2026-11-12) : les règles de Confirmer valent aussi en la modifiant depuis
    // le Journal — ni son type ni sa catégorie ne changent, une nouvelle date reste entre la fois d'avant et aujourd'hui
    const rule = e.schedule_id ? scheduleById(s, e.schedule_id) : null;
    if (rule) {
      if (tx.type != null && tx.type !== e.kind) fail(M.typeFixed, 'type');
      if (tx.planned) fail(`${DUE.A} réglé${DUE.e} ne redevient pas à venir.`, 'planned');
      const old = linesToMove(e.kind, oldD.lines, x => isWallet(s, x));
      const was = old?.categoryId ?? null;
      if (e.kind !== 'transfer' && (tx.categoryId ?? null) !== was) fail(M.catFixed, 'category');
      sameCurrency(s, tx.accountId, old?.accountId ?? rule.wallet, rule.currency);
      if (tx.date != null && tx.date !== e.occurred_on) confirmDate(tx.date, confirmRange(s, ctx.today, { schedule: rule.id, entry: null, date: e.due_on }));
    }
    const d = moveDraft(s, id, tx, ctx, e);
    guardBalance(s, oldD, d);
    /** @type {Record<string, any>} */
    const changes = {};
    if (d.kind !== e.kind) changes.kind = d.kind;
    if (d.occurred_on !== e.occurred_on) changes.occurred_on = d.occurred_on;
    if (d.status !== e.status) changes.status = d.status;
    if (d.note !== (e.note || '')) changes.note = d.note;
    if (canonical(d.lines) !== canonical(oldD.lines)) changes.lines = d.lines;
    return Object.keys(changes).length ? [{ type: 'entry.amended', payload: { id, changes } }, ...loanFollows(s, e, d)] : [];
  },

  // « Supprimer » = annuler : l'écriture disparaît des listes mais reste dans le journal et l'historique. Un achat à crédit
  // emmène ce qu'il coûtait en plus (D24) : noté avec lui, annulé et rétabli avec lui.
  'entry.void'(s, { id, reason = null }) {
    const e = entry(s, id);
    if (e.status === 'void') return [];
    guardBalance(s, draftOf(s, e), null);
    return [{ type: 'entry.voided', payload: { id, reason: reason ? clean(reason, 80) : null } },
      ...(s.entries.get(costId(id))?.status === 'posted' ? [{ type: 'entry.voided', payload: { id: costId(id), reason: WITH_LOAN } }] : [])];
  },

  'entry.restore'(s, { id }, ctx) {
    const e = entry(s, id);
    if (e.status !== 'void') return [];
    // la date d'une échéance qu'elle confirmait, réglée depuis par une autre opération (D18) : pas deux fois
    if (e.schedule_id && e.due_on && [...s.entries.values()].some(x => x.id !== id && x.status !== 'void' && x.schedule_id === e.schedule_id && x.due_on === e.due_on)) {
      fail(`${DUE.This} a déjà été réglé${DUE.e} par une autre saisie.`, 'done');
    }
    const d = draftOf(s, e);
    const back = { ...d, status: e.status_before_void || 'posted' };
    for (const l of d.lines) {
      const a = s.accounts.get(l.account);
      if (!a) fail('Un portefeuille ou une catégorie de cette opération n’existe plus.', 'not_found');
      if (a.kind === 'wallet') {
        const w = wallet(s, l.account);
        if (w.currency !== l.currency) fail(`${w.name} est passé en ${w.currency} : cette opération en ${l.currency} ne peut pas revenir.`, 'currency');
      } else if (a.kind === 'expense' || a.kind === 'income') {
        if (a.deleted_at) fail(`La catégorie ${a.name} a été supprimée : cette opération ne peut pas revenir.`, 'not_found');
      }
    }
    if (e.kind === 'opening' && d.lines.some(l => isWallet(s, l.account) && openingOf(s, l.account))) fail('Ce portefeuille a déjà un solde de départ.', 'opening');
    guardBalance(s, null, back);
    const cost = s.entries.get(costId(id));
    return [{ type: 'entry.restored', payload: { id } },
      ...(cost?.status === 'void' && cost.void_reason === WITH_LOAN ? DECIDERS['entry.restore'](s, { type: 'entry.restore', id: cost.id }, ctx) : [])];
  },

  // Budgets (D11 revu) : une catégorie de dépenses, un montant (monnaie principale) et un rythme (2026-12-01, avec
  // l'utilisateur) : period 'month' (chaque mois, par défaut : il commence sur le mois en cours), 'week' (chaque semaine, à
  // partir de start, aujourd'hui par défaut) ou 'custom' (personnalisé : start, aujourd'hui par défaut, et end). Sans
  // period, il se lit de start, end et repeat comme un budget d'avant (periodOfDates). Un seul budget à la fois par
  // catégorie. Il compte les opérations de sa catégorie ; une principale, aussi celles de ses sous-catégories (D13, revu le
  // 2026-11-11), et une sous-catégorie a la même base que sa principale (budgetForm).
  // replace (2026-12-01, avec l'utilisateur : « Remplacer l'actuel ») : l'actuel est coupé la veille (aucun jour vécu :
  // supprimé), le nouveau commence aujourd'hui ; ce qui est passé reste à l'ancien.
  'budget.create'(s, c, ctx) {
    const id = c.id || ctx.newId();
    if (s.budgets.has(id)) fail(M.idTaken);
    if (c.replace != null) {
      const old = budgetsOf(s).find(b => b.id === c.replace) || fail(M.noBudget, 'not_found');
      if (old.category !== c.category) fail('On ne remplace que le budget de la même catégorie.', 'category');
      const head = cutEvents(old, ctx.today);
      const period = c.period ?? 'month';
      const nb = budgetForm(afterEvents(s, head, ctx), { category: c.category, amount: c.amount, period, start: ctx.today, end: c.end, repeat: period !== 'custom',
        cut: period === 'month' && budgetMonth(ctx.today, settingsOf(s).monthStart).start !== ctx.today ? 'start' : null }, ctx, null);
      return [...head, createdEvent(id, nb, settingsOf(s).currency, c.from ?? old.id)];
    }
    const start = c.start ?? ctx.today;
    const period = c.period !== undefined ? c.period
      : c.end === undefined ? 'month' : periodOfDates({ start, end: c.end, repeat: !!c.repeat });
    // chaque mois : il commence au début de son premier mois de l'app (le mois en cours par défaut)
    const first = period === 'month' && validDate(start) ? budgetMonth(start, settingsOf(s).monthStart).start : start;
    const b = budgetForm(s, { category: c.category, amount: c.amount, period, start: first, end: c.end, repeat: period !== 'custom' }, ctx, null);
    // from : le budget terminé qu'on reconduit (D11)
    if (c.from != null && !s.budgets.has(c.from)) fail(M.noBudget, 'from');
    return [createdEvent(id, b, settingsOf(s).currency, c.from ?? null)];
  },

  // changes : amount, period, end (personnalisé), start (un autre rythme sur place seulement) ; ce qui n'y est pas reste.
  // La catégorie ne change pas, ni le début sans changer de rythme (2026-11-13) : changes peut les redonner tels quels.
  // Le montant (2026-12-01, avec l'utilisateur) vaut tout de suite, période en cours comprise ; le carnet (since) garde le
  // jour du changement : l'historique juge chaque période sur le montant en vigueur à son début (choix A). Personnalisé,
  // ou pas encore commencé : il change en entier.
  // Un autre rythme (2026-12-01, avec l'utilisateur : le passé ne se perd plus) : un NOUVEAU budget (from = l'ancien), dans
  // le même lot — chaque mois ou chaque semaine s'arrête à la fin de sa période en cours, le nouveau commence le
  // lendemain ; un personnalisé est coupé la veille (aucun jour vécu : supprimé), le nouveau commence aujourd'hui
  // (switchDay). Sur place seulement s'il n'a pas commencé, ou pour un ancien budget sans rythme (30 jours…), qui doit en
  // recevoir un. repeat false : l'arrêter (budget.stop).
  'budget.update'(s, { id, changes = {} }, ctx) {
    const cur = budgetsOf(s).find(b => b.id === id) || fail(M.noBudget, 'not_found');
    if ('category' in changes && changes.category !== cur.category) fail('La catégorie d’un budget ne change pas : crée un autre budget.', 'category');
    const w = currentWindow(cur, ctx.today) || { start: cur.start, end: cur.end };
    const period = changes.period ?? cur.period;
    if (!period) fail(M.period, 'period');
    const moved = period !== cur.period;
    if (!moved && 'start' in changes && changes.start !== cur.start && changes.start !== w.start && changes.start !== cur.startOn) fail('Le début d’un budget ne change pas : crée un autre budget.', 'start');
    if (!moved && cur.repeat && changes.repeat === false && !('amount' in changes && changes.amount !== cur.amount)) return DECIDERS['budget.stop'](s, /** @type {any} */ ({ id }), ctx);
    const ms = settingsOf(s).monthStart;
    const amount = 'amount' in changes ? changes.amount : cur.amount;
    const day = moved ? switchDay(cur, ctx.today) : null;
    if (day) {
      const head = cur.period === 'custom' ? cutEvents(cur, ctx.today)
        : [{ type: 'budget.updated', payload: budgetPayload(cur, { start: cur.startOn || cur.start, end: w.end, repeat: false, cut: cur.period === 'month' ? withCut(cur.cut, 'end') : null }) }];
      if (period === 'custom' && validDate(changes.end) && changes.end < day) fail(`La fin ne peut pas venir avant le début, le ${shortDate(day)}.`, 'date');
      const nb = budgetForm(afterEvents(s, head, ctx), { category: cur.category, amount, period, start: day, end: period === 'custom' ? changes.end : undefined, repeat: period !== 'custom',
        cut: period === 'month' && budgetMonth(day, ms).start !== day ? 'start' : null }, ctx, cur);
      return [...head, createdEvent(ctx.newId(), nb, cur.currency, cur.id)];
    }
    // sur place : pas encore commencé, il garde son début (un mois : le début de son mois)
    const later = cur.start > ctx.today ? cur.startOn || cur.start : null;
    const start = !moved ? cur.startOn || cur.start
      : period === 'month' ? budgetMonth(later ?? ctx.today, ms).start
        : period === 'week' ? changes.start ?? later ?? ctx.today : changes.start ?? later ?? w.start;
    const repeat = period !== 'custom' && (moved || cur.repeat);
    // la fin : personnalisé, la sienne ; un budget qui se répète la suit de ses périodes (arrêté : la fin de la dernière)
    if (period !== 'custom' && 'end' in changes && ![w.end, cur.end, cur.endOn].includes(changes.end)) fail('Un budget qui se répète suit ses périodes : arrête-le plutôt.', 'end');
    const end = period === 'custom' ? ('end' in changes ? changes.end : moved ? undefined : cur.end) : repeat ? undefined : cur.endOn || cur.end;
    const b = budgetForm(s, { category: cur.category, amount, period, start, end, repeat, cut: moved ? null : cur.cut ?? null }, ctx, cur);
    if (!cur.legacy && !moved && b.amount === cur.amount && b.start === (cur.startOn || cur.start) && b.end === (cur.endOn || cur.end) && b.repeat === cur.repeat) return [];
    // le carnet des montants : le jour du changement, s'il a déjà commencé (le jour même de son début : il change en entier)
    const since = !moved && period !== 'custom' && b.amount !== cur.amount && ctx.today > (cur.startOn || cur.start) ? ctx.today : null;
    return [{ type: 'budget.updated', payload: { ...budgetPayload(cur, b), currency: cur.currency, ...(since ? { since } : {}) } }];
  },

  // Arrêter un budget qui se répète (2026-12-01, avec l'utilisateur) : il finit à la fin de sa période en cours (end
  // enregistré) ; ses périodes passées restent. Un ancien budget sans rythme (30 jours…) devient personnalisé, sur sa
  // période en cours. Personnalisé : il finit à sa date.
  'budget.stop'(s, { id }, ctx) {
    const cur = budgetsOf(s).find(b => b.id === id) || fail(M.noBudget, 'not_found');
    if (cur.period === 'custom') fail('Un budget personnalisé s’arrête à sa date de fin.', 'period');
    if (!cur.repeat) return [];
    const w = /** @type {{ start: string, end: string }} */ (currentWindow(cur, ctx.today));
    if (!cur.period) return [{ type: 'budget.updated', payload: budgetPayload(cur, { amount: periodAmount(cur, w), start: w.start, end: w.end, repeat: false, period: 'custom', cut: null }) }];
    return [{ type: 'budget.updated', payload: budgetPayload(cur, { start: cur.startOn || cur.start, end: w.end, repeat: false }) }];
  },

  // Reprendre (2026-12-01, avec l'utilisateur) : un budget « chaque mois » ou « chaque semaine » arrêté, dont la dernière
  // période n'est pas finie, se répète de nouveau comme s'il n'avait jamais été arrêté (même id, mêmes montants) ; pas si
  // un autre budget de sa catégorie vient après lui (un seul à la fois).
  'budget.resume'(s, { id }, ctx) {
    const all = budgetsOf(s);
    const cur = all.find(b => b.id === id) || fail(M.noBudget, 'not_found');
    if (cur.repeat) return [];
    if (cur.period !== 'month' && cur.period !== 'week') fail('Seul un budget arrêté qui se répétait (chaque mois, chaque semaine) peut reprendre.', 'period');
    if (cur.end < ctx.today) fail('Ce budget est fini : reconduis-le plutôt.', 'ended');
    if (!resumable(all, cur, ctx.today)) {
      const next = /** @type {import('./budgets.js').Budget} */ (all.find(x => x.id !== id && x.category === cur.category && meet(x, { ...cur, repeat: true }, ctx.today)));
      fail(`${category(s, cur.category).name} a déjà un budget ${next.start > ctx.today ? `à partir du ${shortDate(next.start)}` : 'en cours'} : un seul à la fois.`, 'overlap', { id: next.id });
    }
    const b = budgetForm(s, { category: cur.category, amount: cur.amount, period: cur.period, start: cur.startOn || cur.start, end: undefined, repeat: true, cut: withCut(cur.cut, 'end', false) }, ctx, cur);
    return [{ type: 'budget.updated', payload: budgetPayload(cur, b) }];
  },

  // Supprimer = un arrêt immédiat (2026-12-01, avec l'utilisateur) : le budget seulement, jamais ses opérations ; il ne
  // compte plus nulle part à partir d'aujourd'hui (on), ses périodes finies avant ce jour restent dans l'historique.
  'budget.delete'(s, { id }, ctx) {
    budgetsOf(s).find(b => b.id === id) || fail(M.noBudget, 'not_found');
    return [{ type: 'budget.deleted', payload: { id, on: ctx.today } }];
  },

  // --- réserves (D17) : charges préparées à l'avance, dans un portefeuille d'épargne ---
  // c : wallet, name, amount, due, mode ('once' | 'gradual'), from (la réserve terminée qu'on reconduit, D17), every et
  // interval (son rythme, facultatif : la date de la fois suivante quand on la reconduit ; reconduite, elle garde celui d'avant),
  // by (chaque mois lu « le 2e lundi », « le dernier vendredi », « le dernier jour » : la fois suivante aussi)
  // sans date (due vide, 2026-11-24, avec l'utilisateur) : elle naît en pause — reserve.created daté du jour, puis
  // reserve.paused (rien à garder) : une version qui ne connaît pas la pause y voit un format plus récent, pas un journal
  // abîmé (un reserve.created sans date serait illisible pour elle)
  'reserve.create'(s, c, ctx) {
    const w = wallet(s, c.wallet);
    if (!w.savings) fail(`${RES.A} se crée dans une épargne.`, 'savings');
    if (w.emergency) fail(`${w.name} est ton fonds d’urgence : pas ${RES.of} dedans.`, 'emergency');
    if (w.archived_at) fail(archivedWallet(w.name), 'archived');
    // des réserves ou un objectif, pas les deux (2026-11-20, avec l'utilisateur) : la première réserve d'une épargne qui a
    // un objectif le retire, une fois l'utilisateur prévenu (dropGoal) ; sans cet accord, refusée
    const dropGoal = w.goal_amount != null && !reservesOf(s, { wallet: w.id, open: true }).length;
    if (dropGoal && !c.dropGoal) fail(`${w.name} a un objectif : ${RES.a} le retire.`, 'goal');
    const id = c.id || ctx.newId();
    if (s.reserves.has(id)) fail(M.idTaken);
    const paused = c.due == null || c.due === '';
    const r = reserveFields(paused ? { ...c, due: ctx.today } : c, ctx, null, s);
    const prev = c.from != null ? reservesOf(s).find(x => x.id === c.from && x.closed) : null;
    if (c.from != null && !prev) fail(`On ne reconduit qu’${RES.a} terminé${RES.e}.`, 'from');
    // son rythme (2026-11-25) : donné (every, interval ; every null = sans), sinon celui de la fois d'avant qu'on reconduit
    const rh = 'every' in c ? reserveRhythm(c.every, c.interval) : prev?.every ? { every: prev.every, interval: prev.interval } : null;
    // sa lecture par mois (by, « le 2e lundi », préparée depuis une telle règle), donnée ou celle d'avant : permise par sa
    // date ; donnée et pas permise : refusée ; héritée (ou sans date) : le quantième
    const want = 'every' in c ? c.by ?? null : prev?.by ?? null;
    if (want != null && !['weekday', 'lastweekday', 'lastday'].includes(want)) fail('Jour du mois inconnu.', 'by');
    const by = !paused && rh?.every === 'month' && want && byOptions(r.due).includes(want) ? want : null;
    if (want && !by && 'by' in c && !paused) fail('Ce jour du mois ne va pas avec sa date.', 'by');
    return [...(dropGoal ? [{ type: 'wallet.updated', payload: { id: w.id, changes: { goal_amount: null, goal_on: null } } }] : []),
      { type: 'reserve.created', payload: { id, wallet: w.id, name: r.name, amount: r.amount, start: ctx.today, due: r.due, mode: r.mode, ...(c.from ? { from: c.from } : {}), ...(r.category ? { category: r.category } : {}),
        ...(rh ? { every: rh.every, ...(rh.interval > 1 ? { interval: rh.interval } : {}), ...(by ? { by } : {}) } : {}) } },
      ...(paused ? [{ type: 'reserve.paused', payload: { id, keep: 0 } }] : [])];
  },

  // changes : name, amount, due (Repousser), mode, category (« Montant fixé » retiré : la répartition est enregistrée)
  // due vide sur une datée (2026-11-24, avec l'utilisateur : sans date = en pause) : la met en pause (reserve.paused, après
  // le reste) ; une date à une réserve en pause la reprend (comme reserve.resume)
  'reserve.update'(s, { id, changes = {} }, ctx) {
    const r = openReserve(s, id);
    /** @type {Record<string, any>} */
    const ch = {};
    const pause = 'due' in changes && (changes.due == null || changes.due === '') && !!r.due;
    const f = reserveFields({ name: r.name, amount: r.amount, due: r.due, mode: r.mode, category: r.category, ...changes, ...(pause ? { due: r.due } : {}) }, ctx, r, s);
    if (f.name !== r.name) ch.name = f.name;
    if (f.amount !== r.amount) ch.amount = f.amount;
    if (f.due !== r.due) ch.due = f.due;
    if (f.mode !== r.mode) ch.mode = f.mode;
    if (f.category !== r.category) ch.category = f.category;
    return [...(Object.keys(ch).length ? [{ type: 'reserve.updated', payload: { id, changes: ch } }] : []),
      ...(pause ? DECIDERS['reserve.pause'](s, /** @type {any} */ ({ id }), ctx) : [])];
  },

  // « Réduire au montant atteint » : le montant visé devient ce qui est mis de côté (saved, calculé par l'écran)
  'reserve.reduce'(s, { id, to }, ctx) {
    const r = openReserve(s, id);
    if (!Number.isSafeInteger(to) || to <= 0) fail('Rien n’est encore mis de côté pour elle : clos-la plutôt.', 'amount');
    if (to + r.used >= r.amount) return [];
    return DECIDERS['reserve.update'](s, /** @type {any} */ ({ id, changes: { amount: to + r.used } }), ctx);
  },

  // utilisée, avec l'opération qui fait sortir l'argent (entry : son identifiant) ; d'un coup : close
  'reserve.use'(s, { id, amount, entry = null }, ctx) {
    openReserve(s, id);
    if (!isPositiveAmount(amount)) fail(M.amount, 'amount');
    if (entry != null && !s.entries.has(entry)) fail(M.noEntry, 'not_found');
    return [{ type: 'reserve.used', payload: { id, amount, on: ctx.today, ...(entry ? { entry } : {}) } }];
  },


  // Mettre en pause (D17 revu, 2026-11-23) : une réserve sans date (« Un jour »), servie après les datées, hors du manque
  'reserve.pause'(s, { id }, ctx) {
    const r = openReserve(s, id);
    if (!r.due) return [];
    // ce qu'elle a au moment de la pause : elle le garde (une fois les datées à leur niveau), sans le bloquer
    const keep = allocationOf(s, r.wallet, ctx.today).parts[id] || 0;
    return [{ type: 'reserve.paused', payload: { id, keep } }];
  },
  // Reprendre : lui redonner une date (comme Repousser : pas dans le passé)
  'reserve.resume'(s, { id, due }, ctx) {
    const r = openReserve(s, id);
    if (r.due) fail(`${RES.This} n’est pas en pause.`, 'due');
    if (!validDate(due)) fail('Choisis la date.', 'due');
    return DECIDERS['reserve.update'](s, /** @type {any} */ ({ id, changes: { due } }), ctx);
  },

  // Clore : ce qui était dessus retourne aux autres (rien payé encore : elle est abandonnée, hors des terminées, D17 revu)
  'reserve.close'(s, { id }, ctx) {
    openReserve(s, id);
    return [{ type: 'reserve.closed', payload: { id, on: ctx.today } }];
  },

  // --- échéances et opérations programmées (D18) : une règle ; ses dates sont calculées ; rien ne s'écrit tout seul ---
  // c : kind ('expense', 'income', 'transfer'), amount, accountId, toAccountId, categoryId, note, start, every ('day', 'week',
  // 'month', 'year' ou null), interval (tous les combien, 1 par défaut), end, times, reserve, days, by (une règle par mois
  // d'un seul jour lue « le 2e lundi », « le dernier vendredi », « le dernier jour » : 'weekday', 'lastweekday', 'lastday')
  'due.create'(s, c, ctx) {
    const id = c.id || ctx.newId();
    if (s.schedules.has(id)) fail(M.idTaken);
    const f = scheduleFields(s, c, ctx, null);
    return [{ type: 'schedule.created', payload: { id, ...f } }];
  },

  // Modifier agit à partir d'aujourd'hui, jamais sur le passé (D18).
  // - Une échéance seule : c'est elle qu'on déplace ou qu'on change (en retard comprise), tant qu'elle n'est pas réglée.
  // - Une règle qui répète, sans date passée ni réglée : elle change en place.
  // - Sinon elle est coupée au point P : aujourd'hui, ou la date qui suit (à son rythme) la dernière déjà payée d'avance
  //   (une fois passée d'avance ne compte pas : elle reste passée dans la suite) ; elle s'arrête en P (jamais plus tard qu'un arrêt déjà posé) et une nouvelle règle la continue,
  //   reliée (from). Même rythme : la nouvelle garde le jour d'ancrage (begins = P : le 31 reste le 31). Nouveau rythme :
  //   elle part de la prochaine date (celle que la feuille montrait), le jour d'ancrage gardé (continueAt). Nouvelle
  //   première date : au plus tôt P. Les retards gardent leurs valeurs d'avant.
  // - Le nombre de fois (changes.times) est celui de toute l'échéance, ses règles successives comprises (« en 12 fois ») :
  //   chaque règle en garde sa part. Une suite ne revient jamais avant sa coupe (avant, c'est la règle d'avant).
  'due.update'(s, { id, changes = {} }, ctx) {
    const r = scheduleById(s, id) || fail(M.noDue, 'not_found');
    // une règle déjà continuée par une autre, ou arrêtée : ses retards se règlent un par un ; on modifie la plus récente
    if (schedulesOf(s).some(x => x.from === id)) fail(`${DUE.This} a été modifié${DUE.e} depuis : modifie la version la plus récente.`, 'continued');
    if (r.stopped) fail(`${DUE.This} est arrêté${DUE.e} : ses retards se règlent un par un (Confirmer ou Passer).`, 'stopped');
    const merged = { kind: r.kind, amount: r.amount, accountId: r.wallet, toAccountId: r.to, categoryId: r.category, note: r.note,
      start: r.start, every: r.every, interval: r.interval, end: r.end, times: r.times, reserve: r.reserve, days: r.days, by: r.by, ...changes };
    // une unité sans intervalle : chaque (comme avant le rythme libre)
    if ('every' in changes && !('interval' in changes)) merged.interval = 1;
    // sa lecture (« le 2e lundi ») reste tant qu'elle va encore (par mois, un seul jour, permise par la date) ; sinon, sans
    // lecture donnée, le quantième
    if (merged.by && !('by' in changes) && (rhythmOf(merged.every, merged.interval)[0] !== 'month' || merged.days?.length || !byOptions(merged.start).includes(merged.by))) merged.by = null;
    const ended = () => fail(`${DUE.This} est ${DUE.adj('fini')} : il n’y a plus de date à modifier.`, 'ended');
    const notBefore = (/** @type {string} */ d) => fail(`Choisis une première date à partir du ${shortDate(d)} : avant, c’est déjà réglé.`, 'start');
    const [every, interval] = rhythmOf(merged.every, merged.interval);
    const reshaped = every !== r.every || (every ? interval : 1) !== (r.every ? r.interval : 1) || (merged.by ?? null) !== (r.by ?? null);
    // une lecture « le 2e lundi » (l'ancienne ou la nouvelle) : la suite part de la prochaine date, sans jour d'ancrage
    const byAny = !!(merged.by || r.by);
    // le nombre de fois voulu pour toute l'échéance (undefined : inchangé ; null : sans fin), et les fois des règles d'avant
    const total = 'times' in changes ? changes.times ?? null : undefined;
    if (total != null && (!Number.isSafeInteger(total) || total < 1 || total > 999)) fail(M.times, 'times');
    const prior = chainOf(s, id).slice(0, -1).reduce((n, x) => n + ownCount(x), 0);
    /** Les fois qui restent à cette règle-ci : le total voulu moins celles d'avant ; sinon ce qui lui restait. @param {number} before @param {number|null} left */
    const ownLeft = (before, left) => {
      const n = total !== undefined ? (total === null ? null : total - before) : left;
      if (n !== null && n < 1) total !== undefined ? fail(`Il y a déjà eu ${before} fois : choisis plus de ${before}.`, 'times') : ended();
      return n;
    };
    /** Son nombre de fois à elle, compté depuis son ancrage (begins : les rangs d'avant comptent). @param {number|null} n @param {string} start @param {string|null} begins */
    const perRule = (n, start, begins) => (!every || n === null ? null
      : n + (begins ? indexAt(/** @type {any} */ ({ start, every, interval, by: merged.by, times: null }), begins) : 0));
    /** Le rang d'une date dans la grille de cette règle (sans son nombre de fois ni sa fin). @param {string} d */
    const gridAt = d => indexAt(/** @type {any} */ ({ ...r, times: null }), d);
    const done = doneOf(s);
    const handled = handledDates(s, r, done);
    // le type ne change plus dès qu'une fois est réglée (D18, revu le 2026-11-12) : pour un autre, une autre échéance
    if ('kind' in changes && changes.kind !== r.kind && settledIn(s, id)) fail(`Une date est déjà réglée : le type ne change plus. Pour un autre type, crée ${DUE.adj('un', 'une')} ${DUE.other}.`, 'kind');
    const inPlace = () => {
      // une suite (from) ne revient pas avant sa coupe : ce qui est avant appartient à la règle d'avant
      const floor = r.begins || (r.from ? scheduleById(s, r.from)?.stopped ?? null : null);
      if ('start' in changes && floor && validDate(changes.start) && changes.start < floor) notBefore(floor);
      let start = merged.start, begins = r.begins;
      const k0 = r.begins ? gridAt(r.begins) : 0;
      if (r.begins && ('start' in changes || reshaped)) {
        // nouvel ancrage : la date choisie, sinon sa première date à elle (au nouveau rythme, le jour d'ancrage gardé)
        if ('start' in changes) { start = changes.start; begins = null; }
        else {
          const own = nthDate(r, k0);
          if (!own) ended();
          if (!every) fail(M.dueDate, 'start');
          ({ start, begins } = continueAt(r.start, /** @type {string} */ (own), /** @type {any} */ (every), interval, r.every, byAny));
        }
      }
      const times = perRule(ownLeft(prior, r.times == null ? null : r.times - k0), start, begins);
      const f = scheduleFields(s, { ...merged, start, times }, ctx, r, { anchored: !!begins });
      // il lui reste au moins une date
      if (!dateAfter({ ...r, ...f, interval: f.interval || 1, by: f.by ?? null, begins, skips: [] }, addDays(begins || f.start, -1))) ended();
      /** @type {Record<string, any>} */
      const ch = {};
      const now = { kind: r.kind, amount: r.amount, currency: r.currency, wallet: r.wallet, to: r.to, category: r.category, note: r.note,
        start: r.start, every: r.every, interval: r.every && r.interval > 1 ? r.interval : null, end: r.end, times: r.times, reserve: r.reserve };
      for (const k of /** @type {(keyof typeof now)[]} */ (Object.keys(now))) if ((f[k] ?? null) !== (now[k] ?? null)) ch[k] = f[k] ?? null;
      if (JSON.stringify(f.days || []) !== JSON.stringify(r.days || [])) ch.days = f.days || null;
      if ((f.by ?? null) !== (r.by ?? null)) ch.by = f.by ?? null;
      // le rythme s'écrit en entier (unité et intervalle) : un ancien « tous les 3 mois » ne se lit plus comme tel
      if ('every' in ch || 'interval' in ch) { ch.every = f.every; ch.interval = f.interval; }
      if ((begins ?? null) !== (r.begins ?? null)) ch.begins = begins;
      return Object.keys(ch).length ? [{ type: 'schedule.updated', payload: { id, changes: ch } }] : [];
    };
    if (!r.every) {
      if (handled.length) fail(`${DUE.This} est déjà réglé${DUE.e} : modifie l’opération dans le Journal.`, 'done');
      // une seule fois : son montant ou sa date changés dans la règle remplacent un montant changé pour elle ; sa date
      // changée dans la règle remplace aussi celle choisie pour elle (2026-11-30, avec l'utilisateur)
      /** @type {NewEvent[]} */
      const out = inPlace();
      const ch = out[0]?.payload.changes || {};
      const adj = adjustedOn(s, r, r.start), moved = movedOn(s, r, r.start);
      if ((adj != null && ('amount' in ch || 'start' in ch)) || (moved && 'start' in ch)) {
        out.push({ type: 'schedule.adjusted', payload: { id: rootOf(s, id), on: r.start, amount: null, ...(moved && 'start' in ch ? { date: null } : {}) } });
      }
      return withStaleAdjusts(s, id, out, ctx);
    }
    const past = datesOf(r, r.start, addDays(ctx.today, -1)).length > 0;
    // une fois passée (« Passer cette fois », « Passer du … au … ») ne compte pas comme réglée ici (2026-12-12, avec
    // l'utilisateur : un congé passé d'avance repoussait la coupe après lui, et toutes les dates d'ici là gardaient
    // l'ancien montant) : elle reste passée, sur place ou dans la suite si la suite a cette date
    const skipped = new Set(r.skips || []);
    const paid = handled.filter(d => !skipped.has(d));
    if (!past && !paid.length) return withStaleAdjusts(s, id, inPlace(), ctx);
    // le point de coupe : après la dernière déjà payée d'avance
    const last = paid.filter(d => d >= ctx.today).pop();
    const P = last ? dateAfter(r, last) || addDays(last, 1) : ctx.today;
    /** @type {import('./events.js').NewEvent[]} */
    const events = [];
    if (!r.stopped || r.stopped > P) events.push({ type: 'schedule.stopped', payload: { id, on: P } });
    let start = r.start, begins = /** @type {string|null} */ (P);
    if ('start' in changes) {
      if (!validDate(changes.start) || changes.start < P) notBefore(P);
      start = changes.start;
      begins = null;
    } else if (!every) fail(M.dueDate, 'start');
    // les fois d'avant la coupe : celles des règles d'avant et les siennes avant P (des dates qui ont existé : sa fin et
    // son nombre de fois comptent) ; celles qui lui restaient
    const k0 = r.begins ? gridAt(r.begins) : 0;
    const ownBefore = datesOf(r, r.start, addDays(P, -1)).length;
    const left = ownLeft(prior + ownBefore, r.times == null ? null : r.times - k0 - ownBefore);
    if (!('start' in changes) && reshaped) {
      // un nouveau rythme part de la prochaine date de sa grille (celle que la page montrait ; au-delà de sa fin si on
      // la prolonge), le jour d'ancrage gardé
      const from = nthDate(r, gridAt(P));
      if (!from) ended();
      ({ start, begins } = continueAt(r.start, /** @type {string} */ (from), /** @type {any} */ (every), interval, r.every, byAny));
    }
    const f = scheduleFields(s, { ...merged, start, times: perRule(left, start, begins) }, ctx, begins ? r : null, { anchored: !!begins });
    if (begins && !dateAfter({ ...r, ...f, every: f.every, interval: f.interval || 1, by: f.by ?? null, begins, stopped: null, skips: [], id: '' }, addDays(begins, -1))) ended();
    const nid = ctx.newId();
    events.push({ type: 'schedule.created', payload: { id: nid, ...f, ...(begins ? { begins } : {}), from: id } });
    const next = /** @type {any} */ ({ ...r, ...f, id: nid, every: f.every, interval: f.interval || 1, by: f.by ?? null, begins, stopped: null, skips: [], from: id });
    for (const d of [...skipped].filter(x => x >= P).sort()) if (isDateOf(next, d)) events.push({ type: 'schedule.skipped', payload: { id: nid, on: d } });
    return withStaleAdjusts(s, id, events, ctx);
  },

  // Réparer les modifications coupées après un congé (2026-12-13, avec l'utilisateur) : avant la correction du
  // 2026-12-12, une date passée d'avance repoussait la coupe d'une modification après elle, et les dates d'ici là
  // gardaient l'ancien montant. Marque de ce cas (la coupe d'aujourd'hui ne vient jamais juste après une date passée) :
  // la dernière date de la règle d'avant, juste avant la suite, est passée, et il lui reste des dates à régler à partir
  // d'aujourd'hui. La coupe revient là où la modification la pose aujourd'hui ; ces dates vont à la suite, les dates
  // passées avec elles. Rejoué au lancement : sans rien à réparer, rien n'est écrit.
  'due.mend'(s, _cmd, ctx) {
    /** @type {NewEvent[]} */
    const events = [];
    const done = doneOf(s);
    const same = (/** @type {any} */ a, /** @type {any} */ b) => a.start === b.start && a.every === b.every && (a.interval || 1) === (b.interval || 1)
      && JSON.stringify(a.days || []) === JSON.stringify(b.days || []) && (a.by ?? null) === (b.by ?? null) && (a.end ?? null) === (b.end ?? null) && a.times == null && b.times == null;
    for (const n of schedulesOf(s)) {
      const r = n.from ? scheduleById(s, n.from) : null;
      // seules les suites écrites avant la correction (les versions publiées jusqu'au 2026-12-13) : une suite d'aujourd'hui
      // dont on a ensuite annulé et passé les dernières fois avant la coupe a la même forme, et ne bouge pas
      if (!((s.schedules.get(n.id)?.created_at || '') < '2026-12-14')) continue;
      if (!r || !r.every || !r.stopped || !n.begins || r.stopped !== n.begins || n.begins <= ctx.today || !same(r, n)) continue;
      const own = datesOf({ ...r, stopped: null }, r.start, addDays(r.stopped, -1)).map(x => x.date);
      const skipped = new Set(r.skips || []);
      if (!own.length || !skipped.has(/** @type {string} */ (own.at(-1)))) continue;
      const paid = handledDates(s, r, done).filter(d => !skipped.has(d));
      const last = paid.filter(d => d >= ctx.today).pop();
      const P = last ? dateAfter(r, last) || addDays(last, 1) : ctx.today;
      const moved = own.filter(d => d >= P);
      if (!moved.some(d => !skipped.has(d) && !paid.includes(d))) continue;
      events.push({ type: 'schedule.stopped', payload: { id: r.id, on: P } });
      events.push({ type: 'schedule.updated', payload: { id: n.id, changes: { begins: P } } });
      for (const d of moved) if (skipped.has(d) && !(n.skips || []).includes(d)) events.push({ type: 'schedule.skipped', payload: { id: n.id, on: d } });
    }
    return events;
  },

  // Arrêter : plus de dates à partir d'aujourd'hui ; les retards restent à régler ; les opérations confirmées restent
  // Arrêter : plus de dates à régler à partir d'aujourd'hui ; les retards restent à régler. Ce qui est déjà réglé —
  // aujourd'hui, ou la prochaine payée d'avance — reste dans l'échéance : la coupe vient à la première date encore à
  // régler (2026-11-12, comme une modification coupe après ce qui est réglé). Un arrêt posé ne bouge plus.
  // Un seul geste (2026-11-13, avec l'utilisateur) : sans rien de réglé ni de retard, Arrêter l'efface (rien à garder).
  'due.stop'(s, { id }, ctx) {
    const r = scheduleById(s, id) || fail(M.noDue, 'not_found');
    if (r.stopped) return [];
    if (stopErases(s, id, ctx.today)) return chainOf(s, id).reverse().map(x => ({ type: 'schedule.deleted', payload: { id: x.id } }));
    // une fois déplacée (2026-11-30) se lit à sa date choisie : en retard, elle reste à régler ; à venir, elle s'arrête
    const next = nextPending(s, r, ctx.today, chainOf(s, id)[0]?.dates);
    return next ? [{ type: 'schedule.stopped', payload: { id, on: next.date } }] : [];
  },

  // Supprimer : l'échéance entière — ses règles successives (une modification la coupe en deux), avec leurs dates à venir
  // ou en retard ; jamais ses opérations confirmées (elles redeviennent des opérations comme les autres)
  'due.delete'(s, { id }) {
    scheduleById(s, id) || fail(M.noDue, 'not_found');
    return chainOf(s, id).reverse().map(r => ({ type: 'schedule.deleted', payload: { id: r.id } }));
  },

  // Passer une date (elle ne compte pas cette fois) ; une ancienne opération prévue passée est annulée
  'due.skip'(s, { id = null, on = null, entry: eid = null }) {
    if (eid) {
      const e = entry(s, eid);
      if (e.status !== 'planned') fail(M.notPlanned, 'not_planned');
      return [{ type: 'entry.voided', payload: { id: eid, reason: 'passée' } }];
    }
    const r = scheduleById(s, id) || fail(M.noDue, 'not_found');
    if (!validDate(on) || !isDateOf(r, on)) fail(M.notDateOf, 'date');
    if (!isPending(s, r, on)) fail(M.settled, 'done');
    return [{ type: 'schedule.skipped', payload: { id, on } }];
  },

  // Passer plusieurs fois d'un coup (2026-12-10, avec l'utilisateur : un congé, « du 24 déc au 3 janv ») : toutes les fois
  // encore à régler entre deux dates comprises, chacune passée comme « Passer cette fois » ; la règle ne change pas.
  'due.skipRange'(s, { id, from, to }) {
    scheduleById(s, id) || fail(M.noDue, 'not_found');
    if (!validDate(from) || !validDate(to)) fail(M.badDate, 'date');
    if (from > to) fail('La fin ne peut pas venir avant le début.', 'date');
    const list = pendingIn(s, id, from, to);
    if (!list.length) fail('Aucune fois à passer entre ces dates.', 'empty');
    return list.map(x => ({ type: 'schedule.skipped', payload: { id: x.r.id, on: x.date } }));
  },

  // Un autre montant pour une seule fois encore à régler — à venir, du jour ou en retard (2026-11-24, avec l'utilisateur :
  // « c'est juste une occurrence ») — ou le retour au montant de la règle (amount null, ou le même que la règle). Aucun
  // solde n'est regardé : c'est une prévision ; Confirmer, lui, peut être refusé. Le montant changé compte partout pour
  // cette date (Disponible, à payer, ce que Confirmer préremplit) ; il est gardé sur la première règle de l'échéance
  // (adjustsOf), et survit donc à une modification qui garde la date et la devise (withStaleAdjusts).
  // « Modifier cette fois » (2026-11-30, avec l'utilisateur : « le loyer du 5 sera payé le 10 ») : aussi une autre date
  // pour cette fois (date ; null : celle de la règle ; absente : inchangée), strictement entre la fois d'avant et la
  // suivante (à leurs dates) — elles ne se croisent jamais. on reste la date de la règle (son identité). Sans date dans la
  // commande, un montant absent remet celui de la règle (comme avant) ; avec une date, il ne change pas.
  'due.adjust'(s, cmd) {
    const { id, on } = cmd;
    const r = scheduleById(s, id) || fail(M.noDue, 'not_found');
    if (!validDate(on) || !isDateOf(r, on)) fail(M.notDateOf, 'date');
    if (debtOf(s, r)) fail(M.debtApart, 'debt'); // une date promise se change sur la page de la personne (debt.promise)
    if (!isPending(s, r, on)) fail(M.settled, 'done');
    const withDate = 'date' in cmd && cmd.date !== undefined;
    const amount = cmd.amount ?? null;
    const cur = adjustedOn(s, r, on);
    let want = cur;
    if ('amount' in cmd && cmd.amount !== undefined || !withDate) {
      if (amount != null) {
        if (Number.isSafeInteger(amount) && amount > MAX_AMOUNT) fail(M.tooBig, 'amount');
        if (!isPositiveAmount(amount)) fail(M.amount, 'amount');
      }
      want = amount == null || amount === r.amount ? null : amount;
    }
    const curDate = movedOn(s, r, on);
    let wantDate = curDate;
    if (withDate) {
      const d = cmd.date;
      if (d != null && !validDate(d)) fail('Choisis une date valide.', 'date');
      wantDate = d == null || d === on ? null : d;
      if (wantDate) {
        const { prev, next } = moveBounds(s, id, on);
        if (prev && wantDate <= prev) fail(`Choisis une date après le ${shortDate(prev)} : la fois d’avant tombe ce jour-là.`, 'date');
        if (next && wantDate >= next) fail(`Choisis une date avant le ${shortDate(next)} : la fois suivante tombe ce jour-là.`, 'date');
      }
    }
    if (want === cur && wantDate === curDate) return [];
    return [{ type: 'schedule.adjusted', payload: { id: rootOf(s, id), on, amount: want, ...(wantDate !== curDate ? { date: wantDate } : {}) } }];
  },

  // Rétablir une date passée par erreur
  'due.unskip'(s, { id, on }) {
    const r = scheduleById(s, id) || fail(M.noDue, 'not_found');
    if (!r.skips.includes(on)) return [];
    return [{ type: 'schedule.unskipped', payload: { id, on } }];
  },

  // Confirmer (D18) : l'opération est enregistrée, préremplie par la règle (tx : ce qu'on a changé avant de confirmer).
  // Date proposée : celle de l'échéance si elle est passée (on a souvent payé à temps sans le noter), sinon aujourd'hui ;
  // c'est la date de l'opération qui décide du budget où elle compte. Une dépense payée par une réserve passe par la
  // réserve (règles de « Utiliser », D17) ; un virement qui remplit une réserve y met l'argent (ce qui y tient). Une
  // ancienne opération prévue est marquée payée : pas de deuxième opération.
  'due.confirm'(s, { id = null, on = null, entry: eid = null, tx = {} }, ctx) {
    if (eid) {
      const e = entry(s, eid);
      if (e.status !== 'planned') fail(M.notPlanned, 'not_planned');
      const d = draftOf(s, e);
      const mv = linesToMove(e.kind, d.lines, x => isWallet(s, x)) || fail('Cette opération ne se lit pas.');
      fixedFields(tx, e.kind, mv.categoryId ?? null);
      sameCurrency(s, tx.accountId, mv.accountId);
      const range = confirmRange(s, ctx.today, { schedule: null, entry: eid, date: e.occurred_on });
      const base = { type: e.kind, amount: mv.amount, accountId: mv.accountId, toAccountId: mv.toAccountId, categoryId: mv.categoryId, note: e.note || '',
        date: clampDate(e.occurred_on < ctx.today ? e.occurred_on : ctx.today, range) };
      confirmDate(tx.date ?? base.date, range);
      return DECIDERS['entry.amend'](s, { type: 'entry.amend', id: eid, tx: { ...base, ...tx, planned: false } }, ctx);
    }
    const r = scheduleById(s, id) || fail(M.noDue, 'not_found');
    if (!validDate(on) || !isDateOf(r, on)) fail(M.notDateOf, 'date');
    if (!isPending(s, r, on)) fail(M.settled, 'done');
    // une promesse de rendre (D24) : un virement ordinaire, sans lien — ce qui reste promis se calcule (promisesOf)
    if (debtOf(s, r)) {
      fixedFields(tx, r.kind, null);
      const day = movedOn(s, r, on) ?? on;
      const draft = { type: r.kind, amount: amountOn(s, r, on), accountId: r.wallet, toAccountId: r.to, note: '', date: day < ctx.today ? day : ctx.today, ...tx, planned: false };
      return DECIDERS['entry.record'](s, { type: 'entry.record', id: ctx.newId(), tx: draft }, ctx);
    }
    // une à la fois (D18, revu le 2026-11-12) : d'avance, seulement la prochaine ; les retards, dans n'importe quel ordre.
    // Une fois déplacée (2026-11-30) est d'avance ou en retard selon sa date choisie
    const at = movedOn(s, r, on) ?? on;
    if (at > ctx.today) {
      const next = nextOpenDate(s, r.id, ctx.today);
      if (next !== on) fail(`Une à la fois : confirme d’abord celle du ${shortDate(next ? movedOn(s, r, next) ?? next : at)}.`, 'order');
    }
    fixedFields(tx, r.kind, r.category);
    sameCurrency(s, tx.accountId, r.wallet, r.currency);
    if (s.accounts.get(r.wallet)?.currency !== r.currency && !tx.amount) fail('Ce portefeuille a changé de devise : indique le montant.', 'currency');
    const range = confirmRange(s, ctx.today, { schedule: r.id, entry: null, date: on });
    /** @type {Record<string, any>} */
    // la date proposée : celle choisie pour cette fois quand elle a été déplacée (2026-11-30)
    const base = { type: r.kind, amount: adjustedOn(s, r, on) ?? r.amount, accountId: r.wallet, toAccountId: r.to, categoryId: r.category, note: r.note,
      date: clampDate(at < ctx.today ? at : ctx.today, range) };
    confirmDate(tx.date ?? base.date, range);
    const res = r.reserve ? reserveFor(s, r) : null;
    if (r.kind === 'expense' && r.reserve) {
      const overridden = tx.accountId && tx.accountId !== r.wallet;
      if (res && !overridden) base.reserve = res.id, base.accountId = res.wallet;
      else if (!overridden) fail(`${RES.Its} est ${RES.adj('clos', 'close')} : reconduis-${RES.her}, ou choisis un portefeuille courant.`, 'reserve_closed');
    }
    const draft = { ...base, ...tx, planned: false };
    if (tx.accountId && tx.accountId !== base.accountId) delete draft.reserve;
    const eidNew = ctx.newId();
    const events = DECIDERS['entry.record'](s, { type: 'entry.record', id: eidNew, tx: draft }, ctx);
    events[0].payload.schedule = r.id;
    events[0].payload.due = on;
    return events;
  },

  // --- prêts et dettes (D24, 2027-01-01, avec l'utilisateur) : qui te doit, à qui tu dois ---
  // Quelqu'un est un portefeuille à part, toujours hors du total. Prêter, rendre, emprunter : des virements ordinaires
  // entre ce portefeuille et un des tiens ; prendre à crédit : une dépense depuis lui. Ici, seulement ce qui n'existe pas
  // ailleurs : la personne, ce qui est promis, et ce qui datait d'avant Bougette.
  // face : la graine de sa tête (sinon son identifiant)
  'debt.create'(s, { id = null, name, kind = 'person', currency, face = '' }, ctx) {
    const nid = id || ctx.newId();
    if (s.accounts.has(nid)) fail(M.idTaken);
    return [{ type: 'wallet.created', payload: {
      id: nid, name: walletName(s, name, null), subtype: DEBT_KINDS.includes(kind) ? kind : fail('Genre inconnu.', 'kind'),
      currency: SETTING_CHECK.currency(currency) ? currency : fail(M.badCurrency), identifier: faceOf(face), color: null, allow_negative: false, off_total: true,
    } }];
  },
  'debt.update'(s, { id, changes = {} }) {
    const w = debtWallet(s, id);
    /** @type {Record<string, any>} */
    const ch = {};
    if ('name' in changes) ch.name = walletName(s, changes.name, id);
    if ('face' in changes) ch.identifier = faceOf(changes.face);
    for (const k of Object.keys(ch)) if (ch[k] === (w[k] ?? '')) delete ch[k];
    return Object.keys(ch).length ? [{ type: 'wallet.updated', payload: { id, changes: ch } }] : [];
  },
  // Retirer quelqu'un : seulement sans opération (elles se suppriment d'abord, une par une : rien ne part en silence)
  'debt.delete'(s, { id }) {
    const w = debtWallet(s, id);
    if (entriesOn(s, id).some(e => e.status !== 'void')) fail(`Il y a des opérations avec ${w.name} : supprime-les d’abord.`, 'used');
    return [
      ...schedulesOf(s).filter(r => debtOf(s, r) === id).map(r => ({ type: 'schedule.deleted', payload: { id: r.id } })),
      { type: 'wallet.deleted', payload: { id } },
    ];
  },
  // « C'était avant » : un prêt ou une dette d'avant Bougette. Aucun portefeuille ne bouge (contre « Solde initial »).
  // owe : c'est toi qui dois. entry : l'écriture à corriger (sinon une nouvelle).
  'debt.before'(s, { id = null, who, owe = false, amount, date = null, note = '' }, ctx) {
    const w = debtWallet(s, who);
    if (Number.isSafeInteger(amount) && amount > MAX_AMOUNT) fail(M.tooBig, 'amount');
    if (!isPositiveAmount(amount)) fail(M.amount, 'amount');
    const on = date || ctx.today;
    if (!validDate(on)) fail(M.badDate, 'date');
    if (on > ctx.today) fail(M.future, 'future');
    const lines = balanceLines(who, owe ? -amount : amount, w.currency), text = clean(note, 120);
    const old = id ? s.entries.get(id) : null;
    if (!old) return [{ type: 'entry.recorded', payload: { id: id || ctx.newId(), kind: 'adjustment', occurred_on: on, status: 'posted', note: text, lines } }];
    const was = linesOf(s, old.id);
    if (old.kind !== 'adjustment' || old.status !== 'posted' || !was.some(l => l.account === who)) fail(M.noEntry, 'not_found');
    /** @type {Record<string, any>} */
    const changes = {};
    if (on !== old.occurred_on) changes.occurred_on = on;
    if (text !== (old.note || '')) changes.note = text;
    if (canonical(lines) !== canonical(was)) changes.lines = lines;
    return Object.keys(changes).length ? [{ type: 'entry.amended', payload: { id, changes } }, ...loanFollows(s, old, { occurred_on: on, lines })] : [];
  },
  // Rendu quand ? plan : null (sans date), une date ({ start }), ou plusieurs fois, tant à chaque fois (amount), la dernière
  // prend le reste : des jours choisis ({ start, days, amount }, days en décalages comme une opération programmée), ou un rythme
  // ({ start, every, interval, days?, amount }). entry : le prêt qu'on vient de noter — la promesse est la sienne, avec ce
  // qu'il coûte en plus ; sans entry, pour tout ce qui reste dû, à la place de ce qui était promis. wallet : le
  // portefeuille où ça rentrera, ou d'où ça sortira. Une date passée est permise (noté après coup, déjà en retard).
  'debt.promise'(s, { who, entry: loan = null, wallet: wid, plan }, ctx) {
    const w = debtWallet(s, who);
    const bal = walletBalances(s)[who] || 0;
    /** @type {NewEvent[]} */
    const events = [];
    const id = loan ? promiseId(loan) : ctx.newId();
    if (loan) { if (s.schedules.has(id)) events.push({ type: 'schedule.deleted', payload: { id } }); }
    else events.push(...dropPromises(s, who));
    if (!plan) return events;
    const added = loan ? addedBy(s, loan, who) : bal;
    // rien à promettre : quittes, ou ce qu'on vient de noter a seulement réduit ce qui était dû dans l'autre sens
    if (!bal || Math.sign(added) !== Math.sign(bal)) { if (loan) return events; fail(`Rien n’est dû entre toi et ${w.name}.`, 'even'); }
    const own = ownWallet(s, wid);
    if (own.currency !== w.currency) fail(M.currency, 'currency');
    const sum = Math.min(Math.abs(added), Math.abs(bal));
    if (!validDate(plan.start)) fail('Choisis la date.', 'start');
    const every = plan.every ?? null;
    if (every !== null && !EVERY.includes(every)) fail('Répétition inconnue.', 'every');
    const step = plan.interval ?? 1;
    if (!Number.isSafeInteger(step) || step < 1 || step > MAX_INTERVAL) fail('Indique tous les combien (un nombre entier).', 'interval');
    const more = startDays(plan.start, plan.days, every, step);
    const each = every || more.length ? plan.amount : sum;
    if (!isPositiveAmount(each)) fail('Indique combien à chaque fois.', 'each');
    // un rythme : autant de fois qu'il faut ; des jours choisis : une fois chacun, et il reste quelque chose pour le dernier
    const times = every ? Math.ceil(sum / each) : more.length + 1;
    if (times > MAX_PROMISED) fail('Ça fait trop de fois : indique un montant plus grand.', 'each');
    const many = times > 1, rest = sum - each * (times - 1);
    if (rest <= 0) fail('Ça fait trop à chaque fois : il ne resterait rien pour la dernière date.', 'each');
    const rule = { start: plan.start, every: many ? every : null, interval: many && every && step > 1 ? step : null, ...(many && more.length ? { days: more } : {}) };
    const owed = bal > 0;
    events.push({ type: 'schedule.created', payload: {
      id, kind: 'transfer', amount: many ? each : sum, currency: w.currency, wallet: owed ? who : own.id, to: owed ? own.id : who, category: null, note: '',
      ...rule, end: null, times: many && every ? times : null, reserve: null,
    } });
    if (many && rest !== each) events.push({ type: 'schedule.adjusted', payload: { id, on: nthDate(rule, times - 1), amount: rest } });
    return events;
  },
};

/** La graine d'une tête : des lettres et des chiffres. @param {any} v */
function faceOf(v) {
  const f = clean(v, 34);
  if (!IDENT.test(f)) fail(M.ident, 'ident');
  return f;
}
/**
 * Retirer ce qui reste promis à quelqu'un, ou par quelqu'un (D24) : une promesse déjà commencée s'arrête à sa prochaine date
 * (ce qui a été payé reste lisible), une autre s'efface. @param {State} s @param {string} who @returns {NewEvent[]}
 */
function dropPromises(s, who) {
  /** @type {Map<string, import('./dues.js').Promised[]>} */
  const by = new Map();
  for (const p of promisesOf(s).values()) if (p.who === who) by.set(p.schedule, [...(by.get(p.schedule) || []), p]);
  return [...by].filter(([, l]) => l.some(p => p.left)).map(([id, l]) => {
    const next = l.filter(p => p.left).map(p => p.date).sort()[0];
    return l.some(p => p.date < next && p.paid) ? { type: 'schedule.stopped', payload: { id, on: next } } : { type: 'schedule.deleted', payload: { id } };
  });
}
/** Pourquoi le coût d'un crédit est annulé : avec lui (le rétablir le rend). */
const WITH_LOAN = 'avec son prêt';
/**
 * Un prêt qu'on corrige (D24) emmène ce qui a été noté avec lui : sa date promise (la même personne, le même sens) et ce qu'il
 * coûte en plus (la même personne, le même jour). S'il n'y a plus rien à rendre, ou dans une autre monnaie, ils s'effacent.
 * Ce que la promesse couvre n'est écrit nulle part : promisesOf le lit.
 * @param {State} s @param {Row} e avant @param {{ occurred_on: string, lines: import('./ledger.js').Line[] }} d après @returns {NewEvent[]}
 */
function loanFollows(s, e, d) {
  const was = linesOf(s, e.id).find(l => isDebt(s, l.account)), now = d.lines.find(l => isDebt(s, l.account));
  if (!was) return [];
  const to = now && now.currency === was.currency ? now : null, moved = to?.account !== was.account;
  /** @type {NewEvent[]} */
  const events = [];
  const own = scheduleById(s, promiseId(e.id));
  if (own) {
    const owed = !!to && to.amount > 0, mine = isDebt(s, own.wallet) ? own.to : own.wallet;
    const way = { wallet: owed ? to?.account : mine, to: owed ? mine : to?.account };
    // (une promesse arrêtée, remplacée depuis par une autre, ne parle que des paiements déjà faits à l'ancienne)
    if (!to || (own.stopped && moved)) events.push({ type: 'schedule.deleted', payload: { id: own.id } });
    else if (way.wallet !== own.wallet || way.to !== own.to) events.push({ type: 'schedule.updated', payload: { id: own.id, changes: way } });
  }
  const cost = s.entries.get(costId(e.id)), lines = cost ? linesOf(s, cost.id) : [];
  if (cost?.status === 'posted' && lines.some(l => l.account === was.account)) {
    if (!to || to.amount > 0) return [...events, { type: 'entry.voided', payload: { id: cost.id, reason: null } }];
    /** @type {Record<string, any>} */
    const changes = {};
    if (moved) changes.lines = lines.map(l => (l.account === was.account ? { ...l, account: to.account } : l));
    if (cost.occurred_on === e.occurred_on && d.occurred_on !== e.occurred_on) changes.occurred_on = d.occurred_on;
    if (Object.keys(changes).length) events.push({ type: 'entry.amended', payload: { id: cost.id, changes } });
  }
  return events;
}

/**
 * Une échéance se confirme avec son type et sa catégorie, sous-catégorie comprise (D18, revu le 2026-11-12) : une
 * dépense reste une dépense ; une autre catégorie se change dans l'échéance.
 * @param {Record<string, any>} tx @param {string} kind @param {string|null} category
 */
function fixedFields(tx, kind, category) {
  if (tx.type != null && tx.type !== kind) fail(M.typeFixed, 'type');
  if (kind !== 'transfer' && tx.categoryId != null && tx.categoryId !== category) fail(M.catFixed, 'category');
}
/**
 * Payer une échéance depuis un autre portefeuille que celui prévu (prévu MoMo, payé en espèces) : permis, mais seulement
 * dans sa devise (D18, revu le 2026-11-12). from : le portefeuille prévu ; cur : la devise de l'échéance (sinon celle du
 * portefeuille prévu).
 * @param {State} s @param {any} accountId @param {string} from @param {string} [cur]
 */
function sameCurrency(s, accountId, from, cur) {
  if (!accountId || accountId === from) return;
  const want = cur || s.accounts.get(from)?.currency;
  if (want && s.accounts.get(accountId)?.currency !== want) fail(`Choisis un portefeuille dans la devise ${DUE.ofThe}.`, 'currency');
}
/** La date d'une confirmation dans ce qui est permis (confirmRange). @param {any} d @param {{ min: string|null, max: string }} range */
function confirmDate(d, { min, max }) {
  if (!validDate(d)) fail('Choisis la date.', 'date');
  if (d > max) fail(`${DUE.A} se confirme au plus tard aujourd’hui.`, 'date');
  if (min && d < min) fail(`Choisis une date à partir du ${shortDate(min)} : les dates ${DUE.ofThe} se règlent dans l’ordre.`, 'date');
}
/** @param {string} d @param {{ min: string|null, max: string }} range */
const clampDate = (d, { min, max }) => (d > max ? max : min && d < min ? min : d);

/**
 * Le rythme d'une dépense prévue (2026-11-25), validé : null sans rythme ; sinon l'unité ('day', 'week', 'month',
 * 'year' ; trimestre et semestre donnés en mois) et tous les combien.
 * @param {any} every @param {any} interval @returns {{ every: string, interval: number }|null}
 */
function reserveRhythm(every, interval) {
  if (every == null) return null;
  const old = /** @type {Record<string, number>} */ ({ quarter: 3, half: 6 })[every] || 0;
  const unit = old ? 'month' : every;
  if (!EVERY.includes(unit)) fail('Répétition inconnue.', 'every');
  const n = interval ?? 1;
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_INTERVAL) fail('Indique tous les combien (un nombre entier).', 'interval');
  return { every: unit, interval: (old || 1) * n };
}

/** Un rythme comme la règle le garde : un ancien trimestre ou semestre en mois, chaque = 1. @param {any} every @param {any} interval @returns {[string|null, number]} */
function rhythmOf(every, interval) {
  const n = Number.isSafeInteger(interval) ? interval : 1;
  const old = /** @type {Record<string, number>} */ ({ quarter: 3, half: 6 })[every] || 0;
  if (old) return ['month', old * n];
  return every ? [every, n] : [null, 1];
}

/**
 * Champs validés d'une opération programmée (D18). cur : la règle modifiée (sa première date passée reste permise, ses
 * comptes archivés depuis aussi). anchored : la première date n'est qu'un ancrage (ses dates ne comptent qu'à partir de
 * begins), elle peut être passée.
 * @param {State} s @param {Record<string, any>} c @param {Ctx} ctx @param {import('./dues.js').Schedule|null} cur @param {{ anchored?: boolean }} [o]
 */
function scheduleFields(s, c, ctx, cur, { anchored = false } = {}) {
  const kind = c.kind;
  if (!['expense', 'income', 'transfer'].includes(kind)) fail(M.badKind);
  if (Number.isSafeInteger(c.amount) && c.amount > MAX_AMOUNT) fail(M.tooBig, 'amount');
  if (!isPositiveAmount(c.amount)) fail(M.amount, 'amount');
  const w = wallet(s, c.accountId);
  if (w.archived_at && w.id !== cur?.wallet) fail(archivedWallet(w.name), 'archived');
  let to = null, cat = null, reserve = null;
  if (kind === 'transfer') {
    if (!c.toAccountId) fail(M.to, 'to');
    if (c.toAccountId === c.accountId) fail(M.sameWallet, 'same_wallet');
    const t = wallet(s, c.toAccountId);
    if (t.archived_at && t.id !== cur?.to) fail(archivedWallet(t.name), 'archived');
    if (t.currency !== w.currency) fail(M.currency, 'currency');
    to = t.id;
  } else {
    if (!c.categoryId) fail(M.pickCategory, 'category');
    const k = category(s, c.categoryId);
    if (k.kind !== kind) fail(catOfKind(kind), 'category');
    if (k.archived_at && k.id !== cur?.category) fail(archivedCat(k.name), 'archived');
    cat = k.id;
  }
  if (c.reserve) {
    // la réserve qui paie une dépense (depuis son épargne), ou que remplit un virement (vers son épargne) ; jamais une rentrée
    const r = reservesOf(s).find(x => x.id === c.reserve) || fail(M.noReserve, 'not_found');
    if (r.closed && r.id !== cur?.reserve) fail(M.closed, 'closed');
    if (kind === 'income') fail(`Un revenu ne se rattache pas à ${RES.a}.`, 'reserve');
    if (kind === 'expense' && r.wallet !== w.id) fail(`${RES.A} paie depuis son épargne : choisis ce portefeuille.`, 'reserve');
    if (kind === 'transfer' && r.wallet !== to) fail(`${RES.A} se remplit par un virement vers son épargne.`, 'reserve');
    reserve = r.id;
  } else if (kind === 'expense' && w.savings && !w.spend_ok && !w.emergency) {
    fail(savingsNoSpend(w.name), 'savings');
  }
  if (isDebtRow(w) || (to && isDebt(s, to))) fail(M.debtApart, 'debt');
  if (!validDate(c.start)) fail('Choisis la première date.', 'start');
  if (c.start < ctx.today && c.start !== cur?.start && !anchored) fail(notPast('La première date'), 'start');
  // rythme : une unité et tous les combien ; un ancien rythme (« quarter », « half ») devient des mois
  const old = /** @type {Record<string, number>} */ ({ quarter: 3, half: 6 })[c.every] || 0;
  const every = old ? 'month' : c.every ?? null;
  if (every !== null && !EVERY.includes(every)) fail('Répétition inconnue.', 'every');
  const n = c.interval ?? 1;
  if (every !== null && (!Number.isSafeInteger(n) || n < 1 || n > MAX_INTERVAL)) fail('Indique tous les combien (un nombre entier).', 'interval');
  const interval = every ? (old || 1) * n : 1;
  const days = startDays(c.start, c.days, every, interval);
  // la lecture d'une règle par mois d'un seul jour (« le 2e lundi », « le dernier jour ») : permise par sa première date
  const by = c.by ?? null;
  if (by !== null) {
    if (every !== 'month' || days.length) fail('« Le 2e lundi », « le dernier jour » : seulement pour un seul jour, chaque mois ou tous les N mois.', 'by');
    if (!byOptions(c.start).includes(by)) fail(by === 'weekday' ? 'Un 5e jour de la semaine n’existe pas chaque mois : choisis « le dernier ».' : by === 'lastweekday' ? 'Ce jour n’est pas dans la dernière semaine de son mois.' : 'Ce jour n’est pas le dernier de son mois.', 'by');
  }
  const end = c.end ?? null, times = c.times ?? null;
  if (end !== null && times !== null) fail('Une fin : une date ou un nombre de fois, pas les deux.', 'end');
  if (end !== null && (!validDate(end) || end < c.start)) fail('La fin ne peut pas venir avant la première date.', 'end');
  if (times !== null && (!Number.isSafeInteger(times) || times < 1 || (times > 999 && !anchored))) fail(M.times, 'times');
  return { kind, amount: c.amount, currency: w.currency, wallet: w.id, to, category: cat, note: clean(c.note, 120), start: c.start,
    every, interval: every && interval > 1 ? interval : null, end: every ? end : null, times: every ? times : null, reserve,
    ...(days.length ? { days } : {}), ...(by ? { by } : {}) };
}

/**
 * Les autres jours de départ d'une règle (D18 revu le 2026-11-18) : des décalages en jours depuis la première date ; avec une
 * répétition, ils tiennent dans sa première période (lundi, mardi, vendredi de la même semaine).
 * @param {string} start @param {any} raw @param {import('./dues.js').Every|null} every @param {number} interval @returns {number[]}
 */
function startDays(start, raw, every, interval) {
  const list = raw ?? [];
  if (!Array.isArray(list) || list.some((/** @type {any} */ x) => !Number.isSafeInteger(x) || x < 1 || x > 3660)) fail('Les jours choisis sont illisibles.', 'days');
  const days = [...new Set(/** @type {number[]} */ (list))].sort((a, b) => a - b);
  if (days.length > 62) fail('Choisis au plus 63 jours.', 'days');
  if (every && days.length && addDays(start, days[days.length - 1]) >= /** @type {string} */ (nthDate({ start, every, interval }, 1))) fail('Choisis des jours dans une même période (une semaine, un mois…).', 'days');
  return days;
}

/** @param {State} s @param {string} id */
function openReserve(s, id) {
  const r = reservesOf(s).find(x => x.id === id) || fail(M.noReserve, 'not_found');
  if (r.closed) fail(M.closed, 'closed');
  return r;
}
/**
 * Champs validés d'une réserve (category : la catégorie de dépenses quand on l'utilise, facultative).
 * @param {Record<string, any>} c @param {Ctx} ctx @param {import('./reserves.js').Reserve|null} cur @param {State} s
 */
function reserveFields(c, ctx, cur, s) {
  const name = clean(c.name, 28);
  if (!name) fail(M.name, 'name');
  if (Number.isSafeInteger(c.amount) && c.amount > MAX_AMOUNT) fail(M.tooBig, 'amount');
  if (!isPositiveAmount(c.amount)) fail('Indique le montant visé.', 'amount');
  if (cur && c.amount <= cur.used) fail('Le montant visé doit dépasser ce qui a déjà été utilisé.', 'amount');
  // en pause (D17 revu) : une réserve sans date se modifie sans en recevoir une (Reprendre la lui redonne)
  const stillPaused = !!cur && !cur.due && !c.due;
  if (!stillPaused) {
    if (!validDate(c.due)) fail('Choisis la date.', 'due');
    if (c.due !== cur?.due && c.due < ctx.today) fail(notPast('La date'), 'due');
    if (c.due < (cur?.start ?? ctx.today)) fail('La date ne peut pas venir avant le début.', 'due');
  }
  const mode = c.mode === 'gradual' ? 'gradual' : c.mode === 'once' || c.mode == null ? 'once' : fail('Mode inconnu.');
  let cat = c.category || null;
  // la catégorie de la dépense est obligatoire (revu le 2026-11-10 : sans elle, chaque utilisation la redemandait)
  // (une ancienne réserve sans catégorie reste modifiable — Repousser… — et la demande à l'utilisation)
  if (!cat && (!cur || 'category' in c && cur.category)) fail('Choisis la catégorie de la dépense.', 'category');
  if (cat) {
    const k = category(s, cat);
    if (k.kind !== 'expense') fail(M.pickExpenseCat, 'category');
    if (k.archived_at && cat !== cur?.category) fail(archivedCat(k.name), 'archived');
  }
  return { name, amount: c.amount, due: stillPaused ? null : c.due, mode, category: cat };
}

/**
 * La charge utile d'un budget.updated : le budget tel qu'il est, avec ce qui change (o). cut seulement s'il en a.
 * @param {import('./budgets.js').Budget} cur @param {{ amount?: number, start?: string, end?: string, repeat?: boolean, period?: any, cut?: any }} o
 */
function budgetPayload(cur, o) {
  const cut = 'cut' in o ? o.cut : cur.cut ?? null;
  return { id: cur.id, category: cur.category, amount: o.amount ?? cur.amount, currency: cur.currency, start: o.start ?? cur.startOn ?? cur.start,
    end: o.end ?? cur.endOn ?? cur.end, repeat: o.repeat ?? cur.repeat, period: o.period ?? cur.period, ...(cut ? { cut } : {}) };
}
/**
 * La charge utile d'un budget.created. @param {string} id @param {ReturnType<typeof budgetForm>} b @param {string} currency
 * @param {string|null} from le budget d'avant (reconduit, remplacé, changé de rythme)
 */
const createdEvent = (id, b, currency, from) => ({ type: 'budget.created', payload: { id, category: b.category, amount: b.amount, currency, start: b.start, end: b.end,
  repeat: b.repeat, period: b.period, ...(from ? { from } : {}), ...(b.cut ? { cut: b.cut } : {}) } });

/**
 * Couper un budget la veille (2026-12-01, avec l'utilisateur : Remplacer l'actuel, un personnalisé qui change de rythme) :
 * il finit hier, sa dernière période plus courte (cut 'end' : elle n'a pas de verdict dans l'historique) ; aucun jour
 * vécu (il commence aujourd'hui ou plus tard) : supprimé. Un ancien budget sans rythme devient personnalisé sur sa
 * période d'hier. Déjà fini : rien.
 * @param {import('./budgets.js').Budget} b @param {string} today @returns {NewEvent[]}
 */
function cutEvents(b, today) {
  const y = shiftDay(today, -1);
  const first = b.startOn || b.start;
  if (b.start > y || first > y) return [{ type: 'budget.deleted', payload: { id: b.id, on: today } }];
  if (!b.repeat && b.end <= y) return [];
  if (!b.period) {
    const w = /** @type {{ start: string, end: string }} */ (currentWindow(b, y));
    return [{ type: 'budget.updated', payload: budgetPayload(b, { amount: periodAmount(b, w), start: w.start, end: y, repeat: false, period: 'custom', cut: 'end' }) }];
  }
  return [{ type: 'budget.updated', payload: budgetPayload(b, { start: first, end: y, repeat: false, cut: withCut(b.cut, 'end') }) }];
}

/**
 * L'état après des événements décidés, sur une copie (les règles d'un budget qui suit dans le même lot se vérifient dessus).
 * @param {State} s @param {NewEvent[]} events @param {Ctx} ctx
 */
function afterEvents(s, events, ctx) {
  const t = cloneState(s);
  events.forEach((ev, i) => apply(t, { seq: s.head.seq + i + 1, id: '', type: ev.type, v: 1, at: s.head.at || ctx.today, device: '', data: ev.payload }));
  return t;
}

/**
 * Budget validé (création ou modification) : ses dates telles qu'enregistrées. Chaque mois : start, un jour du premier
 * mois (le mois de l'app qui le contient) ; end, la fin de ce premier mois s'il se répète, sinon celle de son arrêt.
 * Chaque semaine : end, la fin de sa première semaine, ou de la dernière une fois arrêté. Personnalisé : ses dates.
 * Règles (2026-12-01, avec l'utilisateur) : un seul budget à la fois par catégorie (à la création, un chevauchement
 * propose « Remplacer l'actuel » ou « Commencer après » : code partial) ; une principale et ses sous-catégories ont la
 * même base — le rythme d'une sous-catégorie est celui de sa principale, la somme de ses sous-catégories ne dépasse pas
 * la principale, une principale prend le rythme de ses sous-catégories et vaut au moins leur somme (période en cours,
 * montant en vigueur ; à la création comme en modifiant).
 * @param {State} s
 * cut (2026-12-01, avec l'utilisateur) : chaque mois, les bornes exactes d'un budget coupé ('start' : sa première période
 * commence à start ; 'end' : sa dernière finit à end) ; ailleurs, gardé tel quel (une coupe passée, pour l'historique).
 * @param {{ category: any, amount: any, period: any, start: any, end: any, repeat: boolean, cut?: import('./budgets.js').Cut }} b
 * @param {Ctx} ctx
 * @param {import('./budgets.js').Budget|null} cur budget modifié (sa catégorie archivée depuis reste permise)
 */
function budgetForm(s, b, ctx, cur) {
  if (!b.category) fail(M.pickCategory, 'category');
  const c = category(s, b.category);
  if (c.kind !== 'expense') fail(M.pickExpenseCat, 'category');
  if (c.archived_at && (!cur || cur.category !== c.id)) fail(archivedCat(c.name), 'archived');
  if (Number.isSafeInteger(b.amount) && b.amount > MAX_AMOUNT) fail(M.tooBig, 'amount');
  if (!isPositiveAmount(b.amount)) fail(M.amount, 'amount');
  const period = b.period;
  if (!['month', 'week', 'custom'].includes(period)) fail(M.period, 'period');
  const ms = settingsOf(s).monthStart;
  if (!validDate(b.start)) fail(M.badDate, 'date');
  const repeat = period !== 'custom' && !!b.repeat;
  /** @type {string} */
  let end;
  // la première période, et la fin de la dernière (lue comme le fera budgets.js)
  let first = { start: b.start, end: b.end }, last = b.end;
  if (period === 'custom') {
    if (!validDate(b.end)) fail(M.badDate, 'date');
    if (b.end < ctx.today) fail(notPast('La fin'), 'end');
    if (b.start > b.end) fail('La fin ne peut pas venir avant le début.', 'date');
    end = b.end;
  } else {
    first = period === 'month' ? (cutStart(b) ? { start: b.start, end: budgetMonth(b.start, ms).end } : budgetMonth(b.start, ms)) : { start: b.start, end: shiftDay(b.start, 6) };
    if (!repeat && (!validDate(b.end) || b.end < b.start)) fail(M.badDate, 'date');
    end = repeat ? first.end : b.end;
    last = repeat ? '9999-12-31' : period === 'month' && !cutEnd(b) ? budgetMonth(b.end, ms).end : b.end;
    if (last < ctx.today) fail(notPast('La fin'), 'end');
    // il commence sur la période en cours, ou plus tard : pas de première période déjà finie
    if (!cur && first.end < ctx.today) fail('Un budget commence sur la période en cours, ou plus tard.', 'start');
  }
  const nb = { start: first.start, end: repeat ? first.end : last, repeat, period };
  const code = cur ? cur.currency : settingsOf(s).currency;
  const all = budgetsOf(s).filter(x => x.id !== cur?.id);
  // un seul budget à la fois par catégorie (deux d'avant restent jusqu'à ce qu'on en touche un)
  const other = all.find(x => x.category === c.id && meet(x, nb, ctx.today));
  if (other) {
    const ow = currentWindow(other, ctx.today < other.start ? other.start : ctx.today) || { start: other.start, end: other.end };
    const upTo = other.repeat ? ow.end : other.end;
    const amt = money(periodAmount(other, ow), { cur: other.currency });
    const what = other.repeat ? `${c.name} a déjà un budget de ${amt} ${rhythmWords(other)}.` : `${c.name} a déjà ${amt} jusqu’au ${shortDate(other.end)}.`;
    // dans une autre monnaie que la principale (2026-12-10, avec l'utilisateur) : il ne compte déjà plus, on le dit — le
    // remplacer tout de suite est alors le choix évident
    const foreign = other.currency !== settingsOf(s).currency ? ` En ${currencyOf(other.currency)?.long || other.currency}, il ne compte plus dans Disponible.` : '';
    if (cur) fail(`${what} Un seul budget à la fois : supprime ou arrête l’autre d’abord.`, 'overlap', { id: other.id });
    // commencer après : le lendemain de sa période (chaque mois : le mois suivant)
    let after = shiftDay(upTo, 1);
    if (period === 'month' && budgetMonth(after, ms).start < after) after = shiftDay(budgetMonth(after, ms).end, 1);
    fail(what + foreign, 'partial', { id: other.id, end: upTo, after, repeat: other.repeat });
  }
  // principale et sous-catégories : même base
  const ref = nb.start > ctx.today ? nb.start : ctx.today;
  const now = (/** @type {import('./budgets.js').Budget} */ x) => periodAmount(x, currentWindow(x, ref) || { start: x.start, end: x.end });
  const mine = all.filter(x => x.currency === code && meet(x, nb, ctx.today));
  const parentId = c.parent_id;
  if (parentId) {
    const p = mine.find(x => x.category === parentId);
    if (p) {
      const pname = category(s, parentId).name;
      if (!p.period) fail(`Choisis d’abord un rythme pour le budget de ${pname}.`, 'period', { id: p.id });
      if (!sameRhythm(p, nb)) fail(`Le budget de ${pname} est ${rhythmWords(p)} : celui de ${c.name} aussi.`, 'period', { id: p.id });
      const used = mine.filter(x => x.category !== c.id && x.category !== parentId && s.accounts.get(x.category)?.parent_id === parentId).reduce((n, x) => n + now(x), 0);
      const room = now(p) - used;
      if (b.amount > room) fail(`Il reste ${money(Math.max(0, room), { cur: code })} dans ${pname} pour ses sous-catégories.`, 'amount', { room: Math.max(0, room) });
    }
  } else {
    const kids = mine.filter(x => s.accounts.get(x.category)?.parent_id === c.id);
    if (kids.length) {
      if (kids.some(x => !sameRhythm(x, kids[0]))) fail(`Les budgets des sous-catégories de ${c.name} n’ont pas tous le même rythme : donne-leur le même d’abord.`, 'period');
      if (!sameRhythm(kids[0], nb)) fail(`Les budgets de ses sous-catégories sont ${rhythmWords(kids[0])} : celui de ${c.name} aussi.`, 'period', { id: kids[0].id });
      const sum = kids.reduce((n, x) => n + now(x), 0);
      if (b.amount < sum) fail(`Au moins ${money(sum, { cur: code })} : la somme de ses sous-catégories.`, 'amount', { min: sum });
    }
  }
  return { category: c.id, amount: b.amount, period, start: b.start, end, repeat, cut: b.cut ?? null };
}

/**
 * Une modification ne laisse pas de montant changé pour une seule fois (2026-11-24) qui ne vaut plus : celui d'une date
 * qui n'existe plus dans l'échéance (sinon il reviendrait si la date réapparaissait), ou celui d'une fois encore à régler
 * dont la devise change (12 000 F ne deviennent pas 120,00 €). Les événements de la modification sont rejoués sur une
 * copie de l'état ; ces fois reprennent le montant de la règle (« schedule.adjusted », amount null, dans la même
 * commande). Une fois réglée ou passée qui reste garde le sien.
 * De même pour une fois déplacée (2026-11-30, avec l'utilisateur) : sa date disparue, ou sa date choisie qui croiserait
 * une fois voisine dans la nouvelle règle (staleMoves), elle reprend la date de la règle (date null).
 * @param {State} s @param {string} id @param {NewEvent[]} events @param {Ctx} ctx @returns {NewEvent[]}
 */
function withStaleAdjusts(s, id, events, ctx) {
  const root = rootOf(s, id);
  const r0 = scheduleById(s, root);
  if (!events.length || (!Object.keys(r0?.amounts || {}).length && !Object.keys(r0?.dates || {}).length)) return events;
  const t = cloneState(s);
  events.forEach((ev, i) => apply(t, { seq: s.head.seq + i + 1, id: '', type: ev.type, v: 1, at: s.head.at || ctx.today, device: '', data: ev.payload }));
  const before = chainOf(s, root), after = chainOf(t, root);
  const done = doneOf(t);
  const amounts = scheduleById(t, root)?.amounts || {};
  const moves = new Set(staleMoves(t, root));
  /** @type {NewEvent[]} */
  const out = [...events];
  for (const d of [...new Set([...Object.keys(amounts), ...moves])].sort()) {
    let stale = false;
    if (amounts[d] != null) {
      const was = before.find(r => isDateOf(r, d));
      const now = after.find(r => isDateOf(r, d));
      stale = !(now && was && (now.currency === was.currency || !isPending(t, now, d, done)));
    }
    if (!stale && !moves.has(d)) continue;
    out.push({ type: 'schedule.adjusted', payload: { id: root, on: d, amount: stale ? null : amounts[d] ?? null, ...(moves.has(d) ? { date: null } : {}) } });
  }
  return out;
}

/**
 * Valide une commande et renvoie les événements à enregistrer.
 * @param {State} s
 * @param {Command} cmd
 * @param {Ctx} ctx
 * @returns {NewEvent[]}
 */
export function decide(s, cmd, ctx) {
  const d = DECIDERS[cmd.type];
  if (!d) fail('Commande inconnue : ' + cmd.type);
  return d(s, cmd, ctx);
}

/**
 * Aperçu sans rien écrire : la commande passerait-elle ? Renvoie null ou l'erreur.
 * @param {State} s @param {Command} cmd @param {Ctx} ctx
 * @returns {DomainError|null}
 */
export function preview(s, cmd, ctx) {
  try { decide(s, cmd, ctx); return null; } catch (e) { if (e instanceof DomainError) return e; throw e; }
}

export { currencyOf };
