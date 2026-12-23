// Généré par tools/learn-shots.mjs : pour chaque image, où toucher (dans un écran de 360 × 806), et ce qu'on en dit.
/** @typedef {{ box: number[], say: string, key?: boolean, up?: boolean }} Shot key : une touche du pavé ; up : une feuille monte */
export const SIZE = [360, 806];
/** @type {Record<string, Shot[]>} */
export const FILMS = {
  noter: [
    {"box":[153,732,54,54],"say":"Touche le +","up":true},
    {"box":[129,575,102,48],"say":"Tape le montant","key":true},
    {"box":[129,685,102,48],"say":"Tape le montant","key":true},
    {"box":[129,685,102,48],"say":"Tape le montant","key":true},
    {"box":[20,376,71,36],"say":"Touche Zem"},
    {"box":[20,740,320,52],"say":"Puis Ajouter"},
  ],
  revenu: [
    {"box":[153,732,54,54],"say":"Touche le +","up":true},
    {"box":[110,53,87,40],"say":"Touche Revenu"},
    {"box":[129,575,102,48],"say":"Tape le montant","key":true},
    {"box":[20,685,102,48],"say":"Tape le montant","key":true},
    {"box":[20,376,86,36],"say":"Touche Famille"},
    {"box":[20,740,320,52],"say":"Puis Ajouter"},
  ],
  corriger: [
    {"box":[95,734,50,50],"say":"Ouvre ton Journal"},
    {"box":[61,418,279,56],"say":"Touche l’opération","up":true},
    {"box":[20,734,155,52],"say":"Touche Modifier"},
    {"box":[238,685,102,48],"say":"Efface l’ancien montant","key":true},
    {"box":[238,685,102,48],"say":"Efface l’ancien montant","key":true},
    {"box":[238,685,102,48],"say":"Efface l’ancien montant","key":true},
    {"box":[20,630,102,48],"say":"Tape le montant","key":true},
    {"box":[129,685,102,48],"say":"Tape le montant","key":true},
    {"box":[129,685,102,48],"say":"Tape le montant","key":true},
    {"box":[20,740,320,52],"say":"Puis Enregistrer"},
  ],
  annuler: [
    {"box":[95,734,50,50],"say":"Ouvre ton Journal"},
    {"box":[61,530,279,56],"say":"Touche celle de trop","up":true},
    {"box":[185,734,155,52],"say":"Touche Annuler l’opération"},
  ],
  virer: [
    {"box":[153,732,54,54],"say":"Touche le +","up":true},
    {"box":[196,53,87,40],"say":"Touche Virement"},
    {"box":[20,106,138,44],"say":"D’où part l’argent ?","up":true},
    {"box":[20,724,320,60],"say":"Choisis MTN MoMo"},
    {"box":[202,106,138,44],"say":"Et où il arrive ?","up":true},
    {"box":[20,724,320,60],"say":"Choisis Espèces"},
    {"box":[129,575,102,48],"say":"Tape le montant","key":true},
    {"box":[20,685,102,48],"say":"Tape le montant","key":true},
    {"box":[20,740,320,52],"say":"Puis Virer"},
  ],
  solde: [
    {"box":[32,504,296,44],"say":"Ouvre Mes soldes"},
    {"box":[20,322,320,60],"say":"Touche Espèces","up":true},
    {"box":[20,734,320,52],"say":"C’est le bon compte ? Valide"},
  ],
};
