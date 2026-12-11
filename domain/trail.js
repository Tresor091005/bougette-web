// Le fil des pages parcourues (2026-12-11, avec l'utilisateur) : le retour va toujours à la page d'avant, quelle que soit
// la façon dont on est arrivé ; une boucle (parent → enfant → parent, ou n'importe quelle suite qui revient sur une page
// déjà dans le fil) est coupée, pour que le retour ne la refasse pas ; un onglet repart de lui-même. Sans état : app.js
// garde le fil et l'appelle à chaque changement d'adresse.

/**
 * Le fil après un changement d'adresse.
 * @param {string[]} trail le fil d'avant (la dernière : la page qu'on quitte)
 * @param {string} to l'adresse ouverte
 * @param {{ how?: 'back'|'replace'|null, old?: string, roots?: string[] }} [o] how : un retour (le fil est déjà
 *   raccourci) ou un remplacement ; old : l'adresse réelle de la page quittée (un filtre changé sur place la met à jour) ;
 *   roots : les onglets
 * @returns {string[]}
 */
export function step(trail, to, { how = null, old = '', roots = [] } = {}) {
  if (how === 'back') return trail.length ? trail : [to];
  const t = trail.slice();
  // la page quittée a pu changer d'adresse sur place (un filtre, une période) : on garde la dernière
  if (old && t.length) t[t.length - 1] = old;
  if (how === 'replace') { if (t.length) t[t.length - 1] = to; else t.push(to); return cut(t); }
  if (roots.includes(to)) return [to];
  if (t[t.length - 1] === to) return t;
  t.push(to);
  return cut(t);
}

/** Coupe une boucle : la page ouverte déjà plus tôt dans le fil le ramène à elle. @param {string[]} t */
function cut(t) {
  const to = t[t.length - 1];
  const i = t.indexOf(to);
  return i < t.length - 1 ? t.slice(0, i + 1) : t;
}

/**
 * Où va le retour : la page d'avant dans le fil, sinon fallback (le fil repart de lui).
 * @param {string[]} trail @param {string} fallback @returns {{ to: string, trail: string[] }}
 */
export function backTarget(trail, fallback) {
  if (trail.length >= 2) { const t = trail.slice(0, -1); return { to: t[t.length - 1], trail: t }; }
  return { to: fallback, trail: [fallback] };
}
