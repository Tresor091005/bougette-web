// L'écran lu pour les leçons (Apprendre, 2026-12-23 ; 2026-12-27) : ce qu'il montre (screenNow, pour cocher les cases), où se
// trouve une case (whereIs, quand on la touche), et le prochain bouton à toucher pour réussir le geste avec les valeurs du
// film (nextStep, pour le filmer : tools/learn-films.mjs, et pour le rejouer dans le smoke).
// D'où qu'on parte et quoi qu'on ait touché, ils ramènent au geste : une feuille qui n'a rien à voir se ferme.
import { entryNow } from './entry.js';
import { today, addDays } from '../core/format.js';

/** @typedef {import('../domain/lessons.js').Lesson} Lesson */
/** @typedef {import('../domain/lessons.js').Step} Step */
/** @typedef {import('../domain/lessons.js').Seen} Seen */
/** @typedef {{ el: HTMLElement, say: string, type?: string }} Next type : ce qui se tape dans le champ (le clavier du téléphone) */

const seen = (/** @type {Element} */ e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
const name = (/** @type {Element|null} */ e) => e?.textContent?.trim() || '';
const topSheet = () => [...document.querySelectorAll('.layer.open')].pop() || null;
const page = () => location.hash.replace(/^#\/?/, '').split('?')[0];
/** Ce qui se voit et répond au sélecteur ; rien si le téléphone ne le comprend pas (« :has », un vieux WebView). @param {string} sel @param {ParentNode} root @returns {HTMLElement[]} */
const all = (sel, root) => { try { return /** @type {HTMLElement[]} */ ([...root.querySelectorAll(sel)]).filter(seen); } catch (e) { return []; } };
/** Le dernier. @param {string} sel @param {ParentNode} root */
const find = (sel, root) => all(sel, root).pop() || null;

/** Le bouton est-il à l'écran, sans rien dessus (le menu du bas, une feuille) ? @param {HTMLElement} el */
export function reachable(el) {
  const r = el.getBoundingClientRect();
  const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return !!top && el.contains(top);
}

/** Ce que l'écran montre maintenant, pour les cases. @returns {Seen} */
export function screenNow() {
  const sheet = topSheet(), check = document.querySelector('.layer.open .check-sheet:not(.amount-sheet)');
  const ring = sheet ? null : document.querySelector('.rp-donut.big')?.getBoundingClientRect();
  return {
    page: page(), entry: entryNow(), op: !!sheet?.querySelector('button[data-void]'),
    check: check ? { gap: !!check.closest('[data-gap]') } : null,
    ring: !!ring && ring.top + ring.height * 0.6 < window.innerHeight - 90 && ring.bottom > 160,
  };
}

/** Où est cette case sur l'écran tel qu'il est : son bouton, sinon le chemin pour y aller. @param {Step} step @returns {HTMLElement|null} */
export function whereIs(step) {
  const sheet = topSheet();
  for (const sel of step.at) { const el = all(sel, sheet || document)[0]; if (el) return el; }
  if (sheet) return find('[data-close], [data-sheet-x], [data-no]', sheet);
  return find('.tab[data-tab="home"]', document) || find('[data-back]', document);
}

/** Le prochain toucher du film. @param {Lesson} L @returns {Next|null} */
export function nextStep(L) {
  const w = L.want, sheet = topSheet();
  /** @param {string} sel @param {string} say @param {ParentNode} [root] @returns {Next|null} */
  const at = (sel, say, root = sheet || document) => { const el = find(sel, root); return el ? { el, say } : null; };
  /** La touche suivante pour que le montant devienne celui qu'il faut. @returns {Next|null} */
  const key = () => {
    if (w.amount === undefined) return null;
    const expr = /** @type {ParentNode} */ (sheet).querySelector('.e-expr'), shown = name(expr).replace(/\D/g, '').replace(/^0+/, '');
    const want = String(w.amount), now = shown !== want && expr?.classList.contains('proposed') ? '' : shown; // proposé : le premier chiffre le remplace
    if (now === want) return null;
    if (!want.startsWith(now)) return at('.key[data-k="del"]', 'Efface l’ancien montant');
    const rest = want.slice(now.length);
    return at(`.key[data-k="${rest.startsWith('000') ? '000' : rest[0]}"]`, w.fix ? 'Tape ce que tu as vraiment' : 'Tape le montant');
  };
  const away = () => at('[data-close], [data-sheet-x], [data-no]', 'Ferme cette feuille');

  if (!sheet) {
    for (const s of L.start) { const n = at(s.on, s.say); if (n) return s.down && !reachable(n.el) ? { ...n, say: s.down } : n; }
    return at('.tab[data-tab="home"]', 'Reviens à l’accueil') || at('[data-back]', 'Reviens en arrière');
  }
  // la saisie
  if (sheet.querySelector('.entry-sheet')) {
    if (!w.type) return away();
    const type = sheet.querySelector('.type-seg .on');
    if (type && /** @type {HTMLElement} */ (type).dataset.v !== w.type) return at(`.type-seg [data-v="${w.type}"]`, `Touche ${name(sheet.querySelector(`.type-seg [data-v="${w.type}"]`))}`);
    if (w.from && name(sheet.querySelector('[data-acc] b')) !== w.from.name) return at('[data-acc]', 'D’où part l’argent ?');
    if (w.to && name(sheet.querySelector('[data-to] b')) !== w.to.name) return at('[data-to]', 'Et où il arrive ?');
    const e = entryNow();
    if (w.day && !e?.planning) return at('[data-datep]', 'Touche le jour');
    const k = key();
    if (k) return k;
    if (w.cat && e?.planning) {
      if (e.cat !== w.cat) return at('[data-catp]', 'Choisis la catégorie');
      if (w.name && e.name !== w.name) return at('[data-namep]', 'Donne-lui un nom');
    } else if (w.cat && !sheet.querySelector(`.sc.on[data-cat="${w.cat}"]`)) {
      const c = at(`.sc[data-cat="${w.cat}"]`, '');
      return c ? { el: c.el, say: `Touche ${name(c.el)}` } : at('.sc[data-all]', 'Ouvre toutes les catégories');
    }
    const go = at('.go[data-go]', '');
    return go && { el: go.el, say: `Puis ${name(go.el.querySelector('.lbl') || go.el).split(/\s/)[0]}` };
  }
  // « Quand ? » : le jour, la répétition
  if (w.day && sheet.querySelector('.when-g')) {
    const d = addDays(today(), w.day);
    if (!sheet.querySelector('.cd.on')) return at(`.cd[data-d="${d}"]`, 'Choisis un jour à venir') || at('[data-m="1"]', 'Le mois suivant');
    if (w.rep && !sheet.querySelector(`.sc.on[data-r="${w.rep}"]`)) return at(`.sc[data-r="${w.rep}"]`, 'Ça revient chaque mois');
    return at('[data-ok]', 'Valide');
  }
  // le nom d'une opération qu'on programme
  if (w.name && sheet.querySelector('[data-in]')) {
    const input = /** @type {HTMLInputElement} */ (sheet.querySelector('[data-in]'));
    return input.value === w.name ? at('[data-ok]', 'Valide') : { el: input, say: 'Donne-lui un nom', type: w.name };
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
  if ((w.void || w.fix) && sheet.querySelector('[data-yes]')) return at('[data-yes]', 'Confirme');
  // la vérification d'un solde : ce qu'on a compté, puis l'écart
  if (w.fix && sheet.querySelector('.check-sheet')) return at('[data-gap-fix]', 'Corrige d’un coup') || key() || at('[data-ok]', 'Continue');
  return away();
}
