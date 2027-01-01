// Prêts et dettes (D24, 2027-01-01, avec l'utilisateur) : les petites feuilles, communes à la saisie et aux pages — choisir
// quelqu'un, l'ajouter ou le modifier, dire quand ce sera rendu (une date, ou en plusieurs fois), écrire un rappel.
import { debts, debtById, account, accounts, pref, nameProblem, addDebt, updateDebt, deleteDebt } from '../core/store.js';
import { openSheet, seg, wireSeg, buzz, shake, focusEnd, shareText, $, $$ } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { money, esc, today, shortDate, yearDate, parse, iso, unitDec } from '../core/format.js';
import { splitIn, eachFor, reminderText } from '../domain/debts.js';
import { nthDate } from '../domain/dues.js';
import { daysBetween } from '../domain/pace.js';
import { rowHTML, fieldHTML, sheetHead, sheetActions } from './parts.js';
import { debtPill, pickDate } from './pickers.js';
import { amountSheet } from './amount-sheet.js';

/** @typedef {import('../domain/debts.js').Debt} Debt */
/** @typedef {import('../domain/dues.js').Every} Every */
/** Quand ce sera rendu : un jour, ou tant à chaque fois à partir d'un jour (of : sur combien en tout). @typedef {{ start: string, every?: Every|null, interval?: number, amount?: number, of?: number }} Plan */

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
/** La pastille « Rendu quand ? » : ce qui est choisi, en court (« Rendu le 31 janv », à côté de la date du prêt). @param {Plan|null} plan @param {number} total */
export function planLabel(plan, total) {
  if (!plan) return 'Rendu quand ?';
  const sp = plan.every ? splitIn(total, plan.amount || 0) : null;
  return sp ? `${sp.times} fois · ${day(plan.start)}` : `Rendu le ${day(plan.start)}`;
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

const KINDS = [['person', 'Personne'], ['shop', 'Boutique'], ['lender', 'Prêteur']];
const newFace = () => Math.random().toString(36).slice(2, 8);
/**
 * Ajouter quelqu'un, ou le modifier : sa tête (la toucher en donne une autre), son nom, ce que c'est. Sans opération, on peut
 * le supprimer. Résout l'identifiant, '' s'il est supprimé, null si on ferme. @param {string|null} id @param {{ kind?: string, currency?: string|null }} [o]
 */
export function editWho(id, { kind = 'person', currency = null } = {}) {
  const d = id ? debtById(id) : null;
  const f = { id: d?.id || 'nouveau', name: d?.name || '', kind: d?.kind || kind, ident: d ? d.face : newFace() };
  return new Promise(resolve => {
    /** @type {string|null} */
    let out = null;
    const title = d ? 'Modifier' : 'Qui est-ce ?';
    const s = openSheet(`<div class="dt-edit">${sheetHead({ title })}
      <button type="button" class="dt-face" data-face></button>
      ${fieldHTML({ label: 'Nom', control: `<input data-name maxlength="28" value="${esc(f.name)}" placeholder="Ex. Koffi, Boutique du coin" autocomplete="off" autocapitalize="words" enterkeyhint="done">` })}
      ${fieldHTML({ label: 'C’est', control: seg(KINDS, f.kind, 'dt-kind') })}
      <p class="field-note loss" data-err hidden></p>${d?.moves ? `<p class="field-note">Pour supprimer ${esc(d.name)}, annule d’abord ce qui est noté entre vous.</p>` : ''}
      ${sheetActions(`<button type="button" class="btn primary" data-ok>${icon('check')}${d ? 'Enregistrer' : 'Ajouter'}</button>${d && !d.moves ? '<button type="button" class="link am-remove" data-del>Supprimer</button>' : ''}`)}</div>`, { label: title, onClose: () => resolve(out) });
    const faceBtn = /** @type {HTMLButtonElement} */ ($('[data-face]', s.el)), input = /** @type {HTMLInputElement} */ ($('[data-name]', s.el)), err = /** @type {HTMLElement} */ ($('[data-err]', s.el));
    const paint = () => {
      const person = f.kind === 'person';
      faceBtn.disabled = !person;
      faceBtn.innerHTML = `${debtPill(f, 'xl')}${person ? '<small>Changer de tête</small>' : '<small>&nbsp;</small>'}`;
    };
    paint();
    faceBtn.onclick = () => { f.ident = newFace(); buzz(6); paint(); };
    wireSeg($('.dt-kind', s.el), v => { f.kind = v; paint(); });
    const refuse = (/** @type {string} */ msg) => { err.textContent = msg; err.hidden = false; shake(input); buzz([10, 40, 10]); };
    input.oninput = () => { err.hidden = true; };
    let busy = false;
    const save = async () => {
      const name = input.value.trim().replace(/\s+/g, ' ');
      const bad = !name ? 'Donne un nom.' : nameProblem(name, d?.id);
      if (bad) return refuse(bad);
      if (busy) return;
      busy = true;
      const got = d ? (await updateDebt(d.id, { name, kind: f.kind, face: f.ident }, { onError: refuse })) && d.id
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

const MANY = 'many';
/** Le dernier jour du mois de ce jour. @param {string} d */
const monthEnd = d => { const x = parse(d); return iso(new Date(x.getFullYear(), x.getMonth() + 1, 0)); };
/**
 * Rendu quand ? Un jour touché suffit ; « Sans date » l'enlève ; « En plusieurs fois » ouvre la suite. total : ce qui est à
 * rendre. Résout le plan, null (sans date), ou undefined si on ferme. @param {{ plan: Plan|null, total: number, cur: string }} o
 * @returns {Promise<Plan|null|undefined>}
 */
export async function pickPlan({ plan, total, cur }) {
  const many = plan?.every && splitIn(total, plan.amount || 0);
  const end = monthEnd(today());
  const d = await pickDate({ title: 'Rendu quand ?', current: many ? null : plan?.start || '', future: true,
    // (sans montant, rien à partager)
    quick: [{ label: 'Sans date', date: '' }, ...(end > today() ? [{ label: 'Fin du mois', date: end }] : []), ...(total ? [{ label: 'En plusieurs fois', date: MANY, on: !!many }] : [])] });
  if (d == null) return undefined;
  if (!d) return null;
  return d === MANY ? pickParts({ plan, total, cur }) : { start: d };
}

const RHYTHM = /** @type {const} */ ([['week', 1, 'Semaine'], ['week', 2, '2 semaines'], ['month', 1, 'Mois']]);
/**
 * En plusieurs fois : combien de fois, ou combien à chaque fois (l'un donne l'autre), tous les combien, à partir de quand. La
 * dernière fois prend le reste. @param {{ plan: Plan|null, total: number, cur: string }} o @returns {Promise<Plan|undefined>}
 */
function pickParts({ plan, total, cur }) {
  const unit = 10 ** unitDec(cur), t = today(), x = parse(t);
  const same = plan?.every && splitIn(total, plan.amount || 0);
  const f = { each: same ? /** @type {number} */ (plan?.amount) : eachFor(total, 3, unit), every: plan?.every || 'month', interval: plan?.every ? plan.interval || 1 : 1,
    start: plan?.start || iso(new Date(x.getFullYear(), x.getMonth() + 1, Math.min(x.getDate(), 28))) };
  return new Promise(resolve => {
    /** @type {Plan|undefined} */
    let out;
    const s = openSheet(`<div class="dt-parts">${sheetHead({ title: 'En plusieurs fois' })}
      <div class="when-row"><p class="when-lb">Combien</p><div class="when-ct when-n"><button type="button" class="iconbtn" data-n="-1" aria-label="Une fois de moins">−</button><span class="when-nv"><b data-times></b> fois</span><button type="button" class="iconbtn" data-n="1" aria-label="Une fois de plus">+</button></div></div>
      <div class="when-row"><p class="when-lb">À chaque fois</p><div class="when-ct"><button type="button" class="wk-amt" data-each></button></div></div>
      <div class="when-row"><p class="when-lb">Tous les</p><div class="when-ct" data-rhythm>${RHYTHM.map(([e, k, l]) => `<button type="button" class="sc" data-r="${e}:${k}">${l}</button>`).join('')}</div></div>
      <div class="when-row"><p class="when-lb">À partir du</p><div class="when-ct"><button type="button" class="wk-amt" data-start></button></div></div>
      <p class="dt-parts-say" data-say></p>
      ${sheetActions(`<button type="button" class="btn primary" data-ok>${icon('check')}<span data-okl></span></button>`)}</div>`, { label: 'En plusieurs fois', onClose: () => resolve(out) });
    const parts = () => splitIn(total, f.each) || { times: 1, last: total };
    const paint = () => {
      const { times, last } = parts();
      $('[data-times]', s.el).textContent = String(times);
      $('[data-n="-1"]', s.el).disabled = times <= 2;
      $('[data-n="1"]', s.el).disabled = times >= 60 || total <= times * unit;
      $('[data-each]', s.el).textContent = money(f.each, { cur });
      $('[data-start]', s.el).textContent = day(f.start);
      $$('[data-r]', s.el).forEach(b => b.classList.toggle('on', b.dataset.r === `${f.every}:${f.interval}`));
      const end = nthDate({ start: f.start, every: f.every, interval: f.interval }, times - 1);
      $('[data-say]', s.el).innerHTML = `Fini le ${day(end)}${last !== f.each ? ` · la dernière fois, ${money(last, { cur })}` : ''}`;
      $('[data-okl]', s.el).textContent = `${times} fois ${money(f.each, { cur })}`;
    };
    paint();
    $$('[data-n]', s.el).forEach(b => (b.onclick = () => { f.each = eachFor(total, Math.max(2, parts().times + Number(b.dataset.n)), unit); buzz(6); paint(); }));
    $('[data-rhythm]', s.el).onclick = e => { const b = /** @type {HTMLElement} */ (e.target).closest('[data-r]'); if (!b) return; const [ev, k] = (/** @type {HTMLElement} */ (b).dataset.r || '').split(':'); f.every = /** @type {Every} */ (ev); f.interval = Number(k); buzz(6); paint(); };
    $('[data-each]', s.el).onclick = async () => {
      buzz(6);
      const r = await amountSheet({ title: 'À chaque fois', question: `Combien, sur ${money(total, { cur })} ?`, value: f.each, cur, button: v => (v ? `${money(v, { cur })} à chaque fois` : 'À chaque fois'),
        check: v => (v >= total ? `Moins que ${money(total, { cur })}, sinon ça ne fait qu’une fois.` : Math.ceil(total / v) > 60 ? 'Ça ferait plus de 60 fois.' : null) });
      if (r && 'amount' in r) { f.each = r.amount; paint(); }
    };
    $('[data-start]', s.el).onclick = async () => { buzz(6); const d = await pickDate({ current: f.start, title: 'La première fois', future: true, quick: [] }); if (d) { f.start = d; paint(); } };
    $('[data-ok]', s.el).onclick = () => { out = { start: f.start, every: f.every, interval: f.interval, amount: f.each, of: total }; buzz(12); s.close(); };
  });
}

/**
 * Écrire à quelqu'un : le message est déjà prêt, gentil ou direct ; on peut le changer, puis choisir par où l'envoyer (WhatsApp,
 * SMS…). L'app n'envoie rien elle-même. @param {Debt} d
 */
export function openReminder(d) {
  const text = (/** @type {'kind'|'straight'} */ tone) => reminderText(d, today(), tone, v => money(v, { cur: d.currency }), longDay);
  let tone = /** @type {'kind'|'straight'} */ ('kind');
  const title = `Écrire à ${esc(d.name)}`;
  const s = openSheet(`<div class="dt-write">${sheetHead({ title, pill: debtPill(/** @type {any} */ (account(d.id))) })}
    <textarea class="dt-letter" data-text rows="2" aria-label="Le message"></textarea>
    <div class="dt-tones" role="radiogroup" aria-label="Le ton"><button type="button" class="mp on" data-tone="kind" role="radio">Gentil</button><button type="button" class="mp" data-tone="straight" role="radio">Direct</button><button type="button" class="mp" data-change>${icon('pencil-simple')}Changer</button></div>
    ${sheetActions(`<button type="button" class="btn primary" data-send>${icon('share-network')}Envoyer avec WhatsApp, SMS…</button>`)}</div>`, { label: title });
  const box = /** @type {HTMLTextAreaElement} */ ($('[data-text]', s.el));
  const fit = () => { box.style.height = 'auto'; box.style.height = `${box.scrollHeight}px`; };
  const fill = () => { box.value = text(tone); fit(); $$('[data-tone]', s.el).forEach(b => { const on = b.dataset.tone === tone; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }); };
  fill();
  box.oninput = fit;
  $$('[data-tone]', s.el).forEach(b => (b.onclick = () => { tone = /** @type {any} */ (b.dataset.tone); buzz(6); fill(); }));
  $('[data-change]', s.el).onclick = () => { buzz(6); box.focus(); box.setSelectionRange(box.value.length, box.value.length); };
  $('[data-send]', s.el).onclick = () => { buzz(12); shareText(box.value.trim(), { title: `Pour ${d.name}`, copied: 'Message copié.' }); };
  return s;
}
