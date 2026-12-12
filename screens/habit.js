// « D'habitude », dit partout pareil (2026-11-30, avec l'utilisateur) : la phrase (habitSay : l'écart, son ton, le « mais »
// quand la période d'avant la plus récente dit le contraire), le petit ⓘ qui l'accompagne, et la feuille commune qui dit d'où
// vient le chiffre (habitSheet). Le calcul est dans domain/pace.js (habitPace, habitTone) : ici seulement la façon de le dire.
import { habitInfo } from '../core/store.js';
import { money, esc, approx, shortDate, today } from '../core/format.js';
import { openSheet, buzz } from '../core/ui.js';
import { RES } from '../domain/words.js';

/** @typedef {{ start: string, end: string, days?: number, value: number }} HabitValue */
/** @typedef {{ now: number, usual: number, tone: 'same'|'soft'|'strong', but: 'less'|'more'|null, values: HabitValue[] }} HabitVerdict */

const fmtDay = new Intl.DateTimeFormat('fr', { day: 'numeric', month: 'long' });
const fmtMonth = new Intl.DateTimeFormat('fr', { month: 'long' });
/** @param {string} iso */
const parseDay = iso => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
/** « 27 novembre » (« 1er novembre ») @param {string} iso */
const longDay = iso => { const d = parseDay(iso); return Number(iso.slice(8)) === 1 ? `1er ${fmtMonth.format(d)}` : fmtDay.format(d); };
/** @param {string} iso */
const dayNo = iso => (Number(iso.slice(8)) === 1 ? '1er' : String(Number(iso.slice(8))));

/** Ce que sont les périodes d'avant : des mois de budget, des semaines, des années, ou autre chose. @param {HabitValue[]} vs @returns {'month'|'week'|'year'|'other'} */
const kindOf = vs => {
  const ds = vs.map(v => v.days ?? Math.round((parseDay(v.end).getTime() - parseDay(v.start).getTime()) / 864e5) + 1);
  return !ds.length ? 'other' : ds.every(n => n >= 28 && n <= 35) ? 'month' : ds.every(n => n === 7) ? 'week' : ds.every(n => n >= 365 && n <= 366) ? 'year' : 'other';
};
/** Le nom court d'une période d'avant : « octobre », « 2025 » (2026-11-30, avec l'utilisateur : « 1 janv – 31 déc » ne disait
 * pas l'année), ou ses dates courtes, avec l'année quand elle n'est pas celle d'aujourd'hui. @param {HabitValue} v @param {'month'|'week'|'year'|'other'} kind */
const nameOf = (v, kind) => (kind === 'month' ? fmtMonth.format(parseDay(v.start)) : kind === 'year' ? v.start.slice(0, 4)
  : `${shortDate(v.start)}${yearOf(v.start)} – ${shortDate(v.end)}${yearOf(v.end)}`);
/** @param {string} iso */
const yearOf = iso => (iso.slice(0, 4) === today().slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`);
/** « qu'en octobre » · « qu'en 2025 » · « que la semaine dernière » · « que la période d'avant » @param {HabitValue} v @param {'month'|'week'|'year'|'other'} kind */
const thanOf = (v, kind) => (kind === 'month' || kind === 'year' ? `qu’en ${nameOf(v, kind)}` : kind === 'week' ? 'que la semaine dernière' : 'que la période d’avant');

/**
 * Le petit « i » entouré, collé à « d'habitude » (rien si le réglage est éteint). Un span, pas un bouton : il vit dans des
 * lignes qui sont déjà des boutons. Sa zone tactile (≥ 44 px) vient d'un rembourrage repris en marges négatives : elle ne pousse pas le texte. Le toucher
 * ouvre la feuille (le clic est pris avant la ligne, plus bas).
 * times (2026-11-30) : des nombres d'opérations (« 22 fois »), pas des montants.
 * @param {{ now: number, usual: number, values: HabitValue[] }} h @param {string} day la date du jour comparé (AAAA-MM-JJ) @param {string} cur @param {{ times?: boolean }} [o]
 */
export function habitInfoHTML(h, day, cur, { times = false } = {}) {
  if (!habitInfo()) return '';
  const data = JSON.stringify({ n: h.now, u: h.usual, d: day, c: cur, t: times ? 1 : 0, v: h.values.map(v => [v.start, v.end, v.days ?? 0, v.value]) });
  return `<span class="hb-i" role="button" tabindex="0" data-hi="${esc(data)}" aria-label="Ce que veut dire d’habitude"><i aria-hidden="true">i</i></span>`;
}

/**
 * La phrase : « comme d'habitude », « X de plus que d'habitude » (rouge ; orange quand la période d'avant dit moins : « …, mais
 * moins qu'en octobre à la même date »), « X de moins que d'habitude » (vert ; sans couleur quand elle dit plus : « …, mais
 * plus qu'en octobre… »). Montants arrondis (approx). stage : « à ce stade » après d'habitude (les budgets) ; info : le ⓘ
 * (pas sur la tuile de l'accueil, qui ouvre déjà sa fiche) ; day : le jour comparé, pour le ⓘ. Sans repère : ''.
 * bare : la tuile Dépenses de l'accueil, sans le « mais » (2026-11-30, avec l'utilisateur : trop chargé) ; le montant y
 * revient (2026-12-11 : le grand chiffre de la tuile est maintenant le total dépensé, plus l'écart).
 * @param {HabitVerdict|null} h @param {{ cur: string, day: string, stage?: boolean, info?: boolean, bare?: boolean }} o
 */
export function habitSay(h, { cur, day, stage = false, info = true, bare = false }) {
  if (!h) return '';
  const i = info ? habitInfoHTML(h, day, cur) : '';
  const gap = approx(Math.abs(h.now - h.usual), cur);
  if (h.tone === 'same' || !gap) return `comme d’habitude${i}`;
  const up = h.now > h.usual, kind = kindOf(h.values), at = stage ? ' à ce stade' : '';
  const first = `${esc(money(gap, { cur }))} de ${up ? 'plus' : 'moins'} que d’habitude${at}${i}`;
  // la tuile (bare) : sans le « mais », qui reste dans sa fiche (2026-11-30, avec l'utilisateur : trop chargé)
  const but = !bare && h.but && h.values[0] ? `, mais ${h.but === 'less' ? 'moins' : 'plus'} ${esc(thanOf(h.values[0], kind))} à la même date` : '';
  const cls = up ? (h.tone === 'strong' ? 'loss' : 'warn') : (h.tone === 'strong' ? 'gain' : '');
  return `<span class="hb-say${cls ? ` ${cls}` : ''}">${first}${but}</span>`;
}

/**
 * Les lignes qui disent d'où vient d'habitude (la feuille du ⓘ et la fiche du rythme de l'accueil).
 * @param {{ now: number, usual: number, values: HabitValue[] }} h @param {string} day @param {string} cur @param {{ times?: boolean }} [o]
 */
export function habitLinesHTML(h, day, cur, { times = false } = {}) {
  const m = (/** @type {number} */ v) => (times ? `${v} fois` : esc(money(v, { cur })));
  const vs = [...h.values].reverse(), kind = kindOf(h.values), n = vs.length;
  const unit = kind === 'month' ? 'mois' : kind === 'week' ? 'semaine' : kind === 'year' ? 'année' : 'période', fem = kind !== 'month';
  const where = kind === 'month' ? `Au ${dayNo(day)}` : kind === 'year' ? `Au ${longDay(day)}` : 'Au même jour';
  // « mois » ne prend pas de s au pluriel (2026-11-30 : « 3 moiss »)
  const before = n > 1 ? `des ${n} ${unit === 'mois' ? unit : `${unit}s`} d’avant` : `${fem ? 'de la' : 'du'} ${unit} d’avant`;
  // une période par ligne, après un tiret (2026-11-30, avec l'utilisateur : à la suite, avec des points, ça se lisait mal)
  const list = `<ul class="hb-list">${vs.map(v => `<li><span>${esc(nameOf(v, kind))}</span><span>${m(v.value)}</span></li>`).join('')}</ul>`;
  const rule = n >= 3 ? `c’est ${fem ? 'celle' : 'celui'} du milieu` : n === 2 ? `c’est le plus bas des deux` : `c’est ${fem ? 'celle' : 'celui'} d’avant`;
  const keep = n >= 2 ? `${fem ? 'Une' : 'Un'} ${unit} exceptionnel${fem ? 'le' : ''} ne le fausse pas, et ${RES.theMany} n’y comptent pas.` : `${cap(RES.theMany)} n’y comptent pas.`;
  // la valeur retenue telle qu'elle est dans la liste (2026-11-30, avec l'utilisateur : d'habitude arrive arrondi, 19 700 F
  // sous une liste qui disait 19 650 F) : celle des périodes d'avant qui lui est la plus proche
  const kept = vs.length ? vs.reduce((a, b) => (Math.abs(b.value - h.usual) < Math.abs(a.value - h.usual) ? b : a)).value : h.usual;
  return `<p class="hb-line">Au ${esc(longDay(day))}, tu en es à <b>${times ? `${h.now} opération${h.now > 1 ? 's' : ''}` : m(h.now)}</b>.</p>
    ${n ? `<p class="hb-line">${esc(where)} ${before} :</p>
    ${list}
    <p class="hb-line">D’habitude, ${rule} : <b>${m(kept)}</b>. ${keep}</p>` : '<p class="hb-line">Pas encore de période complète pour comparer.</p>'}`;
}
/** @param {string} s */
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/** La feuille commune du ⓘ. @param {{ now: number, usual: number, values: HabitValue[] }} h @param {string} day @param {string} cur @param {{ times?: boolean }} [o] */
export function habitSheet(h, day, cur, o = {}) {
  openSheet(`<div class="acc-sheet hb-sheet"><h2 class="sheet-title">D’habitude</h2>${habitLinesHTML(h, day, cur, o)}</div>`, { label: 'D’habitude' });
}

// Le toucher du ⓘ : pris en tête (capture) pour ne pas déclencher la ligne en dessous (stopPropagation).
if (typeof document !== 'undefined') {
  /** @param {Event} e */
  const open = e => {
    const t = /** @type {HTMLElement|null} */ (/** @type {Element} */ (e.target)?.closest?.('[data-hi]'));
    if (!t) return false;
    e.stopPropagation(); e.preventDefault();
    try {
      const d = JSON.parse(t.dataset.hi || '{}');
      buzz(6);
      habitSheet({ now: d.n, usual: d.u, values: d.v.map((/** @type {any[]} */ a) => ({ start: a[0], end: a[1], days: a[2] || undefined, value: a[3] })) }, d.d, d.c, { times: !!d.t });
    } catch (err) { console.error('Fiche d’habitude', err); }
    return true;
  };
  document.addEventListener('click', open, true);
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && /** @type {Element} */ (e.target)?.closest?.('[data-hi]')) open(e); }, true);
}
