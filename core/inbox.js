// Messages de l'app (cloche de l'accueil, ROADMAP 1b, 2026-11-09) : ce que Bougette a besoin de te dire — un problème
// d'intégrité, un changement de la synchro à revoir, de l'argent à répartir… Notifications DANS l'app seulement (pas de notification
// Android, étape 5). Un message a une clé : un nouveau message de même clé remplace l'ancien ; « résoudre » une clé le
// retire (le problème a disparu). Rangés dans les préférences d'interface du téléphone, pas dans le journal.
// On peut aussi les supprimer soi-même (2026-12-23, avec l'utilisateur), un par un ou tous, sauf des données abîmées :
// ce message-là part quand elles sont réparées.
import { pref } from './store.js';

/** @typedef {{ key: string, kind: 'error'|'warn'|'info'|'ok', title: string, body: string, action?: { label: string, id: string }, at: string, read: boolean }} Message */

const MAX = 20;
/** @type {Set<() => void>} */
const listeners = new Set();
const changed = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });

/** @returns {Message[]} les plus récents d'abord */
export const messages = () => /** @type {Message[]} */ (pref('inbox') || []);
export const unread = () => messages().filter(m => !m.read).length;
/** @param {() => void} fn */
export function onInbox(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** Les messages supprimés à la main, par clé : quand. @returns {Record<string, string>} */
const removed = () => /** @type {Record<string, string>} */ (pref('inboxRemoved') || {});
/** @param {string[]} keys */
function forgetRemoved(keys) {
  const r = removed();
  if (!keys.some(k => k in r)) return;
  pref('inboxRemoved', Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k))));
}

/**
 * Ajoute (ou remplace) un message. every : délai minimal (ms) avant de répéter un message de même clé déjà là. again :
 * pour un message redit à chaque vérification (la synchro en pause), le délai (ms) avant de le redire une fois supprimé.
 * @param {Omit<Message, 'at'|'read'>} m @param {{ every?: number, again?: number, now?: Date }} [o]
 */
export function notify(m, { every = 0, again = 0, now = new Date() } = {}) {
  const list = messages();
  const old = list.find(x => x.key === m.key);
  if (old && every && now.getTime() - Date.parse(old.at) < every) return;
  if (!old && again && now.getTime() - Date.parse(removed()[m.key] || '') < again) return;
  forgetRemoved([m.key]);
  pref('inbox', [{ ...m, at: now.toISOString(), read: false }, ...list.filter(x => x.key !== m.key)].slice(0, MAX));
  changed();
}
/** Remplace toute la cloche, sans limite (les exemples de la page Développeur, core/inbox-samples.js). @param {Message[]} list */
export function putAll(list) { pref('inbox', list); changed(); }
/** Retire le message d'une clé (le problème a disparu). @param {string} key */
export function resolve(key) {
  forgetRemoved([key]); // réglé : s'il revient, c'est nouveau
  const list = messages();
  if (!list.some(x => x.key === key)) return;
  pref('inbox', list.filter(x => x.key !== key));
  changed();
}
/** Des données abîmées (core/backup.js) : on ne fait pas taire ce message, il part une fois réparées. @param {Message} m */
export const removable = m => !/^(sample-)?integrity/.test(m.key);
/** Supprime des messages à la main, pour de bon. @param {string[]} keys @param {Date} [now] */
export function remove(keys, now = new Date()) {
  const ids = messages().filter(m => keys.includes(m.key) && removable(m)).map(m => m.key);
  if (!ids.length) return;
  pref('inbox', messages().filter(m => !ids.includes(m.key)));
  // les 40 derniers suffisent : la plupart de ces clés ne reviennent jamais
  pref('inboxRemoved', Object.fromEntries([...Object.entries(removed()).filter(([k]) => !ids.includes(k)), ...ids.map(k => [k, now.toISOString()])].slice(-40)));
  changed();
}
export function markAllRead() {
  const list = messages();
  if (!list.some(x => !x.read)) return;
  pref('inbox', list.map(x => ({ ...x, read: true })));
  changed();
}
