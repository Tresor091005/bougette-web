// L'onglet « Prêt/dette » (D24, 2027-01-01, avec l'utilisateur) : entre toi et quelqu'un — prêter, emprunter, rendre, recevoir.
// Un seul formulaire pour les quatre : de qui à qui, la double flèche d'un virement pour changer de sens (2027-01-02, avec
// l'utilisateur : « Prêt » seul cachait les dettes), la phrase qui dit ce qu'on fait puis où vous en serez. Il sert
// aussi au + de « Prêts et dettes » (« On me doit | Je dois » à la place des types) et à la page de quelqu'un (un titre : on
// sait déjà avec qui). C'est un virement entre un de tes portefeuilles et cette personne (syncLoan, state.js).
// « C'était avant », dans le choix du portefeuille : un prêt d'avant Bougette, aucun solde ne bouge. « Un achat à crédit »
// devient une dépense qui n'est sortie d'aucun portefeuille ; il se choisit aussi depuis une dépense ordinaire.
// « Rendu quand ? » n'est proposé que si l'opération ajoute à ce qui est dû ; « Des intérêts ? », que si c'est toi qui dois, une
// fois la date choisie — pas pour du pain pris à crédit : la même ligne que les frais d'un virement.
import { account, balances, category, noteDebt, updateBefore, updateTx, debtById, costCategory } from '../../core/store.js';
import { buzz, $, $$ } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { esc, money, today, unitDec } from '../../core/format.js';
import { entryDraft } from '../../domain/entry-rules.js';
import { planFor } from '../../domain/debts.js';
import { ofName } from '../../domain/words.js';
import { accountPill, debtPill, pickAccount } from '../pickers.js';
import { amountSheet } from '../amount-sheet.js';
import { pickWho, editWho, pickPlan, planLabel, promiseWallet, recentDebts, willOwe, owesText } from '../debt-sheets.js';
import { after, cur, isLoan, onCredit, planning, withDebt } from './state.js';

/** @typedef {import('./state.js').Entry} Entry */

/** La personne de cette saisie (prêt ou achat à crédit), ou null. @param {Entry} E */
export const whoOf = E => account(onCredit(E) ? E.st.accountId : E.st.who) || null;
/** Où vous en êtes sans cette opération : positif, on te doit. @param {Entry} E */
function balanceBefore(E) {
  const w = whoOf(E);
  if (!w) return 0;
  return after(E, w.id) - (onCredit(E) || E.st.owe ? -E.st.amount : E.st.amount);
}
/** L'opération rend-elle de l'argent (au lieu d'en prêter ou d'en emprunter) ? @param {Entry} E */
const givesBack = E => { const b = balanceBefore(E); return E.st.owe ? b > 0 : b < 0; };
/** Reste-t-il quelque chose à rendre plus tard à cause d'elle ? @param {Entry} E */
const addsDebt = E => !givesBack(E) || E.st.amount > Math.abs(balanceBefore(E));
/** À rendre en tout, avec ce que ça coûte en plus. @param {Entry} E */
const total = E => E.st.amount + (costOffered(E) && E.st.cost ? E.st.cost : 0);
/** Ce qui restera à rendre à cause d'elle (moins, si l'autre te devait déjà quelque chose). @param {Entry} E */
const later = E => (E.st.amount ? Math.min(total(E), Math.abs(after(E, /** @type {any} */ (whoOf(E)).id)) + total(E) - E.st.amount) : 0);
/** Une unité de sa devise : 1 F, 100 centimes. @param {Entry} E */
const unit = E => 10 ** unitDec(cur(E));

/** Les quatre gestes, en un titre (ouvert depuis la page de quelqu'un). HTML. @param {Entry} E */
export function loanTitle(E) {
  const w = whoOf(E), name = esc(w?.name || '');
  if (onCredit(E)) return `À crédit chez ${name}`;
  return E.st.owe ? (givesBack(E) ? `${name} te rend` : `${name} te prête`) : givesBack(E) ? `Tu rends à ${name}` : `Tu prêtes à ${name}`;
}

/**
 * Un prêt, un achat à crédit : c'est arrivé. Ni règle, ni date à venir, ni réserve ; ce qu'on quitte (un virement, une dépense
 * programmée) est gardé pour le retour. À appeler avant de changer de type. @param {Entry} E
 */
function itHappened(E) {
  const { st } = E, { date, when, endMode, end, times } = st;
  if (!withDebt(E)) E.kept = { to: st.toAccountId, asked: E.planAsked, st: { date, when, endMode, end, times } };
  st.when = null; E.planAsked = false; st.reserveId = null; st.other = false;
  if (date > today()) st.date = today();
}
/** L'onglet « Prêt/dette » s'ouvre : le portefeuille choisi reste le tien ; d'un achat à crédit, la personne reste. @param {Entry} E */
export function enterLoan(E) {
  const { st } = E, a = account(st.accountId);
  itHappened(E);
  if (a?.debt) st.who = a.id; else if (a) st.mine = a.id;
  st.type = 'transfer'; E.opType = 'loan';
}
/** On en sort, ou d'un achat à crédit : ton portefeuille revient, et ce qu'on avait quitté (sauf si la date a changé depuis). @param {Entry} E */
export function leaveLoan(E) {
  const { st, kept } = E, mine = account(st.mine), to = account(kept?.to);
  st.accountId = st.mine; st.before = false;
  st.toAccountId = to && to.id !== st.mine && to.currency === mine?.currency ? to.id : null;
  if (kept && st.date === (kept.st.date > today() ? today() : kept.st.date)) { Object.assign(st, kept.st); E.planAsked = kept.asked; }
  E.kept = null;
}
/** Un achat à crédit : une dépense, due à cette personne. @param {Entry} E @param {string} who */
function toCredit(E, who) {
  const { st } = E;
  itHappened(E); st.before = false;
  st.type = E.opType = 'expense'; st.owe = true; st.who = who; st.accountId = who; st.toAccountId = null;
  if (st.categoryId && category(st.categoryId)?.type !== 'expense') st.categoryId = null;
}
/** Payé tout de suite, finalement : une dépense ordinaire — ou, ouvert depuis « Prêts et dettes », de nouveau un prêt. @param {Entry} E @param {string} mine */
export function leaveCredit(E, mine) {
  const { st } = E;
  if (E.debts) { enterLoan(E); st.owe = true; }
  st.mine = mine;
  if (!E.debts) leaveLoan(E);
  E.refresh();
}
/** À crédit, depuis une dépense ordinaire : chez qui ? @param {Entry} E */
export async function chooseCredit(E) {
  const { st } = E, a = account(st.accountId);
  if (a && !a.debt) st.mine = a.id;
  const who = await pickWho({ title: 'À crédit chez qui ?', current: a?.debt ? a.id : null, kind: 'shop' });
  if (!who) return;
  watchNew(E, who); toCredit(E, who); E.refresh();
}

/** Quelqu'un d'autre : sa monnaie décide du portefeuille (le même s'il convient). @param {Entry} E @param {string|null} who */
function setWho(E, who) {
  const { st } = E, w = account(who);
  st.who = who;
  if (w && account(st.mine)?.currency !== w.currency) st.mine = promiseWallet(w.currency);
  E.refresh();
}
/** Quelqu'un ajouté ici puis laissé sans rien : la saisie l'emporte en se fermant (entry.js). @param {Entry} E @param {string} who */
const watchNew = (E, who) => { if (!debtById(who)?.moves && !E.added.includes(who)) E.added.push(who); };

/** La ligne du haut : d'où part l'argent, où il va ; la double flèche change le sens. @param {Entry} E @param {HTMLElement} host */
export function paintLoanFrom(E, host) {
  const { st } = E, who = account(st.who), mine = st.before ? null : account(st.mine);
  const one = (/** @type {string} */ attr, /** @type {string} */ lbl, /** @type {string} */ pill, /** @type {string} */ name) => `<button type="button" class="e-wallet tw" ${attr} aria-label="${lbl} : ${name}">${pill}<b>${name}</b></button>`;
  const me = one('data-mine', st.owe ? 'Vers' : 'Depuis', mine ? accountPill(mine, 'sm') : `<span class="pill acc sm">${icon(st.before ? 'clock-counter-clockwise' : 'wallet')}</span>`, st.before ? 'C’était avant' : esc(mine?.name || 'Choisir'));
  const them = one('data-whop', 'Avec', who ? debtPill(/** @type {any} */ (who), 'sm') : `<span class="pill acc sm">${icon('user')}</span>`, esc(who?.name || 'Qui ?'));
  host.innerHTML = `${st.owe ? them : me}<button type="button" class="e-arrow" data-flip aria-label="Changer de sens">${icon('arrows-left-right')}</button>${st.owe ? me : them}`;
  $('[data-flip]', host).onclick = () => { st.owe = !st.owe; buzz(8); E.refresh(); };
  const mb = /** @type {HTMLButtonElement} */ ($('[data-mine]', host)), wb = /** @type {HTMLButtonElement} */ ($('[data-whop]', host));
  mb.onclick = () => { buzz(6); chooseMine(E); };
  wb.onclick = async () => { buzz(6); const id = await pickWho({ current: st.who }); if (id) { watchNew(E, id); setWho(E, id); } };
  // corriger ce qui datait d'avant : il reste d'avant ; depuis la page de quelqu'un, on sait déjà avec qui
  mb.disabled = E.editing && st.before;
  wb.disabled = E.debts === 'title';
}
/** Ton portefeuille — ou aucun : d'avant Bougette, ou un achat à crédit. @param {Entry} E */
async function chooseMine(E) {
  const { st } = E, fresh = !E.editing && !givesBack(E);
  const id = await pickAccount({ current: st.before ? '' : st.mine, currency: account(st.who)?.currency || null, title: st.owe ? 'Où est allé l’argent ?' : 'D’où est parti l’argent ?', extra: [
    ...(fresh ? [{ id: '*before', icon: 'clock-counter-clockwise', title: 'C’était avant', sub: 'Un vieux prêt : aucun solde ne bouge', on: st.before }] : []),
    ...(fresh && st.owe ? [{ id: '*credit', icon: 'storefront', title: 'Un achat à crédit', sub: 'Tu as pris, tu paieras plus tard' }] : []),
  ] });
  if (!id) return;
  if (id === '*credit') {
    const who = st.who || (await pickWho({ title: 'À crédit chez qui ?', kind: 'shop' }));
    if (!who) return;
    watchNew(E, who); toCredit(E, who);
  } else if (id === '*before') st.before = true;
  else { st.before = false; st.mine = id; }
  E.refresh();
}

/** Avec qui ? Les plus récents en gélules, puis « Quelqu'un » — il reste toujours à l'écran. @param {Entry} E @param {HTMLElement} host */
export function paintWho(E, host) {
  const { st } = E;
  E.shownFor = null;
  host.hidden = E.debts === 'title' || (E.editing && st.before);
  if (host.hidden) return;
  host.setAttribute('aria-label', 'Avec qui');
  const all = recentDebts(account(st.who)?.currency || account(st.mine)?.currency || null), chosen = all.find(d => d.id === st.who);
  let list = all.slice(0, 5);
  if (chosen && !list.includes(chosen)) list = [chosen, ...list];
  host.innerHTML = list.map(d => `<button type="button" class="sc dt-sc${d.id === st.who ? ' on' : ''}" data-w="${esc(d.id)}" role="radio" aria-checked="${d.id === st.who}" aria-label="${esc(d.name)}, ${owesText(d.balance, d.currency)}">${debtPill(/** @type {any} */ (account(d.id)), 'sm')}<span>${esc(d.name)}</span></button>`).join('')
    + `<button type="button" class="sc more" data-someone>${icon('plus')}<span>Quelqu’un</span></button>`;
  const more = /** @type {HTMLElement} */ ($('[data-someone]', host)), edge = host.getBoundingClientRect().right - parseFloat(getComputedStyle(host).paddingRight || '0');
  let out = list.length < all.length;
  for (const chip of [...$$('[data-w]:not(.on)', host)].reverse()) {
    if (more.getBoundingClientRect().right <= edge) break;
    host.removeChild(chip); out = true;
  }
  host.onclick = async e => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-w], [data-someone]'));
    if (!b) return;
    buzz(6);
    if (b.dataset.w) return setWho(E, b.dataset.w === st.who ? null : b.dataset.w);
    // tout le monde est déjà là : quelqu'un de nouveau, tout de suite
    const id = out ? await pickWho({ current: st.who }) : await editWho(null, { currency: account(st.mine)?.currency || null });
    if (id) { watchNew(E, id); setWho(E, id); }
  };
}

/**
 * Ce que la phrase dit : ce qu'on est en train de faire tant qu'aucun montant n'est tapé (le titre le dit déjà sur la page de
 * quelqu'un), puis où vous en serez. HTML. @param {Entry} E
 */
export function loanSay(E) {
  const w = whoOf(E), owe = E.st.owe;
  if (!w) return owe ? 'Tu empruntes à qui ?' : 'Tu prêtes à qui ?';
  const now = balanceBefore(E), name = esc(w.name), sum = `<b>${money(Math.abs(now), { cur: w.currency })}</b>`;
  if (E.st.amount) return willOwe(w.name, after(E, w.id) - (costOffered(E) && E.st.cost ? E.st.cost : 0), w.currency);
  const owes = !now ? '' : now > 0 ? `${name} te doit ${sum}` : `Tu dois ${sum} à ${name}`;
  if (onCredit(E) || E.debts === 'title') return owes;
  return `${loanTitle(E)}${!now ? '' : givesBack(E) ? `, sur ${sum}` : now > 0 ? `, qui te doit déjà ${sum}` : `, tu lui dois déjà ${sum}`}`;
}
/** Le verbe du bouton, et avec qui. @param {Entry} E @returns {{ verb: string, to: string }} */
export function loanVerb(E) {
  const w = whoOf(E), name = esc(w?.name || ''), back = givesBack(E);
  if (E.editing) return { verb: 'Enregistrer', to: '' };
  if (E.st.before) return { verb: 'Noter', to: '' };
  return E.st.owe ? (back ? { verb: 'Recevoir', to: ofName(name) } : { verb: 'Emprunter', to: `à ${name}` }) : { verb: back ? 'Rendre' : 'Prêter', to: `à ${name}` };
}

// --- « Rendu quand ? » ---
/** @param {Entry} E */
const backOffered = E => !E.editing && !E.due && (isLoan(E) || onCredit(E)) && !!whoOf(E) && addsDebt(E) && !!promiseWallet(cur(E));
/** La pastille, après la date : une date, plusieurs fois, ou rien. Une date d'avant le prêt ne veut plus rien dire. @param {Entry} E */
export function paintBack(E) {
  const { st, el } = E;
  if (st.back && st.back.start < st.date) st.back = null;
  let b = /** @type {HTMLButtonElement|null} */ ($('[data-backp]', el));
  if (!backOffered(E)) { if (b) b.remove(); return; }
  if (!b) {
    b = document.createElement('button');
    b.type = 'button'; b.className = 'mp'; b.dataset.backp = ''; b.innerHTML = '<span></span>';
    b.onclick = async () => {
      buzz(6);
      const got = await pickPlan({ plan: st.back, total: later(E), cur: cur(E), owe: onCredit(E) || st.owe, min: st.date });
      if (got === undefined) return;
      st.back = got; E.refresh();
    };
    $('[data-datep]', el).insertAdjacentElement('afterend', b);
  }
  /** @type {HTMLElement} */ ($('span', b)).textContent = planLabel(st.back, later(E), unit(E));
  b.classList.toggle('set', !!st.back);
}

// --- « Des intérêts ? » : ce que tu rendras en plus ---
/** @param {Entry} E */
export function costOffered(E) {
  const { st } = E;
  if (E.editing || !whoOf(E) || !st.amount || !(onCredit(E) || (isLoan(E) && st.owe && !st.before && !givesBack(E)))) return false;
  return !!(st.back || st.cost) && !!costCategory();
}
/** @param {Entry} E @param {HTMLElement} box */
export function paintCost(E, box) {
  const { st } = E, c = cur(E), on = st.cost > 0, credit = onCredit(E);
  const m = (/** @type {number} */ v) => money(v, { cur: c });
  box.hidden = false;
  box.innerHTML = `<button type="button" class="e-fee-t${on ? ' on' : ''}" data-cost-t role="checkbox" aria-checked="${on}"><span class="wk-box">${icon('check')}</span><span>${on ? 'En plus' : credit ? 'Plus cher à crédit ?' : 'Des intérêts ?'}</span></button>
    ${on ? `<button type="button" class="e-fee-a" data-cost-a aria-label="Changer ce que tu rendras en plus">${m(st.cost)}</button><span class="e-fee-c">${m(st.amount + st.cost)} en tout</span>` : ''}`;
  const ask = async () => {
    const res = await amountSheet({ title: credit ? 'Le prix à crédit' : 'À rendre en tout', question: credit ? `Combien en tout, au lieu de ${m(st.amount)} ?` : `Tu prends ${m(st.amount)}, tu rends combien ?`, value: on ? st.amount + st.cost : 0, cur: c,
      say: v => (v > st.amount ? `${m(v - st.amount)} de plus` : ''), button: v => (v ? `${m(v)} en tout` : 'En tout'), check: v => (v <= st.amount ? `Plus que ${m(st.amount)}, sinon il n’y a rien en plus.` : null) });
    if (!res || !('amount' in res)) return;
    st.cost = res.amount - st.amount; E.refresh();
  };
  $('[data-cost-t]', box).onclick = () => { buzz(6); if (on) { st.cost = 0; E.refresh(); } else ask(); };
  const a = $('[data-cost-a]', box);
  if (a) a.onclick = () => { buzz(6); ask(); };
}

/**
 * Enregistrer un prêt, un achat à crédit, ou ce qui datait d'avant ; fee : les frais de l'envoi. Une opération qu'on corrige
 * garde sa date promise (le domaine la suit). @param {Entry} E @param {{ amount: number, categoryId: string, note?: string }|null} fee
 */
export function saveDebt(E, fee) {
  const { st, tx } = E, note = st.note.trim(), credit = onCredit(E), who = /** @type {any} */ (whoOf(E)).id;
  if (E.editing) return st.before ? updateBefore({ id: tx.id, who, owe: st.owe, amount: st.amount, date: st.date, note }) : updateTx(tx.id, { ...entryDraft(st), note });
  return noteDebt({
    who, how: credit ? 'credit' : st.before ? 'before' : st.owe ? 'borrow' : 'lend', owe: st.owe, amount: st.amount, cost: costOffered(E) ? st.cost : 0, category: st.categoryId, date: st.date, note, fee,
    wallet: credit || st.before ? promiseWallet(cur(E)) : st.mine, plan: backOffered(E) ? planFor(st.back, later(E), unit(E)) : null,
  });
}
