// Le film d'un geste (Apprendre, 2026-12-23, avec l'utilisateur) : le téléphone entier, un doigt qui va d'un bouton à
// l'autre et touche, une image par toucher (assets/learn, faites par tools/learn-shots.mjs). Il joue tant qu'on le voit et
// reprend du début ; il s'arrête quand la page change.
import { FILMS, SIZE } from '../assets/learn/films.js';
import { $ } from '../core/ui.js';

const wait = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));

/** Le téléphone, sur sa première image (sa taille vient de sa hauteur, ou de sa largeur). @param {string} id */
export const filmHTML = id => `<span class="film" data-film="${id}" aria-hidden="true"><img src="assets/learn/${id}-0.webp" alt="" class="on"><i class="film-dot off"></i></span>`;

/** Ce que montre le film, en une phrase (pour qui ne le voit pas). @param {string} id */
export const filmSay = id => (FILMS[id] || []).map(s => s.say).filter((s, i, a) => s !== a[i - 1]).join(', puis ');

/**
 * Joue le film posé par filmHTML. caption : appelée à chaque toucher avec sa légende, puis avec '' sur la dernière image.
 * @param {HTMLElement} host @param {(say: string) => void} [caption]
 */
export function playFilm(host, caption = () => {}) {
  const id = /** @type {string} */ (host.dataset.film), shots = FILMS[id];
  if (!shots) return;
  const dot = /** @type {HTMLElement} */ ($('.film-dot', host));
  let run = 0;
  const frames = [$('img', host)];
  const load = () => {
    for (let i = frames.length; i <= shots.length; i++) {
      const im = document.createElement('img');
      im.alt = ''; im.src = `assets/learn/${id}-${i}.webp`;
      dot.before(im); frames.push(im);
    }
  };
  const show = (/** @type {number} */ i) => {
    frames.forEach((f, k) => f.classList.toggle('on', k === i));
    host.classList.toggle('up', !!shots[i - 1]?.up);
  };
  async function play() {
    const me = ++run, on = () => me === run && host.isConnected;
    load();
    while (on()) {
      show(0); dot.classList.add('off');
      caption(shots[0].say);
      await wait(500);
      for (let i = 0; i < shots.length; i++) {
        if (!on()) return;
        const { box: [x, y, w, h], say, key } = shots[i], prev = shots[i - 1];
        caption(say);
        const left = `${(x + w / 2) / SIZE[0] * 100}%`, top = `${(y + h / 2) / SIZE[1] * 100}%`;
        const same = dot.style.left === left && dot.style.top === top && i > 0;
        dot.style.left = left; dot.style.top = top;
        dot.classList.remove('off');
        await wait(same ? 160 : key && prev?.key ? 440 : 900);
        if (!on()) return;
        dot.classList.add('tap');
        const rip = document.createElement('i');
        rip.className = 'film-rip'; rip.style.left = left; rip.style.top = top;
        host.append(rip); setTimeout(() => rip.remove(), 520);
        await wait(150); show(i + 1);
        await wait(130); dot.classList.remove('tap');
        await wait(key ? 110 : 620);
      }
      if (!on()) return;
      caption(''); dot.classList.add('off');
      await wait(2600);
    }
  }
  new IntersectionObserver((es, io) => {
    if (!host.isConnected) { io.disconnect(); run++; return; }
    if (es[es.length - 1].isIntersecting) play(); else run++;
  }, { threshold: 0.2 }).observe(host);
}
