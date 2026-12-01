// Données de référence : repas, exercices, programmes types, aliments de base.

export const MEALS = [
  { id: 'breakfast', label: 'Petit-déjeuner' },
  { id: 'lunch', label: 'Déjeuner' },
  { id: 'dinner', label: 'Dîner' },
  { id: 'snack', label: 'Collations' },
];

export const MUSCLES = ['Pectoraux', 'Dos', 'Épaules', 'Biceps', 'Triceps', 'Jambes', 'Fessiers', 'Mollets', 'Abdos', 'Cardio'];

// type: w = charge, bw = poids du corps (+kg optionnel), time = secondes, cardio = minutes + km
export const EXERCISES = [
  ['bench', 'Développé couché', 'Pectoraux', 'w'],
  ['bench-db', 'Développé couché haltères', 'Pectoraux', 'w'],
  ['incline', 'Développé incliné', 'Pectoraux', 'w'],
  ['incline-db', 'Développé incliné haltères', 'Pectoraux', 'w'],
  ['chest-press', 'Chest press machine', 'Pectoraux', 'w'],
  ['fly-db', 'Écarté haltères', 'Pectoraux', 'w'],
  ['fly-cable', 'Écarté poulie (vis-à-vis)', 'Pectoraux', 'w'],
  ['pec-deck', 'Pec deck', 'Pectoraux', 'w'],
  ['pushup', 'Pompes', 'Pectoraux', 'bw'],
  ['dips', 'Dips', 'Triceps', 'bw'],

  ['deadlift', 'Soulevé de terre', 'Dos', 'w'],
  ['pullup', 'Tractions', 'Dos', 'bw'],
  ['chinup', 'Tractions supination', 'Dos', 'bw'],
  ['lat-pull', 'Tirage vertical', 'Dos', 'w'],
  ['row-bb', 'Rowing barre', 'Dos', 'w'],
  ['row-db', 'Rowing haltère', 'Dos', 'w'],
  ['cable-row', 'Tirage horizontal poulie', 'Dos', 'w'],
  ['tbar', 'Rowing T-bar', 'Dos', 'w'],
  ['pullover', 'Pull-over poulie', 'Dos', 'w'],
  ['shrug', 'Shrugs', 'Dos', 'w'],
  ['back-ext', 'Extensions lombaires', 'Dos', 'bw'],

  ['ohp', 'Développé militaire', 'Épaules', 'w'],
  ['db-press', 'Développé épaules haltères', 'Épaules', 'w'],
  ['lateral', 'Élévations latérales', 'Épaules', 'w'],
  ['lateral-cable', 'Élévations latérales poulie', 'Épaules', 'w'],
  ['reardelt', 'Oiseau', 'Épaules', 'w'],
  ['facepull', 'Face pull', 'Épaules', 'w'],
  ['arnold', 'Arnold press', 'Épaules', 'w'],

  ['curl-bb', 'Curl barre', 'Biceps', 'w'],
  ['curl-db', 'Curl haltères', 'Biceps', 'w'],
  ['hammer', 'Curl marteau', 'Biceps', 'w'],
  ['preacher', 'Curl pupitre', 'Biceps', 'w'],
  ['curl-cable', 'Curl poulie', 'Biceps', 'w'],

  ['pushdown', 'Extension triceps poulie', 'Triceps', 'w'],
  ['skull', 'Barre au front', 'Triceps', 'w'],
  ['overhead-ext', 'Extension nuque haltère', 'Triceps', 'w'],
  ['close-bench', 'Développé couché prise serrée', 'Triceps', 'w'],
  ['kickback', 'Kickback', 'Triceps', 'w'],

  ['squat', 'Squat', 'Jambes', 'w'],
  ['front-squat', 'Front squat', 'Jambes', 'w'],
  ['goblet', 'Goblet squat', 'Jambes', 'w'],
  ['hack', 'Hack squat', 'Jambes', 'w'],
  ['leg-press', 'Presse à cuisses', 'Jambes', 'w'],
  ['lunge', 'Fentes haltères', 'Jambes', 'w'],
  ['bulgarian', 'Squat bulgare', 'Jambes', 'w'],
  ['leg-ext', 'Leg extension', 'Jambes', 'w'],
  ['leg-curl', 'Leg curl', 'Jambes', 'w'],
  ['rdl', 'Soulevé de terre roumain', 'Jambes', 'w'],
  ['hip-thrust', 'Hip thrust', 'Fessiers', 'w'],
  ['abductor', 'Abducteurs machine', 'Fessiers', 'w'],
  ['kickback-cable', 'Kickback fessier poulie', 'Fessiers', 'w'],
  ['calf-stand', 'Mollets debout', 'Mollets', 'w'],
  ['calf-seat', 'Mollets assis', 'Mollets', 'w'],

  ['crunch', 'Crunch', 'Abdos', 'bw'],
  ['crunch-cable', 'Crunch poulie', 'Abdos', 'w'],
  ['plank', 'Planche', 'Abdos', 'time'],
  ['hanging-leg', 'Relevé de jambes suspendu', 'Abdos', 'bw'],
  ['russian', 'Russian twist', 'Abdos', 'bw'],
  ['abwheel', 'Roue abdominale', 'Abdos', 'bw'],

  ['run', 'Course à pied', 'Cardio', 'cardio'],
  ['bike', 'Vélo', 'Cardio', 'cardio'],
  ['rower', 'Rameur', 'Cardio', 'cardio'],
  ['elliptical', 'Elliptique', 'Cardio', 'cardio'],
  ['rope', 'Corde à sauter', 'Cardio', 'time'],
  ['walk', 'Marche inclinée', 'Cardio', 'cardio'],
].map(([id, n, m, t]) => ({ id, n, m, t }));

export const PROGRAMS = [
  {
    id: 'fb', name: 'Full body', desc: '2–3 séances / semaine · idéal pour débuter',
    routines: [
      { name: 'Full body A', items: [['squat', 3, 5], ['bench', 3, 5], ['row-bb', 3, 8], ['lateral', 2, 15], ['plank', 3, 45]] },
      { name: 'Full body B', items: [['deadlift', 3, 5], ['ohp', 3, 6], ['lat-pull', 3, 10], ['lunge', 2, 10], ['curl-db', 2, 12]] },
    ],
  },
  {
    id: 'ppl', name: 'Push / Pull / Legs', desc: '3 à 6 séances / semaine · hypertrophie',
    routines: [
      { name: 'Push', items: [['bench', 4, 8], ['incline-db', 3, 10], ['ohp', 3, 8], ['lateral', 3, 15], ['pushdown', 3, 12], ['dips', 2, 10]] },
      { name: 'Pull', items: [['pullup', 4, 8], ['row-bb', 4, 8], ['cable-row', 3, 10], ['facepull', 3, 15], ['curl-bb', 3, 10], ['hammer', 3, 12]] },
      { name: 'Legs', items: [['squat', 4, 6], ['rdl', 3, 8], ['leg-press', 3, 10], ['leg-curl', 3, 12], ['calf-stand', 4, 12], ['plank', 3, 45]] },
    ],
  },
  {
    id: 'ul', name: 'Haut / Bas', desc: '4 séances / semaine · force + volume',
    routines: [
      { name: 'Haut A', items: [['bench', 4, 6], ['row-bb', 4, 8], ['ohp', 3, 8], ['lat-pull', 3, 10], ['curl-db', 3, 12], ['skull', 3, 12]] },
      { name: 'Bas A', items: [['squat', 4, 6], ['rdl', 3, 8], ['lunge', 3, 10], ['leg-ext', 3, 12], ['calf-seat', 4, 15], ['hanging-leg', 3, 12]] },
      { name: 'Haut B', items: [['incline', 4, 8], ['pullup', 4, 8], ['db-press', 3, 10], ['cable-row', 3, 10], ['lateral', 3, 15], ['hammer', 3, 12], ['pushdown', 3, 12]] },
      { name: 'Bas B', items: [['deadlift', 3, 5], ['leg-press', 3, 10], ['hip-thrust', 3, 10], ['leg-curl', 3, 12], ['calf-stand', 4, 12], ['crunch-cable', 3, 15]] },
    ],
  },
];

// Aliments de base — valeurs moyennes pour 100 g (inspirées de la table Ciqual)
// [nom, kcal, protéines, glucides, lipides, portion g]
export const BASE_FOODS = [
  ['Riz blanc cuit', 130, 2.7, 28, 0.3, 150],
  ['Riz complet cuit', 123, 2.7, 25.6, 1, 150],
  ['Pâtes cuites', 150, 5.5, 30, 0.9, 180],
  ['Pain baguette', 270, 9, 55, 1.3, 50],
  ['Pain complet', 245, 9.5, 43, 3.3, 40],
  ["Flocons d'avoine", 370, 13.5, 59, 7, 50],
  ['Pomme de terre cuite', 85, 2, 18, 0.1, 200],
  ['Patate douce cuite', 86, 1.6, 20, 0.1, 200],
  ['Quinoa cuit', 120, 4.4, 21, 1.9, 150],
  ['Lentilles cuites', 116, 9, 20, 0.4, 150],
  ['Pois chiches cuits', 140, 8, 21, 2.6, 150],
  ['Blanc de poulet cuit', 165, 31, 0, 3.6, 150],
  ['Blanc de dinde cuit', 135, 29, 0, 1.7, 150],
  ['Steak haché 5% cuit', 170, 26, 0, 7, 100],
  ['Saumon cru', 208, 20, 0, 13.4, 125],
  ['Cabillaud cuit', 105, 23, 0, 0.9, 150],
  ['Thon au naturel (conserve)', 116, 26, 0, 1, 100],
  ['Œuf entier', 140, 12.5, 0.7, 9.5, 60],
  ["Blanc d'œuf", 48, 10.5, 0.7, 0.2, 33],
  ['Jambon blanc', 115, 20, 1, 3.5, 40],
  ['Tofu ferme', 120, 13, 2, 7, 100],
  ['Lait demi-écrémé', 46, 3.3, 4.8, 1.6, 250],
  ['Yaourt nature', 60, 3.6, 4.7, 3, 125],
  ['Skyr nature', 63, 11, 4, 0.2, 150],
  ['Fromage blanc 0%', 47, 7.5, 4, 0.1, 100],
  ['Emmental', 380, 28, 0, 29.5, 30],
  ['Mozzarella', 250, 18, 1, 19.5, 125],
  ['Beurre', 745, 0.7, 0.6, 82, 10],
  ["Huile d'olive", 900, 0, 0, 100, 10],
  ['Banane', 90, 1.1, 20, 0.3, 120],
  ['Pomme', 52, 0.3, 12, 0.2, 150],
  ['Orange', 47, 0.9, 9.5, 0.1, 150],
  ['Fraises', 33, 0.7, 6, 0.3, 150],
  ['Myrtilles', 57, 0.7, 12, 0.3, 100],
  ['Avocat', 160, 2, 1.8, 15, 100],
  ['Brocoli cuit', 35, 2.4, 4, 0.4, 150],
  ['Haricots verts cuits', 30, 2, 4.5, 0.2, 150],
  ['Carotte', 36, 0.8, 7, 0.3, 100],
  ['Tomate', 18, 0.9, 3, 0.2, 120],
  ['Salade verte', 15, 1.2, 1.5, 0.2, 50],
  ['Courgette cuite', 17, 1.2, 2, 0.3, 150],
  ['Amandes', 610, 21, 8, 52, 30],
  ['Noix', 700, 15, 7, 65, 30],
  ['Beurre de cacahuète', 600, 25, 15, 50, 20],
  ['Chocolat noir 70%', 580, 8, 33, 42, 20],
  ['Miel', 320, 0.4, 80, 0, 15],
  ['Sucre', 400, 0, 100, 0, 5],
  ['Whey protéine', 380, 78, 7, 5, 30],
  ["Jus d'orange", 45, 0.7, 10, 0.1, 200],
  ['Café noir', 2, 0.1, 0.3, 0, 150],
  ['Bière', 43, 0.4, 3.5, 0, 330],
  ['Vin rouge', 85, 0.1, 2.6, 0, 125],
  ['Pizza margherita', 250, 11, 30, 9, 300],
  ['Frites', 300, 3.4, 37, 15, 150],
  // ajoutés à la suite pour garder les identifiants existants (base:N) inchangés
  ['Lait entier', 64, 3.2, 4.7, 3.6, 250],
  ['Lait écrémé', 34, 3.4, 4.9, 0.1, 250],
  ["Boisson à l'amande (sans sucre)", 13, 0.4, 0.3, 1.1, 250],
  ['Expresso', 2, 0.1, 0.3, 0, 40],
  ['Thé (sans sucre)', 1, 0, 0.2, 0, 250],
  ['Soda type cola', 42, 0, 10.6, 0, 330],
  ['Soda zéro', 0.5, 0, 0, 0, 330],
  ['Jus de pomme', 46, 0.1, 11, 0.1, 200],
  ['Vin blanc', 82, 0.1, 2.6, 0, 125],
  ['Boisson isotonique', 26, 0, 6.4, 0, 500],
  ['Œuf dur', 145, 12.6, 1.1, 10, 60],
  ['Tranche de pain de mie', 270, 8.5, 48, 4, 25],
].map(([name, kcal, p, c, f, serving], i) => ({
  id: 'base:' + i, name, brand: 'Aliment de base', serving, per100: { kcal, p, c, f }, ...(baseExtra()[name] || {}),
}));

// unité (ml pour les boissons, 1 ml compté comme 1 g) et nom de la portion
// pour pouvoir saisir « 2 œufs » ou « 1 verre » au lieu de grammes.
// (fonction déclarée : disponible avant la construction de BASE_FOODS ci-dessus)
function baseExtra() {
  if (baseExtra.cache) return baseExtra.cache;
  const ml = (portion) => ({ unit: 'ml', portion });
  return (baseExtra.cache = {
    'Pain baguette': { portion: 'morceau' }, 'Pain complet': { portion: 'tranche' }, 'Tranche de pain de mie': { portion: 'tranche' },
    "Flocons d'avoine": { portion: 'portion' }, 'Œuf entier': { portion: 'œuf' }, 'Œuf dur': { portion: 'œuf' },
    "Blanc d'œuf": { portion: "blanc d'œuf" }, 'Jambon blanc': { portion: 'tranche' }, 'Yaourt nature': { portion: 'pot' },
    'Skyr nature': { portion: 'pot' }, 'Emmental': { portion: 'portion' }, 'Mozzarella': { portion: 'boule' },
    'Beurre': { portion: 'noisette' }, "Huile d'olive": { portion: 'cuillère à soupe' }, 'Banane': { portion: 'banane' },
    'Pomme': { portion: 'pomme' }, 'Orange': { portion: 'orange' }, 'Avocat': { portion: 'demi-avocat' },
    'Tomate': { portion: 'tomate' }, 'Carotte': { portion: 'carotte' }, 'Amandes': { portion: 'poignée' },
    'Noix': { portion: 'poignée' }, 'Beurre de cacahuète': { portion: 'cuillère à soupe' }, 'Chocolat noir 70%': { portion: 'carré x4' },
    'Miel': { portion: 'cuillère à soupe' }, 'Sucre': { portion: 'morceau' }, 'Whey protéine': { portion: 'dose' },
    'Steak haché 5% cuit': { portion: 'steak' }, 'Pizza margherita': { portion: 'pizza' },
    'Lait demi-écrémé': ml('verre'), 'Lait entier': ml('verre'), 'Lait écrémé': ml('verre'), "Boisson à l'amande (sans sucre)": ml('verre'),
    "Jus d'orange": ml('verre'), 'Jus de pomme': ml('verre'), 'Café noir': ml('tasse'), 'Expresso': ml('tasse'), 'Thé (sans sucre)': ml('tasse'),
    'Bière': ml('canette'), 'Vin rouge': ml('verre'), 'Vin blanc': ml('verre'), 'Soda type cola': ml('canette'), 'Soda zéro': ml('canette'),
    'Boisson isotonique': ml('bouteille'),
  });
}

// « œuf » -> « œufs », « tranche de pain » -> « tranches de pain », « demi-avocat » -> « demi-avocats »
export function plural(label, n) {
  if (!label || n <= 1) return label;
  const [first, ...rest] = label.split(' ');
  const pl = /(s|x|z)$/.test(first) ? first : /(eau|eu)$/.test(first) ? first + 'x' : /^carré$/.test(first) ? first + 's' : first + 's';
  return [pl, ...rest].join(' ');
}
