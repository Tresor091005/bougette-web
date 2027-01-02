// Mes soldes (2026-12-11, avec l'utilisateur : « avant toute analyse, il faut être sûr de la donnée qu'on manipule » ; la
// vérification était éparpillée) : la page de la vérification. En tête, la réponse — sûrs, à vérifier (un portefeuille
// courant pas vérifié depuis plus de 7 jours), un écart à retrouver, à valider (il est retrouvé) — et « Vérifier mes soldes »,
// qui passe d'un portefeuille courant à l'autre (la feuille de vérification, « 2 sur 3 », « Passer celui-ci ») ; dessous, un
// portefeuille par ligne, son solde et où il en est (la toucher le vérifie seul) ; les épargnes à part, plus bas.
import { soldesState, openCheckOf, staleAfter, gapSay } from '../core/store.js';
import { money, esc, today, shortDate, yearDate } from '../core/format.js';
import { icon } from '../core/icons.js';
import { buzz, afterSheets, $, $$ } from '../core/ui.js';
import { accountPill } from './pickers.js';
import { openCheckSheet } from './accounts.js';
import { cap } from './when-sheet.js';
import { topbarHTML, helpBtnHTML, wireBack, rowHTML, sectionHTML } from './parts.js';

/** « 6 déc » (l'année si ce n'est pas celle-ci). @param {string} d */
const day = d => (d.slice(0, 4) === today().slice(0, 4) ? shortDate(d) : yearDate(d));

/** Tous, courants puis épargnes. @param {ReturnType<typeof soldesState>} st */
const all = st => [...st.current, ...st.savings];

/** Où en est un portefeuille, sur sa ligne. @param {any} x */
function stateHTML(x) {
  if (x.gap !== null) return `<span class="${x.gap ? 'loss' : 'gain'}">${esc(cap(gapSay(x.gap, x.a.currency)))}${x.gap ? ' · Reprendre' : ''}</span>`;
  if (!x.a.savings && x.days > staleAfter(x.a)) return `<span class="rs-warn">Pas vérifié depuis ${x.days} jours</span>`;
  return `✓ Juste le ${day(x.since)}`;
}
/** La même chose dans ses actions, sous « Vérifier son solde » (accounts.js, walletMenu). @param {string} id */
export const walletStateHTML = id => { const x = all(soldesState()).find(y => y.a.id === id); return x ? stateHTML(x) : ''; };

/** « Espèces, MTN MoMo et Banque ». @param {string[]} l */
const names = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}` : l[0] || '');

/**
 * Ce qui ne va pas, en morceaux : le portefeuille (id, name) et ce qu'il a (say) ; plusieurs écarts : name « Mes soldes », sans id.
 * null quand tout est vérifié. La case de l'accueil et soldesSay. @param {ReturnType<typeof soldesState>} st
 */
export function soldesToSee(st) {
  const w = st.worst;
  if (!w) return null;
  if (st.gaps > 1) return { id: '', name: 'Mes soldes', say: `${st.gaps} écarts à retrouver` };
  return { id: w.a.id, name: w.a.name, say: w.gap === null ? `pas vérifié depuis ${w.days} j` : gapSay(w.gap, w.a.currency) };
}
/** L'état en un mot : en grand sur la page, et à côté du Solde de l'accueil. @param {ReturnType<typeof soldesState>} st */
export const soldesWord = st => ({ loss: st.gaps > 1 ? `${st.gaps} écarts à retrouver` : 'un écart à retrouver', gain: 'à valider', warn: 'à vérifier', ok: 'sûrs' })[st.state];
/** L'état en une phrase courte (Portefeuilles, le Journal, Moi). @param {ReturnType<typeof soldesState>} st */
export function soldesSay(st) {
  const x = soldesToSee(st);
  if (x) return x.id ? `${x.name} : ${x.say}` : x.say;
  if (!st.oldest) return 'Pas encore vérifiés';
  const n = Math.round((Date.parse(today()) - Date.parse(st.oldest)) / 864e5);
  return n <= 0 ? 'Vérifiés aujourd’hui' : n === 1 ? 'Vérifiés hier' : `Vérifiés il y a ${n} jours`;
}

let arriving = /** @type {string|null} */ (null);
/** Ouvre Mes soldes sur la vérification d'un portefeuille (ses actions, la ligne « Solde » de sa fiche, la case de l'accueil). @param {string} id */
export function checkOnArrival(id) {
  arriving = id;
  if (location.hash === '#/soldes') window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = '#/soldes';
}

/** @param {HTMLElement} app @param {any} ctx */
export function render(app, ctx) {
  const st = soldesState();
  const tone = st.state === 'ok' ? 'gain' : st.state;
  const row = (/** @type {any} */ x) => rowHTML({ attrs: `data-check="${x.a.id}"`, pill: accountPill(x.a), title: esc(x.a.name),
    sub: stateHTML(x), subCls: 'wrap', end: `<span class="amt">${money(x.balance, { cur: x.a.currency })}</span>` });
  app.innerHTML = `<div class="screen soldes no-tabs">
    ${topbarHTML({ title: 'Mes soldes', right: helpBtnHTML('solde') })}
    <section class="hero b-hero b-all">
      <div class="label">Tes soldes</div>
      <div class="big ${tone} sd-big">${cap(soldesWord(st))}</div>
      <div class="b-res${st.state === 'ok' ? '' : ` ${tone}`}">${esc(st.gaps > 1 ? names(all(st).filter(x => x.gap).map(x => x.a.name)) : st.state === 'gain' ? `${st.worst?.a.name} : ça tombe juste` : soldesSay(st))}</div>
      <p class="muted sd-why">Avant de regarder tes chiffres, assure-toi qu’ils disent vrai : compte ce que tu as, Bougette le compare.</p>
      ${st.current.length ? `<button type="button" class="btn primary sd-go" data-all>${icon('check')}Vérifier mes soldes</button>` : ''}
    </section>
    ${st.current.length ? sectionHTML({ title: 'Portefeuilles', body: `<div class="group">${st.current.map(row).join('')}</div>` }) : ''}
    ${st.savings.length ? sectionHTML({ title: 'Épargnes', body: `<div class="group">${st.savings.map(row).join('')}</div>
      <p class="muted b-note">On les vérifie moins souvent : elles bougent peu.</p>` }) : ''}
  </div>`;
  wireBack(app, () => ctx.back('#/'));
  // la feuille d'un portefeuille ; un écart laissé ouvert : le pavé repart de ce qu'on avait compté, ce qu'on a noté depuis compris
  const check = (/** @type {any} */ a, /** @type {{ i: number, n: number, next: string|null }|null} */ step = null) => openCheckSheet(a, { counted: openCheckOf(a.id)?.now ?? null, step });
  const one = async (/** @type {string|null|undefined} */ id) => { const x = all(st).find(y => y.a.id === id); if (x) { await check(x.a); ctx.refresh(); } };
  // une ligne : vérifier ce portefeuille seul
  $$('[data-check]', app).forEach(b => (b.onclick = () => { buzz(6); one(b.dataset.check); }));
  // venu d'ailleurs pour un portefeuille : sa vérification s'ouvre tout de suite
  const id = arriving; arriving = null;
  if (id) requestAnimationFrame(() => one(id));
  // d'un portefeuille courant à l'autre ; on s'arrête si on ferme, ou si on part chercher un écart. Déjà vérifié aujourd'hui,
  // il ne se redemande pas (2027-01-02, avec l'utilisateur : simple et rapide), sauf s'ils le sont tous
  const go = $('[data-all]', app);
  if (go) go.onclick = async () => {
    buzz(6);
    const todo = st.current.filter(x => x.gap !== null || x.days > 0), list = todo.length ? todo : st.current;
    for (let i = 0; i < list.length; i++) {
      const r = await check(list[i].a, { i: i + 1, n: list.length, next: list[i + 1]?.a.name || null });
      // fermer la feuille arrête ; « Plus tard » ou « Passer celui-ci » passent au suivant
      if (r === null || r === 'open' || r === 'kept') break;
      await new Promise(done => afterSheets(done));
    }
    ctx.refresh();
  };
}
