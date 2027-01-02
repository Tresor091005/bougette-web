// Mes soldes (2026-12-11, avec l'utilisateur : « avant toute analyse, il faut être sûr de la donnée qu'on manipule » ; la
// vérification était éparpillée) : la page de la vérification. En tête, la réponse — sûrs, à vérifier (un portefeuille
// courant pas vérifié depuis plus de 7 jours), ou un écart à retrouver — et « Vérifier mes soldes », qui passe
// d'un portefeuille courant à l'autre (la feuille de vérification, « 2 sur 3 », « Passer celui-ci ») ; dessous, un
// portefeuille par ligne, son solde et où il en est (la toucher le vérifie seul) ; les épargnes à part, plus bas.
import { soldesState, openCheckOf, staleAfter } from '../core/store.js';
import { money, esc, today, shortDate, yearDate } from '../core/format.js';
import { icon } from '../core/icons.js';
import { buzz, afterSheets, $, $$ } from '../core/ui.js';
import { accountPill } from './pickers.js';
import { openCheckSheet } from './accounts.js';
import { topbarHTML, helpBtnHTML, wireBack, rowHTML, sectionHTML } from './parts.js';

/** « 6 déc » (l'année si ce n'est pas celle-ci). @param {string} d */
const day = d => (d.slice(0, 4) === today().slice(0, 4) ? shortDate(d) : yearDate(d));

/** Où en est un portefeuille, sur sa ligne. @param {any} x @param {boolean} saving */
function stateHTML(x, saving) {
  const amt = (/** @type {number} */ v) => money(v, { cur: x.a.currency });
  if (x.gap !== null) return x.gap ? `<span class="loss">${x.gap < 0 ? `Il manque ${amt(-x.gap)}` : `${amt(x.gap)} de plus`} · Reprendre</span>` : '<span class="gain">Ça tombe juste : à valider</span>';
  if (!saving && x.days > staleAfter(x.a)) return `<span class="rs-warn">Pas vérifié depuis ${x.days} jours</span>`;
  return `✓ Juste le ${day(x.since)}`;
}

/** « Espèces, MTN MoMo et Banque ». @param {string[]} l */
const names = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}` : l[0] || '');

/**
 * Ce qui ne va pas, en morceaux : le portefeuille (id, name) et ce qu'il a (say) ; plusieurs écarts : name « Mes soldes », sans id.
 * null quand tout est vérifié. La case de l'accueil et soldesSay. @param {ReturnType<typeof soldesState>} st
 */
export function soldesToSee(st) {
  const w = st.worst;
  if (st.state === 'loss' && st.gaps > 1) return { id: '', name: 'Mes soldes', say: `${st.gaps} écarts à retrouver` };
  if (st.state === 'loss' && w) return { id: w.a.id, name: w.a.name, say: w.gap < 0 ? `il manque ${money(-w.gap, { cur: w.a.currency })}` : 'un écart à retrouver' };
  if (st.state === 'warn' && w) return { id: w.a.id, name: w.a.name, say: `pas vérifié depuis ${w.days} j` };
  return null;
}
/** L'état en une phrase courte (Portefeuilles, le Journal, Moi). @param {ReturnType<typeof soldesState>} st */
export function soldesSay(st) {
  const x = soldesToSee(st);
  if (x) return x.id ? `${x.name} : ${x.say}` : x.say;
  if (!st.oldest) return 'Pas encore vérifiés';
  const n = Math.round((Date.parse(today()) - Date.parse(st.oldest)) / 864e5);
  return n <= 0 ? 'Vérifiés aujourd’hui' : n === 1 ? 'Vérifiés hier' : `Vérifiés il y a ${n} jours`;
}

let arriving = /** @type {string|null} */ (null);
/** Ouvre Mes soldes sur la vérification d'un portefeuille (la ligne « Solde » de sa fiche). @param {string} id */
export function checkOnArrival(id) {
  arriving = id;
  if (location.hash === '#/soldes') window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = '#/soldes';
}

/** @param {HTMLElement} app @param {any} ctx */
export function render(app, ctx) {
  const st = soldesState();
  const big = st.state === 'loss' ? `<div class="big loss sd-big">${st.gaps > 1 ? `${st.gaps} écarts à retrouver` : 'Un écart à retrouver'}</div>`
    : st.state === 'warn' ? `<div class="big warn sd-big">À vérifier</div>` : `<div class="big gain sd-big">Sûrs</div>`;
  const row = (/** @type {any} */ x, /** @type {boolean} */ saving) => rowHTML({ attrs: `data-check="${x.a.id}"`, pill: accountPill(x.a), title: esc(x.a.name),
    sub: stateHTML(x, saving), subCls: 'wrap', end: `<span class="amt">${money(x.balance, { cur: x.a.currency })}</span>` });
  app.innerHTML = `<div class="screen soldes no-tabs">
    ${topbarHTML({ title: 'Mes soldes', right: helpBtnHTML('solde') })}
    <section class="hero b-hero b-all">
      <div class="label">Tes soldes</div>
      ${big}
      <div class="b-res${st.state === 'ok' ? '' : st.state === 'loss' ? ' loss' : ' rs-warn'}">${esc(st.gaps > 1 ? names([...st.current, ...st.savings].filter(x => x.gap !== null).map(x => x.a.name)) : soldesSay(st))}</div>
      <p class="muted sd-why">Avant de regarder tes chiffres, assure-toi qu’ils disent vrai : compte ce que tu as, Bougette le compare.</p>
      ${st.current.length ? `<button type="button" class="btn primary sd-go" data-all>${icon('check')}Vérifier mes soldes</button>` : ''}
    </section>
    ${st.current.length ? sectionHTML({ title: 'Portefeuilles', body: `<div class="group">${st.current.map(x => row(x, false)).join('')}</div>` }) : ''}
    ${st.savings.length ? sectionHTML({ title: 'Épargnes', body: `<div class="group">${st.savings.map(x => row(x, true)).join('')}</div>
      <p class="muted b-note">On les vérifie moins souvent : elles bougent peu.</p>` }) : ''}
  </div>`;
  wireBack(app, () => ctx.back('#/'));
  // une ligne : vérifier ce portefeuille seul (une vérification ouverte : ce qu'on avait compté revient)
  $$('[data-check]', app).forEach(b => (b.onclick = async () => {
    buzz(6);
    const x = [...st.current, ...st.savings].find(y => y.a.id === b.dataset.check);
    if (!x) return;
    await openCheckSheet(x.a, { counted: openCheckOf(x.a.id)?.counted ?? null });
    ctx.refresh();
  }));
  // venu de la fiche d'un portefeuille (sa ligne « Solde ») : sa vérification s'ouvre tout de suite
  const id = arriving; arriving = null;
  const x = id && [...st.current, ...st.savings].find(y => y.a.id === id);
  if (x) requestAnimationFrame(async () => { await openCheckSheet(x.a, { counted: openCheckOf(x.a.id)?.counted ?? null }); ctx.refresh(); });
  // tous, d'un portefeuille courant à l'autre ; on s'arrête si on ferme, ou si on part chercher un écart
  const all = $('[data-all]', app);
  if (all) all.onclick = async () => {
    buzz(6);
    const list = st.current;
    for (let i = 0; i < list.length; i++) {
      const r = await openCheckSheet(list[i].a, { counted: openCheckOf(list[i].a.id)?.counted ?? null, step: { i: i + 1, n: list.length, next: list[i + 1]?.a.name || null } });
      // fermer la feuille arrête ; « Plus tard » ou « Passer celui-ci » passent au suivant
      if (r === null || r === 'open' || r === 'kept') break;
      await new Promise(done => afterSheets(done));
    }
    ctx.refresh();
  };
}
