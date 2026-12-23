// Argent à répartir (D11, 2026-11-09, revu le 2026-11-10) : « Plus tard » sur la feuille d'une rentrée ne veut pas dire
// « oublié ». C'est le rappel d'une DÉCISION pas encore prise, pas un montant restant (l'argent ne garde pas d'étiquette :
// on ne peut pas suivre ce qui reste d'une rentrée). Les rentrées laissées pour plus tard se cumulent dans UN message de
// la cloche (« 200 000 F à répartir · Arrivés le 9 nov. », bouton « Répartir » vers Budget). Le message part de lui-même dès qu'une destination est donnée : un budget créé,
// de l'argent mis de côté (virement vers un portefeuille hors du total), ou une date « Faire durer jusqu'au … » choisie
// (2026-12-11, avec l'utilisateur). Préférences du téléphone, pas le journal.
import { pref } from './store.js';
import { money, shortDate, today } from './format.js';
import { messages, notify, resolve } from './inbox.js';

/** @typedef {{ amount: number, n: number, since: string }} ToAssign */

/** Une rentrée laissée pour plus tard. @param {number} amount (monnaie principale) */
export function remindLater(amount) {
  // rappel supprimé de la cloche (2026-12-23) : on ne veut plus de ces rentrées-là, on repart de celle-ci
  const cur = messages().some(m => m.key === 'assign') ? /** @type {ToAssign|null} */ (pref('toAssign')) : null;
  const next = { amount: (cur?.amount || 0) + amount, n: (cur?.n || 0) + 1, since: cur?.since || today() };
  pref('toAssign', next);
  notify({
    key: 'assign', kind: 'warn', title: `${money(next.amount)} à répartir`,
    body: `Arrivés ${next.n > 1 ? 'depuis ' : ''}le ${shortDate(next.since)}.`,
    action: { label: 'Répartir', id: 'assign' },
  });
}

/** Une destination a été donnée : le rappel part. */
export function assigned() {
  if (!pref('toAssign')) return;
  pref('toAssign', null);
  resolve('assign');
}
