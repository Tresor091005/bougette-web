// Apprendre (2026-12-14, avec l'utilisateur ; prototype, leçons 1 à 3) : le chemin des leçons, cochées une à une ; une
// leçon, ce sont des cartes qu'on fait glisser (une image, deux ou trois phrases), un défi « À toi » et une question tirée
// de la vraie vie, avec sa réponse expliquée. Le défi se fait dans l'espace d'exercice (store.enterPractice) : l'app
// passe dessus, une barre en haut dit quoi faire, et le défi se coche tout seul quand le geste est fait. Quitter ou
// réussir ramène l'espace de l'utilisateur, tel qu'il était. Pas de pièces ni de points : la récompense, c'est la leçon
// cochée et le défi réussi.
import { icon } from '../core/icons.js';
import { buzz, toast, $, $$, onSwipe, shake, closeAllSheets } from '../core/ui.js';
import { topbarHTML, wireBack } from './parts.js';
import { LESSONS, lessonOf, practiceCommands } from '../domain/lessons.js';
import { pref, enterPractice, leavePractice, inPractice, transactions, subscribe } from '../core/store.js';
import { today } from '../core/format.js';
import { pauseCloud, resumeCloud } from '../core/cloud.js';
import { pauseCopies, resumeCopies } from '../core/backup.js';

/** @typedef {import('../domain/lessons.js').Lesson} Lesson */
/** @typedef {import('../domain/lessons.js').Step} Step */

/** @returns {string[]} */
const learned = () => pref('learned') || [];
/** @param {string} id */
const markLearned = id => { const l = learned(); if (!l.includes(id)) pref('learned', [...l, id]); };
/** La leçon ouverte et son étape, lues dans l'adresse (#/apprendre/lecon?id=noter&s=2). */
function where() {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  return { id: q.get('id') || '', s: Math.max(0, Number(q.get('s')) || 0) };
}
const lessonHash = (/** @type {string} */ id, /** @type {number} */ s) => `#/apprendre/lecon?id=${id}&s=${s}`;

/** Le chemin : chaque leçon, cochée une fois finie ; la suivante à faire en avant. */
export const pathScreen = {
  /** @param {HTMLElement} app @param {{ back: (f?: string) => void, go: (h: string, o?: any) => void }} ctx */
  render(app, { back, go }) {
    const done = learned();
    const next = LESSONS.findIndex(l => !done.includes(l.id));
    app.innerHTML = `<div class="screen settings no-tabs learn-screen">
      ${topbarHTML({ title: 'Apprendre' })}
      <div class="ln-hero"><p class="ln-count">${done.length} / ${LESSONS.length} leçons</p>
        <p>Des leçons de deux minutes. Chacune finit par un défi, à faire pour de vrai dans un espace d’exercice : tes données ne bougent pas.</p></div>
      <ol class="ln-path">${LESSONS.map((l, i) => {
        const ok = done.includes(l.id), now = i === next;
        return `<li class="ln-node${ok ? ' done' : ''}${now ? ' now' : ''}${i % 2 ? ' right' : ''}">
          <button type="button" class="ln-tile" data-lesson="${l.id}" aria-label="Leçon ${i + 1} : ${l.title}">${icon(l.icon)}</button>
          <div class="ln-label"><span class="ln-num">Leçon ${i + 1}${ok ? icon('check-circle', 'ln-ok') : ''}</span><b>${l.title}</b><span class="ln-lead">${l.lead}</span></div>
        </li>`;
      }).join('')}</ol>
      <p class="ln-soon">D’autres leçons arrivent : programmer, mettre de côté, le budget…</p>
    </div>`;
    wireBack(app, () => back('#/reglages/a-propos'));
    $$('[data-lesson]', app).forEach(b => (/** @type {HTMLElement} */ (b).onclick = () => { buzz(6); go(lessonHash(/** @type {string} */ (/** @type {HTMLElement} */ (b).dataset.lesson), 0)); }));
  },
};

/** Une leçon : ses étapes une à une, la barre de progression en haut. */
export const lessonScreen = {
  /** @param {HTMLElement} app @param {{ back: (f?: string) => void, go: (h: string, o?: any) => void }} ctx */
  render(app, { back, go }) {
    const { id, s } = where();
    const L = lessonOf(id);
    if (!L) { go('#/apprendre', { replace: true }); return; }
    const n = L.steps.length;
    const i = Math.min(s, n);
    const to = (/** @type {number} */ k) => go(lessonHash(L.id, k), { replace: true });
    if (i >= n) { paintEnd(app, L, () => back('#/apprendre')); return; }
    const step = L.steps[i];
    app.innerHTML = `<div class="screen no-tabs lesson-screen">
      <div class="ln-top"><button type="button" class="iconbtn" data-close aria-label="Fermer la leçon">${icon('x')}</button>
        <div class="ln-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${i + 1}"><i style="width:${Math.round(((i + 1) / n) * 100)}%"></i></div>
        <span class="ln-step">${i + 1}/${n}</span></div>
      <div class="ln-body" data-body>${stepHTML(step)}</div>
      <div class="ln-foot" data-foot></div>
    </div>`;
    $('[data-close]', app).onclick = () => { buzz(6); back('#/apprendre'); };
    const foot = /** @type {HTMLElement} */ ($('[data-foot]', app));
    const next = () => { buzz(6); to(i + 1); };
    if (step.kind === 'card') {
      foot.innerHTML = `${i ? `<button type="button" class="btn secondary" data-prev aria-label="Carte précédente">${icon('caret-left')}</button>` : ''}<button type="button" class="btn primary" data-next>Continuer</button>`;
      $('[data-next]', foot).onclick = next;
      if (i) $('[data-prev]', foot).onclick = () => { buzz(6); to(i - 1); };
      onSwipe(/** @type {HTMLElement} */ ($('[data-body]', app)), { left: next, right: () => { if (i) to(i - 1); } });
    } else if (step.kind === 'quiz') wireQuiz(app, foot, step, next);
    else {
      foot.innerHTML = `<button type="button" class="btn secondary" data-skip>Plus tard</button><button type="button" class="btn primary" data-try>${icon('hand-pointing')} Essayer</button>`;
      $('[data-skip]', foot).onclick = next;
      $('[data-try]', foot).onclick = () => { buzz(8); startTry(L, i, go); };
    }
    // une image pas encore faite : la grande icône à la place
    $$('img[data-shot]', app).forEach(im => (/** @type {HTMLImageElement} */ (im).onerror = () => im.closest('.ln-media')?.classList.add('no-shot')));
  },
};

/** @param {Step} step */
function stepHTML(step) {
  if (step.kind === 'quiz') return `<h2 class="ln-ask">${step.ask}</h2>
    <div class="ln-choices">${step.choices.map((c, k) => `<button type="button" class="ln-choice" data-choice="${k}">${c}</button>`).join('')}</div>
    <div class="ln-why" data-why hidden></div>`;
  const media = step.kind === 'card' && step.shot
    ? `<div class="ln-media"><img data-shot src="assets/learn/${step.shot}.webp" alt=""><span class="ln-badge">${icon(step.icon || 'info')}</span></div>`
    : `<div class="ln-media no-shot"><span class="ln-badge">${icon(step.kind === 'try' ? 'hand-pointing' : step.icon || 'info')}</span></div>`;
  return `${media}<h2 class="ln-title">${step.title}</h2><div class="ln-text">${step.html}</div>`;
}

/** @param {HTMLElement} app @param {HTMLElement} foot @param {import('../domain/lessons.js').Quiz} q @param {() => void} next */
function wireQuiz(app, foot, q, next) {
  let pick = -1, checked = false;
  foot.innerHTML = '<button type="button" class="btn primary" data-check disabled>Vérifier</button>';
  const btn = /** @type {HTMLButtonElement} */ ($('[data-check]', foot));
  const choices = /** @type {HTMLElement[]} */ ($$('[data-choice]', app));
  choices.forEach(c => (c.onclick = () => {
    if (checked) return;
    buzz(6);
    pick = Number(c.dataset.choice);
    choices.forEach(x => x.classList.toggle('on', x === c));
    btn.disabled = false;
  }));
  btn.onclick = () => {
    if (!checked) {
      checked = true;
      const ok = pick === q.right;
      choices.forEach((x, k) => { x.classList.remove('on'); x.classList.toggle('right', k === q.right); x.classList.toggle('wrong', k === pick && !ok); /** @type {HTMLButtonElement} */ (x).disabled = true; });
      const why = /** @type {HTMLElement} */ ($('[data-why]', app));
      why.className = `ln-why ${ok ? 'good' : 'bad'}`;
      why.innerHTML = `<b>${ok ? 'Bien vu.' : 'Pas tout à fait.'}</b> ${q.why}`;
      why.hidden = false;
      if (ok) buzz(15); else shake(/** @type {HTMLElement} */ (choices[pick]));
      btn.textContent = 'Continuer';
      return;
    }
    next();
  };
}

/** La fin d'une leçon : cochée, et la suivante proposée. @param {HTMLElement} app @param {Lesson} L @param {() => void} close */
function paintEnd(app, L, close) {
  markLearned(L.id);
  const k = LESSONS.indexOf(L), after = LESSONS[k + 1];
  app.innerHTML = `<div class="screen no-tabs lesson-screen ln-end">
    <div class="ln-body"><div class="ln-media no-shot win"><span class="ln-badge">${icon('flag-checkered')}</span></div>
      <h2 class="ln-title">Leçon ${k + 1} finie</h2><div class="ln-text"><p>${L.title} : c’est acquis.</p>${after ? `<p>La suite : <b>${after.title}</b>.</p>` : '<p>Tu as fait toutes les leçons pour l’instant.</p>'}</div></div>
    <div class="ln-foot"><button type="button" class="btn secondary" data-close>Le chemin</button>${after ? '<button type="button" class="btn primary" data-after>Leçon suivante</button>' : ''}</div>
  </div>`;
  buzz(20);
  $('[data-close]', app).onclick = () => { buzz(6); close(); };
  if (after) $('[data-after]', app).onclick = () => { buzz(6); location.replace(lessonHash(after.id, 0)); };
}

// --- le défi, dans l'espace d'exercice ---
/** @type {{ L: Lesson, i: number, go: (h: string, o?: any) => void, off: () => void, bar: HTMLElement, won: boolean } | null} */
let trying = null;

/** @param {Lesson} L @param {number} i @param {(h: string, o?: any) => void} go */
async function startTry(L, i, go) {
  const step = /** @type {import('../domain/lessons.js').Try} */ (L.steps[i]);
  try {
    // la synchro et les copies de l'espace de l'utilisateur s'arrêtent le temps du défi
    await pauseCloud();
    await pauseCopies();
    await enterPractice(practiceCommands(today()));
  } catch (e) {
    console.error(e);
    resumeCopies(); resumeCloud();
    toast('L’espace d’exercice n’a pas pu s’ouvrir.');
    return;
  }
  const before = new Map(transactions().map(t => [t.id, t]));
  const bar = document.createElement('div');
  bar.className = 'ln-coach';
  bar.innerHTML = `<span class="ln-coach-ic">${icon('hand-pointing')}</span><div class="ln-coach-t"><b>Exercice</b><span>${step.goal}</span></div>
    <button type="button" class="btn secondary sm" data-quit>Quitter</button>`;
  document.body.appendChild(bar);
  const off = subscribe(() => {
    if (!trying || trying.won || !step.done(transactions(), before)) return;
    trying.won = true;
    buzz(25);
    bar.classList.add('won');
    bar.innerHTML = `<span class="ln-coach-ic">${icon('check-circle')}</span><div class="ln-coach-t"><b>Réussi</b><span>${step.won}</span></div>
      <button type="button" class="btn primary sm" data-quit>Continuer</button>`;
    wireQuit();
  });
  trying = { L, i, go, off, bar, won: false };
  const wireQuit = () => { /** @type {HTMLElement} */ ($('[data-quit]', bar)).onclick = () => { buzz(6); endTry(); }; };
  wireQuit();
  go('#/', { replace: true });
}

/** Sortir du défi (réussi : à l'étape suivante ; sinon : de nouveau au défi). Appelée aussi par Retour sur l'accueil. */
export async function endTry() {
  if (!trying) return;
  const { L, i, go, off, bar, won } = trying;
  trying = null;
  off();
  closeAllSheets({ silent: true });
  bar.remove();
  await leavePractice();
  resumeCopies();
  resumeCloud();
  go(lessonHash(L.id, won ? i + 1 : i), { replace: true });
}
export const trialOpen = () => !!trying && inPractice();
