// Premier lancement (D10) : quatre écrans. Bienvenue (l'icône D12, « Ton argent, au franc près. », « Continuer avec Google »
// D21), puis — Google lié ou sans compte — « Où est ton argent ? » (le premier portefeuille), « Tu reçois un revenu
// régulier ? » (une rentrée programmée et le début du mois), « C'est prêt ». (2026-12-01, avec l'utilisateur ; avant :
// un seul écran, puis l'accueil vide.) Un compte Google qui ramène ses données : l'espace prend les siennes, pas de
// nouveaux écrans. Rien n'est écrit avant « C'est parti » (ou « Passer ») : revenir en arrière ne crée jamais de
// doublon, et quitter en route ne laisse rien. La monnaie se demande avec le premier portefeuille (2027-01-02, avec
// l'utilisateur ; avant, on la supposait) : c'est la sienne, et la monnaie principale de l'espace.
import { finishOnboarding, addAccount, nameProblem, categories, createDue, setSettings, settings } from '../core/store.js';
import { logo, icon } from '../core/icons.js';
import { wordmark } from '../core/wordmark.js';
import { buzz, toast, confirmSheet, promptSheet, openSheet, seg, wireSeg, shake, $, $$ } from '../core/ui.js';
import { googleAvailable, account } from '../core/google.js';
import { linkAccount } from '../core/cloud.js';
import { isDemo } from '../core/spaces.js';
import { money, esc, today, currencyOf } from '../core/format.js';
import { monthStartLabel, salaryOf } from '../domain/month-start.js';
import { pickCurrency, pickMonthStart } from './pickers.js';
import { askIdentity } from './lock.js';
import { amountSheet } from './amount-sheet.js';
import { fieldHTML, rowHTML, sheetHead, topbarHTML, wireBack } from './parts.js';

/** L'étape affichée (0 Bienvenue, 1 portefeuille, 2 revenu, 3 prêt) : Retour (Android) recule d'une étape. */
let step = 0;
/** @type {(() => void)|null} */
let prev = null;


export function render(app, ctx) {
  step = 0; prev = null;
  // ce qui se décide en chemin, écrit à la fin (commit)
  const f = {
    // « Espèces » et 0 d'avance (2026-12-01, avec l'utilisateur : on peut continuer tout de suite)
    cur: settings().currency, name: 'Espèces', balance: 0, walletId: /** @type {string|null} */ (null),
    regular: true, day: /** @type {number|string|null} */ (null), amount: 0, dueDone: false,
  };
  const home = () => { buzz(12); ctx.go('#/', { replace: true }); };

  /** Écrit ce qui a été décidé, une seule fois chacun (un nouvel essai après une erreur ne double rien), puis l'accueil. */
  const commit = async (/** @type {boolean} */ withDue) => {
    if (!f.walletId) {
      // le portefeuille de la fiche (addAccount : la commande wallet.create), type courant par défaut, monnaie principale
      if (f.cur !== settings().currency && !(await setSettings({ currency: f.cur }))) return false;
      const w = await addAccount({ name: f.name, kind: 'cash', balance: f.balance, currency: f.cur });
      if (!w) return false;
      f.walletId = w.id;
    }
    if (withDue && !f.dueDone) {
      const cats = categories('income');
      const cat = cats.find(c => c.name === 'Salaire') || cats[0];
      const sal = salaryOf(/** @type {number|string} */ (f.day), today());
      const made = await createDue({ kind: 'income', amount: f.amount, accountId: f.walletId, categoryId: cat ? cat.id : null, note: 'Salaire',
        start: sal.start, every: 'month', interval: 1, ...(sal.by ? { by: sal.by } : {}) });
      if (!made) return false;
      f.dueDone = true;
      // le mois commence le jour de la paie (le réglage de Moi › Début du mois)
      if (!(await setSettings({ monthStart: f.day }))) return false;
    }
    return await finishOnboarding();
  };

  // --- 1. Bienvenue ---
  const welcome = () => {
    step = 0; prev = null;
    // Google d'abord (2026-11-23, avec l'utilisateur : l'inverse d'avant) : « Continuer avec Google » lie le compte, retrouve
    // ses données s'il en a, sinon commence à neuf avec la sauvegarde en place ; « Commencer sans compte » reste possible,
    // en lien discret (les données restent sur l'appareil, le compte se lie plus tard dans Moi). Sans Google possible ici
    // (la Démo, un appareil déjà lié, un navigateur sans client), le seul bouton « Commencer ».
    const google = googleAvailable() && !isDemo() && !account();
    app.innerHTML = `<div class="screen no-tabs onboarding ob-0"><div class="ob-welcome">
      <div class="ob-illu">${logo()}</div>
      <h1 class="ob-brand">${wordmark()}</h1>
      <p class="ob-lead">Ton argent, au franc près.<br>Vois où il va, décide où il ira.</p>
      <div class="ob-foot">${google
        ? `<button class="btn primary" data-google>Continuer avec Google</button>
          <button class="link ob-alone" data-go>Commencer sans compte</button>`
        : '<button class="btn primary" data-go>Commencer</button>'}</div>
    </div></div>`;
    const go = /** @type {HTMLButtonElement} */ ($('[data-go]', app));
    go.onclick = async () => {
      go.disabled = true;
      if (google) {
        const ok = await confirmSheet({ title: 'Commencer sans compte ?', text: 'Tes données resteront seulement sur cet appareil : si tu le perds, elles sont perdues. Tu pourras lier un compte Google plus tard, dans Moi.', yes: 'Commencer sans compte', cancel: 'Retour' });
        if (!ok) { go.disabled = false; return; }
      }
      wallet();
    };
    // le compte lié : un compte qui a déjà des données les ramène (l'espace, encore vierge, prend le sien et l'accueil
    // s'ouvre dessus) ; un compte vide : on continue ici (le premier portefeuille), la sauvegarde est en place. Dans le
    // navigateur : départ vers Google, la suite au retour (bougette:linked).
    const after = async (/** @type {{ ok: boolean, error?: string }} */ r) => {
      if (!location.hash.includes('bienvenue')) return; // ses données sont revenues : l'accueil est déjà là
      if (r.ok) { toast('Compte Google lié'); wallet(); }
      else if (r.error) toast(`Lié, mais pas encore synchronisé : ${r.error}`);
    };
    if (google) window.addEventListener('bougette:linked', e => { if (step === 0) after(/** @type {CustomEvent} */ (e).detail || { ok: false }); }, { once: true });
    const gg = /** @type {HTMLButtonElement|null} */ ($('[data-google]', app));
    if (gg) gg.onclick = async () => {
      buzz(8);
      if (navigator.onLine === false) { toast('Pas de connexion : commence sans compte, tu lieras ton compte plus tard dans Moi.'); return; }
      if (!(await askIdentity('Lier un compte Google'))) return;
      gg.disabled = true;
      try {
        const r = await linkAccount();
        if (r && !r.away) await after(r);
      } catch (e) { toast(/** @type {Error} */ (e).message || 'Liaison impossible.'); }
      gg.disabled = false;
    };
  };

  /** Un écran d'étape : retour en haut, titre, contenu, bas. @param {string} title @param {string} body @param {string} foot @param {() => void} back */
  const frame = (title, body, foot, back) => {
    prev = back;
    app.innerHTML = `<div class="screen no-tabs onboarding ob-step">
      ${topbarHTML({ title: '' })}
      <div class="ob-body"><h1 class="ob-title">${title}</h1>${body}</div>
      <div class="ob-foot">${foot}</div>
    </div>`;
    wireBack(app, () => { buzz(6); back(); });
  };
  /** L'erreur d'un champ : dite sous les champs, l'écran tremble. @param {string} msg */
  const fail = msg => { const e = $('[data-err]', app); if (e) e.innerHTML = `<span class="loss">${esc(msg)}</span>`; shake(/** @type {HTMLElement} */ ($('.ob-body', app))); buzz([10, 40, 10]); };
  const caret = icon('caret-right');

  // --- 2. Où est ton argent ? ---
  const wallet = () => {
    step = 1;
    const paint = () => {
      const named = !!f.name;
      $('[data-cur]', app).innerHTML = `<b>${esc(currencyOf(f.cur).name)}</b>${caret}`;
      $('[data-name]', app).innerHTML = `<b${named ? '' : ' class="muted"'}>${esc(named ? f.name : 'Ex. MTN MoMo, Espèces…')}</b>${caret}`;
      $('[data-bal]', app).innerHTML = `<b>${esc(money(f.balance, { cur: f.cur }))}</b>${caret}`;
    };
    frame('Où est ton argent ?',
      `${fieldHTML({ label: 'Ta monnaie', control: '<button type="button" class="field-btn" data-cur></button>' })}
      ${fieldHTML({ label: 'Nom', control: '<button type="button" class="field-btn" data-name></button>' })}
      ${fieldHTML({ label: 'Combien il y a dessus', control: '<button type="button" class="field-btn" data-bal></button>' })}
      <p class="ob-help">Tu en ajouteras d’autres quand tu veux.</p><div class="ob-err" data-err></div>`,
      '<button type="button" class="btn primary" data-next>Continuer</button>', welcome);
    paint();
    $('[data-cur]', app).onclick = async () => {
      buzz(6);
      const c = await pickCurrency({ current: f.cur, title: 'Ta monnaie' });
      if (!c || c === f.cur) return;
      // les montants déjà tapés gardent leur valeur (une monnaie avec ou sans centimes)
      const k = 10 ** (currencyOf(c).dec - currencyOf(f.cur).dec);
      f.balance = Math.round(f.balance * k); f.amount = Math.round(f.amount * k); f.cur = c; paint();
    };
    $('[data-name]', app).onclick = async () => {
      buzz(6);
      const v = await promptSheet({ title: 'Nom du portefeuille', value: f.name, placeholder: 'Ex. MTN MoMo, Espèces…', yes: 'Valider', max: 30,
        check: x => nameProblem(x) });
      if (v != null) { f.name = v.trim().replace(/\s+/g, ' '); $('[data-err]', app).innerHTML = ''; paint(); }
    };
    $('[data-bal]', app).onclick = async () => {
      buzz(6);
      const r = await amountSheet({ title: 'Solde de départ', question: 'Combien as-tu dessus aujourd’hui ?', value: f.balance, cur: f.cur, zero: true,
        button: v => (v ? `Partir de ${money(v, { cur: f.cur })}` : 'Partir de zéro') });
      if (r && 'amount' in r) { f.balance = r.amount; paint(); }
    };
    $('[data-next]', app).onclick = () => {
      if (!f.name) return fail('Donne un nom à ton portefeuille.');
      buzz(8); income();
    };
  };

  // --- 3. Tu reçois un revenu régulier ? ---
  const income = () => {
    step = 2;
    frame('Tu reçois un revenu régulier ?',
      `${seg([['yes', 'Oui'], ['irr', 'Irrégulier']], f.regular ? 'yes' : 'irr', 'ob-seg')}
      <div data-yes>
        ${fieldHTML({ label: 'Chaque mois le', control: '<button type="button" class="field-btn" data-day></button>' })}
        ${fieldHTML({ label: 'Combien', control: '<button type="button" class="field-btn" data-amt></button>' })}
        ${fieldHTML({ label: 'Sur', control: `<div class="field-btn" data-on><b>${esc(f.name)}</b></div>` })}
      </div>
      <p class="ob-help" data-irr hidden>Pas de souci : tu pourras programmer un revenu quand tu sauras.</p>
      <div class="ob-err" data-err></div>`,
      `<button type="button" class="btn primary" data-next>Continuer</button>
      <button type="button" class="link ob-alone" data-skip>Passer</button>`, wallet);
    const paint = () => {
      $('[data-yes]', app).hidden = !f.regular;
      $('[data-irr]', app).hidden = f.regular;
      $('[data-day]', app).innerHTML = `<b${f.day ? '' : ' class="muted"'}>${f.day ? esc(monthStartLabel(f.day)) : 'Choisir un jour'}</b>${caret}`;
      $('[data-amt]', app).innerHTML = `<b${f.amount ? '' : ' class="muted"'}>${f.amount ? esc(money(f.amount, { cur: f.cur })) : 'Indiquer le montant'}</b>${caret}`;
    };
    paint();
    wireSeg($('.ob-seg', app), v => { f.regular = v === 'yes'; $('[data-err]', app).innerHTML = ''; paint(); });
    $('[data-day]', app).onclick = async () => {
      buzz(6);
      const d = await pickMonthStart(f.day ?? 1);
      if (d) { f.day = d; $('[data-err]', app).innerHTML = ''; paint(); }
    };
    $('[data-amt]', app).onclick = async () => {
      buzz(6);
      const r = await amountSheet({ title: 'Ton revenu', question: 'Combien reçois-tu chaque mois ?', value: f.amount, cur: f.cur,
        button: v => `Recevoir ${money(v, { cur: f.cur })}` });
      if (r && 'amount' in r) { f.amount = r.amount; $('[data-err]', app).innerHTML = ''; paint(); }
    };
    $('[data-next]', app).onclick = () => {
      if (!f.regular) return ready(false);
      if (!f.day) return fail('Choisis le jour où tu es payé.');
      if (!f.amount) return fail('Indique combien tu reçois.');
      buzz(8); ready(true);
    };
    // Passer : on finit tout de suite, sans « C'est prêt » (le portefeuille est créé, rien n'est programmé)
    const skip = /** @type {HTMLButtonElement} */ ($('[data-skip]', app));
    skip.onclick = async () => {
      skip.disabled = true;
      try { if (await commit(false)) { home(); return; } } catch (e) { toast(/** @type {Error} */ (e).message || 'Impossible pour l’instant.'); }
      skip.disabled = false;
    };
  };

  // --- 4. C'est prêt ---
  /** @param {boolean} paid */
  const ready = paid => {
    step = 3;
    const ms = paid ? /** @type {number|string} */ (f.day) : 1;
    // « le 2 », « le 2e lundi », « le dernier jour ouvré » : les mots de Moi › Début du mois
    const when = monthStartLabel(ms).replace(/^Le /, 'le ');
    const say = paid
      ? [`Ton salaire arrive ${when} : il est programmé. Loyer, abonnements… se programment pareil, dans Plan.`,
        `Ton mois commence ${when}, le jour de ta paie. Tu le changes dans Moi.`]
      : ['Un revenu ou un paiement qui revient se programme dans Plan, quand tu sauras.',
        'Ton mois commence le 1er. Tu le changes dans Moi, par exemple le jour où tu es payé.'];
    frame('C’est prêt',
      `<div class="group plain ob-ready">
        ${rowHTML({ tag: 'div', pill: `<span class="pill acc">${icon('calendar-check')}</span>`, title: esc(say[0]), titleCls: 'wrap' })}
        ${rowHTML({ tag: 'div', pill: `<span class="pill acc">${icon('calendar-blank')}</span>`, title: esc(say[1]), titleCls: 'wrap' })}
      </div>`,
      '<button type="button" class="btn primary" data-go>C’est parti</button>', income);
    const go = /** @type {HTMLButtonElement} */ ($('[data-go]', app));
    go.onclick = async () => {
      go.disabled = true;
      try { if (await commit(paid)) { home(); return; } } catch (e) { toast(/** @type {Error} */ (e).message || 'Impossible pour l’instant.'); }
      go.disabled = false;
    };
  };

  welcome();
}

// Bouton retour Android : chaque écran revient au précédent ; Bienvenue : on laisse Android quitter l'app.
export const back = () => { if (step > 0 && prev) { prev(); return true; } return false; };
