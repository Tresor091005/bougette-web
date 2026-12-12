// Rythme du mois (D3) : jusqu'où tient l'argent à ce rythme, et les calculs de dates qui vont avec. Fonctions pures : aucune dépendance au DOM, au stockage ni à l'horloge.

/** @typedef {{ start: string, end: string, days: number }} Period  dates « AAAA-MM-JJ », bornes comprises */
/** @typedef {{ id?: string, type: string, amount: number, date: string, planned?: boolean, categoryId?: string|null, cur?: string, schedule?: string|null }} Move */

const DAY = 864e5;
/** @param {string} d */
const utc = d => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
/** Nombre de jours de a à b (b − a). @param {string} a @param {string} b */
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
/** @param {string} d @param {number} n */
export function shiftDay(d, n) {
  const t = new Date(utc(d) + n * DAY);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}
/** Jours de la période, dans l'ordre. @param {Period} p */
export function periodDays(p) {
  const out = [];
  for (let d = p.start; d <= p.end; d = shiftDay(d, 1)) out.push(d);
  return out;
}
/** Jours restants dans la période, aujourd'hui compris (0 si elle est finie, tous si elle n'a pas commencé). @param {Period} p @param {string} today */
export function daysLeftIn(p, today) {
  if (today > p.end) return 0;
  if (today < p.start) return p.days;
  return daysBetween(today, p.end) + 1;
}

/**
 * Jusqu'où tient ton argent, à ce rythme (accueil : la tuile « Ton argent tient » et l'anneau, D3).
 * base : l'argent courant compté moins les échéances à payer d'ici la fin de la période (elles sont déjà promises).
 * Le rythme : les dépenses des `window` derniers jours, aujourd'hui compris (moins si l'historique est plus court),
 * sans les prévues ni celles d'une échéance (déjà retirées de base : jamais deux fois), divisées par ces jours.
 * États : 'empty' (rien ne reste), 'unknown' (aucune dépense récente : pas de rythme), 'whole' (tient toute la période,
 * leftover : ce qui restera, arrondi au pas en dessous), 'short' (until : le dernier jour couvert ; cut : de combien
 * baisser par jour pour tenir jusqu'au bout, arrondi au pas au-dessus, jamais plus que le rythme ; 0 avec events si même sans dépenser ça ne tient pas). ratio : part de la période restante couverte (0…1).
 * events (2026-12-11, avec l'utilisateur : « Faire durer jusqu'au 4 févr », un salaire attendu le 2 janv) : les opérations
 * programmées d'ici la fin, chacune à son jour (négatif : à payer ; positif : une rentrée attendue) ; base est alors
 * l'argent qu'on a, sans rien retirer d'avance, et on suit les jours un à un : l'argent tient tant qu'il en reste au matin.
 * @param {{ base: number, moves: Move[], today: string, period: Period, window?: number, step?: number, events?: { date: string, amount: number }[] }} o
 */
export function runway({ base, moves, today, period, window = 14, step = 1, events }) {
  const daysLeft = Math.max(1, daysLeftIn(period, today));
  const spends = moves.filter(m => m.type === 'expense' && !m.planned && !m.schedule && m.date <= today);
  let from = shiftDay(today, -(window - 1));
  const first = spends.reduce((d, m) => (m.date < d ? m.date : d), today);
  if (first > from) from = first;
  const days = daysBetween(from, today) + 1;
  const sum = spends.filter(m => m.date >= from).reduce((n, m) => n + m.amount, 0);
  const rate = sum / days;
  const out = { state: /** @type {'empty'|'unknown'|'whole'|'short'} */ ('unknown'), rate, daysLeft, until: today, ratio: 0, leftover: 0, cut: 0 };
  if (events) {
    // ce qui tombe aujourd'hui ou est en retard compte dès ce matin
    const on = /** @type {Map<string, number>} */ (new Map());
    for (const e of events) { const d = e.date < today ? today : e.date; on.set(d, (on.get(d) || 0) + e.amount); }
    let money = base + (on.get(today) || 0);
    if (money <= 0) return { ...out, state: 'empty' };
    if (!sum) return { ...out, state: 'unknown', ratio: 1 };
    // cut (2026-12-11, avec l'utilisateur : « −1 300 F/j pour le 4 févr ») : le rythme le plus haut qui tient chaque matin
    // jusqu'à la fin — l'argent de ce matin plus ce qui tombe d'ici le jour j, divisé par j, au plus bas ; s'il n'y en a pas
    // (même sans rien dépenser, un paiement fait passer à zéro ou dessous), 0 : aucune baisse n'y suffit (2026-12-12, avec
    // l'utilisateur : l'accueil dit alors « même sans dépenser »)
    let afford = Infinity, got = money;
    for (let j = 1, e = shiftDay(today, 1); e <= period.end; j++, e = shiftDay(e, 1)) {
      got += on.get(e) || 0;
      afford = Math.min(afford, got / j);
    }
    // jamais plus que tout le rythme (arrondi au pas, la baisse le dépasserait quand presque rien ne reste à dépenser)
    const cut = afford > 0 ? Math.min(Math.ceil(rate), Math.max(step, (Math.floor((rate - afford) / step) + 1) * step)) : 0;
    let d = today;
    for (;;) {
      money -= rate;
      const next = shiftDay(d, 1);
      if (next > period.end) return { ...out, state: 'whole', until: period.end, ratio: 1, leftover: Math.max(0, Math.floor(money / step) * step) };
      money += on.get(next) || 0;
      if (money <= 0) return { ...out, state: 'short', until: d, ratio: Math.min(1, (daysBetween(today, d) + 1) / daysLeft), cut };
      d = next;
    }
  }
  if (base <= 0) return { ...out, state: 'empty' };
  if (!sum) return { ...out, state: 'unknown', ratio: 1 };
  const covered = base / rate;
  const until = shiftDay(today, Math.floor(covered));
  const ratio = Math.min(1, covered / daysLeft);
  if (until >= period.end) return { ...out, state: 'whole', until: period.end, ratio, leftover: Math.max(0, Math.floor((base - rate * daysLeft) / step) * step) };
  return { ...out, state: 'short', until, ratio, cut: Math.min(Math.ceil(rate), Math.max(step, Math.ceil((rate - base / daysLeft) / step) * step)) };
}

/**
 * D'habitude, la même règle dans toute l'app (2026-11-28, avec l'utilisateur : une moyenne, une seule période
 * exceptionnelle la fausse — 10 000, 11 000 et 68 000 font 29 667 ; la médiane dit 11 000) : la médiane de quelques
 * périodes ; de deux, la plus basse ; d'une, elle-même ; de rien, 0. Les dépenses prévues sont laissées de côté par
 * l'appelant (skip) : prévues, elles ne font pas l'habitude.
 * @param {number[]} values
 */
export function typical(values) {
  if (!values.length) return 0;
  const v = [...values].sort((a, b) => a - b), n = v.length;
  if (n === 2) return v[0];
  return n % 2 ? v[(n - 1) / 2] : Math.round((v[n / 2 - 1] + v[n / 2]) / 2);
}

/** Marge de « comme d'habitude » : un écart de 10 % de l'habitude au plus (budgets.js la ré-exporte). */
export const PACE_SAME = 0.1;

/**
 * Le ton du verdict face à d'habitude, et le « mais » (2026-11-30, avec l'utilisateur : « 150 000 F de plus que d'habitude »
 * ne dit pas pareil quand c'est plus que jamais ou moins que le mois dernier). values : la valeur de chaque période d'avant
 * au même jour, la plus récente d'abord. tone : 'same' (à 10 % près de usual) ; au-dessus : 'soft' si now ≤ la plus haute des
 * périodes d'avant, sinon 'strong' ; en dessous : 'soft' si now ≥ la plus basse, sinon 'strong'. but : la période d'avant la
 * plus récente quand elle contredit le verdict — 'less' (au-dessus de d'habitude mais en dessous d'elle), 'more' (en dessous
 * de d'habitude mais au-dessus d'elle) ; null sinon, et jamais quand 'same'. Sans période d'avant : 'same', pas de « mais ».
 * @param {{ now: number, usual: number, values: { start: string, end: string, days?: number, value: number }[] }} o
 * @returns {{ tone: 'same'|'soft'|'strong', but: 'less'|'more'|null }}
 */
export function habitTone({ now, usual, values }) {
  if (!values.length || Math.abs(now - usual) <= usual * PACE_SAME) return { tone: 'same', but: null };
  const vs = values.map(v => v.value), recent = vs[0];
  if (now > usual) return { tone: now <= Math.max(...vs) ? 'soft' : 'strong', but: recent > now ? 'less' : null };
  return { tone: now >= Math.min(...vs) ? 'soft' : 'strong', but: recent < now ? 'more' : null };
}

/**
 * Ce mois face à d'habitude (2026-11-23, avec l'utilisateur : l'anneau « F / jour » se lisait comme ce qu'on a le droit
 * de dépenser ; comme Money Lover, on compare plutôt ce qui est dépensé depuis le début de la période à ce qui l'était
 * d'habitude au même jour). D'habitude : la moyenne des périodes d'avant (previous, la plus récente d'abord) que
 * l'historique couvre en entier (la première dépense notée au plus tard leur premier jour) ; le même rang de jour,
 * ramené au dernier jour d'une période plus courte. Les dépenses comptées : toutes celles notées, échéances comprises,
 * sans les prévues.
 * now, usual : dépensé ce mois-ci jusqu'à aujourd'hui, et d'habitude au même jour ; pct : l'écart en % (null sans
 * habitude ou d'habitude rien) ; months : combien de périodes font l'habitude ; curveNow (jusqu'à aujourd'hui) et
 * curveUsual (toute la période) : le cumul jour après jour, pour les colonnes (accueil).
 * values, tone, but (2026-11-30, avec l'utilisateur) : la valeur de chaque période d'avant utilisée, à ce jour, la plus récente
 * d'abord, avec ses dates (de quoi dire d'où vient d'habitude) ; le ton et le « mais » qui en découlent (habitTone).
 * since (2026-11-27, avec l'utilisateur : les budgets) : la première dépense du journal entier, quand `moves` ne
 * porte que celles d'une catégorie — une période d'avant est couverte par le journal, pas par la catégorie seule.
 * @param {{ moves: Move[], today: string, current: Period, previous: Period[], since?: string, skip?: Set<string>|null }} o
 * @returns {{ now: number, usual: number, pct: number|null, months: number, day: number, curveNow: number[], curveUsual: number[], values: { start: string, end: string, days: number, value: number }[], tone: 'same'|'soft'|'strong', but: 'less'|'more'|null }}
 */
export function habitPace({ moves, today, current, previous, since, skip = null }) {
  const spends = moves.filter(m => m.type === 'expense' && !m.planned && m.date <= today && !(m.id && skip?.has(m.id)));
  const first = since ?? spends.reduce((d, m) => (m.date < d ? m.date : d), today);
  /** le cumul jour après jour d'une période (jusqu'à `upTo` compris) @param {Period} p @param {string} upTo */
  const cumul = (p, upTo) => {
    const out = Array(p.days).fill(0);
    for (const m of spends) if (m.date >= p.start && m.date <= p.end && m.date <= upTo) out[daysBetween(p.start, m.date)] += m.amount;
    for (let i = 1; i < out.length; i++) out[i] += out[i - 1];
    return out;
  };
  const day = Math.max(0, Math.min(current.days - 1, daysBetween(current.start, today)));
  const nowAll = cumul(current, today);
  const curveNow = nowAll.slice(0, day + 1);
  const usedP = previous.filter(p => first <= p.start);
  const used = usedP.map(p => cumul(p, p.end));
  const curveUsual = Array.from({ length: current.days }, (_, i) => typical(used.map(c => c[Math.min(i, c.length - 1)])));
  const now = curveNow[day] || 0, usual = curveUsual[day] || 0;
  const values = usedP.map((p, k) => ({ start: p.start, end: p.end, days: p.days, value: used[k][Math.min(day, used[k].length - 1)] || 0 }));
  return { now, usual, pct: used.length && usual > 0 ? Math.round((now / usual - 1) * 100) : null, months: used.length, day, curveNow, curveUsual, values, ...habitTone({ now, usual, values }) };
}
