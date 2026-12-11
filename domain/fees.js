// Les frais d'un virement (2026-12-11, avec l'utilisateur : un virement depuis un Mobile Money a souvent des frais, et il
// fallait rouvrir la saisie pour les noter). Les frais restent une dépense à part — leurs rapports, budgets et catégories
// ne changent pas —, de « Frais Mobile Money » ou « Frais bancaires » (ou d'une sous-catégorie des frais), sur le
// portefeuille d'où part le virement, à sa date. Le marqueur : ces catégories, le même portefeuille, le même jour, et le
// virement noté juste avant (la saisie les enregistre ensemble ; des frais notés à la main après coup comptent aussi).
// L'aide est l'habitude : la dernière fois que ce montant est parti de ce portefeuille, les frais qui l'ont suivi.

/** @typedef {import('./queries.js').TxView} TxView */

/** Les catégories de frais : les deux par défaut et ce qui est rangé sous « Frais financiers ». @param {{ id: string, parent?: string|null }[]} cats */
export const feeCategories = cats => new Set(['fees-momo', 'fees-bank', ...cats.filter(c => c.parent === 'fees').map(c => c.id)]);

/**
 * Relie chaque dépense de frais à son virement : le dernier virement noté avant elle, le même jour, depuis le même
 * portefeuille. Une fois relié, un virement n'a qu'une dépense de frais (la première).
 * @param {TxView[]} list @param {Set<string>} fees @returns {Map<string, TxView>} virement → ses frais
 */
export function feesByTransfer(list, fees) {
  const live = list.filter(t => !t.planned && !(/** @type {any} */ (t).void));
  const transfers = live.filter(t => t.type === 'transfer').sort((a, b) => a.createdAt - b.createdAt);
  /** @type {Map<string, TxView>} */
  const out = new Map();
  for (const f of live.filter(t => t.type === 'expense' && t.categoryId && fees.has(t.categoryId)).sort((a, b) => a.createdAt - b.createdAt)) {
    let best = null;
    for (const t of transfers) if (t.accountId === f.accountId && t.date === f.date && t.createdAt <= f.createdAt) best = t;
    if (best && !out.has(best.id)) out.set(best.id, f);
  }
  return out;
}

/**
 * Les frais qu'on proposera pour un virement : ceux de la dernière fois que ce montant est parti de ce portefeuille
 * (amount null : jamais vu) ; la catégorie, celle des derniers frais de ce portefeuille, sinon celle par défaut.
 * @param {TxView[]} list @param {Set<string>} fees @param {string} walletId @param {number} amount @param {string} fallback
 * @returns {{ amount: number|null, categoryId: string }}
 */
export function learnedFee(list, fees, walletId, amount, fallback) {
  const links = feesByTransfer(list, fees);
  const mine = list.filter(t => t.type === 'transfer' && t.accountId === walletId && links.has(t.id)).sort((a, b) => b.createdAt - a.createdAt);
  const last = mine[0] ? /** @type {TxView} */ (links.get(mine[0].id)) : null;
  const same = mine.find(t => t.amount === amount);
  return { amount: same ? /** @type {TxView} */ (links.get(same.id)).amount : null, categoryId: last?.categoryId || fallback };
}
