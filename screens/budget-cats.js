// Budgets par catégorie (revu le 2026-11-10) : Plan en montre les premières lignes (planRows, domaine) ;
// « Budgets » (#/mois/categories, 2026-11-12, refait le 2026-11-27, avec l'utilisateur) est la page : « Reste dans tes
// budgets », une légende, « Tes budgets » — chaque ligne dit, sur sa barre et dessous, où l'on en est face à d'habitude, au
// même stade de SA période (budgetView : un trait vertical à ce qui était dépensé d'habitude, puis « comme d'habitude »,
// « X de plus que d'habitude à ce stade » ou « sous ton rythme ») —, « Hors budget, à surveiller » (les catégories sans
// budget qui dépassent leur habitude à ce stade), « Budgets terminés » (plus de lien vers le rapport du mois, retiré le 2026-12-01 avec l'utilisateur). Famille
// (2026-11-11, D13 revu) : une principale compte ses sous-catégories (sa barre, son dépensé) ; une sous-catégorie ne compte
// qu'elle. Pas de crayon : toucher la ligne ouvre SA page (#/mois/categorie?c=<id>) : son budget en cours avec sa
// barre (un seul à la fois depuis le 2026-12-01 ; deux d'avant restent) et ses budgets terminés. Toucher un budget en
// cours (2026-11-13, une ligne, un geste) demande quoi en faire : le modifier (sa feuille), voir ses opérations (le
// Journal sur sa catégorie et sa période en cours : pas de liste à moitié ici, le Journal a tout) ou l'arrêter. Un budget ne compte que l'argent courant (revu le 2026-11-10) : les dépenses payées
// depuis une épargne ou un portefeuille hors du total n'y comptent pas, et une phrase le dit.
import {
  category, categoryLabel, allCategories, categoryBoard, budgetReport, budgetView, habitView, finishedOf, finishedGroups, budgetHistory, monthsBefore, finishedBudget, transactions, settings, account, canResume, resumeBudget,
} from '../core/store.js';
import { today, money, num, esc, shortDate, approx, approxUp, currencyOf } from '../core/format.js';
import { icon } from '../core/icons.js';
import { chip, buzz, fitText, menuSheet, afterSheets, fabHTML, toast, $, $$ } from '../core/ui.js';
import { openBudgetSheet, askStopBudget } from './budget-sheet.js';
import { opsHref } from './transactions.js';
import { budgetMonth, currentWindow, habitsLeft, rhythmWords } from '../domain/budgets.js';
import { habitSay, habitInfoHTML } from './habit.js';
import { topbarHTML, wireBack, endedHTML, listPageHTML, wireListPage, sectionHTML, emptyState, titleLink } from './parts.js';
import { barsHTML } from './report-charts.js';
import { openCategorySheet } from './categories.js';

/** @param {string} id */
export const catHref = id => `#/mois/categorie?c=${encodeURIComponent(id)}`;
/** Une période courte : « du 1 au 31 oct » dans un même mois, sinon « du 13 oct au 11 janv » (à côté de « Reconduire »). @param {string} a @param {string} b */
const fmtMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' });
/** Un mois entier (du 1er au dernier jour) ? @param {{ start: string, end: string, period: any, cut: boolean }} p */
const wholeMonth = p => {
  const d = new Date(`${p.start}T00:00:00Z`), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  return p.period === 'month' && !p.cut && p.start.endsWith('-01') && p.end === last;
};
/** Une période passée, rangée sous son année : « Novembre » (un mois entier), sinon ses dates. @param {{ start: string, end: string, period: any, cut: boolean }} p */
const pastLabel = p => cap(wholeMonth(p) ? fmtMonth.format(new Date(`${p.start}T00:00:00Z`)) : period(p.start, p.end));
const cap = (/** @type {string} */ t) => t.charAt(0).toUpperCase() + t.slice(1);
const period = (a, b) => (a.slice(0, 7) === b.slice(0, 7) ? `du ${Number(a.slice(8))} au ${shortDate(b)}` : `du ${shortDate(a)} au ${shortDate(b)}`);

/**
 * Une ligne de budget (Plan, « Budgets ») — revue le 2026-12-09, avec l'utilisateur : « il me reste X à dépenser sur Y
 * que j'avais prévu, c'est tout ». À droite « X restants » (dépassé : « X de trop »), dessous une barre fine (2026-12-09 :
 * l'épaisse prenait trop de place sur Plan ; elle reste en tête de la page du budget). Sa couleur dit seule où l'on en est face à d'habitude : normale, orange (au-dessus
 * de d'habitude à ce stade), rouge (bien au-dessus, ou dépassé). Pas de phrase, pas d'écart chiffré, pas de trait : la
 * page de la catégorie complète.
 * @param {any} s @param {{ name?: string, extra?: string, pace?: any }} [o]
 */
function budgetBar(s, { name = '', extra = '', pace = null } = {}) {
  const b = s.budget, cur = b.currency, w = s.window;
  // ce qui reste, seul (2026-12-09, avec l'utilisateur : la jauge dit déjà si c'est peu ou beaucoup de ce qui était prévu)
  const right = s.over ? `<span class="loss">${money(-s.remaining, { cur })} de trop</span>` : `${money(s.remaining, { cur })} <small>restants</small>`;
  const pct = Math.min(100, (s.spent / s.amount) * 100);
  const tone = s.over ? ' over' : pace && pace.verdict === 'above' ? (pace.tone === 'strong' ? ' over' : ' warn') : '';
  // la date, discrète, à côté du nom, seulement quand elle ne va pas de soi (2026-12-09, avec l'utilisateur) : un budget de
  // chaque mois finit avec le mois ; une semaine ou des dates libres disent leur fin, un budget à venir son début
  const soon = w.start > today();
  const when = soon ? `dès le ${shortDate(w.start)}` : b.period === 'month' ? '' : `au ${shortDate(w.end)}`;
  const l2 = extra ? `<span class="l2"><span class="s">${extra}</span></span>` : '';
  return `<span class="main"><span class="l1"><span class="t">${name}${when ? ` <small class="b-when">· ${when}</small>` : ''}</span><span class="v">${right}</span></span>
    <span class="bar b-row${tone}"><i style="width:${pct}%"></i></span>${l2}</span>`;
}

/** Son rythme, dans la ligne de sa période (2026-12-01 : « se répète » dit son rythme). @param {any} b */
const rhythmTail = b => (!b.repeat ? '' : b.period === 'month' || b.period === 'week' ? ` · ${rhythmWords(b)}` : ' · se répète');

/** Le ton d'un budget, sa couleur (2026-12-09, avec l'utilisateur) : rouge dépassé ou bien au-dessus de d'habitude à ce
 * stade, orange au-dessus, sinon normale. @param {any} s @param {any} pace */
const toneOf = (s, pace) => (s.over ? ' over' : pace && pace.verdict === 'above' ? (pace.tone === 'strong' ? ' over' : ' warn') : '');

/**
 * Un budget dans sa page (revu le 2026-12-09, avec l'utilisateur : elle complète la ligne de Plan) : en grand ce qui reste à
 * dépenser (ou le dépassement), la même barre que la ligne (épaisse, le reste hachuré, la couleur du ton), puis une info
 * par ligne, deux colonnes, sans phrase : dépensé · sur le prévu ; d'habitude à ce stade · son montant et son ⓘ ; la
 * période · son rythme (arrêté : « s'arrête le … » ; à venir : « Commence le … »). next : le budget qui prend la suite.
 * @param {any} s @param {{ pace?: any, next?: any }} [o]
 */
function budgetBlock(s, { pace = null, next = null } = {}) {
  const b = s.budget, cur = b.currency, w = s.window, t = today();
  const soon = w.start > t;
  // une info par ligne, lue d'un bout à l'autre à gauche (2026-12-09, avec l'utilisateur : rien à l'opposé)
  const line = (/** @type {string} */ l, /** @type {string} */ r) => `<span class="bp-ln">${l}${r ? ` <span class="muted">· ${r}</span>` : ''}</span>`;
  return `<span class="main bp">
    <span class="bp-k">${s.over ? 'Dépassé de' : soon ? 'À dépenser' : 'Reste à dépenser'}</span>
    <span class="bp-big${s.over ? ' loss' : ''}">${money(Math.abs(s.remaining), { cur })}</span>
    <span class="bar thick${toneOf(s, pace)}"><i style="width:${Math.min(100, (s.spent / s.amount) * 100)}%"></i></span>
    ${soon ? line(`Commence le ${shortDate(w.start)}`, '') : line(`${money(s.spent, { cur })} dépensés`, period(w.start, w.end))}
    ${pace && !soon ? `<span class="bp-ln"><span class="muted">D’habitude à ce stade :</span> ${money(approx(pace.usual, cur), { cur })}${habitInfoHTML(pace, t, cur)}</span>` : ''}
    ${next ? `<span class="bp-next muted">Ensuite : ${money(next.budget.amount, { cur })} ${period(next.window.start, next.window.end)}</span>` : ''}</span>`;
}

/**
 * Une habitude dans la page de sa catégorie (2026-12-10, avec l'utilisateur : la page était « terriblement triste » à côté
 * de celle d'un budget) : la même lecture — en grand d'habitude par mois, la barre épaisse du déjà dépensé ce mois-ci
 * (orange au-dessus de d'habitude à ce stade, rouge bien au-dessus), « X dépensés · la période », « D'habitude à ce stade :
 * Y ⓘ » ; un filet, sa règle (« Sans budget »), puis ses actions : Créer un budget (prérempli de l'habitude), Voir les
 * opérations. @param {any} h ligne de habitView @param {string} id @param {{ start: string, end: string }} w
 */
function habitBlock(h, id, w) {
  const cur = settings().currency, t = today();
  const tone = h.above ? (h.pace?.tone === 'strong' ? ' over' : ' warn') : '';
  const line = (/** @type {string} */ l, /** @type {string} */ r) => `<span class="bp-ln">${l}${r ? ` <span class="muted">· ${r}</span>` : ''}</span>`;
  const usual = approx(h.usual, cur);
  return `<div class="bp-wrap"><span class="main bp">
    <span class="bp-k">D’habitude par mois</span>
    <span class="bp-big">${money(usual, { cur })}</span>
    <span class="bar thick${tone}"><i style="width:${h.usual ? Math.min(100, (h.spent / h.usual) * 100) : 0}%"></i></span>
    ${line(`${money(h.spent, { cur })} dépensés`, period(w.start, w.end))}
    ${h.pace ? `<span class="bp-ln"><span class="muted">D’habitude à ce stade :</span> ${money(approx(h.pace.usual, cur), { cur })}${habitInfoHTML(h.pace, t, cur)}</span>` : ''}</span>
    <p class="bp-rule">Sans budget</p>
    <div class="group menu bp-acts">
      <button type="button" class="row menu-row" data-new><span class="pill acc">${icon('plus')}</span><div class="main"><div class="t">Créer un budget</div><div class="s wrap">Prérempli à ${money(approxUp(h.usual, cur), { cur })}</div></div></button>
      <button type="button" class="row menu-row" data-cat-edit><span class="pill acc">${icon('tag')}</span><div class="main"><div class="t">Modifier la catégorie</div><div class="s wrap">Nom, icône, teinte</div></div></button>
    </div></div>`;
}

/** Les actions d'un budget, sur sa page (2026-12-09, avec l'utilisateur : c'est déjà sa page, plus de petit menu ni de chevron). @param {any} b */
function budgetActions(b) {
  const p = currentWindow(b, today()) || { start: b.start, end: b.end };
  const cur = b.currency;
  // sa règle sur une ligne, comme celle d'une opération programmée (2026-12-09, avec l'utilisateur) : « 28 000 F · chaque
  // mois » ; arrêté : « · s'arrête le 31 déc » ; personnalisé : ses dates
  const rule = [money(b.amount, { cur }), b.repeat ? rhythmWords(b) : b.period === 'custom' || !b.period ? period(b.start, b.end) : `${rhythmWords({ ...b, repeat: true })} · s’arrête le ${shortDate(p.end)}`].join(' · ');
  const items = [
    ['edit', 'pencil-simple', 'Modifier', b.period === 'custom' ? '' : 'Le passé garde son montant'],
    // plus de « Voir les opérations » ici (2026-12-10, avec l'utilisateur : les barres dessous le font, pour la période lue)
    ...(b.repeat ? [['stop', 'pause', 'Arrêter', `Il finit le ${shortDate(p.end)}`]] : canResume(b.id) ? [['resume', 'arrows-clockwise', 'Reprendre', b.period === 'week' ? 'Il continue chaque semaine' : 'Il continue chaque mois']] : []),
    // la catégorie elle-même (2026-12-11, avec l'utilisateur)
    ['cat', 'tag', 'Modifier la catégorie', 'Nom, icône, teinte'],
  ];
  // dans une autre devise que la monnaie principale (2026-12-10) : il ne compte pas dans Disponible, on le dit
  const other = b.currency !== settings().currency ? `<p class="muted b-note">En ${esc(currencyOf(b.currency).long || b.currency)} : ne compte pas dans Disponible.</p>` : '';
  return `<p class="bp-rule">${esc(rule)}</p>${other}<div class="group menu bp-acts">${items.map(([k, ic, l, n]) => `<button type="button" class="row menu-row" data-act="${k}" data-b="${b.id}">
    <span class="pill acc">${icon(ic)}</span><div class="main"><div class="t">${l}</div>${n ? `<div class="s wrap">${n}</div>` : ''}</div></button>`).join('')}</div>`;
}

/**
 * Le nom seul : il est unique parmi les dépenses (D13). Un ancien journal peut encore avoir deux catégories du même
 * nom : alors le nom complet « Transport › Autre ». @param {string} id
 */
function nameOf(id) {
  const c = category(id);
  if (!c) return categoryLabel(id);
  const n = c.name.toLowerCase();
  const twin = allCategories('expense').some(o => o.id !== id && !o.archived && o.name.toLowerCase() === n);
  return twin ? categoryLabel(id) : c.name;
}

/**
 * Ligne d'un budget (Plan, « Budgets ») : sa barre, ce qui reste ou le trop, son repère d'habitude, jusqu'à quand.
 * @param {any} r ligne de budgetView (rows) : x, élément de categoryBoard avec un budget, et pace
 */
export function catRowHTML(r) {
  const x = r.x, c = category(x.id);
  const more = x.budgets.length > 1 ? ` · ${x.budgets.length} budgets` : '';
  return `<div class="row mrow b-cat" style="--c:var(--${c?.color || 'c0'})">
      <button type="button" class="mrow-go" data-cat-go="${x.id}" aria-label="${esc(categoryLabel(x.id))} : ses budgets et ses opérations">${chip(c)}${budgetBar(x.main, { name: esc(nameOf(x.id)), extra: more, pace: r.pace })}</button>
</div>`;
}

/**
 * Une catégorie « à surveiller » (2026-11-27, avec l'utilisateur) : sans budget, elle dépense plus que d'habitude à ce
 * stade du mois — son nom, son dépensé du mois, et l'écart en rouge.
 * @param {any} w ligne de budgetView (watch)
 */
export function watchRowHTML(w) {
  const c = category(w.id), cur = settings().currency;
  return `<div class="row mrow b-cat b-none" style="--c:var(--${c?.color || 'c0'})">
    <button type="button" class="mrow-go" data-cat-go="${w.id}" aria-label="${esc(categoryLabel(w.id))} : plus que d’habitude">${chip(c)}
    <span class="main"><span class="l1"><span class="t">${esc(nameOf(w.id))}</span><span class="v">${money(w.spent, { cur })} <small>ce mois</small></span></span>
    <span class="l2"><span class="s">${habitSay(w.pace, { cur, day: today(), stage: true })}</span></span></span></button></div>`;
}

/** Une ligne de planRows. @param {any} l */
// une habitude au-dessus de d'habitude se montre comme sur la page Habitudes, faite comme une ligne de budget (2026-12-10,
// avec l'utilisateur : la phrase « X de plus que d'habitude à ce stade » jurait à côté des budgets)
export const planRowHTML = l => (l.kind === 'watch' ? habitRowHTML(l) : catRowHTML(l));

/**
 * La ligne ouvre la page de la catégorie (ses budgets s'y modifient).
 * @param {HTMLElement} root @param {any} ctx
 */
export function wireCatRows(root, ctx) {
  $$('[data-cat-go]', root).forEach(b => (b.onclick = () => { buzz(6); ctx.go(catHref(b.dataset.catGo)); }));
}

/**
 * Un budget terminé (2026-11-13, avec l'utilisateur : un bouton « Reconduire » sur chaque ligne prenait trop de place) :
 * toute la ligne, un seul geste, qui demande quoi en faire — voir ses opérations (déjà filtrées : sa catégorie, une
 * principale avec ses sous-catégories, ses dates ; le retour revient ici), le reconduire (même montant, même durée à
 * partir d'aujourd'hui, relié à lui ; ni déjà reconduit, ni catégorie archivée) ; depuis « Tous les
 * budgets », aussi la page de sa catégorie, où sont tous ses budgets terminés.
 * @param {HTMLElement} root @param {any} ctx
 */
export function wireDone(root, ctx) {
  $$('[data-done]', root).forEach(btn => (btn.onclick = async () => {
    buzz(6);
    const x = finishedBudget(btn.dataset.done || '');
    if (!x) return;
    const b = x.budget, c = category(b.category), w = x.window;
    const many = 'count' in btn.dataset;
    // un budget « chaque mois » ou « chaque semaine » arrêté : sa dernière période, et le même rythme s'il repart
    const again = b.period === 'month' || b.period === 'week' ? `Même montant, ${rhythmWords(b)}` : 'Même montant, même durée, à partir d’aujourd’hui';
    const items = [
      { key: 'ops', icon: 'list-bullets', label: 'Voir les opérations', note: period(w.start, w.end) },
      ...(x.reconducted || c?.archived ? [] : [{ key: 'again', icon: 'arrows-clockwise', label: 'Reconduire', note: again }]),
      ...(many ? [{ key: 'cat', icon: 'caret-right', label: 'Voir son historique', note: Number(btn.dataset.count) > 1 ? `${btn.dataset.count} budgets terminés` : '' }] : []),
    ];
    const k = await menuSheet({ title: esc(c?.name || categoryLabel(b.category)), items });
    if (k === 'ops') ctx.go(opsHref({ cat: b.category, exact: !!c?.parent, from: w.start, to: w.end }));
    else if (k === 'again') afterSheets(() => openBudgetSheet({ from: b.id }));
    else if (k === 'cat') ctx.go(catHref(b.category));
  }));
}

/**
 * « Budgets » (2026-11-12, avec l'utilisateur ; refait le 2026-11-27, avec l'utilisateur) : le détail de Plan. En tête,
 * « Reste dans tes budgets » et ce qui ira sans doute dans tes habitudes, puis une légende (un trait : « d'habitude, à ce
 * stade de la période »). « Tes budgets » : une ligne par budget (budgetView), les dépassés d'abord puis les plus entamés,
 * chacune avec son repère d'habitude sur SA période quand le journal en a assez (budgetPace). « Hors budget, à surveiller » :
 * seulement les catégories sans budget ni échéance qui dépassent leur habitude à ce stade du mois ; absente sinon. Un lien
 * vers le rapport du mois. En bas, « Budgets terminés » : une ligne par catégorie sans budget en cours ni à venir (ou
 * archivée), absente d'ici comme de Plan, le seul chemin vers sa page (« 11 terminés · jusqu'au 31 oct » ; un seul : ce
 * qu'il a dépensé et sa période). Rien d'autre : les dépenses d'une fois et l'arbre vivent ailleurs (Moi › Catégories, le
 * Journal par catégorie).
 */
export const allScreen = {
  /** @param {HTMLElement} app @param {any} ctx */
  render(app, ctx) {
    const V = budgetView();
    const r = budgetReport();
    const board = categoryBoard();
    const cur = settings().currency;
    const ahead = approx(habitsLeft(board), cur);
    const done = finishedGroups();
    // sous le chiffre, une phrase courte et seulement s'il y a un souci, comme « dont 1 en retard » des opérations
    // programmées (2026-12-09, avec l'utilisateur : « … iront sans doute dans tes habitudes » parlait d'autre chose)
    const overN = V.rows.filter((/** @type {any} */ x) => x.over).length;
    const intro = V.rows.length ? { label: 'Reste dans tes budgets', big: money(r.inMonth.inBudgets, { cur }), sub: overN ? `<span class="loss">dont ${overN} dépassé${overN > 1 ? 's' : ''}</span>` : '' }
      : null;
    const legend = ''; // plus de trait d'habitude sur les lignes (2026-12-09, avec l'utilisateur)
    // « Hors budget, à surveiller » est passée dans la page Habitudes (2026-12-09, avec l'utilisateur) : ici, que des budgets
    // en bas, les habitudes au-dessus de d'habitude à ce stade (2026-12-10, avec l'utilisateur : Plan les montrait, la page
    // non, une perte d'info) ; son titre ouvre la page Habitudes
    // sans habitude à surveiller, le lien vers la page Habitudes reste (2026-12-10, avec l'utilisateur : il ne disparaît jamais)
    const over = V.watch.length ? sectionHTML({ head: titleLink('Habitudes à surveiller', 'data-habits-go'), body: `<div class="group" data-watch>${V.watch.map(habitRowHTML).join('')}</div>` })
      : sectionHTML({ head: titleLink('Habitudes', 'data-habits-go'), body: '<p class="muted b-note">Rien à surveiller pour l’instant.</p>' });
    // une ligne par famille (V.list, 2026-12-10) : les sous-catégories se voient depuis la page de leur principale ; sans
    // budget, une phrase seule : le + flottant suffit (2026-12-10, avec l'utilisateur : deux +, comme les opérations programmées)
    const body = `${V.rows.length ? `${legend}${sectionHTML({ body: `<div class="group" data-lines>${V.list.map(catRowHTML).join('')}</div>` })}`
      : sectionHTML({ body: emptyState('Pas encore de budget') })}${over}`;
    app.innerHTML = listPageHTML({ title: 'Budgets', intro, fab: 'Créer un budget', body,
      ended: endedHTML('Budgets terminés', done.map(g => {
        const x = g.last, b = x.budget, c = category(g.category), cur = b.currency, w = x.window;
        return `<div class="row mrow" style="--c:var(--${c?.color || 'c0'})">
            <button type="button" class="mrow-go" data-done="${b.id}" data-count="${g.count}" aria-label="${esc(categoryLabel(g.category))} : son dernier budget terminé">${chip(c)}
            <span class="main"><span class="l1"><span class="t">${esc(c?.name || categoryLabel(g.category))}</span>${g.count > 1 ? '' : `<span class="v">${num(x.spent, { cur })} <small>/ ${money(x.amount, { cur })}</small></span>`}</span>
              <span class="l2"><span class="s">${g.count > 1 ? `${g.count} terminés · jusqu’au ${shortDate(b.end)}` : period(w.start, w.end)}${x.reconducted ? ' · reconduit' : ''}</span></span></span></button>
          </div>`;
      })) });
    wireListPage(app, ctx, () => openBudgetSheet());
    wireCatRows(app, ctx);
    wireDone(app, ctx);
    const hg = $('[data-habits-go]', app);
    if (hg) hg.onclick = () => { buzz(6); ctx.go('#/mois/habitudes'); };
  },
};

/**
 * Une habitude (2026-12-09, avec l'utilisateur) : faite comme une ligne de budget — le nom, à droite « X d'habitude » (par
 * mois), une barre fine de ce qui est déjà dépensé ce mois-ci, orange au-dessus de d'habitude à ce stade (rouge bien
 * au-dessus) ; la toucher ouvre la page de la catégorie (où un budget se crée, prérempli de l'habitude).
 * @param {any} h ligne de habitView
 */
function habitRowHTML(h) {
  const c = category(h.id), cur = settings().currency;
  const tone = h.above ? (h.pace?.tone === 'strong' ? ' over' : ' warn') : '';
  const pct = h.usual ? Math.min(100, (h.spent / h.usual) * 100) : 0;
  return `<div class="row mrow b-cat b-habit" style="--c:var(--${c?.color || 'c0'})">
    <button type="button" class="mrow-go" data-cat-go="${h.id}" aria-label="${esc(categoryLabel(h.id))} : son habitude">${chip(c)}
    <span class="main"><span class="l1"><span class="t">${esc(nameOf(h.id))}</span><span class="v">${money(approx(h.usual, cur), { cur })} <small>d’habitude</small></span></span>
      <span class="bar b-row${tone}"><i style="width:${pct}%"></i></span></span></button></div>`;
}

/**
 * Les habitudes (2026-12-09, avec l'utilisateur : « Habitudes estimées › » de Plan ouvrait Budgets, qui n'en parlait plus) :
 * en tête ce qui ira sans doute dans tes habitudes ce mois-ci (le chiffre de Plan) et, seulement s'il y en a, « dont N
 * au-dessus de d'habitude » en orange ; une ligne par catégorie sans budget où l'on dépense chaque mois.
 */
export const habitsScreen = {
  /** @param {HTMLElement} app @param {any} ctx */
  render(app, ctx) {
    const H = habitView();
    const cur = settings().currency;
    const n = H.rows.filter((/** @type {any} */ h) => h.above).length;
    const intro = H.rows.length ? { label: 'Iront sans doute dans tes habitudes', big: money(approx(H.total, cur), { cur }),
      sub: n ? `<span class="rs-warn">dont ${n} au-dessus de d’habitude</span>` : '' } : null;
    const body = H.rows.length ? sectionHTML({ body: `<div class="group" data-habits-list>${H.rows.map(habitRowHTML).join('')}</div>` })
      : sectionHTML({ body: `<p class="muted b-note">Une catégorie sans budget devient une habitude quand tu y dépenses 2 mois sur 3.</p>` });
    app.innerHTML = listPageHTML({ title: 'Habitudes', intro, fab: 'Créer un budget', body });
    wireListPage(app, ctx, () => openBudgetSheet());
    wireCatRows(app, ctx);
  },
};

/** Page d'une catégorie : ses budgets en cours, ses mois passés (tous ses budgets confondus). */
export const categoryScreen = {
  /** @param {HTMLElement} app @param {any} ctx */
  render(app, ctx) {
    const id = new URLSearchParams(location.hash.split('?')[1] || '').get('c') || '';
    const c = category(id);
    const x = categoryBoard().find(y => y.id === id);
    if (!c || c.type !== 'expense') { ctx.back('#/mois'); return; }
    const st = settings();
    const t = today();
    const budgets = x ? x.budgets : [];
    // la période : celle du budget montré, sinon le mois de budget en cours
    const w = x && x.main ? x.main.window : budgetMonth(t, st.monthStart);
    // une principale : ses opérations et celles de ses sous-catégories (comme son budget, 2026-11-11)
    const family = new Set([id, ...allCategories('expense').filter(o => o.parent === id).map(o => o.id)]);
    // dans le budget : l'argent courant seulement (ni épargne ni hors du total), comme Disponible ; le reste, une phrase le dit
    const counted = o => { const a = account(o.accountId); return !!a && !a.savings && !a.excluded; };
    const aside = budgets.length ? transactions().filter(o => o.type === 'expense' && family.has(o.categoryId) && !o.planned && !o.void
      && o.date >= w.start && o.date <= w.end && !counted(o)).reduce((n, o) => n + o.amount, 0) : 0;
    const done = finishedOf(id);
    // ses périodes passées, tous ses budgets confondus (2026-12-10, avec l'utilisateur) : un « chaque mois » en cours n'avait
    // aucun passé visible ; une ligne par mois (ou semaine, ou période), ce qui a été dépensé sur le montant d'alors
    const past = budgetHistory(id, Infinity);
    // comme les barres du Rapport (2026-12-10, avec l'utilisateur : le graphique suffit, plus de liste dessous) : une barre par
    // période passée (un mois, une semaine ou les dates du budget), la plus ancienne à gauche ; on défile vers le passé, la
    // dernière en vue d'abord ; l'année sous la première barre de chacune ; toucher une barre la lit dessous
    // et les mois d'avant ses budgets (2026-12-10, avec l'utilisateur : un budget de ce mois-ci n'avait aucun passé à
    // montrer) : ce qui a été dépensé, sans budget ; une catégorie sans budget a ainsi aussi ses mois
    const until = [past.length ? past[past.length - 1].start : '', ...budgets.map(o => o.window.start), t].filter(Boolean).sort()[0];
    // au rythme de son premier budget : des semaines avant un « chaque semaine », des mois sinon
    const firstP = [...past.map(p => p.period), ...budgets.map(o => o.budget.period)].length
      ? ([...past].reverse().find(p => p.start === until)?.period || budgets.find(o => o.window.start === until)?.budget.period) : 'month';
    const wk = firstP === 'week';
    const pre = monthsBefore(id, until, wk).map(m => ({ ...m, amount: null, period: wk ? 'week' : 'month', cut: false, valid: false, budgetId: null, pre: true }));
    const chart = /** @type {any[]} */ ([...past, ...pre]).reverse();
    // la période en cours, puis la suivante (2026-12-10, avec l'utilisateur) : en cours, son dépensé et son budget en
    // pointillés ; à venir, le budget seul — la période suivante d'un budget qui se répète (même montant), ou le premier
    // d'un budget qui commence après celui-ci ; sans budget, le mois en cours, en gris
    const nextDay = (/** @type {string} */ d) => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
    const now = budgets.find(o => o.window.start <= t && t <= o.window.end) || null;
    if (now) chart.push({ start: now.window.start, end: now.window.end, spent: now.spent, amount: now.amount, currency: now.budget.currency, period: now.budget.period, cut: false, valid: true, budgetId: now.budget.id, now: true });
    else {
      const m = budgetMonth(t, st.monthStart);
      const mm = monthsBefore(id, nextDay(m.end))[0];
      if (mm && mm.start === m.start) chart.push({ ...mm, amount: null, period: 'month', cut: false, valid: false, budgetId: null, pre: true, now: true });
    }
    const after = budgets.find(o => o.window.start > t);
    const nw = after ? after.window : now && now.budget.repeat ? currentWindow(now.budget, nextDay(now.window.end)) : null;
    if (nw) {
      const fb = after ? after.budget : /** @type {any} */ (now).budget;
      // next : un budget à lui, qui commence après celui-ci — il se modifie d'ici (2026-12-10, avec l'utilisateur)
      chart.push({ start: nw.start, end: nw.end, spent: 0, amount: after ? after.amount : fb.amount, currency: fb.currency, period: fb.period, cut: false, valid: false, budgetId: fb.id, future: true, next: !!after });
    }
    // le titre suit le rythme : chaque mois, chaque semaine, sinon ses périodes (personnalisé, ou des rythmes mêlés)
    const unitTitle = chart.every(p => p.period === 'month') ? 'Mois par mois' : chart.every(p => p.period === 'week') ? 'Semaine par semaine' : 'Période par période';

    const shortOf = (/** @type {any} */ p) => (wholeMonth(p) ? fmtMonth.format(new Date(`${p.start}T00:00:00Z`)).charAt(0).toUpperCase() : `${p.start.slice(8)}/${p.start.slice(5, 7)}`);
    const narrow = chart.every(wholeMonth);
    // la période en cours lue d'abord
    let sel = Math.max(0, chart.findIndex(p => p.now) >= 0 ? chart.findIndex(p => p.now) : chart.length - 1), left = /** @type {number|null} */ (null);
    /** La période lue, avec son année. @param {any} p */
    const fullLabel = p => `${pastLabel(p)} ${p.end.slice(0, 4)}`;
    /** La dernière période d'un budget fini, pas encore reconduit : Reconduire. @param {any} p */
    const finOf = p => { const f = done.find(d => d.budget.id === p.budgetId && d.window.end === p.end); return f && !f.reconducted && !c.archived ? f : null; };
    /** Les barres et la lecture de la période choisie. @param {number} k */
    const pastBlock = k => {
      const p = chart[k], pc = p.currency, over = p.valid && p.spent > p.amount, fin = finOf(p);
      // l'année sous la première barre de chacune ; la toute première seulement si la suivante n'en commence pas déjà une
      // (2026-12-10 : « 2024 » et « 2025 » se chevauchaient sous décembre et janvier)
      const yr = (/** @type {number} */ i) => chart[i].start.slice(0, 4);
      const items = chart.map((q, i) => ({ short: shortOf(q), sub: (i === 0 ? !chart[1] || yr(1) === yr(0) : yr(i) !== yr(i - 1)) ? yr(i) : '', now: !!q.now,
        up: q.spent, upN: q.amount, cls: q.pre ? 'nob' : q.valid && q.spent > q.amount ? 'loss' : 'bud' }));
      const again = fin ? (fin.budget.period === 'month' || fin.budget.period === 'week' ? `Même montant, ${rhythmWords(fin.budget)}` : 'Même montant, même durée, à partir d’aujourd’hui') : '';
      return `<div class="rp-barsbox" data-barsbox>${barsHTML(items, { cur: pc, sel: k, min: narrow ? 22 : 40 })}
        ${p.future ? `<div class="rp-read three"><span class="rp-readl">${esc(fullLabel(p))} · à venir</span><span>Budget <b>${esc(money(p.amount, { cur: pc }))}</b></span></div></div>`
          : p.pre ? `<div class="rp-read three"><span class="rp-readl">${esc(fullLabel(p))}${p.now ? ' · en cours' : ''}</span><span>Dépensé <b>${esc(money(p.spent, { cur: pc }))}</b></span><span>Budget <b>Aucun</b></span></div></div>`
          : `<div class="rp-read three"><span class="rp-readl">${esc(fullLabel(p))}${p.now ? ' · en cours' : ''}</span><span>Dépensé <b>${esc(money(p.spent, { cur: pc }))}</b></span><span>Budget <b>${esc(money(p.amount, { cur: pc }))}</b></span>
          <span class="${over ? 'out' : ''}">${over ? 'De trop' : 'Reste'} <b>${esc(money(Math.abs(p.amount - p.spent), { cur: pc }))}</b></span></div></div>`}
        ${p.future ? (p.next ? `<div class="group menu bp-acts bc-pastacts">
          <button type="button" class="row menu-row" data-past-edit><span class="pill acc">${icon('pencil-simple')}</span><div class="main"><div class="t">Modifier</div><div class="s wrap">Il commence le ${shortDate(p.start)}</div></div></button></div>` : '') : `<div class="group menu bp-acts bc-pastacts">
          <button type="button" class="row menu-row" data-past-ops><span class="pill acc">${icon('list-bullets')}</span><div class="main"><div class="t">Voir les opérations</div><div class="s wrap">${period(p.start, p.end)}</div></div></button>
          ${fin ? `<button type="button" class="row menu-row" data-past-again><span class="pill acc">${icon('arrows-clockwise')}</span><div class="main"><div class="t">Reconduire</div><div class="s wrap">${again}</div></div></button>` : ''}</div>`}`;
    };
    // d'habitude : celle de la page Habitudes (une principale sur sa famille, fam, 2026-12-10)
    const usual = x ? (x.fam ? x.fam.average : x.average) : 0;
    const suggest = usual ? approxUp(usual, st.currency) : 0;
    const cur = st.currency;
    // le repère d'habitude du budget montré (celui des lignes, budgetView) ; un budget qui commence après un autre se dit
    // sous lui (« Ensuite : … », 2026-12-09) au lieu d'avoir son propre bloc
    const pace = budgetView().rows.find(r => r.x.id === id)?.pace || null;
    // ses sous-catégories qui ont un budget (2026-12-10, avec l'utilisateur) : on y descend d'ici, les listes n'en montrent
    // qu'une ligne par famille
    const subRows = budgetView().rows.filter((/** @type {any} */ r) => r.x.parent === id);
    // et l'inverse : depuis une sous-catégorie, le budget de sa principale (2026-12-10, avec l'utilisateur : on monte comme on descend)
    const parentRow = c.parent ? budgetView().rows.find((/** @type {any} */ r) => r.id === c.parent) || null : null;
    // une habitude (une principale sans budget, 2026-12-10) : sa page se lit comme celle d'un budget
    const habit = budgets.length ? null : habitView().rows.find((/** @type {any} */ h) => h.id === id) || null;
    const nextOf = (/** @type {any} */ s) => budgets.find(o => o !== s && o.window.start > s.window.end) || null;
    const shown = budgets.filter(s => !budgets.some(o => o !== s && o.window.end < s.window.start));

    app.innerHTML = `<div class="screen month bc no-tabs">
      ${topbarHTML({ title: `<span class="bc-name">${esc(nameOf(id))}</span>`, cls: 'bc-title', attrs: `title="${esc(categoryLabel(id))}"` })}

      ${sectionHTML({ body: `
        ${!shown.length && habit ? habitBlock(habit, id, w) : shown.length ? shown.map(s => `<div class="bp-wrap" style="--c:var(--${c.color || 'c0'})">${budgetBlock(s, { pace: s === x?.main ? pace : null, next: nextOf(s) })}${budgetActions(s.budget)}</div>`).join('')
          : emptyState(x && x.byParent ? `Elle compte dans le budget de ${esc(category(c.parent)?.name || '')}.`
            : usual ? `D’habitude, tu y dépenses ${money(approx(usual, cur), { cur })} par mois.` : 'Pas encore de budget', { add: ['data-new', 'Créer un budget'] })}${!shown.length && !habit ? `<div class="group menu bp-acts bc-catedit"><button type="button" class="row menu-row" data-cat-edit><span class="pill acc">${icon('tag')}</span><div class="main"><div class="t">Modifier la catégorie</div><div class="s wrap">Nom, icône, teinte</div></div></button></div>` : ''}
        ${aside ? `<p class="muted b-note">${money(aside, { cur })} payés depuis l’épargne ou un portefeuille hors de ton solde ne comptent pas dans ce budget.</p>` : ''}` })}

      ${parentRow ? sectionHTML({ title: 'Sa catégorie principale', body: `<div class="group" data-parent>${catRowHTML(parentRow)}</div>` }) : ''}
      ${subRows.length ? sectionHTML({ title: 'Ses sous-catégories', body: `<div class="group" data-subs>${subRows.map(catRowHTML).join('')}</div>` }) : ''}

      ${chart.length ? sectionHTML({ title: unitTitle, cls: 'bc-chart', body: `<div style="--c:var(--${c.color || 'c0'})" data-pastwrap>${pastBlock(sel)}</div>` }) : ''}
    </div>`;

    wireBack(app, () => ctx.back('#/mois'));
    $$('[data-new], [data-add]', app).forEach(b => (b.onclick = () => { buzz(6); openBudgetSheet({ category: id, amount: budgets.length ? 0 : suggest, fixed: true }); }));
    // ses actions, sur la page (2026-12-09, avec l'utilisateur)
    $$('[data-cat-edit]', app).forEach(b => (b.onclick = () => { buzz(6); openCategorySheet(id, 'expense'); }));
    $$('[data-act]', app).forEach(btn => (btn.onclick = async () => {
      buzz(6);
      if (btn.dataset.act === 'cat') { openCategorySheet(id, 'expense'); return; }
      const b = budgets.find(y => y.budget.id === btn.dataset.b)?.budget;
      if (!b) return;
      const p = currentWindow(b, t) || { start: b.start, end: b.end };
      const k = btn.dataset.act;
      if (k === 'edit') openBudgetSheet({ id: b.id });
      else if (k === 'ops') ctx.go(opsHref({ cat: b.category, exact: !!category(b.category)?.parent, from: p.start, to: p.end }));
      else if (k === 'stop') askStopBudget(b.id);
      else if (k === 'resume' && (await resumeBudget(b.id))) toast('Budget repris');
    }));
    $$('[data-hops]', app).forEach(b => (b.onclick = () => { buzz(6); ctx.go(opsHref({ cat: id, exact: false, from: w.start, to: w.end })); }));
    wireCatRows(app, ctx);
    // une période passée : ses opérations ; la dernière d'un budget fini, pas encore reconduit : aussi Reconduire
    const wirePast = () => {
      const wrap = $('[data-pastwrap]', app);
      if (!wrap) return;
      const sc = /** @type {HTMLElement} */ ($('[data-scroll]', wrap));
      fitText(wrap, '.rp-read b', 11);
      // la dernière en vue d'abord, puis le défilement reste où on l'a laissé ; le bord fondu du côté où ça continue
      sc.scrollLeft = left ?? sc.scrollWidth;
      const edges = () => { sc.classList.toggle('more-l', sc.scrollLeft > 2); sc.classList.toggle('more-r', sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 2); };
      sc.onscroll = edges;
      edges();
      // le glisser fait défiler (2026-12-10, avec l'utilisateur : on ne pouvait pas remonter en 2025) — comme au Rapport, le
      // navigateur ne prend que le vertical (touch-action en CSS) : le défilement horizontal est fait ici, au doigt comme à
      // la souris ; un glisser ne lit pas la barre sous le doigt
      let moved = false;
      sc.onpointerdown = (/** @type {PointerEvent} */ e) => {
        if (!e.isPrimary || e.button > 0) return;
        const x0 = e.clientX, y0 = e.clientY, l0 = sc.scrollLeft;
        let mode = '';
        moved = false;
        const move = (/** @type {PointerEvent} */ ev) => {
          const mx = ev.clientX - x0, my = ev.clientY - y0;
          if (!mode) {
            if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) mode = 'h';
            else if (Math.abs(my) > 8) { up(); return; }
            else return;
          }
          moved = true;
          sc.scrollLeft = l0 - mx;
        };
        const up = () => { setTimeout(() => { moved = false; }, 0); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      };
      sc.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
      $$('[data-i]', sc).forEach(b => (b.onclick = () => {
        buzz(6);
        sel = Number(/** @type {HTMLElement} */ (b).dataset.i);
        left = sc.scrollLeft;
        wrap.innerHTML = pastBlock(sel);
        wirePast();
      }));
      const p = chart[sel];
      const ops = $('[data-past-ops]', wrap);
      if (ops) ops.onclick = () => { buzz(6); ctx.go(opsHref({ cat: id, exact: !!c.parent, from: p.start, to: p.end })); };
      const edit = $('[data-past-edit]', wrap);
      if (edit) edit.onclick = () => { buzz(6); openBudgetSheet({ id: p.budgetId }); };
      const again = $('[data-past-again]', wrap);
      const fin = finOf(p);
      if (again && fin) again.onclick = () => { buzz(6); openBudgetSheet({ from: fin.budget.id }); };
    };
    wirePast();
    fitText(app, '.mrow .v', 13);
    fitText(app, '.bc-name', 18); // le nom seul (unique, D13) ; trop long même à 18 px : coupé par « … »
  },
};
