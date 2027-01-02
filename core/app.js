// Coquille de Bougette : routeur par adresse (#/ Accueil, #/operations Journal, #/mois Budget, #/reglages Moi, et depuis
// Moi #/portefeuilles, #/reglages/monnaie, #/reglages/categories ; #/bienvenue ; les anciennes #/budgets et #/analyses
// mènent à #/mois),
// dock flottant (D9) avec bouton + central, rendu à chaque changement des données.
import * as soldesScreen from '../screens/soldes.js';
import * as debtsScreen from '../screens/debts.js';
import { step, backTarget } from '../domain/trail.js';
import { inPractice, settings, subscribe, setErrorHandler, storageProblem, budgetReport, uiStyle, syncAppIcon, applyLook, savingsAccounts, savingsReport, duesToLook, openSpace, soldesState, budgetView } from './store.js';
import { icon } from './icons.js';
import { spaceHead } from './avatar.js';
import { currentSpace } from './spaces.js';
import { closeAllSheets, closeTopSheet, sheetOpen, buzz, toast, dockTip, paintDockTip, afterSheets, $$ } from './ui.js';
import { openEntry } from '../screens/entry.js';
import { dailyCopy, copyOtherSpaces, pauseCopies, resumeCopies } from './backup.js';
import { checkReserves } from './reserve-alerts.js';
import { onInbox, unread } from './inbox.js';
import * as home from '../screens/home.js';
import * as ops from '../screens/transactions.js';
import * as month from '../screens/month.js';
import * as report from '../screens/report.js';
import * as reservesScreen from '../screens/reserves.js';
import { categoryScreen, allScreen, habitsScreen } from '../screens/budget-cats.js';
import { duePage } from '../screens/due-page.js';
import { allDuesScreen, endedDuesScreen } from '../screens/dues-ui.js';
import * as accountsScreen from '../screens/accounts.js';
import * as settingsScreen from '../screens/settings.js';
import { openUpdateSheet } from '../screens/settings.js';
import { autoCheck } from './update.js';
import * as currencyScreen from '../screens/currency.js';
import * as displayScreen from '../screens/display.js';
import * as googleScreen from '../screens/google.js';
import * as aboutScreen from '../screens/about.js';
import * as reviewScreen from '../screens/review.js';
import { takeGoogleReturn } from './google.js';
import { startCloud, checkLinkInvite, pauseCloud, resumeCloud } from './cloud.js';
import * as categoriesScreen from '../screens/categories.js';
import * as onboarding from '../screens/onboarding.js';
import * as dataScreen from '../screens/backup.js';
import * as devScreen from '../screens/developer.js';
import * as lockScreen from '../screens/lockpage.js';
import * as spacesScreen from '../screens/spaces.js';
import * as learnScreen from '../screens/learn.js';
import { takeThen, isDemo, reopenWith } from './spaces.js';
import { loadDemo } from './devtools.js';
import { showLock, isLocked } from '../screens/lock.js';
import { AWAY_MS } from './lock.js';
import { hideSplash, keepSplash } from './splash.js';

const app = document.getElementById('app');
// Refus du domaine ou écriture impossible : le cache n'a pas changé, on dit pourquoi.
setErrorHandler(msg => toast(msg));
const ROUTES = {
  '': { mod: home, tab: 'home' },
  operations: { mod: ops, tab: 'ops' },
  mois: { mod: month, tab: 'month' },
  // Rapports (2026-11-27, avec l'utilisateur : reproduits de Money Lover), ouverts depuis le Journal
  rapport: { mod: report },
  // les anciennes adresses (Vue d'ensemble, Détail) : tout tient sur Rapport depuis le 2026-11-28
  'rapport/net': { mod: report },
  'rapport/detail': { mod: report },
  'rapport/categorie': { mod: report.categoryScreen },
  'rapport/operations': { mod: report.opsScreen },
  // Épargne et réserves (D17), ouverte depuis Budget
  epargne: { mod: reservesScreen },
  // les terminées, quand elles sont trop nombreuses pour leur section (2026-12-10, avec l'utilisateur)
  'epargne/terminees': { mod: reservesScreen.closedScreen },
  // Plan (ex-Budget), budget par catégorie : la page d'une catégorie (budgets, opérations) et l'arbre entier
  'mois/categorie': { mod: categoryScreen },
  'mois/categories': { mod: allScreen },
  // les habitudes (2026-12-09, avec l'utilisateur) : la page qu'ouvre « Habitudes estimées › » de Plan
  'mois/habitudes': { mod: habitsScreen },
  // la page d'une échéance (D18, une page et non plus une feuille depuis le 2026-11-12) et toutes les échéances, ouvertes
  // depuis Plan
  'mois/echeance': { mod: duePage },
  'mois/echeances': { mod: allDuesScreen },
  'mois/echeances/terminees': { mod: endedDuesScreen },
  // toute l'épargne (2026-11-12) : la page de la section de Plan, comme « Tous les budgets » ; plus de « Toutes les
  // réserves » (2026-11-25) : le titre de la section ouvre la page de l'épargne ou celle-ci
  'mois/epargne': { mod: month.allSavingsScreen },
  // « Moi » (D9) est un onglet ; ce qui s'y ouvre (portefeuilles, monnaie, catégories) est une page avec un retour
  reglages: { mod: settingsScreen, tab: 'me' },
  portefeuilles: { mod: accountsScreen },
  // Mes soldes (2026-12-11, avec l'utilisateur) : la page de la vérification, ouverte par la case de l'accueil
  soldes: { mod: soldesScreen },
  // Prêts et dettes (D24, 2027-01-01, avec l'utilisateur) : la page, ouverte par sa ligne de l'accueil et depuis Moi, et celle de quelqu'un
  dettes: { mod: debtsScreen },
  'dettes/qui': { mod: debtsScreen.personScreen },
  'reglages/monnaie': { mod: currencyScreen },
  'reglages/affichage': { mod: displayScreen },
  'reglages/google': { mod: googleScreen },
  'reglages/a-propos': { mod: aboutScreen },
  'reglages/confidentialite': { mod: aboutScreen.privacyScreen },
  'reglages/conditions': { mod: aboutScreen.termsScreen },
  'reglages/licences': { mod: aboutScreen.licensesScreen },
  'a-revoir': { mod: reviewScreen },
  'reglages/categories': { mod: categoriesScreen },
  'reglages/donnees': { mod: dataScreen },
  'reglages/dev': { mod: devScreen },
  'reglages/verrou': { mod: lockScreen },
  // espaces de données (D19)
  'reglages/espaces': { mod: spacesScreen },
  bienvenue: { mod: onboarding },
  // Apprendre (2026-12-14, refait le 2026-12-23) : la page et une leçon, ouvertes par l'accueil (la toque), le
  // « ? » d'une page et À propos
  apprendre: { mod: learnScreen.pathScreen },
  'apprendre/lecon': { mod: learnScreen.lessonScreen },
};
// pendant l'exercice d'Apprendre (« J'essaie »), l'espace d'exercice ne montre que les pages du quotidien (ni réglages, ni espaces, ni données)
const PRACTICE_ROUTES = new Set(['', 'operations', 'mois', 'portefeuilles', 'soldes', 'dettes', 'dettes/qui', 'rapport', 'rapport/net', 'rapport/detail', 'rapport/categorie', 'rapport/operations', 'mois/categorie', 'mois/categories', 'mois/habitudes',
  'mois/echeance', 'mois/echeances', 'mois/echeances/terminees', 'mois/epargne', 'epargne', 'epargne/terminees', 'apprendre/lecon']);
// anciennes adresses : Budgets et Analyses ne sont plus des onglets (D9), leur contenu vit dans Mois
const REDIRECTS = { budgets: 'mois', analyses: 'mois', comptes: 'portefeuilles' };
// Dock (D9) : Accueil · Journal · + · Budget · Moi ; l'onglet actif en graisse fill (D7).
const TABS = [
  { id: 'home', href: '#/', label: 'Accueil', icon: 'house' },
  { id: 'ops', href: '#/operations', label: 'Journal', icon: 'notebook' },
  null, // bouton +
  { id: 'month', href: '#/mois', label: 'Plan', icon: 'target' },
  { id: 'me', href: '#/reglages', label: 'Moi', icon: 'user' },
];

// --- navigation ---
const routeName = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || '');
// Le fil des pages parcourues (2026-12-11, avec l'utilisateur : le retour suivait l'historique du navigateur et un
// compteur, et ramenait parfois sur Plan sans raison) : trail (domain/trail.js) — chaque page ouverte s'y ajoute, d'où
// qu'elle vienne (un lien, un menu, une ligne) ; revenir sur une page déjà dans le fil coupe la boucle (parent → enfant →
// parent) ; un onglet repart de lui-même. Le retour va toujours à l'élément d'avant, sinon à fallback.
const ROOTS = TABS.filter(Boolean).map(t => /** @type {{ href: string }} */ (t).href);
let trail = /** @type {string[]} */ ([]);
/** @type {'back'|'replace'|null} */
let nav = null;
const here = () => location.hash || '#/';
export function go(hash, { replace = false } = {}) {
  if (replace) { nav = 'replace'; location.replace(hash); }
  else location.hash = hash;
}
export function back(fallback = '#/') {
  const t = backTarget(trail, fallback);
  trail = t.trail;
  nav = 'back';
  location.replace(t.to);
}

// Le défilement de chaque page de l'historique (2026-11-30, avec l'utilisateur : un retour ramenait en haut, il fallait
// redéfiler jusqu'à l'endroit touché) : chaque entrée porte une clé (history.state.k, gardée aussi par les feuilles) ; en
// la quittant on note où on était, en y revenant on y retourne. Une page neuve s'ouvre en haut.
history.scrollRestoration = 'manual';
/** @type {Map<string, number>} */
const scrolls = new Map();
let keyN = 0;
function entryKey() {
  let k = history.state && history.state.k;
  if (!k) { k = `${Date.now().toString(36)}${++keyN}`; history.replaceState({ ...(history.state || {}), k }, ''); }
  return k;
}
let curKey = '';
trail = [here()];

let current = null; // { name, mod, cleanup }
/** @param {{ keepScroll?: boolean, y?: number }} [o] */
function render({ keepScroll = false, y: backY = undefined } = {}) {
  let name = routeName();
  const onboarded = settings().onboarded;
  if (!onboarded && name !== 'bienvenue') { go('#/bienvenue', { replace: true }); return; }
  if (onboarded && name === 'bienvenue') { go('#/', { replace: true }); return; }
  if (REDIRECTS[name]) { go('#/' + REDIRECTS[name], { replace: true }); return; }
  if (!ROUTES[name]) name = '';
  if (inPractice() && !PRACTICE_ROUTES.has(name)) { toast('Pas dans l’exercice.'); go('#/', { replace: true }); return; }
  const route = ROUTES[name];
  const same = current && current.name === name;
  const y = window.scrollY;
  if (current && current.cleanup) current.cleanup();
  const ctx = { go, back, openEntry, refresh: () => render({ keepScroll: true }) };
  // ce qu'on a fait glisser de côté (data-side) : sa place, comme le défilement de la page
  const side = new Map($$('[data-side]', app).map(e => [e.dataset.side, e.scrollLeft]));
  app.innerHTML = '';
  if (!same) dockTip(null);
  const cleanup = route.mod.render(app, ctx);
  current = { name, mod: route.mod, cleanup };
  if (same && keepScroll) {
    const s = app.querySelector('.screen');
    if (s) /** @type {HTMLElement} */ (s).style.animation = 'none';
    window.scrollTo(0, y);
    $$('[data-side]', app).forEach(e => { e.scrollLeft = side.get(e.dataset.side) || 0; });
  } else if (backY) {
    const s = app.querySelector('.screen');
    if (s) /** @type {HTMLElement} */ (s).style.animation = 'none';
    window.scrollTo(0, backY);
    requestAnimationFrame(() => window.scrollTo(0, backY)); // une fois la page posée
  } else window.scrollTo(0, 0);
  renderTabbar(route.tab);
}

let dock = null;
// Pastille de l'onglet Budget (2026-11-10) : seulement pour des faits objectifs, tant qu'ils durent — un budget dépassé, Disponible négatif, une habitude en rouge (2026-12-10),
// une réserve échue (pas remplie) ou pour laquelle rien n'est prévu, une épargne en négatif (D17 revu le 2026-11-20). Pas « argent à répartir » (une décision à prendre, rappelée par la cloche), pas de
// clignotement.
function budgetNeedsLook() {
  try {
    if (!settings().onboarded) return false;
    const r = budgetReport();
    if (r.over.length) return true;
    // Disponible négatif (2026-12-10, avec l'utilisateur) : ce qui est prévu dépasse l'argent qu'on a — un fait, pas une
    // estimation (les revenus attendus n'y entrent pas) ; une habitude en rouge (bien au-dessus de d'habitude à ce stade) :
    // on en sort en lui donnant un budget, depuis sa page
    if (r.available < 0) return true;
    if (budgetView().watch.some((/** @type {any} */ h) => h.pace?.tone === 'strong')) return true;
    // une échéance du jour ou en retard (D18), rentrées comprises : Confirmer reste à faire
    if (duesToLook().length) return true;
    // épargne : réserve échue pas remplie ou sans rien de prévu, solde négatif ; pas « Prête … trop tard » ni « Il manquera … », ni l'objectif (D17)
    return savingsAccounts().some(a => {
      if (a.archived) return false;
      const r = savingsReport(a.id);
      return r.free < 0 || r.reserves.some(v => v.status === 'none' || v.status === 'overdue' || (v.full && (v.overdue || v.day)));
    });
  } catch (e) { console.error(e); return false; }
}
function renderTabbar(active) {
  if (!active) { if (dock) dock.hidden = true; return; }
  if (!dock) {
    dock = document.createElement('div');
    dock.className = 'dock-wrap';
    dock.innerHTML = `<nav class="dock" aria-label="Navigation">${TABS.map(t => (t
      ? `<a class="tab" href="${t.href}" data-tab="${t.id}" aria-label="${t.label}"></a>`
      : `<button class="fab" type="button" aria-label="Ajouter une opération" data-fab>${icon('plus')}</button>`)).join('')}</nav>`;
    document.body.appendChild(dock);
    dock.querySelector('[data-fab]').addEventListener('click', () => { buzz(8); dockTip(null); openEntry({}); });
    dock.addEventListener('click', e => {
      const a = /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (e.target).closest('a.tab'));
      if (!a) return;
      e.preventDefault();
      if (location.hash === a.getAttribute('href') || (a.dataset.tab === 'home' && routeName() === '')) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      buzz(6);
      go(a.getAttribute('href'), { replace: true });
    });
  }
  dock.hidden = false;
  dock.querySelectorAll('.tab').forEach(a => {
    const on = a.dataset.tab === active;
    const t = TABS.find(x => x && x.id === a.dataset.tab);
    // l'icône change avec l'onglet actif et avec les icônes choisies (Phosphor ou Solar)
    const key = `${on}:${document.documentElement.dataset.icons}:${currentSpace().id}`;
    // l'onglet Moi porte la tête de l'espace ouvert, en couleur, sans rien autour (D19, revu le 2026-11-21) : on sait
    // toujours dans quel espace on est ; fermé, elle s'atténue comme les autres icônes
    if (a.dataset.on !== key) { a.innerHTML = t.id === 'me' ? `<span class="tab-ava">${spaceHead(currentSpace())}</span>` : icon(t.icon, '', on ? 'fill' : 'regular'); a.dataset.on = key; }
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    // un écart à retrouver (2026-12-10, avec l'utilisateur) : la pastille du Journal, comme celle de Plan ; retrouvé, elle s'éteint
    if (a.dataset.tab === 'ops') {
      const chk = soldesState().gaps > 0;
      a.classList.toggle('alert', chk);
      a.setAttribute('aria-label', chk ? `${t.label} (un écart à retrouver)` : t.label);
    }
    if (a.dataset.tab === 'month') {
      const look = budgetNeedsLook();
      a.classList.toggle('alert', look);
      a.setAttribute('aria-label', look ? `${t.label} (à regarder)` : t.label);
    }
  });
  paintDockTip();
}

// Bouton retour Android (appelé par MainActivity) : ferme la feuille, sinon remonte vers l'accueil ;
// renvoie false à l'accueil pour laisser Android quitter l'app. Un écran peut d'abord traiter le retour lui-même
// (mod.back() renvoie true).
window.appBack = () => {
  if (isLocked()) return false; // verrouillée : Retour quitte l'app
  if (sheetOpen()) { closeTopSheet(); return true; }
  if (current && current.mod.back && current.mod.back()) return true;
  // l'exercice d'Apprendre : réussi, Retour continue la leçon ; sur son accueil, il le quitte (pas l'app)
  if (learnScreen.trialWon()) { learnScreen.endTry(); return true; }
  const n = routeName();
  if (n === '' && learnScreen.trialOpen()) { learnScreen.endTry(); return true; }
  if (n === '' || n === 'bienvenue') return false;
  back('#/');
  return true;
};
// Raccourci de l'icône « Nouvelle opération » (appelé par MainActivity, ROADMAP 1a) : la saisie s'ouvre sur l'accueil.
// Renvoie true une fois traité (MainActivity réessaie tant que l'app n'est pas prête). Pendant l'accueil guidé, rien.
window.appQuickEntry = () => {
  if (!settings().onboarded) return true;
  if (isLocked()) { showLock(() => window.appQuickEntry()); return true; } // la saisie s'ouvre après le code
  // pendant l'exercice d'Apprendre : il se ferme d'abord, l'opération est pour le vrai carnet
  if (learnScreen.trialOpen()) { window.addEventListener('hashchange', () => window.appQuickEntry(), { once: true }); learnScreen.endTry(); return true; }
  if (document.querySelector('.entry-sheet')) return true; // déjà ouverte
  if (sheetOpen()) closeAllSheets({ silent: true });
  if (routeName() === '') { openEntry({}); return true; }
  // depuis un autre écran : d'abord l'accueil (le changement d'adresse referme les feuilles), puis la saisie
  window.addEventListener('hashchange', () => openEntry({}), { once: true });
  go('#/', { replace: true });
  return true;
};
window.addEventListener('hashchange', e => {
  if (sheetOpen()) closeAllSheets({ silent: true });
  // le défilement de la page qu'on quitte, par son adresse : un retour y revient
  const old = /** @type {HashChangeEvent} */ (e).oldURL ? new URL(/** @type {HashChangeEvent} */ (e).oldURL).hash || '#/' : '';
  if (old) scrolls.set(old, window.scrollY);
  const how = nav;
  nav = null;
  trail = step(trail, here(), { how, old, roots: ROOTS });
  curKey = entryKey();
  render({ y: how === 'back' ? scrolls.get(here()) : undefined });
});
// Mes soldes (2026-12-11, avec l'utilisateur : tout ce qui signale un solde pas sûr y mène — le seul endroit où ça se règle)
document.addEventListener('click', e => {
  const b = /** @type {HTMLElement} */ (e.target).closest?.('[data-go-soldes]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  // un portefeuille nommé (data-go-soldes="id") : sa vérification s'ouvre tout de suite (2026-12-11, avec l'utilisateur)
  const id = /** @type {HTMLElement} */ (b).dataset.goSoldes;
  const open = () => (id ? import('../screens/soldes.js').then(m => m.checkOnArrival(id)) : go('#/soldes'));
  if (sheetOpen()) { closeAllSheets(); afterSheets(open); } else open();
}, true);
// Apprendre (2026-12-23, avec l'utilisateur) : le « ? » d'une page et la toque de l'accueil (data-learn, vide : la
// page) ; pendant l'exercice ils se voient, comme en vrai, et ne mènent nulle part
document.addEventListener('click', e => {
  const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest?.('[data-learn]'));
  if (!b || inPractice()) return;
  buzz(6);
  go(b.dataset.learn ? learnScreen.lessonHash(b.dataset.learn) : '#/apprendre');
});
// Toute modification des données redessine l'écran courant (en gardant le défilement).
subscribe(keys => {
  if (settings().onboarded) setTimeout(() => { try { checkReserves(); checkLinkInvite(); } catch (e) { console.error(e); } }, 0);
  if (current && current.mod.onData) current.mod.onData(keys);
  else render({ keepScroll: true });
});

// style de l'app (D1) : posé avant le premier écran ; un changement redessine l'écran ouvert, sans fermer la feuille
applyLook();
// version web (2026-11-20 : accès depuis un iPhone) : l'app gardée pour s'ouvrir hors ligne (sw.js), et le navigateur prié
// de ne pas effacer les données (Safari les efface sinon après des semaines sans visite) ; pas dans l'APK ni en local
if (!(/** @type {any} */ (globalThis).__TAURI_INTERNALS__) && location.protocol === 'https:') {
  try { navigator.serviceWorker?.register('sw.js'); } catch (e) { console.error('Service worker', e); }
  try { navigator.storage?.persist?.(); } catch (e) { /* rien */ }
}
// l'icône de l'app suit le style ; un peu après l'ouverture (rien à faire si elle est déjà la bonne)
setTimeout(syncAppIcon, 2000);
window.addEventListener('bougette:restyle', () => render({ keepScroll: true }));
// mises à jour (D20) : la recherche du jour, un peu après l'ouverture ; son message ou la cloche ouvre la feuille
setTimeout(() => { if (settings().onboarded) autoCheck(); }, 4000);
window.addEventListener('bougette:open-update', e => openUpdateSheet(/** @type {CustomEvent} */ (e).detail || null));
// la cloche d'une réserve prête : son menu, le même partout (2026-11-25, avec l'utilisateur)
window.addEventListener('bougette:reserve', e => {
  const d = /** @type {CustomEvent} */ (e).detail || {};
  import('../screens/reserves.js').then(R => R.openReserveMenu({ id: d.id, openEntry, go: h => go(h) }));
});
/**
 * « Charger la démo » depuis un autre espace (D19) : l'app s'est rouverte sur l'espace Démo, on le remplit ici.
 * @param {string} then
 */
async function fillDemo(then) {
  if (then !== 'demo' || !isDemo()) return;
  try { await loadDemo(); toast('Espace Démo prêt'); } catch (e) { console.error(e); toast('La démo n’a pas pu se charger.'); }
}
// la copie du jour (puis les autres espaces) et ce que les réserves ont à dire, un peu après l'ouverture (l'écran d'abord) ;
// changer d'espace annule ceux de l'ouverture d'avant
/** @type {any[]} */
let soon = [];
function soonAfterOpen() {
  soon.forEach(clearTimeout);
  soon = [
    setTimeout(() => { if (settings().onboarded) dailyCopy().finally(() => copyOtherSpaces()); }, 1500),
    setTimeout(() => { if (settings().onboarded) { try { checkReserves(); checkLinkInvite(); } catch (e) { console.error(e); } } }, 1200),
  ];
}

/**
 * Passer à un autre espace sur place (D19, 2026-11-22, avec l'utilisateur : le rechargement laissait une image vide) :
 * sous l'écran d'ouverture, la synchro et les copies de l'espace d'avant finissent, les feuilles se ferment, sa base se
 * referme, celle du nouvel espace s'ouvre, l'accueil est dessiné, puis l'écran d'ouverture sort. Le verrou n'est pas
 * redemandé : c'est la même ouverture de l'app. Une erreur fait recharger la page (spaces.js reopen).
 * @param {string} then
 */
async function switchSpace(then) {
  soon.forEach(clearTimeout);
  // la synchro d'abord (elle peut encore faire une copie de sécurité), puis les copies
  if (!(await pauseCloud())) throw new Error('La synchro de l’espace d’avant ne finit pas.');
  await pauseCopies();
  closeAllSheets();
  // l'historique a fini de reculer (sinon un retour tardif ramènerait une adresse de l'espace d'avant : on recharge)
  const backed = await new Promise(ok => { afterSheets(() => ok(true)); setTimeout(() => ok(false), 2000); });
  if (!backed) throw new Error('L’historique ne recule pas.');
  if (current && current.cleanup) current.cleanup();
  current = null;
  app.innerHTML = '';
  await openSpace();
  resumeCopies();
  window.dispatchEvent(new Event('bougette:space'));
  // l'adresse du premier écran tout de suite (l'accueil guidé pour un espace neuf) : rendu sans détour ; le fil repart de lui
  history.replaceState(null, '', location.pathname + location.search + (settings().onboarded ? '#/' : '#/bienvenue'));
  trail = [here()];
  await fillDemo(then);
  scrolls.clear();
  curKey = entryKey();
  render();
  hideSplash();
  keepSplash();
  resumeCloud();
  soonAfterOpen();
  if (storageProblem()) setTimeout(() => toast(storageProblem()), 600);
}
reopenWith(switchSpace);

// Compte Google (D21) : le retour de la page de Google (navigateur) est lu avant le premier écran
const googleReturn = takeGoogleReturn();
await fillDemo(takeThen());
curKey = entryKey();
render();
document.documentElement.classList.add('ready');
hideSplash();
keepSplash();
// synchro avec le Drive (D21) : à l'ouverture, après un changement, au retour dans l'app
startCloud(googleReturn, toast);
// Sauvegarde (ROADMAP 1b) : copie du jour vérifiée, un peu après l'ouverture (l'écran d'abord) ; la cloche de
// l'accueil se met à jour quand un message arrive.
onInbox(() => {
  const bell = document.querySelector('[data-inbox]');
  if (!bell) return;
  const n = unread();
  bell.querySelector('.dot')?.remove();
  if (n) bell.insertAdjacentHTML('beforeend', '<i class="dot" aria-hidden="true"></i>');
  bell.setAttribute('aria-label', n ? `Notifications (${n} nouvelle${n > 1 ? 's' : ''})` : 'Notifications');
});
// puis les autres espaces, en arrière-plan (2026-11-19) : vérifiés et copiés eux aussi, une fois par jour. Réserves et
// objectifs (D17) : ce qu'ils ont à dire va dans la cloche
soonAfterOpen();
// Verrouillage (ROADMAP étape 2) : si « Verrouiller à l'ouverture » est choisi (2026-11-21), à l'ouverture, et au retour
// dans l'app après plus d'une minute ailleurs. MainActivity
// appelle appPaused / appResumed ; le navigateur passe par visibilitychange. Le verrou protège tous les espaces (D19) :
// même un espace pas encore commencé le demande.
showLock();
let awayAt = 0;
window.appPaused = () => { awayAt = Date.now(); };
window.appResumed = () => { if (awayAt && Date.now() - awayAt > AWAY_MS) showLock(); awayAt = 0; };
document.addEventListener('visibilitychange', () => { if (document.hidden) window.appPaused(); else window.appResumed(); });
if (storageProblem()) setTimeout(() => toast(storageProblem()), 600);
