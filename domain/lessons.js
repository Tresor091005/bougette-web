// Apprendre (2026-12-14, refait le 2026-12-23 avec l'utilisateur) : une leçon, c'est un geste, en une minute. Regarde (le film
// du geste, sur l'écran entier), À toi (le même geste, dans l'espace d'exercice), un tri de situations seulement là où on
// confond (« Ça va où ? »), puis pour de vrai, dans son carnet. L'espace d'exercice : un espace système, en mémoire,
// construit à chaque fois depuis les commandes ci-dessous (jamais la démo, jamais un espace de l'utilisateur), qu'on ne voit
// nulle part ailleurs et qui disparaît à la fin du geste.
// Pur : ni écran ni stockage. want dit ce que le geste doit donner ; screens/guide.js en déduit le prochain bouton à toucher,
// pour filmer (tools/learn-shots.mjs) et pour aider pendant « À toi » : le film et l'aide disent toujours la même chose.

/** @typedef {import('./commands.js').Command} Command */
/** @typedef {import('./queries.js').TxView} TxView */
/** @typedef {{ id: string, checkedAt?: string|null }} Wallet */
/** @typedef {{ txs: TxView[], before: Map<string, TxView>, wallets: Wallet[] }} Now ce qui est noté, ce qui l'était au début, les portefeuilles */
/**
 * Ce que le geste doit donner : dans la saisie (type, amount, from et to par leur nom, cat), sur la fiche (void : annuler).
 * @typedef {{ type?: 'expense'|'income'|'transfer', amount?: number, from?: { id: string, name: string }, to?: { id: string, name: string }, cat?: string, void?: boolean }} Want
 */
/** @typedef {{ on: string, say: string }} Start un bouton de la page (sélecteur), et ce qu'on en dit */
/** @typedef {{ text: string, icon: string, tint: string, to: 'expense'|'income'|'transfer', why: string }} Situation */
/**
 * @typedef {{ id: string, title: string, find: string, icon: string, tint: string, goal: string, start: Start[], want: Want,
 *   done: (n: Now) => boolean, end: string, won: string[], sort?: Situation[],
 *   real: { title: string, say: string, label: string, act: 'expense'|'income'|'transfer'|'journal'|'soldes' } }} Lesson
 *   goal : la consigne d'« À toi », sur une ligne (26 caractères au plus) ; find : d'autres mots pour la chercher (la loupe d'Apprendre) ; start : où toucher sur la page, le premier bouton présent ; won : les portefeuilles dont on montre le solde à la fin
 */

const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
/** @param {string} s @param {number} n */
const plusDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };

/**
 * L'espace d'exercice : deux portefeuilles et quelques jours de vie, toujours les mêmes, posés avant aujourd'hui.
 * @param {string} today « AAAA-MM-JJ »
 * @returns {Command[]}
 */
export function practiceCommands(today) {
  const d0 = plusDays(today, -6);
  let tick = 0;
  const at = (/** @type {string} */ date, hour = 9) => new Date(Date.parse(`${date}T${pad(hour)}:00:00.000Z`) + (++tick) * 1000).toISOString();
  /** @type {Command[]} */
  const cmds = [
    { type: 'wallet.create', id: 'cash', name: 'Espèces', subtype: 'cash', currency: 'XOF', identifier: '', balance: 15000, at: at(d0, 7), today: d0 },
    { type: 'wallet.create', id: 'mtn', name: 'MTN MoMo', subtype: 'emoney', currency: 'XOF', identifier: '', balance: 30000, at: at(d0, 7), today: d0 },
    { type: 'settings.change', changes: { onboarded: true, balancesSet: true }, at: at(d0, 7) },
  ];
  /** @param {number} back @param {string} id @param {Record<string, any>} tx @param {number} [hour] */
  const rec = (back, id, tx, hour = 9) => {
    const date = plusDays(today, -back);
    cmds.push({ type: 'entry.record', id, tx: { note: '', planned: false, date, ...tx }, at: at(date, hour), today: date });
  };
  rec(5, 'ex-1', { type: 'expense', amount: 500, accountId: 'cash', categoryId: 'transport-zem' }, 8);
  rec(5, 'ex-2', { type: 'expense', amount: 2500, accountId: 'cash', categoryId: 'food-market' }, 11);
  rec(4, 'ex-3', { type: 'expense', amount: 1000, accountId: 'mtn', categoryId: 'phone-credit' }, 10);
  rec(3, 'ex-4', { type: 'expense', amount: 500, accountId: 'cash', categoryId: 'transport-zem' }, 8);
  rec(3, 'ex-5', { type: 'income', amount: 5000, accountId: 'mtn', categoryId: 'gift-family', note: 'Tantie' }, 17);
  rec(2, 'ex-6', { type: 'expense', amount: 1500, accountId: 'cash', categoryId: 'food-out' }, 13);
  rec(1, 'ex-zem', { type: 'expense', amount: 500, accountId: 'cash', categoryId: 'transport-zem' }, 8);
  rec(1, 'ex-credit', { type: 'expense', amount: 1000, accountId: 'mtn', categoryId: 'phone-credit' }, 18);
  rec(1, 'ex-credit-2', { type: 'expense', amount: 1000, accountId: 'mtn', categoryId: 'phone-credit' }, 18);
  return cmds;
}

/** Les opérations ajoutées depuis le début du geste. @param {Now} n */
const added = ({ txs, before }) => txs.filter(t => !before.has(t.id));
const CASH = { id: 'cash', name: 'Espèces' }, MTN = { id: 'mtn', name: 'MTN MoMo' };
const PLUS = { on: '[data-fab]', say: 'Touche le +' };
const JOURNAL = { on: '.tab[data-tab="ops"]', say: 'Ouvre ton Journal' };

/** @type {Lesson[]} */
export const LESSONS = [
  {
    id: 'noter', title: 'Noter une dépense', find: 'achat acheter payer paiement ajouter enregistrer opération zem sortie saisir', icon: 'pencil-simple-line', tint: 'c7',
    goal: 'Note ton zem de 500 F', start: [PLUS],
    want: { type: 'expense', amount: 500, cat: 'transport-zem' },
    done: n => added(n).some(t => t.type === 'expense' && t.amount === 500 && (t.categoryId === 'transport-zem' || t.categoryId === 'transport')),
    end: 'C’est noté', won: ['cash'],
    real: { title: 'Et toi, ta dernière dépense ?', say: 'Note-la maintenant, dans ton vrai carnet.', label: 'La noter', act: 'expense' },
  },
  {
    id: 'revenu', title: 'Noter un revenu', find: 'argent reçu recevoir salaire cadeau don entrée ajouter enregistrer gagner', icon: 'money', tint: 'c8',
    goal: 'Note les 5 000 F de Tantie', start: [PLUS],
    want: { type: 'income', amount: 5000, cat: 'gift-family' },
    done: n => added(n).some(t => t.type === 'income' && t.amount === 5000),
    end: 'C’est noté', won: ['cash'],
    real: { title: 'Et toi, le dernier argent reçu ?', say: 'Même un cadeau se note : ton solde reste juste.', label: 'Le noter', act: 'income' },
  },
  {
    id: 'corriger', title: 'Corriger une erreur', find: 'modifier changer montant trompé faute opération catégorie date', icon: 'eraser', tint: 'c5',
    goal: 'Zem d’hier : mets 700 F', start: [{ on: '.screen:not(.home) [data-tx="ex-zem"]', say: 'Touche l’opération' }, JOURNAL],
    want: { type: 'expense', amount: 700, cat: 'transport-zem' },
    done: ({ txs }) => txs.some(t => t.id === 'ex-zem' && t.amount === 700),
    end: 'C’est corrigé', won: ['cash'],
    real: { title: 'Une erreur dans ton Journal ?', say: 'Touche l’opération, puis Modifier.', label: 'Voir mon Journal', act: 'journal' },
  },
  {
    id: 'annuler', title: 'Annuler un doublon', find: 'supprimer effacer enlever retirer deux fois double opération trop', icon: 'prohibit', tint: 'c6',
    goal: 'Annule le crédit en double', start: [{ on: '.screen:not(.home) [data-tx="ex-credit-2"]', say: 'Touche celle de trop' }, JOURNAL],
    want: { void: true },
    done: ({ txs, before }) => before.has('ex-credit') && before.has('ex-credit-2') && (txs.some(t => t.id === 'ex-credit') !== txs.some(t => t.id === 'ex-credit-2')),
    end: 'C’est annulé', won: ['mtn'],
    real: { title: 'Un doublon dans ton Journal ?', say: 'Touche-le, puis Annuler l’opération.', label: 'Voir mon Journal', act: 'journal' },
  },
  {
    id: 'virer', title: 'Virer de l’argent', find: 'virement transfert transférer retrait retirer dépôt déposer momo mobile money banque espèces frais', icon: 'arrows-left-right', tint: 'c3',
    goal: 'Retire 5 000 F de MoMo', start: [PLUS],
    want: { type: 'transfer', amount: 5000, from: MTN, to: CASH },
    done: n => added(n).some(t => t.type === 'transfer' && t.amount === 5000 && t.accountId === 'mtn' && t.toAccountId === 'cash'),
    end: 'C’est viré', won: ['mtn', 'cash'],
    sort: [
      { text: 'Tu paies un zem 300 F', icon: 'motorcycle', tint: 'c7', to: 'expense', why: 'Le zem est payé : cet argent est parti.' },
      { text: 'Tu retires 5 000 F de MoMo en espèces', icon: 'coins', tint: 'c3', to: 'transfer', why: 'Rien n’est dépensé : l’argent change de poche.' },
      { text: 'Ta tante t’envoie 10 000 F', icon: 'gift', tint: 'c5', to: 'income', why: 'Tout argent qui rentre est un revenu, même un cadeau.' },
      { text: 'Tu achètes 1 000 F de crédit avec MoMo', icon: 'cell-signal-high', tint: 'c6', to: 'expense', why: 'Le crédit se consomme : cet argent est parti.' },
    ],
    real: { title: 'Et toi, ton dernier retrait ?', say: 'Note-le en virement : ce n’est pas une dépense.', label: 'Le noter', act: 'transfer' },
  },
  {
    id: 'solde', title: 'Vérifier un solde', find: 'compter faux écart différence manque portefeuille juste contrôler', icon: 'scales', tint: 'c1',
    goal: 'Vérifie : 9 500 F en poche', start: [{ on: '[data-check="cash"]', say: 'Touche Espèces' }, { on: '.pf-foot[data-go="#/soldes"]', say: 'Ouvre Mes soldes' }],
    want: { amount: 9500 },
    done: ({ wallets }) => wallets.some(w => w.id === 'cash' && !!w.checkedAt),
    end: 'C’est juste', won: ['cash'],
    real: { title: 'Et toi, combien as-tu en poche ?', say: 'Compte, puis compare avec Bougette.', label: 'Vérifier', act: 'soldes' },
  },
];

/** @param {string} id */
export const lessonOf = id => LESSONS.find(l => l.id === id) || null;
