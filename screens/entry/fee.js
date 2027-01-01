// Les frais d'un virement, dans la saisie (2026-12-11, avec l'utilisateur : plus besoin de rouvrir pour les noter).
// Un virement depuis un Mobile Money ou une banque : une ligne sous le montant. Déjà vu (le même montant depuis ce
// portefeuille) : « Frais : 100 F », cochée ; jamais vu : « Des frais ? », décochée — la cocher demande le montant, et
// l'app l'apprend. Toucher le montant le change. « Ajouter » enregistre le virement et ses frais ensemble (store.addTx,
// fee) : une dépense à part, de la catégorie des frais, sur ce portefeuille, à cette date (domain/fees.js).
import { suggestedFee, account, category } from '../../core/store.js';
import { buzz, $ } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { esc, money } from '../../core/format.js';
import { amountSheet } from '../amount-sheet.js';
import { costOffered, paintCost } from './loan.js';
import { planning } from './state.js';

/** @typedef {import('./state.js').Entry} Entry */

/** Les frais sont-ils à proposer pour cette saisie ? @param {Entry} E */
const offered = E => E.st.type === 'transfer' && !E.editing && !E.due && !E.aside && !planning(E) && !!E.st.accountId && E.st.amount > 0;

/** Repeint la ligne des frais (après un montant, un portefeuille, un type changés). @param {Entry} E */
export function paintFee(E) {
  const { st, el } = E;
  const box = $('[data-fee]', el);
  if (!box) return;
  // un emprunt, un achat à crédit (D24) : à la même place, ce que tu rendras en plus
  if (costOffered(E)) { st.fee = null; return paintCost(E, box); }
  const sug = offered(E) ? suggestedFee(st.accountId, st.amount) : null;
  if (!sug) { st.fee = null; box.hidden = true; box.innerHTML = ''; return; }
  const key = `${st.accountId}:${st.amount}`;
  // tant qu'on n'y a pas touché, la ligne suit l'habitude (le montant ou le portefeuille changent)
  if (!st.fee || (st.fee.auto && st.fee.key !== key)) st.fee = { on: sug.amount !== null, amount: sug.amount || 0, categoryId: sug.categoryId, auto: true, key };
  const f = st.fee, a = account(st.accountId), cur = a?.currency;
  box.hidden = false;
  box.innerHTML = `<button type="button" class="e-fee-t${f.on ? ' on' : ''}" data-fee-t role="checkbox" aria-checked="${f.on}"><span class="wk-box">${icon('check')}</span>
      <span>${f.on && f.amount ? 'Frais' : 'Des frais ?'}</span></button>
    ${f.on && f.amount ? `<button type="button" class="e-fee-a" data-fee-a aria-label="Changer les frais">${money(f.amount, { cur })}</button>` : ''}
    <span class="e-fee-c">${esc(category(f.categoryId)?.name || '')}</span>`;
  const ask = async () => {
    const res = await amountSheet({ title: 'Les frais', question: `Combien ${esc(a?.name || '')} a pris pour ce virement ?`, value: f.amount, cur,
      button: v => (v ? `${money(v, { cur })} de frais` : 'Pas de frais') });
    if (!res || !('amount' in res)) return;
    f.amount = res.amount; f.on = res.amount > 0; f.auto = false;
    E.refresh();
  };
  $('[data-fee-t]', box).onclick = () => {
    buzz(6);
    if (!f.on && !f.amount) { ask(); return; }
    f.on = !f.on; f.auto = false;
    E.refresh();
  };
  const amt = $('[data-fee-a]', box);
  if (amt) amt.onclick = () => { buzz(6); ask(); };
}

/** Les frais à enregistrer avec le virement, ou null. @param {Entry} E */
export function feeToSave(E) {
  const f = E.st.fee;
  if (!offered(E) || !f || !f.on || !(f.amount > 0)) return null;
  const to = account(E.st.toAccountId || '');
  return { amount: f.amount, categoryId: f.categoryId, note: to ? `Vers ${to.name}` : '' };
}
