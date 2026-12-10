// Les dessins des rapports (2026-11-27, avec l'utilisateur : reproduit de Money Lover) : l'anneau des catégories (parts
// de la teinte de la catégorie, icône et pourcentage au bout d'un trait), les barres par sous-période (entrées au-dessus
// de la ligne zéro, sorties dessous). SVG à la main, sans bibliothèque ;
// les couleurs viennent des jetons de theme.css (--cN, --gain, --loss, --accent-text, --ink-2, --line, --rule), le style
// de screens.css (.rp-*). Les icônes sont du HTML posé sur le dessin (une icône de catégorie n'est pas un dessin SVG).
import { moneyShort, money, esc } from '../core/format.js';
import { chip } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { percents, axisFor } from '../domain/report.js';

const f1 = (/** @type {number} */ v) => v.toFixed(1);

/**
 * Une courbe lissée par des points (Catmull-Rom vers Bézier, sans dépasser) : « M x,y C … », ou juste « M x,y » pour un
 * point. Aussi celle de la tuile Rythme de l'accueil.
 * @param {number[][]} p
 */
export function smoothPath(p) {
  if (p.length < 2) return p.length ? `M${f1(p[0][0])},${f1(p[0][1])}` : '';
  let d = `M${f1(p[0][0])},${f1(p[0][1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const [x0, y0] = p[i - 1] || p[i], [x1, y1] = p[i], [x2, y2] = p[i + 1], [x3, y3] = p[i + 2] || p[i + 1];
    const c1 = [x1 + (x2 - x0) / 6, Math.min(Math.max(y1 + (y2 - y0) / 6, Math.min(y1, y2)), Math.max(y1, y2))];
    const c2 = [x2 - (x3 - x1) / 6, Math.min(Math.max(y2 - (y3 - y1) / 6, Math.min(y1, y2)), Math.max(y1, y2))];
    d += ` C${f1(c1[0])},${f1(c1[1])} ${f1(c2[0])},${f1(c2[1])} ${f1(x2)},${f1(y2)}`;
  }
  return d;
}

/**
 * @typedef {{ id: string|null, amount: number, tint: string, name: string, cat: any }} Part
 * id : la catégorie principale (null : sans catégorie) ; tint : « c3 »… (la teinte de la catégorie) ; cat : la catégorie
 * (pour son icône), null si elle n'en a pas.
 */

/**
 * L'anneau : une part par catégorie principale, de sa teinte, de petits espaces entre les parts, des coins nets ; en grand
 * (big), les parts assez grandes portent leur icône dans une pastille de leur teinte, au bout d'un trait, avec leur
 * pourcentage ; le total est au centre. Sans rien, un anneau gris.
 * @param {Part[]} parts @param {{ big?: boolean, total?: number, cur?: string }} [o]
 */
export function donutHTML(parts, { big = false, total = 0, cur = undefined } = {}) {
  const W = big ? 320 : 120, H = big ? 372 : 120, cx = W / 2, cy = big ? 186 : 60;
  const R = big ? 84 : 56, r = big ? 50 : 34, rm = (R + r) / 2, th = R - r;
  const sum = parts.reduce((s, p) => s + p.amount, 0);
  const pct = percents(parts.map(p => p.amount));
  const pt = (/** @type {number} */ a, /** @type {number} */ rad) => [cx + rad * Math.sin(a), cy - rad * Math.cos(a)];
  const gap = (big ? 3 : 2.5) / rm;
  let a = 0, shapes = '';
  const marks = [];
  parts.forEach((p, i) => {
    const sweep = (p.amount / sum) * 2 * Math.PI, mid = a + sweep / 2;
    const stroke = `var(--${p.tint || 'c0'})`;
    if (parts.length === 1) shapes += `<circle data-part data-id="${esc(p.id || '')}" cx="${cx}" cy="${cy}" r="${rm}" fill="none" stroke="${stroke}" stroke-width="${th}"/>`;
    else {
      const a0 = a + gap / 2, a1 = Math.max(a0 + 0.01, a + sweep - gap / 2);
      const [x0, y0] = pt(a0, rm), [x1, y1] = pt(a1, rm);
      shapes += `<path data-part data-id="${esc(p.id || '')}" d="M${f1(x0)},${f1(y0)} A${rm},${rm} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${f1(x1)},${f1(y1)}" fill="none" stroke="${stroke}" stroke-width="${th}"/>`;
    }
    marks.push({ i, mid, share: p.amount / sum });
    a += sweep;
  });
  let badges = '', lines = '';
  if (big && sum > 0) {
    for (const { i, tier } of badged(parts)) {
      const p = parts[i], m = marks[i], d = STEM[tier];
      const [x0, y0] = pt(m.mid, R), [x1, y1] = pt(m.mid, R + d - 15), [px, py] = pt(m.mid, R + d), [tx, ty] = pt(m.mid, R + d + 26);
      lines += `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" stroke="var(--${p.tint || 'c0'})" stroke-width="1.5"/>`;
      const at = (/** @type {number} */ x, /** @type {number} */ y) => `left:${((x / W) * 100).toFixed(2)}%;top:${((y / H) * 100).toFixed(2)}%`;
      badges += `<span class="rp-badge" data-badge="${esc(p.id || '')}" style="${at(px, py)}">${p.cat ? chip(p.cat, 'sm') : `<span class="pill sm acc">${icon(p.id === '~virements' ? 'arrows-left-right' : 'tag')}</span>`}</span>`
        + `<span class="rp-pct" style="${at(tx, ty)}">${pct[i]} %</span>`;
    }
  }
  const ring = sum > 0 ? shapes : `<circle cx="${cx}" cy="${cy}" r="${rm}" fill="none" stroke="var(--rule)" stroke-width="${th}"/>`;
  const label = sum > 0 ? parts.map((p, i) => `${p.name} ${pct[i]} %`).join(', ') : 'Aucune opération';
  return `<div class="rp-donut${big ? ' big' : ''}" role="img" aria-label="${esc(label)}">
    <svg viewBox="0 0 ${W} ${H}" aria-hidden="true" data-donut>${lines}${ring}</svg>${badges}${big ? `<div class="rp-mid"><span>Total</span><b>${esc(money(total, { cur }))}</b></div>` : ''}</div>`;
}

// la longueur des tiges du grand anneau (à partir du bord extérieur, R = 84) : courte, puis longue quand la courte est prise
const STEM = [36, 66];

/**
 * Les parts qui portent leur icône sur le grand anneau (2026-11-28, avec l'utilisateur : la règle ne dépend que de la
 * taille) : de la plus grosse à la plus petite, chacune sur une tige courte, sinon longue si la courte est trop près d'une
 * autre pastille (la longue ne va pas sur les côtés : elle sortirait du dessin) ; dès qu'une ne tient nulle part, ou pèse
 * moins de 4 %, elle et toutes les plus petites se listent sous l'anneau (report.js). Jamais une grosse en bas et une plus
 * petite sur l'anneau.
 * @param {Part[]} parts @returns {{ i: number, tier: number }[]} leurs rangs et leur tige (0 courte, 1 longue), dans l'ordre
 */
export function badged(parts) {
  const sum = parts.reduce((s, p) => s + p.amount, 0);
  if (!(sum > 0)) return [];
  const pct = percents(parts.map(p => p.amount));
  let a = 0;
  const marks = parts.map((p, i) => { const sweep = (p.amount / sum) * 2 * Math.PI, m = { i, mid: a + sweep / 2, share: p.amount / sum }; a += sweep; return m; });
  const apart = (/** @type {number} */ x, /** @type {number} */ y) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y)));
  // l'écart d'angle minimal entre deux pastilles : même tige (courte, longue), tiges différentes
  const NEED = [[0.34, 0.22], [0.22, 0.27]];
  const kept = /** @type {{ i: number, tier: number }[]} */ ([]);
  for (const m of [...marks].sort((x, y) => y.share - x.share)) {
    if (m.share < 0.04 || pct[m.i] < 1) break;
    const fits = (/** @type {number} */ tier) => (tier === 0 || Math.abs(Math.sin(m.mid)) <= 0.8)
      && kept.every(k => apart(marks[k.i].mid, m.mid) >= NEED[tier][k.tier]);
    const tier = fits(0) ? 0 : fits(1) ? 1 : -1;
    if (tier < 0) break;
    kept.push({ i: m.i, tier });
  }
  return kept.sort((x, y) => x.i - y.i);
}

/**
 * Des barres par sous-période : up seul pour un graphique simple ; avec down, les deux côte à côte au-dessus de zéro (entrées
 * en vert, sorties en rouge, collées : 2026-11-28, avec l'utilisateur, plus lisible que les sorties sous la ligne). Une ligne
 * de grille et son montant court tous les pas de l'axe ; les noms des périodes dessous (penchés au-delà de 7).
 * Chaque sous-période se touche (data-i) ; sel : celle qu'on lit, les autres pâlissent. upN / downN : d'habitude (2026-11-28,
 * avec l'utilisateur) : le squelette de la barre en pointillés neutres, sans couleur, sur chaque sous-période.
 * cls : la couleur d'une barre seule (un mois de budget dépassé) ; min : la largeur minimale d'une sous-période ; sub : une
 * deuxième ligne sous son nom (l'année sous la première barre de chacune) ; now : la période en cours, son nom plus lumineux.
 * @param {{ short: string, up: number, down?: number, upN?: number|null, downN?: number|null, cls?: string, sub?: string, now?: boolean }[]} items @param {{ cur?: string, upCls?: string, downCls?: string, sel?: number|null, min?: number }} [o]
 */
export function barsHTML(items, { cur = undefined, upCls = 'gain', downCls = 'loss', sel = null, min = 46 } = {}) {
  // une largeur minimale par sous-période (2026-11-28, avec l'utilisateur : sur « Tout », tout se serrait, illisible) : au-delà,
  // le dessin défile à l'horizontale et l'axe des montants reste en place à gauche
  const two = items.some(x => x.sub);
  const W = 320, L = 44, top = 8, plotH = 150, H = top + plotH + 26 + (two ? 14 : 0), MIN = min; // MIN : « 02/11 » et un blanc de chaque côté
  const pair = items.some(x => x.down !== undefined);
  const { step, hi, lo } = axisFor(Math.max(0, ...items.map(x => Math.max(x.up, x.down || 0, x.upN || 0, x.downN || 0))), 0);
  const slot = Math.max(MIN, (W - L) / Math.max(1, items.length)), PW = slot * Math.max(1, items.length);
  const unit = plotH / (hi + lo), y0 = top + hi * unit, bw = Math.min(slot * (pair ? 0.38 : 0.62), pair ? 20 : 40);
  let ax = '', g = '';
  for (let v = -lo; v <= hi; v += step) {
    const y = y0 - v * unit;
    ax += `<text class="ax" x="${L - 6}" y="${f1(y + 4)}" text-anchor="end">${esc(v === 0 ? '0' : moneyShort(v, { cur }).replace(/\s*(F|FCFA)$/, ''))}</text>`;
    g += `<line class="${v === 0 ? 'zero' : 'grid'}" x1="0" x2="${f1(PW)}" y1="${f1(y)}" y2="${f1(y)}"/>`;
  }
  let bars = '', names = '';
  items.forEach((x, i) => {
    const cx = slot * (i + 0.5), dim = sel !== null && sel !== i ? ' dim' : '';
    const bar = (/** @type {number} */ v, /** @type {string} */ c, /** @type {number} */ x0) => (v > 0
      ? `<rect class="${c}${dim}" data-bar x="${f1(x0)}" y="${f1(y0 - v * unit)}" width="${f1(bw)}" height="${f1(Math.max(1.5, v * unit))}" rx="2"/>` : '');
    // d'habitude : le squelette de la barre en pointillés neutres, de zéro à son niveau, sur chaque sous-période
    const usual = (/** @type {number|null|undefined} */ n, /** @type {number} */ x0) => (n && n > 0
      ? `<rect class="usual${dim}" x="${f1(x0 + 0.75)}" y="${f1(y0 - n * unit + 0.75)}" width="${f1(bw - 1.5)}" height="${f1(Math.max(0, n * unit - 0.75))}" rx="2"/>` : '');
    bars += pair ? bar(x.up, upCls, cx - bw) + bar(x.down || 0, downCls, cx) + usual(x.upN, cx - bw) + usual(x.downN, cx)
      : bar(x.up, x.cls || upCls, cx - bw / 2) + usual(x.upN, cx - bw / 2);
    bars += `<rect class="hit" data-i="${i}" x="${f1(slot * i)}" y="0" width="${f1(slot)}" height="${H}"/>`;
    names += `<text class="ax${sel === i ? ' on' : ''}${x.now ? ' now' : ''}" x="${f1(cx)}" y="${top + plotH + 16}" text-anchor="middle">${esc(x.short)}</text>`;
    // la dernière barre : l'année calée à droite, sinon elle sort du dessin
    if (x.sub) names += i === items.length - 1 ? `<text class="ax" x="${f1(slot * (i + 1) - 2)}" y="${top + plotH + 31}" text-anchor="end">${esc(x.sub)}</text>`
      : `<text class="ax" x="${f1(slot * i + 2)}" y="${top + plotH + 31}" text-anchor="start">${esc(x.sub)}</text>`;
  });
  // les deux dessins à la même échelle : l'axe prend L/W de la largeur, le dessin PW/(W-L) du reste
  return `<div class="rp-bars" aria-hidden="true" data-bars><svg class="rp-axis-y" viewBox="0 0 ${L} ${H}" style="flex-basis:${f1((L / W) * 100)}%">${ax}</svg>
    <div class="rp-scroll" data-scroll><svg viewBox="0 0 ${f1(PW)} ${H}" style="width:${f1((PW / (W - L)) * 100)}%">${g}${bars}${names}</svg></div></div>`;
}
