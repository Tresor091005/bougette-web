// Feuille d'un budget (D11 revu) : créer, reconduire ou modifier. Catégorie (la liste partagée, un seul budget à la fois
// par catégorie, celui d'une principale compte aussi ses sous-catégories, celui d'une sous-catégorie elle seule, D13 revu
// le 2026-11-11), montant au pavé, et son rythme (2026-12-01, avec l'utilisateur) : trois gélules — « Chaque mois » (par
// défaut), « Chaque semaine », « Personnalisé » (ce dernier montre le début et la fin, avec le calendrier) ; chaque mois
// et chaque semaine commencent sur la période en cours. Une sous-catégorie dont la principale a un budget a son rythme
// (ou une principale celui de ses sous-catégories) : les gélules sont figées, une ligne d'aide le dit (le domaine refuse
// aussi un autre rythme, et une somme qui dépasse). Plus de titre (2026-11-26, avec l'utilisateur : il ne voit jamais ce
// qui est en haut d'une feuille) : la feuille commence par le grand montant, la catégorie est la première gélule dessous,
// comme dans la saisie. Reconduire : la catégorie est celle du budget terminé (affichée, pas un bouton), son rythme
// aussi. Modifier : le montant (à partir de la période en cours : les périodes d'avant gardent le leur), le rythme, la fin
// d'un personnalisé (plus tard, ou plus tôt mais pas avant aujourd'hui) — la catégorie et le début sont affichés, pas des
// boutons ; un ancien budget sans rythme (30 jours…) en demande un. Un autre rythme (2026-12-01, avec l'utilisateur) fait
// un nouveau budget à partir du lendemain de la période en cours (personnalisé : d'aujourd'hui), le bouton le dit ; le
// passé reste à l'ancien. Arrêter et Reprendre sont dans le petit menu du budget (page de sa catégorie). Supprimer (le
// budget seulement, jamais ses opérations ; ses périodes finies restent dans l'historique). Un refus du domaine (fin passée, chevauchement…)
// s'affiche dans la feuille. Écrit par les commandes budget.create / budget.update / budget.stop / budget.delete (via le
// magasin).
import { settings, category, budgetById, budgetClash, createBudget, updateBudget, stopBudget, deleteBudget, subsOver, rhythmRule, savingsAccounts, savingsReport, budgetReport, habitsAhead, horizon, setHoldUntil } from '../core/store.js';
import { remindLater, assigned } from '../core/assign.js';
import { today, esc, shortDate, yearDate, money, approx } from '../core/format.js';
import { icon, catIcon } from '../core/icons.js';
import { openSheet, keypad, exprHTML, exprCharsHTML, buzz, toast, fitText, noticeHTML, confirmSheet, afterSheets, $, $$ } from '../core/ui.js';
import { currentWindow, monthEnd, budgetMonth, switchDay } from '../domain/budgets.js';
import { asideTarget, asideAmount } from '../domain/aside.js';
import { shiftDay } from '../domain/pace.js';
import { pickCategory, pickDate } from './pickers.js';
import { tapCaret } from './amount-sheet.js';
import { sheetActions, sheetHead } from './parts.js';

/** Les trois rythmes, dans l'ordre des gélules. */
const PERIODS = /** @type {const} */ ([['month', 'Chaque mois'], ['week', 'Chaque semaine'], ['custom', 'Personnalisé']]);

/**
 * id : budget à modifier ; sinon un nouveau, prérempli avec category / amount (suggestion tirée de l'historique), ou
 * from : un budget terminé qu'on reconduit (même catégorie, même montant, même rythme ; personnalisé : même durée à
 * partir d'aujourd'hui ; le nouveau budget lui est relié, D11). fixed : la catégorie donnée ne se change pas (depuis la
 * page de cette catégorie).
 * @param {{ id?: string|null, category?: string|null, amount?: number, from?: string|null, fixed?: boolean }} [o]
 */
export function openBudgetSheet({ id = null, category: catIn = null, amount: amountIn = 0, from = null, fixed = false } = {}) {
  const st = settings();
  const t = today();
  const b = id ? budgetById(id) : null;
  const prev = !b && from ? budgetById(from) : null;
  if (prev) { catIn = prev.category; amountIn = prev.amount; }
  // un budget s'ouvre sur sa période en cours (son montant d'aujourd'hui)
  const w = b ? currentWindow(b, t) || { start: b.start, end: b.end } : null;
  const cur = b ? b.currency : st.currency;
  /** @type {{ category: string|null, amount: number, period: 'month'|'week'|'custom'|null, start: string, end: string }} */
  const f = {
    category: b ? b.category : catIn, amount: b ? b.amount : amountIn || 0,
    period: b ? b.period ?? null : prev ? prev.period ?? 'custom' : 'month',
    start: b ? (b.period === 'custom' ? b.start : /** @type {any} */ (w).start) : t,
    end: b ? (b.period === 'custom' ? b.end : /** @type {any} */ (w).end)
      : prev && prev.period === 'custom' ? shiftDay(t, Math.round((Date.parse(prev.end) - Date.parse(prev.start)) / 864e5)) : monthEnd(t, st.monthStart),
  };
  const initial = { ...f };
  // la catégorie ne se choisit qu'à la création
  const catFixed = !!(b || prev || (fixed && catIn));
  // le rythme imposé par la principale ou les sous-catégories (2026-12-01, avec l'utilisateur)
  /** @type {ReturnType<typeof rhythmRule>} */
  let rule = null;
  const s = openSheet(`<div class="budget-sheet">
    <div class="e-stage"><div class="e-expr" data-expr></div></div>
    <div class="e-meta bs-catrow" data-cat-host></div>
    <div class="e-meta bs-per" role="radiogroup" aria-label="Rythme">${PERIODS.map(([v, l]) => `<button type="button" class="mp" role="radio" data-per="${v}">${l}</button>`).join('')}</div>
    <div class="e-meta" data-dates>
      <button type="button" class="mp" data-start></button><span class="bs-to">${icon('arrow-right')}</span><button type="button" class="mp" data-end></button>
    </div>
    <p class="hint bs-help" data-help hidden></p>
    <div data-pad></div>
    <div data-clash></div>
    <div data-err></div>
    ${sheetActions('<button type="button" class="btn primary go" data-save><span class="lbl" data-savel></span></button>')}
    ${b ? '<button type="button" class="link bs-del" data-del>Supprimer ce budget</button>' : '<button type="button" class="link bs-del" data-after hidden></button>'}
  </div>`, { label: 'Budget' });
  const el = s.el;
  const exprEl = $('[data-expr]', el), save = $('[data-save]', el), errEl = $('[data-err]', el);
  // le début : fixé en modifiant (sauf en passant à « Personnalisé »), et quand le rythme est imposé
  // un autre rythme : le nouveau budget commence ce jour-là (null : il change sur place)
  // un autre budget de la catégorie en même temps (2026-12-09, avec l'utilisateur : dit dès le choix ; deux actions, pas
  // trois — le bouton principal remplace l'actuel, le lien commence après lui)
  /** @type {ReturnType<typeof budgetClash>} */
  let clash = null;
  const switching = () => (b && f.period && f.period !== b.period ? switchDay(b, t) : null);
  const startFixed = () => (!!b && (f.period === b.period || !!switching())) || (!!rule && !rule.mixed && !!rule.period);
  /** Le rythme imposé de la catégorie choisie : les gélules et les dates suivent. */
  const applyRule = () => {
    rule = f.category ? rhythmRule(f.category, b ? b.id : null) : null;
    if (!rule || rule.mixed || !rule.period) return;
    f.period = rule.period;
    if (rule.period === 'custom') { f.start = rule.start; f.end = rule.end; } else if (rule.period === 'week') f.start = rule.start;
  };
  const paint = () => {
    const c = f.category ? category(f.category) : null;
    // la gélule de couleur de la saisie ; figée (reconduire, modifier, catégorie donnée) : la même, sans chevron ni action
    $('[data-cat-host]', el).innerHTML = c
      ? `<button type="button" class="sc on" data-cat style="--c:var(--${c.color || 'c0'})"${catFixed ? ' aria-disabled="true"' : ''}>${catIcon(c.icon)}<span>${esc(c.name)}</span>${catFixed ? '' : icon('caret-down')}</button>`
      : `<button type="button" class="sc more ask" data-cat>${icon('squares-four')}<span>Catégorie</span></button>`;
    const frozen = !!rule && !rule.mixed && !!rule.period;
    $$('[data-per]', el).forEach(x => {
      const on = x.dataset.per === f.period;
      x.classList.toggle('on', on);
      x.setAttribute('aria-checked', String(on));
      if (frozen && !on) x.setAttribute('aria-disabled', 'true'); else x.removeAttribute('aria-disabled');
    });
    const help = $('[data-help]', el);
    const say = !rule ? '' : rule.mixed ? `Ses sous-catégories n’ont pas toutes le même rythme : donne-leur le même d’abord.`
      : !rule.period ? `Choisis d’abord un rythme pour le budget de ${rule.name}.`
        : rule.by === 'parent' ? `Même rythme que le budget de ${rule.name}.` : 'Même rythme que les budgets de ses sous-catégories.';
    help.textContent = say;
    help.hidden = !say;
    const dates = $('[data-dates]', el);
    dates.hidden = f.period !== 'custom';
    $('[data-start]', el).innerHTML = `<span>${f.start === t ? 'Aujourd’hui' : `Du ${esc(shortDate(f.start))}`}</span>`;
    $('[data-end]', el).innerHTML = `<span>${f.end === t ? 'Aujourd’hui' : `Au ${esc(shortDate(f.end))}`}</span>`;
    if (startFixed()) $('[data-start]', el).setAttribute('aria-disabled', 'true'); else $('[data-start]', el).removeAttribute('aria-disabled');
    if (frozen) $('[data-end]', el).setAttribute('aria-disabled', 'true'); else $('[data-end]', el).removeAttribute('aria-disabled');
    const lack = !f.category ? 'Choisis une catégorie' : !f.period ? 'Choisis un rythme' : !f.amount ? 'Indique un montant' : '';
    clash = !b && f.category && f.period ? budgetClash(data()) : null;
    $('[data-clash]', el).innerHTML = clash ? noticeHTML(esc(clash.msg), { tone: 'info' }) : '';
    const afterEl = /** @type {HTMLButtonElement|null} */ ($('[data-after]', el));
    if (afterEl) { afterEl.hidden = !clash; afterEl.textContent = clash ? `Commencer après, le ${shortDate(clash.after)}` : ''; }
    // un budget arrêté finit à sa dernière période ; sinon le rythme ou la fin
    const stopped = !!b && !b.repeat && f.period === b.period && f.period !== 'custom';
    const from = switching();
    const tail = !f.amount ? '' : f.period === 'custom' || stopped ? `${from && from !== t ? ` du ${shortDate(from)}` : ''} jusqu’au ${shortDate(stopped && b ? b.end : f.end)}`
      : `${f.period === 'week' ? ' chaque semaine' : ' chaque mois'}${from && from !== t ? ` à partir du ${shortDate(from)}` : ''}`;
    $('[data-savel]', el).innerHTML = lack ? esc(lack)
      : `${icon('check')}<span class="go-t">${b ? 'Enregistrer' : clash ? 'Remplacer' : 'Créer'} · ${money(f.amount, { cur })}</span><span class="go-c">${esc(tail)}</span>`;
    save.disabled = !!lack; save.classList.toggle('need', !!lack);
  };
  const clearErr = () => { errEl.innerHTML = ''; };
  /** Les données d'un nouveau budget. */
  const data = () => ({ category: f.category, amount: f.amount, period: f.period, ...(f.period === 'custom' ? { start: f.start, end: f.end } : f.period === 'week' ? { start: f.start } : {}) });
  /** Ce qui change d'un budget modifié (le domaine refuse un début qui bouge sans changer de rythme). */
  const changes = () => {
    /** @type {Record<string, any>} */
    const ch = { amount: f.amount };
    if (b && f.period !== b.period) { ch.period = f.period; if (f.period !== 'month') ch.start = f.start; }
    if (f.period === 'custom') ch.end = f.end;
    return ch;
  };
  /** @param {string} msg @param {string} [code] @param {any} [detail] */
  const showErr = (msg, code, detail) => {
    buzz(14);
    // un autre budget en même temps (un seul à la fois, 2026-12-01) : pas un refus, un choix — la feuille le dit déjà
    // (clash, 2026-12-09) ; si le domaine le découvre quand même, on le montre de la même façon
    if (code === 'partial' && detail) { clash = { msg, ...detail }; paint(); return; }
    errEl.innerHTML = noticeHTML(esc(msg));
  };
  /** Remplacer l'actuel : il est coupé la veille (2026-12-01, avec l'utilisateur : son passé reste à lui), le nouveau commence aujourd'hui. @param {any} c */
  const doReplace = async c => {
    if (!(await createBudget({ ...data(), ...(f.period === 'custom' ? { start: t } : {}), replace: c.id, ...(prev ? { from: prev.id } : {}) }, { onError: showErr }))) return false;
    assigned(); buzz(12); s.close(); toast('Budget remplacé');
    return true;
  };
  /** Commencer après lui : un budget qui se répète s'arrête d'abord à la fin de sa période en cours ; personnalisé, le
   * nouveau garde sa durée (60 000 F sur 80 jours reste 60 000 F sur 80 jours). @param {any} c */
  const doAfter = async c => {
    const after = c.after || shiftDay(c.end, 1);
    if (f.period === 'custom') { const days = Math.round((Date.parse(f.end) - Date.parse(f.start)) / 864e5); f.end = shiftDay(after, days); }
    f.start = f.period === 'month' ? budgetMonth(after, st.monthStart).start : after;
    if (!(await createBudget(prev ? { ...data(), start: after, from: prev.id } : { ...data(), start: after }, { onError: showErr, stop: c.repeat ? c.id : null }))) { paint(); return; }
    assigned(); buzz(12); s.close(); toast(`Budget créé, à partir du ${shortDate(after)}`);
  };
  /** @type {ReturnType<typeof keypad>|null} */
  let padRef = null;
  // le montant, avec son curseur quand on l'a déplacé (2026-12-10, avec l'utilisateur : comme la saisie et les autres
  // feuilles, toucher le montant place le curseur ; avant, il fallait tout effacer pour corriger un chiffre)
  const paintExpr = (/** @type {string} */ expr, /** @type {string|null} */ key = null) => {
    exprEl.innerHTML = padRef && padRef.caret() < expr.length ? exprCharsHTML(expr, { cur, caret: padRef.caret() })
      : exprHTML(expr, { cur, typed: !!key && key !== 'del' && key !== 'caret' });
    fitText(exprEl, '.e-expr', 24);
  };
  const pad = keypad($('[data-pad]', el), {
    initial: f.amount, cur, onEnter: () => save.click(),
    onChange: (v, expr = '', key = null) => {
      f.amount = v;
      paintExpr(expr, key);
      clearErr(); paint();
    },
  });
  padRef = pad;
  exprEl.innerHTML = exprHTML(pad.expr(), { cur });
  tapCaret(exprEl, () => pad, () => cur, () => paintExpr(pad.expr(), 'caret'));
  applyRule();
  paint();

  if (!catFixed) $('[data-cat-host]', el).onclick = async e => {
    // la gélule seulement : le reste de la rangée ne répond pas
    if (!(/** @type {HTMLElement} */ (e.target)).closest('[data-cat]')) return;
    buzz(6);
    const id2 = await pickCategory({ type: 'expense', current: f.category, title: 'Catégorie du budget' });
    if (id2 && id2 !== '*') { f.category = id2; applyRule(); clearErr(); paint(); }
  };
  $$('[data-per]', el).forEach(x => (x.onclick = () => {
    const v = /** @type {'month'|'week'|'custom'} */ (x.dataset.per);
    if (v === f.period || (rule && !rule.mixed && rule.period)) return;
    buzz(8);
    f.period = v;
    // chaque mois et chaque semaine commencent sur la période en cours ; personnalisé : à partir d'aujourd'hui, jusqu'à la
    // fin du mois. En modifiant, un autre rythme commence au jour que dit le domaine (switchDay) ; sur place (pas encore
    // commencé) : de sa période en cours
    const from = switching();
    if (b && v === b.period) { f.start = initial.start; f.end = initial.end; } else if (v === 'custom') {
      f.start = from || (b && w ? w.start : t);
      if (f.end < f.start || f.end < t) f.end = monthEnd(f.start, st.monthStart);
    } else f.start = from || (b && b.start > t ? b.start : t);
    clearErr(); paint();
  }));
  $('[data-start]', el).onclick = async () => {
    if (startFixed()) return;
    const d = await pickDate({ current: f.start, future: true, title: 'Début du budget' });
    if (!d) return;
    // la durée suit : la fin garde son écart avec le début
    const len = Math.round((Date.parse(f.end) - Date.parse(f.start)) / 864e5);
    f.start = d;
    if (f.end < d) f.end = shiftDay(d, Math.max(0, len));
    clearErr(); paint();
  };
  $('[data-end]', el).onclick = async () => {
    if (rule && !rule.mixed && rule.period) return;
    const min = f.start > today() ? f.start : today();
    // les raccourcis de la fin, dans son calendrier (2026-11-26) ; sans ceux qui tombent avant le minimum
    const quick = [['Fin du mois', monthEnd(f.start, st.monthStart)], ['7 jours', shiftDay(f.start, 6)], ['30 jours', shiftDay(f.start, 29)]]
      .filter(([, date]) => date >= min).map(([label, date]) => ({ label, date }));
    const d = await pickDate({ current: f.end, future: true, min, title: 'Fin du budget', quick });
    if (d) { f.end = d; clearErr(); paint(); }
  };

  let saving = false;
  const afterBtn = $('[data-after]', el);
  if (afterBtn) afterBtn.onclick = async () => {
    if (saving || !clash) return;
    if (pad.hasOp()) f.amount = pad.resolve();
    if (!f.amount) return showErr('Indique un montant.');
    buzz(8);
    saving = true; await doAfter(clash); saving = false;
  };
  save.onclick = async () => {
    if (saving) return;
    if (pad.hasOp()) f.amount = pad.resolve();
    if (!f.category) return showErr('Choisis une catégorie.');
    if (!f.period) return showErr('Choisis un rythme : chaque mois, chaque semaine ou personnalisé.');
    if (!f.amount) return showErr('Indique un montant.');
    if (b && Object.keys(f).every(k => /** @type {any} */ (f)[k] === /** @type {any} */ (initial)[k])) { s.close(); return; }
    saving = true;
    if (!b && clash) { await doReplace(clash); saving = false; return; }
    // modifier : la catégorie ne change pas, ni le début sans changer de rythme (le domaine le refuserait)
    const ok = b ? await updateBudget(b.id, changes(), { onError: showErr })
      : await createBudget(prev ? { ...data(), from: prev.id } : data(), { onError: showErr });
    saving = false;
    if (!ok) return;
    if (!b) assigned(); // un budget créé donne une destination à l'argent arrivé
    buzz(12);
    s.close();
    // des budgets d'avant : des sous-catégories plus grosses que leur principale, on le dit (2026-12-01 : refusé pour un
    // budget créé ou modifié)
    const big = subsOver(/** @type {string} */ (f.category));
    toast(big ? `Les budgets des sous-catégories de ${category(big.main.category)?.name || ''} (${money(big.subs, { cur: big.main.currency })}) dépassent le sien (${money(big.amount, { cur: big.main.currency })})`
      : b ? 'Budget enregistré' : prev ? 'Budget reconduit' : 'Budget créé');
  };
  const del = $('[data-del]', el);
  if (del) del.onclick = async () => {
    buzz(8);
    // 2026-12-01, avec l'utilisateur : un arrêt immédiat ; ses périodes finies restent dans l'historique
    const done = b?.period === 'month' ? 'Ses mois finis restent' : b?.period === 'week' ? 'Ses semaines finies restent' : 'Ses périodes finies restent';
    const yes = await confirmSheet({ title: 'Supprimer ce budget ?', text: `${done} dans l’historique. Ses opérations restent dans le Journal.`, yes: 'Supprimer', danger: true });
    if (!yes) return;
    afterSheets(async () => { if (await deleteBudget(/** @type {any} */ (b).id)) { s.close(); toast('Budget supprimé'); } });
  };
}

/**
 * Arrêter un budget qui se répète (2026-12-01, avec l'utilisateur ; à la place de l'interrupteur « Se répète ») : il finit
 * à la fin de sa période en cours ; ses périodes passées restent. Demandé d'abord (rien ne le fait repartir).
 * @param {string} id @returns {Promise<boolean>}
 */
export async function askStopBudget(id) {
  const b = budgetById(id);
  if (!b || !b.repeat) return false;
  const w = currentWindow(b, today());
  const yes = await confirmSheet({ title: 'Arrêter ce budget ?', text: `Il finit à la fin de sa période en cours, le ${shortDate(w ? w.end : b.end)}. Ses périodes passées et ses opérations restent.`, yes: 'Arrêter' });
  if (!yes) return false;
  const ok = await stopBudget(id);
  if (ok) toast('Budget arrêté');
  return !!ok;
}

/** Une date courte, avec l'année quand ce n'est pas celle d'aujourd'hui : « 15 mars », « 15 mars 2027 ». @param {string} d */
export const untilDate = d => (d.slice(0, 4) === today().slice(0, 4) ? shortDate(d) : yearDate(d));

/**
 * « Faire durer jusqu'au … » (2026-12-11, avec l'utilisateur ; ROADMAP « Faire durer jusqu'à une date ») : le calendrier,
 * sur la date choisie (sinon la fin du mois) ; seules les dates après la fin du mois en cours se choisissent, « Fin du
 * mois » revient au réglage par défaut. Pose le réglage (holdUntil, null pour la fin du mois). Résout la date où regarde
 * maintenant Disponible, ou null si la feuille est fermée sans choix.
 * @returns {Promise<string|null>}
 */
export async function pickHoldUntil() {
  const end = monthEnd(today(), settings().monthStart);
  const d = await pickDate({ current: horizon(), future: true, min: shiftDay(end, 1), title: 'Faire durer jusqu’au', quick: [{ label: 'Fin du mois', date: end }] });
  if (!d) return null;
  const until = d > end ? d : null;
  if (await setHoldUntil(until) === null) return null;
  return until || end;
}

// Après une rentrée (D11 : le moment clé, quand l'argent arrive ; parcours 4, revu le 2026-11-25 avec l'utilisateur) :
// « 200 000 F arrivés · Disponible passe à 235 000 F ». « Mettre X de côté » n'est proposé que si des réserves manquent
// d'argent pour être prêtes à temps ET que la marge de Plan après ce revenu (Disponible − habitudes estimées jusqu'à
// l'horizon) est positive ; X = le plus petit du revenu, de la marge et de ce qui manque, arrondi au-dessous
// (src/domain/aside.js) ; il ouvre le virement vers l'épargne à qui il manque le plus, depuis le portefeuille qui vient de
// recevoir, X prérempli et modifiable. « Faire durer jusqu'au… » (2026-12-11, avec l'utilisateur, à la place de « Créer un
// budget » : un budget se répète déjà) ouvre le calendrier de Plan (pickHoldUntil) par-dessus la feuille : la date posée,
// la phrase se recalcule (« Jusqu'au 15 mars, Disponible passe à … ») et le rappel « à répartir » part (une destination).
// Il est le bouton principal sans mise de côté proposée ; « Plus tard » reste. Rien n'est imposé. openEntry : passé par la
// saisie (pas d'import circulaire) ; openAccountSheet reste dans la signature des appelants (il ne sert plus ici : sans
// épargne, pas de réserve qui manque, donc pas de proposition).
/**
 * @param {{ amount: number, cur: string, available: number, walletId: string, openEntry: (o: any) => any, openAccountSheet?: (id: any, o?: any) => any }} o
 */
export function openIncomeSheet({ amount, cur, available, walletId, openEntry }) {
  const target = asideTarget(savingsAccounts().filter(a => !a.archived && a.currency === cur).map(a => savingsReport(a.id)));
  const margin = available - approx(habitsAhead(), cur);
  const put = target ? asideAmount({ amount, margin, missing: target.missing, cur }) : 0;
  const say = (/** @type {number} */ v) => {
    const r = budgetReport();
    return `${r.held ? `Jusqu’au ${esc(untilDate(r.until))}, d` : 'D'}isponible passe à <b>${money(v)}</b>`;
  };
  const s = openSheet(`<div class="income-sheet">
    ${sheetHead({ title: `${money(amount, { cur })} arrivés` })}
    <p class="in-say" data-say>${say(available)}</p>
    <div class="in-acts">
      ${put ? `<button type="button" class="btn primary" data-act="aside">${icon('hand-coins')}Mettre ${money(put, { cur })} de côté</button>` : ''}
      <button type="button" class="btn${put ? '' : ' primary'}" data-act="hold">${icon('calendar-blank')}Faire durer jusqu’au…</button>
      <button type="button" class="btn ghost" data-act="later">Plus tard</button>
    </div>
  </div>`, { label: 'Rentrée', onClose: () => { if (!chosen) remindLater(amount); } });
  // « Plus tard », ou la feuille fermée sans choix : un rappel dans la cloche (src/core/assign.js)
  let chosen = false;
  $$('[data-act]', s.el).forEach(b => (b.onclick = async () => {
    const act = b.dataset.act;
    buzz(8);
    if (act === 'hold') {
      // par-dessus la feuille : une date choisie est une destination (le rappel part), la phrase suit
      const until = await pickHoldUntil();
      if (!until) return;
      chosen = true;
      assigned();
      $('[data-say]', s.el).innerHTML = say(budgetReport().available);
      return;
    }
    chosen = act !== 'later';
    s.close();
    if (act === 'later') return;
    afterSheets(() => {
      if (target) openEntry({ type: 'transfer', accountId: walletId, toAccountId: target.wallet, amount: put });
    });
  }));
}
