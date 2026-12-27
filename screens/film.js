// Le film d'un geste (Apprendre, 2026-12-23 ; une vraie vidéo depuis le 2026-12-27, avec l'utilisateur) : l'app elle-même, filmée
// pendant qu'un doigt fait le geste (tools/learn-films.mjs). Les consignes sont dans l'image, à côté du bouton à toucher : on lit
// et on regarde au même endroit, sans son. Il joue tant qu'on le voit et reprend du début. Sa première image est là avant lui.
// Il attend un toucher s'il ne peut pas partir seul (iPhone en économie d'énergie, pas de réseau) ou si le téléphone réduit les
// animations.
import { FILMS } from '../assets/learn/films.js';
import { $, reducedMotion } from '../core/ui.js';

/** Le téléphone, sur sa première image (sa taille vient de sa hauteur, ou de sa largeur). @param {string} id */
export const filmHTML = id => `<span class="film" data-film="${id}" aria-hidden="true"><img src="assets/learn/${id}.webp" alt=""><video muted playsinline disablepictureinpicture tabindex="-1"></video></span>`;

/** Ce que montre le film, en une phrase (pour qui ne le voit pas). @param {string} id */
export const filmSay = id => (FILMS[id]?.say || []).join(', puis ');

/** Les films déjà lus : en mémoire, pour qu'ils jouent partout de la même façon (l'app, la version web hors ligne). @type {Map<string, Promise<string>>} */
const reels = new Map();
const reel = (/** @type {string} */ id) => {
  let r = reels.get(id);
  if (!r) {
    r = fetch(`assets/learn/${id}.mp4`).then(a => { if (!a.ok) throw new Error(`film ${id} : ${a.status}`); return a.blob(); }).then(b => URL.createObjectURL(b));
    r.catch(() => reels.delete(id));
    reels.set(id, r);
  }
  return r;
};

/**
 * Joue le film posé par filmHTML. onHold : appelée quand il s'arrête (vrai) ou repart (faux) ; arrêté, un toucher le lance.
 * @param {HTMLElement} host @param {(held: boolean) => void} [onHold]
 * @returns {{ toggle: () => void }} toggle : l'arrêter ou le lancer
 */
export function playFilm(host, onHold = () => {}) {
  const id = /** @type {string} */ (host.dataset.film), v = /** @type {HTMLVideoElement} */ ($('video', host));
  let held = false, visible = false;
  const run = async () => {
    if (held || !visible || !host.isConnected) return;
    try {
      if (!v.src) v.src = await reel(id);
      v.muted = true;
      if (!held && visible) await v.play();
    } catch (e) {
      if (/** @type {Error} */ (e).name !== 'AbortError') { console.warn(e); hold(true); }
    }
  };
  const hold = (/** @type {boolean} */ yes) => { held = yes; onHold(yes); if (yes) v.pause(); else run(); };
  v.onplaying = () => host.classList.add('on');
  // la fin s'efface sur la première image, et le film reprend
  v.onended = () => { host.classList.remove('on'); setTimeout(() => { v.currentTime = 0; run(); }, 350); };
  if (reducedMotion()) hold(true);
  new IntersectionObserver((es, io) => {
    visible = host.isConnected && es[es.length - 1].isIntersecting;
    if (!host.isConnected) io.disconnect();
    if (visible) run(); else v.pause();
  }, { threshold: 0.2 }).observe(host);
  return { toggle: () => hold(!held) };
}
