// Apprendre (2026-12-14, avec l'utilisateur ; prototype : leçons 1 à 3) : des leçons courtes faites de cartes (une image,
// deux ou trois phrases), d'un défi « À toi » et d'une question tirée de la vraie vie. Le défi se fait dans l'espace
// d'exercice : un espace système, en mémoire, construit à chaque fois depuis les commandes ci-dessous (jamais la démo,
// jamais un espace de l'utilisateur), qu'on ne voit nulle part ailleurs et qui disparaît à la fin du défi.
// Pur : ni écran ni stockage. Le défi dit qu'il est réussi en comparant les opérations d'avant et d'après.

/** @typedef {import('./commands.js').Command} Command */
/** @typedef {import('./queries.js').TxView} TxView */
/** @typedef {{ kind: 'card', title: string, html: string, shot?: string, icon?: string }} Card */
/** @typedef {{ kind: 'quiz', ask: string, choices: string[], right: number, why: string }} Quiz */
/** @typedef {{ kind: 'try', title: string, html: string, goal: string, done: (now: TxView[], before: Map<string, TxView>) => boolean, won: string }} Try */
/** @typedef {Card | Quiz | Try} Step */
/** @typedef {{ id: string, title: string, icon: string, lead: string, steps: Step[] }} Lesson */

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

/** Les opérations ajoutées depuis le début du défi. @param {TxView[]} now @param {Map<string, TxView>} before */
const added = (now, before) => now.filter(t => !before.has(t.id));
const isZem = (/** @type {TxView} */ t) => t.categoryId === 'transport-zem' || t.categoryId === 'transport';

/** @type {Lesson[]} */
export const LESSONS = [
  {
    id: 'noter', title: 'Noter une dépense ou une rentrée', icon: 'pencil-simple-line', lead: 'Le geste de tous les jours',
    steps: [
      { kind: 'card', icon: 'notebook', title: 'Ton carnet d’argent', html: '<p>Bougette, c’est un carnet. Chaque fois que de l’argent <b>sort</b> ou <b>rentre</b>, tu le notes.</p><p>Le reste se calcule tout seul : ce que tu as sur chaque portefeuille, ce que tu dépenses par mois, combien de temps ton argent tient.</p>' },
      { kind: 'card', icon: 'plus-circle', shot: 'noter-1', title: 'Tout part du +', html: '<p>Le gros bouton <b>+</b>, en bas au milieu, ouvre la saisie.</p><p>Tape le montant, touche la catégorie, puis <b>Ajouter</b>. Un zem de 500 F, c’est six touchers.</p>' },
      { kind: 'card', icon: 'wallet', shot: 'noter-2', title: 'D’où sort l’argent', html: '<p>En haut de la saisie, le <b>portefeuille</b> : Espèces, MTN MoMo, ta banque… Touche-le pour en changer.</p><p>Pour une rentrée (un salaire, de l’argent reçu), touche <b>Revenu</b> au-dessus du montant.</p>' },
      {
        kind: 'try', title: 'À toi', goal: 'Note ton zem de 500 F de ce matin, payé en espèces.',
        html: '<p>Ce matin, tu as pris un zem pour <b>500 F</b>, payé en <b>espèces</b>. Note-le.</p><p>Tu vas dans un espace d’exercice : tes vraies données ne bougent pas.</p>',
        done: (now, before) => added(now, before).some(t => t.type === 'expense' && t.amount === 500 && isZem(t) && t.accountId === 'cash'),
        won: 'Ton solde Espèces a baissé de 500 F, tout de suite.',
      },
      { kind: 'quiz', ask: 'Ta tante t’envoie 10 000 F sur MoMo. Tu notes quoi ?', choices: ['Un revenu de 10 000 F sur MTN MoMo', 'Une dépense de 10 000 F en espèces', 'Rien, ce n’est pas un salaire'], right: 0, why: 'Tout argent qui rentre se note, même un cadeau : sinon ton solde MoMo dans l’app ne colle plus au vrai.' },
    ],
  },
  {
    id: 'corriger', title: 'Corriger ou annuler une opération', icon: 'eraser', lead: 'Une erreur se répare en deux touchers',
    steps: [
      { kind: 'card', icon: 'hand-pointing', shot: 'corriger-1', title: 'Touche l’opération', html: '<p>Dans le <b>Journal</b> (ou sur l’accueil), touche une opération : sa fiche s’ouvre.</p><p>Tout se corrige de là : le montant, la catégorie, le portefeuille, la date.</p>' },
      { kind: 'card', icon: 'pencil-simple', shot: 'corriger-2', title: 'Modifier', html: '<p><b>Modifier</b> rouvre la saisie, déjà remplie. Change ce qui est faux, puis enregistre.</p><p>Les soldes se recalculent aussitôt.</p>' },
      {
        kind: 'try', title: 'À toi', goal: 'Le zem d’hier coûtait 700 F, pas 500 F. Corrige-le.',
        html: '<p>Hier, tu as noté ton zem à 500 F. En fait, il t’a coûté <b>700 F</b>. Corrige-le.</p>',
        done: now => now.some(t => t.id === 'ex-zem' && t.amount === 700),
        won: 'C’est la même opération, juste corrigée : rien n’est noté deux fois.',
      },
      { kind: 'card', icon: 'prohibit', title: 'Annuler', html: '<p>Une opération notée par erreur (un doublon, un achat qui n’a pas eu lieu) : sur sa fiche, <b>Annuler l’opération</b>.</p><p>Elle sort de tes comptes et ne compte plus nulle part.</p>' },
      {
        kind: 'try', title: 'À toi', goal: 'Le crédit de 1 000 F d’hier est noté deux fois. Annule le doublon.',
        html: '<p>Hier soir, ton crédit de <b>1 000 F</b> a été noté <b>deux fois</b>. Annule l’une des deux.</p>',
        done: (now, before) => before.has('ex-credit') && before.has('ex-credit-2') && (now.some(t => t.id === 'ex-credit') !== now.some(t => t.id === 'ex-credit-2')),
        won: 'Ton solde MoMo a retrouvé ses 1 000 F.',
      },
      { kind: 'quiz', ask: 'Tu as noté 5 000 F au marché, c’était 3 500 F. Que fais-tu ?', choices: ['Je note une rentrée de 1 500 F', 'Je touche l’opération, Modifier, 3 500', 'J’annule et je recommence'], right: 1, why: 'Modifier corrige l’opération elle-même. Une rentrée de 1 500 F inventerait de l’argent qui n’est jamais rentré.' },
    ],
  },
  {
    id: 'virer', title: 'Virer d’un portefeuille à l’autre', icon: 'arrows-left-right', lead: 'Un retrait n’est pas une dépense',
    steps: [
      { kind: 'card', icon: 'arrows-left-right', title: 'Ton argent change de poche', html: '<p>Tu retires 5 000 F de MoMo en espèces : tu n’as rien dépensé. L’argent est passé d’une poche à l’autre.</p><p>C’est un <b>Virement</b> : MoMo baisse, Espèces monte, le total ne bouge pas.</p>' },
      { kind: 'card', icon: 'swap', shot: 'virer-1', title: 'De… vers…', html: '<p>Dans la saisie, touche <b>Virement</b>. En haut, le portefeuille d’où part l’argent, et celui où il arrive.</p>' },
      { kind: 'card', icon: 'receipt', title: 'Et les frais ?', html: '<p>Un retrait MoMo coûte souvent des frais. Bougette te les propose sous le montant : coche-les, ils sont notés à part, en dépense <b>Frais Mobile Money</b>.</p>' },
      {
        kind: 'try', title: 'À toi', goal: 'Tu retires 5 000 F de MTN MoMo en espèces. Note-le.',
        html: '<p>Tu passes chez l’agent : tu retires <b>5 000 F</b> de <b>MTN MoMo</b>, en espèces. Note-le.</p>',
        done: (now, before) => added(now, before).some(t => t.type === 'transfer' && t.amount === 5000 && t.accountId === 'mtn' && t.toAccountId === 'cash'),
        won: 'MoMo a baissé, Espèces a monté : ton argent n’a pas changé, il a changé de poche.',
      },
      { kind: 'quiz', ask: 'Tu as mis 2 000 F de crédit avec ton MoMo. C’est…', choices: ['Un virement de MoMo vers le téléphone', 'Une dépense sur MTN MoMo, catégorie Crédit', 'Rien à noter, c’est du MoMo'], right: 1, why: 'Le crédit est consommé : l’argent est parti. Un virement, c’est seulement entre tes propres portefeuilles.' },
    ],
  },
];

/** @param {string} id */
export const lessonOf = id => LESSONS.find(l => l.id === id) || null;
