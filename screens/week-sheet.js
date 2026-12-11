// Confirmer la semaine (D18 revu le 2026-11-18, avec l'utilisateur) : une échéance qui revient plusieurs fois par semaine
// (le zem lundi, mardi, vendredi) se confirme par semaine, pas jour par jour. Une feuille montre ses jours de la semaine
// jusqu'à aujourd'hui, plus celui qu'on confirme d'avance, tous cochés ; on décoche celui qui n'a pas eu lieu, on touche un montant pour le changer, le total
// suit ; « Confirmer N jours ». Un jour décoché (revu le 2026-12-10, avec l'utilisateur : décocher aujourd'hui, pas encore
// prêt, le passait — perdu) : un jour d'avant n'a pas eu lieu, il est passé ; aujourd'hui ou plus tard reste à régler
// (« Plus tard »). Un seul enregistrement, tout ou rien.
import { DUE } from '../domain/words.js';
import { dueOccurrences, scheduleById, settleDues } from '../core/store.js';
import { money, esc, today } from '../core/format.js';
import { icon } from '../core/icons.js';
import { openSheet, buzz, toast, noticeHTML, afterSheets, $, $$ } from '../core/ui.js';
import { amountSheet } from './amount-sheet.js';
import { addDays } from '../domain/dues.js';
import { sheetHead, sheetActions } from './parts.js';

const DAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
const cap = (/** @type {string} */ t) => t.charAt(0).toUpperCase() + t.slice(1);
const monday = (/** @type {string} */ s) => addDays(s, -((new Date(`${s}T12:00:00`).getDay() + 6) % 7));

/**
 * Les fois à régler de la semaine de d (du lundi au dimanche), jusqu'à aujourd'hui, et d elle-même ; [] si l'échéance ne revient pas
 * plusieurs fois par semaine.
 * @param {any} d (une fois : DueItem ou DueView) @returns {any[]}
 */
export function weekOf(d) {
  if (!d.schedule) return [];
  const r = scheduleById(d.schedule);
  if (!r || r.every !== 'week' || !r.days?.length) return [];
  const m = monday(d.date), t0 = today();
  // la fois qu'on confirme en fait toujours partie, même à venir (« Confirmer maintenant », 2026-11-26, avec
  // l'utilisateur : la feuille s'ouvrait avec lundi et mardi en retard, sans le vendredi touché)
  return dueOccurrences(d.schedule).filter(o => o.schedule && monday(o.date) === m
    && ((o.state === 'late' || o.state === 'today') && o.date <= t0 || o.key === d.key));
}

/**
 * Confirmer : la feuille de la semaine s'il y a plusieurs fois à régler cette semaine-là, sinon fallback (confirmer d'un
 * toucher). @param {any} d @param {() => any} fallback @returns {any}
 */
export function confirmWeekOr(d, fallback) {
  const list = weekOf(d);
  if (list.length < 2) return fallback();
  return openWeekSheet(list);
}

/** @param {any[]} list */
function openWeekSheet(list) {
  const cur = list[0].currency;
  const rows = list.map(o => ({ o, on: true, amount: o.amount }));
  // un jour d'avant (en retard) décoché n'a pas eu lieu ; aujourd'hui ou plus tard décoché attend
  const t0 = today();
  const past = (/** @type {{ o: any }} */ x) => x.o.date < t0;
  const name = list[0].note || DUE.One;
  const s = openSheet(`<div class="wk">
    ${sheetHead({ title: `${esc(name)} · la semaine` })}
    <p class="muted wk-help">Décoche un jour d’avant qui n’a pas eu lieu : il est passé. Aujourd’hui décoché reste à régler. Touche un montant pour le changer.</p>
    <div class="group wk-list" data-list></div>
    <p class="wk-total" data-total></p>
    <div data-err></div>
    ${sheetActions('<button class="btn primary" data-go></button>')}
  </div>`, { label: `${name} · la semaine` });
  const listEl = /** @type {HTMLElement} */ ($('[data-list]', s.el));
  const paint = () => {
    listEl.innerHTML = rows.map((x, i) => `<div class="row wk-row${x.on ? ' on' : ''}">
      <button type="button" class="wk-tick" data-i="${i}" role="checkbox" aria-checked="${x.on}"><span class="wk-box">${icon('check')}</span><span>${esc(cap(DAY.format(new Date(`${x.o.date}T12:00:00`))))}</span></button>
      ${x.on ? `<button type="button" class="wk-amt${x.amount !== x.o.amount ? ' changed' : ''}" data-a="${i}">${money(x.amount, { cur })}</button>`
        : `<span class="wk-off">${past(x) ? 'Passé' : 'Plus tard'}</span>`}</div>`).join('');
    const n = rows.filter(x => x.on).length, skip = rows.filter(x => !x.on && past(x)).length, later = rows.length - n - skip;
    const total = rows.reduce((a, x) => a + (x.on ? x.amount : 0), 0);
    $('[data-total]', s.el).innerHTML = [n ? `Total <b>${money(total, { cur })}</b>` : '', skip ? `${skip} passé${skip > 1 ? 's' : ''}` : '', later ? `${later} plus tard` : ''].filter(Boolean).join(' · ') || 'Rien cette semaine.';
    $('[data-go]', s.el).innerHTML = n ? `${icon('check')}Confirmer ${n} jour${n > 1 ? 's' : ''}` : skip ? `Passer ${skip} jour${skip > 1 ? 's' : ''}` : 'Plus tard';
  };
  paint();
  listEl.onclick = async e => {
    const t = /** @type {HTMLElement} */ (e.target);
    const tick = /** @type {HTMLElement|null} */ (t.closest('[data-i]'));
    if (tick) { const x = rows[Number(tick.dataset.i)]; x.on = !x.on; buzz(6); paint(); return; }
    const a = /** @type {HTMLButtonElement|null} */ (t.closest('[data-a]'));
    if (!a || a.disabled) return;
    const x = rows[Number(a.dataset.a)];
    const res = await amountSheet({ title: cap(DAY.format(new Date(`${x.o.date}T12:00:00`))), question: 'Combien, ce jour-là ?', value: x.amount, cur,
      button: v => `Mettre ${money(v, { cur })}` });
    if (!res || !('amount' in res)) return;
    x.amount = res.amount;
    paint();
  };
  $('[data-go]', s.el).onclick = async () => {
    const n = rows.filter(x => x.on).length;
    // aujourd'hui ou plus tard, décoché : on n'y touche pas, il reste à régler
    const todo = rows.filter(x => x.on || past(x));
    if (!todo.length) { s.close(); return; }
    const ok = await settleDues(todo.map(x => ({ d: x.o, ok: x.on, ...(x.on && x.amount !== x.o.amount ? { tx: { amount: x.amount } } : {}) })), {
      onError: (/** @type {string} */ m) => { $('[data-err]', s.el).innerHTML = noticeHTML(esc(m)); buzz(14); },
    });
    if (!ok) return;
    buzz(12);
    s.close();
    afterSheets(() => toast(n ? `${name} : ${n} jour${n > 1 ? 's' : ''} noté${n > 1 ? 's' : ''}` : `${name} : ${todo.length} jour${todo.length > 1 ? 's' : ''} passé${todo.length > 1 ? 's' : ''}`));
  };
  return s;
}
