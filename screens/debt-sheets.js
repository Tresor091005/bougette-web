// Prêts et dettes (D24, 2027-01-01, avec l'utilisateur) : les petites feuilles, communes à la saisie et aux pages — choisir
// quelqu'un, l'ajouter ou le modifier, dire quand ce sera rendu.
import { debts, debtById, account, accounts, pref, settings, nameProblem, addDebt, updateDebt, deleteDebt } from '../core/store.js';
import { openSheet, buzz, shake, focusEnd, fitText, $, $$ } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { money, esc, today, shortDate, yearDate, addDays, parse, unitDec } from '../core/format.js';
import { planParts, nextTimes } from '../domain/debts.js';
import { MAX_PROMISED } from '../domain/dues.js';
import { between, datesOfWhen, guessRepeat, list, whenOf, whenPhrase } from '../domain/when.js';
import { daysBetween } from '../domain/pace.js';
import { rowHTML, fieldHTML, sheetHead, sheetActions } from './parts.js';
import { debtPill } from './pickers.js';
import { amountSheet } from './amount-sheet.js';
import { whenSheet, rhythm, cap } from './when-sheet.js';

/** @typedef {import('../domain/debts.js').Debt} Debt */
/** @typedef {import('../domain/dues.js').Every} Every */
/** @typedef {import('../domain/debts.js').Plan} Plan */

/** À moins d'onze mois d'ici, le jour et le mois suffisent (en janvier, « 20 déc » se comprend) ; au-delà, l'année. @param {string} d */
const near = d => Math.abs(daysBetween(today(), d)) < 330;
/** « 5 janv », « 1er févr », « 5 janv 2029 ». @param {string} d */
export const day = d => (near(d) ? shortDate(d) : yearDate(d)).replace(/^1 /, '1er ');
const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long' });
/** « 5 avril », « 5 avril 2029 ». @param {string} d */
export const longDay = d => `${Number(d.slice(8)) === 1 ? '1er' : Number(d.slice(8))} ${MONTH.format(parse(d))}${near(d) ? '' : ` ${d.slice(0, 4)}`}`;
/**
 * Où reviendra l'argent promis, ou d'où il partira : le dernier portefeuille utilisé s'il est dans ton solde, sinon le premier
 * qui l'est (il se change en notant le paiement). @param {string} cur
 */
export function promiseWallet(cur) {
  const ok = (/** @type {any} */ a) => !!a && !a.archived && !a.debt && a.currency === cur, counted = (/** @type {any} */ a) => ok(a) && !a.excluded && !a.savings;
  const last = account(pref('lastAccount'));
  return (counted(last) ? last : accounts().find(counted) || accounts().find(ok))?.id || null;
}
/** L'adresse de la page de quelqu'un. @param {string} id */
export const debtHref = id => `#/dettes/qui?p=${encodeURIComponent(id)}`;
/**
 * Le nom d'une opération avec quelqu'un : « Prêt à Koffi », « Rendu par Koffi », « Emprunt à Koffi », « Rendu à Koffi » (« Payé à
 * Tanti Rose » pour une boutique ou un prêteur). owe : pour un « c'était avant », c'est toi qui devais.
 * @param {{ who: any, type: string }} x (debtOfMove)
 * @param {boolean} [owe]
 */
export function debtTitle({ who, type }, owe = false) {
  const t = type === 'before' ? (owe ? 'borrow' : 'lend') : type;
  return `${{ lend: 'Prêt à', back: 'Rendu par', borrow: 'Emprunt à', repay: who.kind === 'person' ? 'Rendu à' : 'Payé à' }[t] || 'Avec'} ${who.name}`;
}
/** Le nom de ce qui est promis : « Koffi te rend », « Rendre à Junior », « Payer Crédit téléphone ». @param {{ who: any, dir: string }} x (debtOfDue) */
export const promiseTitle = ({ who, dir }) => (dir === 'in' ? `${who.name} te rend` : who.kind === 'person' ? `Rendre à ${who.name}` : `Payer ${who.name}`);
/** Où vous en êtes, en une phrase : « Koffi te doit 6 000 F », « Tu dois 2 000 F à Junior ». @param {Debt} d */
export const nowOwes = d => (d.side === 'owed' ? `${d.name} te doit ${money(d.amount, { cur: d.currency })}` : d.side === 'owe' ? `Tu dois ${money(d.amount, { cur: d.currency })} à ${d.name}`
  : d.kind === 'person' ? `${d.name} et toi êtes quittes` : `Tout est réglé avec ${d.name}`);
/** Où vous en êtes, à la suite d'un nom : « te doit 15 000 F », « tu dois 2 500 F », « quittes ». @param {number} bal @param {string} cur */
export const owesText = (bal, cur) => (bal > 0 ? `te doit ${money(bal, { cur })}` : bal < 0 ? `tu dois ${money(-bal, { cur })}` : 'quittes');
/** Ce que ça donnera : « Koffi te devra 25 000 F ». HTML. @param {string} name @param {number} bal @param {string} cur */
export const willOwe = (name, bal, cur) => (bal > 0 ? `${esc(name)} te devra <b>${money(bal, { cur })}</b>` : bal < 0 ? `Tu devras <b>${money(-bal, { cur })}</b> à ${esc(name)}` : `${esc(name)} et toi serez quittes`);
/** La pastille « Rendu quand ? » : ce qui est choisi, en court (« Rendu le 31 janv », à côté de la date du prêt). @param {Plan|null} plan @param {number} total @param {number} [unit] */
export function planLabel(plan, total, unit = 1) {
  if (!plan) return 'Rendu quand ?';
  const { times } = planParts(plan, total, unit);
  return times > 1 ? `${times} fois · ${day(plan.start)}` : `${plan.start < today() ? 'Pour' : 'Rendu'} le ${day(plan.start)}`;
}

/**
 * Qui ? Tout le monde, le plus récent d'abord, et « Quelqu'un d'autre ». Sans personne, l'ajout s'ouvre tout de suite.
 * currency : seuls ceux de cette devise. Résout l'identifiant, ou null. @param {{ title?: string, current?: string|null, currency?: string|null, kind?: string }} [o]
 */
export async function pickWho({ title = 'Avec qui ?', current = null, currency = null, kind = 'person' } = {}) {
  const list = recentDebts(currency);
  if (!list.length) return editWho(null, { kind, currency });
  /** @type {string|null} */
  const got = await new Promise(resolve => {
    /** @type {string|null} */
    let picked = null;
    const s = openSheet(`${sheetHead({ title })}<div class="group list-pick pick-end">${list.map(d => rowHTML({ attrs: `data-id="${esc(d.id)}"`, pill: debtPill(/** @type {any} */ (account(d.id))),
      title: esc(d.name), sub: owesText(d.balance, d.currency), end: d.id === current ? icon('check', 'check') : '' })).join('')}
      ${rowHTML({ cls: 'add-row', attrs: 'data-id="*"', pill: `<span class="pill">${icon('plus')}</span>`, title: 'Quelqu’un d’autre' })}</div>`, { label: title, onClose: () => resolve(picked) });
    $$('[data-id]', s.el).forEach(b => (b.onclick = () => { picked = b.dataset.id || null; buzz(10); s.close(); }));
  });
  return got === '*' ? editWho(null, { kind, currency }) : got;
}
/** Tout le monde, le plus récent d'abord (les gélules de la saisie, le choix). @param {string|null} [currency] */
export const recentDebts = (currency = null) => debts().filter(d => !currency || d.currency === currency).sort((a, b) => ((a.last || '9') > (b.last || '9') ? -1 : (a.last || '9') < (b.last || '9') ? 1 : b.sort - a.sort));

const newFace = () => Math.random().toString(36).slice(2, 8);
/**
 * Ajouter quelqu'un, ou le modifier : sa tête (la toucher en donne une autre) et son nom, rien d'autre (2027-01-02, avec
 * l'utilisateur : ce que c'est ne se demande nulle part). kind vient du chemin : un achat à crédit ajoute une boutique, sans
 * tête. Sans opération, on peut le supprimer. Résout l'identifiant, '' s'il est supprimé, null si on ferme.
 * @param {string|null} id @param {{ kind?: string, currency?: string|null }} [o]
 */
export function editWho(id, { kind = 'person', currency = null } = {}) {
  const d = id ? debtById(id) : null;
  const f = { id: d?.id || 'nouveau', name: d?.name || '', kind: d?.kind || kind, ident: d ? d.face : newFace() };
  return new Promise(resolve => {
    /** @type {string|null} */
    let out = null;
    const title = d ? 'Modifier' : kind === 'shop' ? 'Chez qui ?' : 'Qui est-ce ?';
    const s = openSheet(`<div class="dt-edit">${sheetHead({ title })}
      <button type="button" class="dt-face" data-face></button>
      ${fieldHTML({ label: 'Nom', control: `<input data-name maxlength="28" value="${esc(f.name)}" placeholder="Ex. ${kind === 'shop' ? 'Boutique du coin' : 'Koffi'}" autocomplete="off" autocapitalize="words" enterkeyhint="done">` })}
      <p class="field-note loss" data-err hidden></p>${d?.moves ? `<p class="field-note">Pour supprimer ${esc(d.name)}, annule d’abord ce qui est noté entre vous.</p>` : ''}
      ${sheetActions(`<button type="button" class="btn primary" data-ok>${icon('check')}${d ? 'Enregistrer' : 'Ajouter'}</button>${d && !d.moves ? '<button type="button" class="link am-remove" data-del>Supprimer</button>' : ''}`)}</div>`, { label: title, onClose: () => resolve(out) });
    const faceBtn = /** @type {HTMLButtonElement} */ ($('[data-face]', s.el)), input = /** @type {HTMLInputElement} */ ($('[data-name]', s.el)), err = /** @type {HTMLElement} */ ($('[data-err]', s.el));
    const paint = () => {
      const person = f.kind === 'person';
      faceBtn.disabled = !person;
      faceBtn.innerHTML = `${debtPill(f, 'xl')}${person ? '<small>Changer de tête</small>' : ''}`;
    };
    paint();
    faceBtn.onclick = () => { f.ident = newFace(); buzz(6); paint(); };
    const refuse = (/** @type {string} */ msg) => { err.textContent = msg; err.hidden = false; shake(input); buzz([10, 40, 10]); };
    input.oninput = () => { err.hidden = true; };
    let busy = false;
    const save = async () => {
      const name = input.value.trim().replace(/\s+/g, ' ');
      const bad = !name ? 'Donne un nom.' : nameProblem(name, d?.id);
      if (bad) return refuse(bad);
      if (busy) return;
      busy = true;
      const got = d ? (await updateDebt(d.id, { name, face: f.ident }, { onError: refuse })) && d.id
        : await addDebt({ name, kind: f.kind, face: f.ident, currency }, { onError: refuse });
      busy = false;
      if (!got) return;
      out = got; buzz(12); s.close();
    };
    $('[data-ok]', s.el).onclick = save;
    input.onkeydown = e => { if (e.key === 'Enter') save(); };
    const del = $('[data-del]', s.el);
    if (del && d) del.onclick = async () => { buzz(8); if (await deleteDebt(d.id)) { out = ''; s.close(); } };
    if (!d) setTimeout(() => focusEnd(input), 320);
  });
}

/**
 * Rendu quand ? (2027-01-02, avec l'utilisateur : « inspire-toi du Quand ? des opérations ») : la même feuille, une seule forme.
 * On touche le jour promis, ou plusieurs (un paiement chacun) ; avec « Ça revient ? » et « Tous les », libres tous les deux, le
 * jour touché est le premier paiement. La rangée du bas dit en combien de fois et combien à chaque fois : l'un donne l'autre, la
 * dernière prend le reste. Les jours teintés sont les vrais paiements ; la phrase dit du quel au quel, et ce que la date change.
 * Rien de touché : sans date. total : ce qui est à rendre (0 : pas encore tapé) ; owe : c'est toi qui rends (Disponible ne compte
 * que ta monnaie principale) ; min : le jour du prêt.
 * Résout le choix, null (sans date), ou undefined (fermée, ou rien de changé).
 * @param {{ plan: Plan|null, total: number, cur: string, owe: boolean, min?: string }} o @returns {Promise<Plan|null|undefined>}
 */
export function pickPlan({ plan, total, cur, owe, min = today() }) {
  return new Promise(resolve => {
    const t0 = today(), unit = 10 ** unitDec(cur), m = (/** @type {number} */ v) => money(v, { cur }), saved = owe && cur === settings().currency;
    /** @type {Plan|null|undefined} */
    let out;
    let touched = false;
    const sel = new Set(plan ? [plan.start, ...(plan.days || []).map(x => addDays(plan.start, x))] : []);
    // amount : la somme choisie à chaque fois ; 0, c'est le nombre de fois (times) qui la donne
    let rep = /** @type {'once'|Every} */ (plan?.every || 'once'), n = plan?.interval || 1, times = plan?.times || 2, amount = plan?.amount || 0;
    const sorted = () => [...sel].sort();
    /** Ce qui est choisi ; sans jour touché, à partir d'aujourd'hui, pour compter. @returns {Plan} */
    const choice = () => {
      const ds = sorted(), start = ds[0] || t0, days = ds.slice(1).map(d => between(start, d));
      return { start, days, ...(rep === 'once' ? {} : { every: rep, interval: n }), ...(amount ? { amount } : rep === 'once' ? {} : { times }) };
    };
    const parts = () => planParts(choice(), total, unit);
    const keep = (/** @type {string[]} */ ds) => { sel.clear(); ds.forEach(d => sel.add(d)); };
    /** Un rythme : les jours touchés deviennent son motif, ou le premier seul s'ils ne vont pas ensemble. */
    const settle = () => {
      const got = rep === 'once' || sel.size < 2 ? null : whenOf(sorted(), rep, n).when;
      keep(got ? [got.start, ...got.days.map(x => addDays(got.start, x))] : sorted().slice(0, 1));
    };
    const repeat = (/** @type {any} */ r) => {
      if (rep === 'once') times = Math.max(2, sel.size);
      if (r === 'once') amount = 0;
      rep = r; n = 1; settle();
    };
    const change = (/** @type {() => void} */ how) => { how(); touched = true; buzz(6); paint(); w.reveal(); };
    const w = whenSheet({
      title: 'Rendu quand ?', cls: 'dt-when', floor: min < t0 ? min : t0, view: (sorted()[0] || t0).slice(0, 7), paint: () => paint(), onClose: () => resolve(out),
      row: `<div class="when-row"><p class="when-lb">En</p><div class="when-ct when-n dt-times"><button type="button" class="iconbtn" data-tm="-1" aria-label="Une fois de moins">−</button><span class="when-nv"><b data-tv></b> fois</span><button type="button" class="iconbtn" data-tm="1" aria-label="Une fois de plus">+</button>
        <button type="button" class="wk-amt" data-each></button></div></div>`,
      ok: '<button type="button" class="btn primary" data-ok></button>',
      // avec un rythme, un autre jour devient le premier paiement ; sinon les jours s'ajoutent
      onDay: d => change(() => { if (sel.has(d)) sel.delete(d); else { if (rep !== 'once') sel.clear(); sel.add(d); } }),
      onRep: r => change(() => repeat(r)),
      onEvery: k => change(() => { n = Math.min(99, Math.max(1, n + k)); settle(); }),
      onReset: () => { sel.clear(); rep = 'once'; n = 1; times = 2; amount = 0; touched = true; },
      onOk: () => {
        if (touched) out = !sel.size ? null : parts().times > 1 ? choice() : { start: sorted()[0] };
        buzz(12); w.s.close();
      },
    });
    const less = /** @type {HTMLButtonElement} */ (w.at('[data-tm="-1"]')), plus = /** @type {HTMLButtonElement} */ (w.at('[data-tm="1"]')), each = /** @type {HTMLButtonElement} */ (w.at('[data-each]'));
    const paint = () => {
      const ds = sorted(), p = choice(), got = parts(), k = got.times, beat = rep !== 'once', picked = !beat && ds.length > 1;
      const dates = !ds.length ? [] : beat ? datesOfWhen(/** @type {any} */ (p), k) : ds, first = dates[0], last = dates[dates.length - 1];
      const next = new Set(dates.filter(d => !sel.has(d))), guess = picked ? guessRepeat(ds) : null;
      w.cal(d => (sel.has(d) ? 'on' : next.has(d) ? 'nx' : ''));
      w.repeats(picked ? null : rep, { sug: guess === 'once' ? null : guess });
      w.every(rep, n);
      // des jours choisis un par un : leur nombre se lit, il se change en touchant le calendrier
      w.at('[data-tv]').textContent = String(k);
      less.disabled = picked || k < 2;
      plus.disabled = picked || nextTimes(total, k, 1, unit) === null;
      each.textContent = m(got.each); each.disabled = total < 2 * unit;
      each.setAttribute('aria-label', `${m(got.each)} à chaque fois, changer`);
      w.resetBtn.disabled = !ds.length && !beat && w.atToday();
      const late = !!first && first < t0;
      // un seul jour par semaine ou par mois : le rythme ; plusieurs, jusqu'à trois dates : elles-mêmes ; au-delà, leur nombre
      const says = k < 2 ? `Le ${longDay(first || t0)}` : beat && ds.length < 2 ? `${rep === 'week' && n === 1 ? whenPhrase(/** @type {any} */ (p)) : cap(rhythm(rep, n))}, du ${day(first || t0)} au ${day(last || t0)}`
        : !beat && k < 4 ? cap(list(dates.map(d => `le ${day(d)}`))) : `${k} dates, du ${day(first)} au ${day(last)}`;
      const does = late ? `${k > 1 ? 'La première est passée' : 'C’est passé'} : ce sera noté en retard.` : saved ? 'Disponible mettra cet argent de côté à temps.' : owe ? 'Tu le verras dans Plan, avec ce que tu as à payer.' : `L’accueil te le rappellera ${k > 1 ? 'à chaque fois' : 'ce jour-là'}.`;
      w.sayEl.classList.toggle('idle', !first);
      w.sayEl.innerHTML = first ? `<b>${esc(says)}</b><small class="means">${does}</small>${total && got.last !== got.each ? `<small>La dernière fois, ${m(got.last)}.</small>` : ''}`
        : beat ? 'Touche le jour du premier paiement.' : `Touche le jour promis. Sans date, ${saved ? 'Disponible n’en tient pas compte' : 'rien ne te le rappellera'}.`;
      fitText(w.sayEl, 'b', 11);
      const t = !first ? (beat ? '' : 'Sans date') : k > 1 ? (total ? `${k} fois ${m(got.each)}` : `En ${k} fois`) : `${late ? 'C’était pour' : 'Rendu'} le ${day(first)}`;
      w.okBtn.disabled = !t;
      w.okBtn.innerHTML = t ? `${icon('check')}<span class="ok-t">${esc(t)}</span>` : '<span class="ok-t">Touche le premier jour</span>';
    };
    paint();
    // « + » depuis une seule fois : chaque mois ; « − » jusqu'à une seule : la première
    const step = (/** @type {1|-1} */ way) => {
      const k = nextTimes(total, parts().times, way, unit);
      if (k === null) return;
      change(() => { if (k < 2) repeat('once'); else { if (rep === 'once') repeat('month'); keep(sorted().slice(0, k)); times = k; amount = 0; } });
    };
    less.onclick = () => step(-1);
    plus.onclick = () => step(1);
    each.onclick = async () => {
      const k = rep === 'once' ? sel.size : 0; // des jours choisis : autant de fois que de jours
      buzz(6);
      const r = await amountSheet({ title: 'À chaque fois', question: `Combien à chaque fois, sur ${m(total)} ?`, cur, button: v => (v ? `${m(v)} à chaque fois` : 'À chaque fois'),
        check: v => (v >= total ? `Moins que ${m(total)}, sinon ça ne fait qu’une fois.` : k > 1 ? (v * (k - 1) >= total ? 'Il ne resterait rien pour le dernier jour.' : null)
          : Math.ceil(total / v) > MAX_PROMISED ? `Ça ferait plus de ${MAX_PROMISED} fois.` : null) });
      if (r && 'amount' in r) change(() => { if (k < 2 && rep === 'once') repeat('month'); amount = r.amount; if (k < 2) keep(sorted().slice(0, parts().times)); });
    };
  });
}
