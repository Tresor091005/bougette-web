// Le portefeuille en haut de la saisie, comme un destinataire ; pour un virement, les deux portefeuilles et la flèche.
import { account, balances, openCheckOf } from '../../core/store.js';
import { buzz, $ } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { esc, money } from '../../core/format.js';
import { ofName } from '../../domain/words.js';
import { pickAccount, accountPill, debtPill, flagDot } from '../pickers.js';
import { chooseCredit, leaveCredit, paintLoanFrom } from './loan.js';
import { cur, isLoan, onCredit, planning } from './state.js';

/** @typedef {import('./state.js').Entry} Entry */

/** @param {Entry} E */
export function paintFrom(E) {
  const { st, el } = E;
  const a = account(st.accountId);
  if (isLoan(E)) return paintLoanFrom(E, $('[data-from]', el));
  // un achat à crédit (D24) : à la place du portefeuille, chez qui
  if (onCredit(E)) {
    const host = $('[data-from]', el);
    host.innerHTML = `<button type="button" class="e-wallet" data-acc>${debtPill(a, 'sm')}<b>À crédit chez ${esc(a.name)}</b>${icon('caret-down')}</button>`;
    $('[data-acc]', host).onclick = () => chooseFrom(E);
    return;
  }
  const bal = balances();
  // virement (2026-11-10) : logo et nom seulement — ni « De / À » (la flèche et l'ordre disent le sens, le lecteur
  // d'écran les lit), ni chevron (toute la pastille se touche) : le nom a presque deux fois plus de place
  const one = (acc, lbl, attr) => lbl
    ? `<button type="button" class="e-wallet tw" ${attr} aria-label="${lbl} : ${acc ? esc(acc.name) : 'à choisir'}">${acc ? accountPill(acc, 'sm') : `<span class="pill acc sm">${icon('wallet')}</span>`}<b>${esc(acc?.name || 'Choisir')}</b></button>`
    : `<button type="button" class="e-wallet" ${attr}>${acc ? accountPill(acc, 'sm') : `<span class="pill acc sm">${icon('wallet')}</span>`}
      <b>${esc(acc?.name || 'Choisir')}</b>${acc ? flagDot(acc.id) : ''}${acc ? `<span class="bal${(bal[acc.id] || 0) < 0 ? ' loss' : ''}">${money(bal[acc.id] || 0, { cur: acc.currency })}</span>` : ''}${icon('caret-down')}</button>`;
  // une vérification ouverte sur ce portefeuille (2026-12-10, avec l'utilisateur) : la saisie le rappelle, pour corriger au
  // bon endroit
  const o = a ? openCheckOf(a.id) : null;
  const gap = o ? o.counted - (bal[a.id] || 0) : null;
  const line = gap === null ? '' : `<div class="e-vf-line${gap ? '' : ' ok'}">${gap ? `Vérification ${ofName(esc(a.name))} en cours · ${gap < 0 ? `il manque ${money(-gap, { cur: a.currency })}` : `${money(gap, { cur: a.currency })} de plus que Bougette`}` : `${esc(a.name)} : ça tombe juste, valide-le dans Mes soldes`}</div>`;
  $('[data-from]', el).innerHTML = st.type === 'transfer'
    ? `${one(a, 'De', 'data-acc')}<button type="button" class="e-arrow" data-swap aria-label="Inverser De et À"${st.toAccountId ? '' : ' disabled'}>${icon('arrows-left-right')}</button>${one(account(st.toAccountId), 'À', 'data-to')}`
    : `${one(a, '', 'data-acc')}${line}`;
  $('[data-acc]', el).onclick = () => chooseFrom(E);
  const to = $('[data-to]', el);
  if (to) to.onclick = () => chooseTo(E);
  // la flèche inverse De et À (comme une traduction) ; la saisie se recalcule (solde, réserves, Dépense permise)
  const swap = $('[data-swap]', el);
  if (swap) swap.onclick = () => {
    if (!st.toAccountId) return;
    [st.accountId, st.toAccountId] = [st.toAccountId, st.accountId];
    st.reserveId = null;
    buzz(8);
    E.refresh();
  };
}

/** @param {Entry} E */
async function chooseFrom(E) {
  const { st, due } = E;
  // une échéance se paie depuis n'importe quel portefeuille de sa devise (D18, revu le 2026-11-12)
  // une dépense d'échéance qu'aucune réserve ne paie : pas d'épargne qui refuse les dépenses (2026-11-13)
  // programmer (2026-11-26) : comme dans l'ancienne feuille, pas d'épargne qui refuse les dépenses
  const plan = planning(E) && st.type === 'expense';
  // « À crédit » (D24) : une dépense de tous les jours, payée plus tard
  const credit = onCredit(E), canCredit = credit || (st.type === 'expense' && !plan && !E.held && !st.reserveId && !st.planned);
  const id = await pickAccount({ current: st.accountId, currency: E.planned ? E.planned.currency : null, title: st.type === 'transfer' ? 'Depuis' : 'Portefeuille', spending: plan || (E.held && st.type === 'expense' && !st.reserveId),
    extra: canCredit ? [{ id: '*credit', icon: 'storefront', title: 'À crédit', sub: 'Tu paieras plus tard', on: credit }] : [] });
  if (!id) return;
  if (id === '*credit') return chooseCredit(E);
  if (credit) return leaveCredit(E, id);
  st.accountId = id;
  // revenu sur le portefeuille de la réserve qui paie l'échéance : elle repaie
  st.reserveId = due && due.reserve && id === due.wallet ? due.reserve : null;
  st.other = false;
  const to = account(st.toAccountId);
  if (st.toAccountId === id || (to && to.currency !== account(id).currency)) st.toAccountId = null;
  E.refresh();
}

/** Le portefeuille d'arrivée d'un virement ; dit s'il y en a un. @param {Entry} E */
export async function chooseTo(E) {
  const { st } = E;
  const id = await pickAccount({ current: st.toAccountId, exclude: st.accountId, currency: cur(E), title: 'Vers' });
  if (id) { st.toAccountId = id; paintFrom(E); E.paintAmount(); }
  return !!st.toAccountId;
}
