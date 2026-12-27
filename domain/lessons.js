// Apprendre (2026-12-14, refait le 2026-12-23, puis le 2026-12-27 avec l'utilisateur : « est-ce qu'on répond à des questions de
// l'utilisateur ? tu parles trop en termes de fonctionnalité ») : une leçon part de ce que la personne vit, dans ses mots
// (« Je ne sais pas où part mon argent »), et y répond avec un geste d'une minute. Regarde (le film), puis J'essaie : la liste
// d'abord (où aller, quoi toucher), et l'app avec cette liste en cases qui se cochent, dans l'ordre qu'on veut, avec les valeurs
// qu'on veut. Puis pour de vrai, dans son carnet. « Ça va où ? » (un tri de situations) seulement là où l'on confond.
// L'espace d'exercice : un espace système, en mémoire, construit à chaque fois depuis les commandes ci-dessous (jamais la
// démo, jamais un espace de l'utilisateur), qu'on ne voit nulle part ailleurs et qui disparaît en sortant.
// Pur : ni écran ni stockage. steps dit ce qui coche chaque case, d'après ce que l'écran montre (Seen) et ce qui est noté
// (Now) ; want, les valeurs du film : screens/guide.js en déduit le prochain bouton à toucher.

/** @typedef {import('./commands.js').Command} Command */
/** @typedef {import('./queries.js').TxView} TxView */
/** @typedef {{ id: string, checkedAt?: string|null }} Wallet */
/** @typedef {{ txs: TxView[], before: Map<string, TxView>, wallets: Wallet[], dues: { id: string }[] }} Now ce qui est noté, ce qui l'était au début, les portefeuilles, les opérations programmées */
/**
 * Ce que l'écran montre : la page, la saisie ouverte (was : le montant d'avant, quand on modifie), la fiche d'une opération,
 * la vérification d'un solde (gap : un autre montant que celui de l'app), l'anneau du Rapport à l'écran.
 * @typedef {{ page: string, entry: { type: string, amount: number, cat: string|null, from: string|null, to: string|null, name: string, planning: boolean, editing: boolean, was: number }|null,
 *   op: boolean, check: { gap: boolean }|null, ring: boolean }} Seen
 */
/**
 * Une case. say : la ligne de la liste, avant l'écran ; box : la même, en court (12 caractères au plus), dans la boîte ; at :
 * où c'est sur l'écran, du plus précis au plus lointain (toucher la case le montre) ; ok : cochée ; stay : une fois cochée, elle
 * le reste (un endroit où l'on est allé). Sans stay, la case suit l'écran : un montant effacé la vide.
 * @typedef {{ box: string, say: string, icon: string, at: string[], ok: (s: Seen, n: Now) => boolean, stay?: boolean }} Step
 */
/**
 * Les valeurs du film : dans la saisie (type, amount, from et to par leur nom, cat, day : dans tant de jours, rep, name), sur la
 * fiche (void : annuler), dans une vérification (amount, fix : corriger l'écart).
 * @typedef {{ type?: 'expense'|'income'|'transfer', amount?: number, from?: { id: string, name: string }, to?: { id: string, name: string }, cat?: string,
 *   day?: number, rep?: 'month', name?: string, void?: boolean, fix?: boolean }} Want
 */
/** @typedef {{ on: string, say: string, down?: string }} Start un bouton de la page (sélecteur), et ce qu'on en dit ; down : tant qu'il faut descendre pour l'atteindre */
/** @typedef {{ text: string, icon: string, tint: string, to: 'expense'|'income'|'transfer', why: string }} Situation */
/**
 * @typedef {{ id: string, kind: 'souci'|'moment', ask: string, answer: string, find: string, icon: string, tint: string, steps: Step[], start: Start[], want: Want,
 *   done: (n: Now, s: Seen) => boolean, end: string, proof: { at: string, say: string }, sort?: Situation[],
 *   real: { title: string, say: string, label: string, act: 'expense'|'income'|'transfer'|'plan'|'journal'|'soldes'|'rapport' } }} Lesson
 *   kind : un souci qui dure (« Ça te parle ? ») ou un moment (« Ça vient d'arriver ? ») ; ask : ce que la personne se dit, à la
 *   première personne, sans accord au masculin ni au féminin ; answer : la réponse, en une phrase ; find : d'autres mots pour la
 *   chercher (la loupe d'Apprendre) ; start : où toucher sur la page, le premier bouton présent ; proof : où le film s'arrête à la
 *   fin, sur ce que le geste a changé, et ce que ça veut dire
 */

const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
/** @param {string} s @param {number} n */
const plusDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };

/** Combien de jours de vie dans l'espace d'exercice, et combien doivent rester avant la fin du mois. */
const DAYS = 12, AHEAD = 10;
/**
 * L'espace d'exercice : deux portefeuilles et douze jours de vie, toujours les mêmes, posés avant aujourd'hui. Le crédit part
 * par petits bouts et fait la plus grosse part : c'est ce que le Rapport doit montrer (« Je ne sais pas où part mon argent »).
 * Au début ou à la fin d'un mois, celui de l'exercice commence avec sa première opération : « Ce mois-ci » n'est jamais vide, et
 * ce qu'on programme pour les jours qui viennent compte tout de suite dans Disponible.
 * @param {string} today « AAAA-MM-JJ »
 * @returns {Command[]}
 */
export function practiceCommands(today) {
  const d0 = plusDays(today, -DAYS), whole = d0.slice(0, 7) === plusDays(today, AHEAD).slice(0, 7);
  let tick = 0;
  const at = (/** @type {string} */ date, hour = 9) => new Date(Date.parse(`${date}T${pad(hour)}:00:00.000Z`) + (++tick) * 1000).toISOString();
  /** @type {Command[]} */
  const cmds = [
    { type: 'wallet.create', id: 'cash', name: 'Espèces', subtype: 'cash', currency: 'XOF', identifier: '', balance: 22500, at: at(d0, 6), today: d0 },
    { type: 'wallet.create', id: 'mtn', name: 'MTN MoMo', subtype: 'emoney', currency: 'XOF', identifier: '', balance: 35500, at: at(d0, 6), today: d0 },
    { type: 'settings.change', changes: { onboarded: true, balancesSet: true, ...(whole ? {} : { monthStart: Number(d0.slice(8)) }) }, at: at(d0, 6) },
  ];
  /** @param {number} back @param {string} id @param {'expense'|'income'} type @param {number} amount @param {string} accountId @param {string} categoryId @param {number} [hour] @param {string} [note] */
  const rec = (back, id, type, amount, accountId, categoryId, hour = 9, note = '') => {
    const date = plusDays(today, -back);
    cmds.push({ type: 'entry.record', id, tx: { note, planned: false, date, type, amount, accountId, categoryId }, at: at(date, hour), today: date });
  };
  const [zem, market, out, credit, fun] = ['transport-zem', 'food-market', 'food-out', 'phone-credit', 'fun-out'];
  rec(12, 'ex-1', 'expense', 1000, 'mtn', credit, 8);
  rec(12, 'ex-2', 'expense', 2500, 'cash', market, 11);
  rec(11, 'ex-3', 'expense', 500, 'cash', zem, 8);
  rec(10, 'ex-4', 'expense', 1000, 'mtn', credit, 10);
  rec(10, 'ex-5', 'expense', 1500, 'cash', out, 13);
  rec(9, 'ex-6', 'expense', 500, 'cash', zem, 8);
  rec(8, 'ex-7', 'expense', 2000, 'mtn', credit, 19);
  rec(7, 'ex-8', 'income', 5000, 'mtn', 'gift-family', 17, 'Tantie');
  rec(6, 'ex-9', 'expense', 500, 'cash', zem, 8);
  rec(6, 'ex-10', 'expense', 1000, 'mtn', credit, 18);
  rec(5, 'ex-11', 'expense', 2000, 'cash', market, 11);
  rec(5, 'ex-12', 'expense', 500, 'cash', zem, 12);
  rec(4, 'ex-13', 'expense', 1500, 'mtn', credit, 20);
  rec(3, 'ex-14', 'expense', 500, 'cash', zem, 8);
  rec(3, 'ex-15', 'expense', 3000, 'cash', fun, 20);
  rec(2, 'ex-16', 'expense', 1000, 'cash', out, 13);
  rec(1, 'ex-zem', 'expense', 500, 'cash', zem, 8);
  rec(1, 'ex-credit', 'expense', 1000, 'mtn', credit, 18);
  rec(1, 'ex-credit-2', 'expense', 1000, 'mtn', credit, 18);
  return cmds;
}

/** Les opérations ajoutées depuis le début du geste. @param {Now} n */
const added = ({ txs, before }) => txs.filter(t => !before.has(t.id));
/** Une opération d'avant, changée. @param {Now} n */
const amended = ({ txs, before }) => txs.some(t => { const b = before.get(t.id); return !!b && ['amount', 'categoryId', 'date', 'accountId', 'note'].some(k => /** @type {any} */ (b)[k] !== /** @type {any} */ (t)[k]); });
const CASH = { id: 'cash', name: 'Espèces' }, MTN = { id: 'mtn', name: 'MTN MoMo' };
const PLUS = { on: '[data-fab]', say: 'Touche le +' };
const JOURNAL = { on: '.tab[data-tab="ops"]', say: 'Ouvre ton Journal' };
const FAB = '[data-fab]', TAB_OPS = '.tab[data-tab="ops"]';

/** @type {Step} */
const S_PLUS = { box: 'Le +', say: 'Touche le +, en bas', icon: 'plus', at: [FAB], ok: s => !!s.entry, stay: true };
/** @type {Step} */
const S_AMOUNT = { box: 'Montant', say: 'Tape un montant', icon: 'numpad', at: ['.entry-sheet .keypad .digits', FAB], ok: s => !!s.entry && s.entry.amount > 0 };
/** @type {Step} */
const S_CAT = { box: 'Catégorie', say: 'Choisis une catégorie', icon: 'tag', at: ['.cl[data-tree] .cl-g', '.entry-sheet [data-catp]', '.entry-sheet .e-sugg', FAB], ok: s => !!s.entry && !!s.entry.cat };
/** @type {Step} */
const S_JOURNAL = { box: 'Ton Journal', say: 'Ouvre ton Journal, en bas', icon: 'notebook', at: [TAB_OPS], ok: s => s.op || /^(operations|rapport)/.test(s.page), stay: true };

/** @type {Lesson[]} */
export const LESSONS = [
  {
    id: 'ou', kind: 'souci', ask: 'Je ne sais pas où part mon argent', answer: 'Le Rapport découpe tes dépenses : la plus grosse part saute aux yeux.',
    find: 'rapport anneau part catégorie dépenses trop comprendre pourquoi mois graphique', icon: 'chart-donut', tint: 'c3',
    steps: [
      S_JOURNAL,
      { box: 'Le rapport', say: 'Touche « Voir le rapport »', icon: 'chart-bar', at: ['.ops-rep', TAB_OPS], ok: s => s.page.startsWith('rapport'), stay: true },
      { box: 'L’anneau', say: 'Descends jusqu’à l’anneau', icon: 'chart-donut', at: ['.rp-donut.big', '.ops-rep', TAB_OPS], ok: s => s.ring || s.page === 'rapport/categorie', stay: true },
      { box: 'Une part', say: 'Touche la plus grosse part', icon: 'magnifying-glass', at: ['.rp-donut.big [data-badge="phone"]', '.rp-donut.big', '.ops-rep', TAB_OPS], ok: s => s.page === 'rapport/categorie', stay: true },
    ],
    start: [{ on: '.rp-donut.big [data-badge="phone"]', say: 'Touche la plus grosse part', down: 'Descends jusqu’à l’anneau' }, { on: '.ops-rep', say: 'Touche « Voir le rapport »' }, JOURNAL],
    want: {},
    done: (n, s) => s.page === 'rapport/categorie',
    end: 'C’est trouvé', proof: { at: '.rp-big', say: 'C’est là qu’il part' },
    real: { title: 'Et le tien, il part où ?', say: 'Ton Rapport est prêt, avec tes vraies dépenses.', label: 'Voir mon Rapport', act: 'rapport' },
  },
  {
    id: 'solde', kind: 'souci', ask: 'J’oublie de noter pendant des jours', answer: 'Pas grave : compte ton argent, Bougette rattrape d’un coup.',
    find: 'régulier retard trou jours oubli solde vérifier faux écart différence manque non suivi compter portefeuille juste corriger rattraper', icon: 'calendar-x', tint: 'c1',
    steps: [
      { box: 'Mes soldes', say: 'Touche Mes soldes, sur l’accueil', icon: 'scales', at: ['.pf-foot[data-go="#/soldes"]', '.tab[data-tab="home"]'], ok: s => s.page === 'soldes' || !!s.check, stay: true },
      { box: 'Espèces', say: 'Choisis Espèces', icon: 'money', at: ['[data-check="cash"]', '.pf-foot[data-go="#/soldes"]', '.tab[data-tab="home"]'], ok: s => !!s.check, stay: true },
      { box: 'Ce que tu as', say: 'Tape ce que tu as vraiment', icon: 'numpad', at: ['.check-sheet .keypad .digits', '[data-check="cash"]', '.pf-foot[data-go="#/soldes"]', '.tab[data-tab="home"]'], ok: s => !!s.check && s.check.gap },
      { box: 'Corriger', say: 'Continue, puis touche Corriger', icon: 'check', at: ['[data-yes]', '[data-gap-fix]', '.check-sheet [data-ok]', '[data-check="cash"]', '.pf-foot[data-go="#/soldes"]', '.tab[data-tab="home"]'], ok: () => false },
    ],
    start: [{ on: '[data-check="cash"]', say: 'Choisis Espèces' }, { on: '.pf-foot[data-go="#/soldes"]', say: 'Touche Mes soldes' }],
    want: { amount: 7000, fix: true },
    done: ({ wallets }) => wallets.some(w => !!w.checkedAt),
    end: 'C’est rattrapé', proof: { at: '[data-check="cash"]', say: 'C’est rattrapé' },
    real: { title: 'Et toi, combien as-tu en poche ?', say: 'Compte, puis compare avec Bougette.', label: 'Vérifier', act: 'soldes' },
  },
  {
    id: 'minute', kind: 'souci', ask: 'Tout me tombe dessus à la dernière minute', answer: 'Programme-le une fois : l’argent est déjà retenu dans Disponible, et le jour venu tu confirmes.',
    find: 'facture loyer canal box abonnement prévoir programmer répéter chaque mois date avance surprise disponible crédit internet eau électricité', icon: 'alarm', tint: 'c6',
    steps: [
      S_PLUS,
      { box: 'Jour', say: 'Choisis un jour à venir', icon: 'calendar-blank', at: ['.sheet:has(.when-g .cd.on) [data-ok]', '.when-g', '.entry-sheet [data-datep]', FAB], ok: s => !!s.entry && s.entry.planning },
      S_AMOUNT,
      S_CAT,
      { box: 'Nom', say: 'Donne-lui un nom', icon: 'text-align-left', at: ['.sheet:has([data-in]:not(:placeholder-shown)) [data-ok]', '[data-in]', '.entry-sheet [data-namep]', '.entry-sheet [data-datep]', FAB], ok: s => !!s.entry && s.entry.planning && !!s.entry.name.trim() },
      { box: 'Programmer', say: 'Touche Programmer', icon: 'check', at: ['.entry-sheet .go', FAB], ok: () => false },
    ],
    start: [PLUS],
    want: { type: 'expense', amount: 25000, cat: 'home-rent', name: 'Loyer', day: 5, rep: 'month' },
    done: ({ dues }) => dues.length > 0,
    end: 'C’est prévu', proof: { at: '.pf-t[data-go="#/mois/echeances"]', say: 'Tu le vois venir' },
    real: { title: 'Et toi, ce qui revient chaque mois ?', say: 'Loyer, crédit, Canal : dis-le une seule fois.', label: 'Programmer', act: 'plan' },
  },
  {
    id: 'noter', kind: 'moment', ask: 'Je viens de payer quelque chose', answer: 'Un montant, une catégorie, et c’est noté.',
    find: 'noter dépense achat acheter payer paiement ajouter enregistrer opération zem sortie saisir', icon: 'pencil-simple-line', tint: 'c7',
    steps: [S_PLUS, S_AMOUNT, S_CAT, { box: 'Ajouter', say: 'Touche Ajouter', icon: 'check', at: ['.entry-sheet .go', FAB], ok: () => false }],
    start: [PLUS],
    want: { type: 'expense', amount: 500, cat: 'transport-zem' },
    done: n => added(n).some(t => t.type === 'expense'),
    end: 'C’est noté', proof: { at: '.pf-wbody', say: 'Ton solde suit' },
    real: { title: 'Et toi, ta dernière dépense ?', say: 'Note-la maintenant, dans ton vrai carnet.', label: 'La noter', act: 'expense' },
  },
  {
    id: 'revenu', kind: 'moment', ask: 'On m’a envoyé de l’argent', answer: 'Note-le en Revenu, même un cadeau : ton solde reste vrai.',
    find: 'noter revenu reçu recevoir salaire cadeau don entrée ajouter enregistrer gagner', icon: 'money', tint: 'c8',
    steps: [S_PLUS, { box: 'Revenu', say: 'Passe sur Revenu', icon: 'arrow-down', at: ['.entry-sheet .type-seg [data-v="income"]', FAB], ok: s => s.entry?.type === 'income' }, S_AMOUNT, S_CAT,
      { box: 'Ajouter', say: 'Touche Ajouter', icon: 'check', at: ['.entry-sheet .go', FAB], ok: () => false }],
    start: [PLUS],
    want: { type: 'income', amount: 5000, cat: 'gift-family' },
    done: n => added(n).some(t => t.type === 'income'),
    end: 'C’est noté', proof: { at: '.income-sheet [data-say]', say: 'Ton solde monte' },
    real: { title: 'Et toi, le dernier argent reçu ?', say: 'Même un cadeau se note : ton solde reste juste.', label: 'Le noter', act: 'income' },
  },
  {
    id: 'virer', kind: 'moment', ask: 'J’ai retiré du MoMo', answer: 'Note un Virement : l’argent change de poche, il n’est pas dépensé.',
    find: 'virer virement transfert transférer retrait retirer dépôt déposer mobile money banque espèces frais', icon: 'arrows-left-right', tint: 'c3',
    steps: [S_PLUS, { box: 'Virement', say: 'Passe sur Virement', icon: 'arrows-left-right', at: ['.entry-sheet .type-seg [data-v="transfer"]', FAB], ok: s => s.entry?.type === 'transfer' },
      { box: 'De MoMo', say: 'D’où il part : MTN MoMo', icon: 'device-mobile', at: ['[data-id="mtn"]', '.entry-sheet [data-acc]', FAB], ok: s => s.entry?.type === 'transfer' && s.entry.from === 'mtn' },
      { box: 'À Espèces', say: 'Où il arrive : Espèces', icon: 'money', at: ['[data-id="cash"]', '.entry-sheet [data-to]', '.entry-sheet .type-seg [data-v="transfer"]', FAB], ok: s => s.entry?.type === 'transfer' && s.entry.to === 'cash' },
      S_AMOUNT, { box: 'Virer', say: 'Touche Virer', icon: 'check', at: ['.entry-sheet .go', FAB], ok: () => false }],
    start: [PLUS],
    want: { type: 'transfer', amount: 5000, from: MTN, to: CASH },
    done: n => added(n).some(t => t.type === 'transfer' && t.accountId === 'mtn' && t.toAccountId === 'cash'),
    end: 'C’est viré', proof: { at: '.pf-wbody', say: 'MoMo baisse, Espèces monte' },
    sort: [
      { text: 'Tu paies un zem 300 F', icon: 'motorcycle', tint: 'c7', to: 'expense', why: 'Le zem est payé : cet argent est parti.' },
      { text: 'Tu retires 5 000 F de MoMo en espèces', icon: 'coins', tint: 'c3', to: 'transfer', why: 'Rien n’est dépensé : l’argent change de poche.' },
      { text: 'Ta tante t’envoie 10 000 F', icon: 'gift', tint: 'c5', to: 'income', why: 'Tout argent qui rentre est un revenu, même un cadeau.' },
      { text: 'Tu achètes 1 000 F de crédit avec MoMo', icon: 'cell-signal-high', tint: 'c6', to: 'expense', why: 'Le crédit se consomme : cet argent est parti.' },
    ],
    real: { title: 'Et toi, ton dernier retrait ?', say: 'Note-le en virement : ce n’est pas une dépense.', label: 'Le noter', act: 'transfer' },
  },
  {
    id: 'corriger', kind: 'moment', ask: 'J’ai mis le mauvais montant', answer: 'Touche l’opération, puis Modifier : tout se change.',
    find: 'corriger modifier changer erreur montant trompé faute opération catégorie date', icon: 'eraser', tint: 'c5',
    steps: [S_JOURNAL,
      { box: 'L’opération', say: 'Touche l’opération à changer', icon: 'list-bullets', at: ['.screen:not(.home) [data-tx]', TAB_OPS], ok: s => s.op || !!s.entry?.editing, stay: true },
      { box: 'Modifier', say: 'Touche Modifier', icon: 'pencil-simple', at: ['button[data-edit]', '.screen:not(.home) [data-tx]', TAB_OPS], ok: s => !!s.entry?.editing },
      { box: 'Montant', say: 'Tape le bon montant', icon: 'numpad', at: ['.entry-sheet .keypad .digits', 'button[data-edit]', '.screen:not(.home) [data-tx]', TAB_OPS], ok: s => !!s.entry?.editing && s.entry.amount > 0 && s.entry.amount !== s.entry.was },
      { box: 'Enregistrer', say: 'Enregistre', icon: 'check', at: ['.entry-sheet .go', 'button[data-edit]', '.screen:not(.home) [data-tx]', TAB_OPS], ok: () => false }],
    start: [{ on: '.screen:not(.home) [data-tx="ex-zem"]', say: 'Touche l’opération' }, JOURNAL],
    want: { type: 'expense', amount: 700, cat: 'transport-zem' },
    done: amended,
    end: 'C’est corrigé', proof: { at: '.screen:not(.home) [data-tx="ex-zem"]', say: 'C’est corrigé' },
    real: { title: 'Une erreur dans ton Journal ?', say: 'Touche l’opération, puis Modifier.', label: 'Voir mon Journal', act: 'journal' },
  },
  {
    id: 'annuler', kind: 'moment', ask: 'C’est noté deux fois', answer: 'Ouvre celle de trop et annule-la : ton solde revient.',
    find: 'annuler doublon supprimer effacer enlever retirer double opération trop', icon: 'prohibit', tint: 'c6',
    steps: [S_JOURNAL,
      { box: 'Le doublon', say: 'Touche celle de trop', icon: 'list-bullets', at: ['.screen:not(.home) [data-tx="ex-credit-2"]', TAB_OPS], ok: s => s.op, stay: true },
      { box: 'Annuler', say: 'Touche Annuler l’opération', icon: 'prohibit', at: ['[data-yes]', 'button[data-void]', '.screen:not(.home) [data-tx="ex-credit-2"]', TAB_OPS], ok: () => false }],
    start: [{ on: '.screen:not(.home) [data-tx="ex-credit-2"]', say: 'Touche celle de trop' }, JOURNAL],
    want: { void: true },
    done: ({ txs, before }) => [...before.keys()].some(id => !txs.some(t => t.id === id)),
    end: 'C’est annulé', proof: { at: '.ops-bal', say: 'Ton solde revient' },
    real: { title: 'Un doublon dans ton Journal ?', say: 'Touche-le, puis Annuler l’opération.', label: 'Voir mon Journal', act: 'journal' },
  },
];

// « : », « ? », les guillemets et le F d'un montant restent avec leur mot : une ligne ne commence jamais par eux
const tied = (/** @type {string} */ t) => t.replace(/ (?=[:;?!»])/g, '\u00a0').replace(/« /g, '«\u00a0').replace(/(\d) (?=\d{3}|F)/g, '$1\u00a0');
for (const l of LESSONS) {
  l.answer = tied(l.answer);
  l.real.title = tied(l.real.title);
  l.real.say = tied(l.real.say);
  for (const s of l.steps) s.say = tied(s.say);
  for (const q of l.sort || []) Object.assign(q, { text: tied(q.text), why: tied(q.why) });
}

/** @param {string} id */
export const lessonOf = id => LESSONS.find(l => l.id === id) || null;

/**
 * Les cases cochées, d'après l'écran et ce qui est noté. Le geste réussi les coche toutes ; une case « stay » déjà cochée le reste.
 * @param {Lesson} L @param {Seen} seen @param {Now} now @param {boolean[]} [was] les cases d'avant
 */
export function ticks(L, seen, now, was = []) {
  const done = L.done(now, seen);
  return { done, on: L.steps.map((s, i) => done || s.ok(seen, now) || (!!s.stay && !!was[i])) };
}
