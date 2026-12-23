// Le prochain bouton à toucher pour réussir le geste d'une leçon (Apprendre, 2026-12-23), lu sur l'écran tel qu'il est : le
// même guide filme le geste (tools/learn-shots.mjs) et éclaire le bon bouton pendant « À toi » (screens/learn.js).
// D'où qu'on parte et quoi qu'on ait touché, il ramène au geste : une feuille qui n'a rien à voir se ferme.
/** @typedef {import('../domain/lessons.js').Lesson} Lesson */
/** @typedef {{ el: HTMLElement, say: string }} Next */

const seen = (/** @type {Element} */ e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
const name = (/** @type {Element|null} */ e) => e?.textContent?.trim() || '';

/** Le bouton est-il à l'écran, sans rien dessus (le menu du bas, une feuille) ? @param {HTMLElement} el */
export function reachable(el) {
  const r = el.getBoundingClientRect();
  const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return !!top && el.contains(top);
}

/** @param {Lesson} L @returns {Next|null} */
export function nextStep(L) {
  const w = L.want;
  const sheet = [...document.querySelectorAll('.layer.open')].pop() || null;
  /** @param {string} sel @param {string} say @param {ParentNode} [root] @returns {Next|null} */
  const at = (sel, say, root = sheet || document) => {
    const el = /** @type {HTMLElement[]} */ ([...root.querySelectorAll(sel)]).filter(seen).pop();
    return el ? { el, say } : null;
  };
  /** La touche suivante pour que le montant devienne celui qu'il faut. @returns {Next|null} */
  const key = () => {
    if (w.amount === undefined) return null;
    const want = String(w.amount), now = name(/** @type {ParentNode} */ (sheet).querySelector('.e-expr')).replace(/\D/g, '').replace(/^0+/, '');
    if (now === want) return null;
    if (!want.startsWith(now)) return at('.key[data-k="del"]', 'Efface l’ancien montant');
    const rest = want.slice(now.length);
    return at(`.key[data-k="${rest.startsWith('000') ? '000' : rest[0]}"]`, 'Tape le montant');
  };
  const away = () => at('[data-close], [data-sheet-x], [data-no]', 'Ferme cette feuille');

  if (!sheet) {
    for (const s of L.start) { const n = at(s.on, s.say); if (n) return n; }
    return at('[data-back]', 'Reviens en arrière') || at('.tab[data-tab="home"]', 'Reviens à l’accueil');
  }
  // la saisie
  if (sheet.querySelector('.entry-sheet')) {
    if (!w.type) return away();
    const type = sheet.querySelector('.type-seg .on');
    if (type && /** @type {HTMLElement} */ (type).dataset.v !== w.type) return at(`.type-seg [data-v="${w.type}"]`, `Touche ${name(sheet.querySelector(`.type-seg [data-v="${w.type}"]`))}`);
    if (w.from && name(sheet.querySelector('[data-acc] b')) !== w.from.name) return at('[data-acc]', 'D’où part l’argent ?');
    if (w.to && name(sheet.querySelector('[data-to] b')) !== w.to.name) return at('[data-to]', 'Et où il arrive ?');
    const k = key();
    if (k) return k;
    if (w.cat && !sheet.querySelector(`.sc.on[data-cat="${w.cat}"]`)) {
      const c = at(`.sc[data-cat="${w.cat}"]`, '');
      return c ? { el: c.el, say: `Touche ${name(c.el)}` } : at('.sc[data-all]', 'Ouvre toutes les catégories');
    }
    const go = at('.go[data-go]', '');
    return go && { el: go.el, say: `Puis ${name(go.el.querySelector('.lbl') || go.el).split(/\s/)[0]}` };
  }
  // le choix d'un portefeuille, ouvert depuis la saisie
  if (sheet.querySelector('.pick-end')) {
    const from = w.from && name(document.querySelector('.entry-sheet [data-acc] b')) !== w.from.name ? w.from : w.to;
    return (from && at(`[data-id="${from.id}"]`, `Choisis ${from.name}`)) || away();
  }
  // toutes les catégories
  if (w.cat && sheet.querySelector(`[data-cat="${w.cat}"]`)) return at(`[data-cat="${w.cat}"]`, 'Choisis la catégorie');
  // la fiche d'une opération
  if (sheet.querySelector('button[data-void]')) {
    if (w.void) return at('button[data-void]', 'Touche Annuler l’opération');
    return L.id === 'corriger' ? at('button[data-edit]', 'Touche Modifier') : away();
  }
  if (w.void && sheet.querySelector('[data-yes]')) return at('[data-yes]', 'Confirme');
  // la vérification d'un solde
  if (sheet.querySelector('.check-sheet') && !w.type && w.amount !== undefined) return key() || at('[data-ok]', 'C’est le bon compte ? Valide');
  return away();
}
