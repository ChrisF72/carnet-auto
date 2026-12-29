// Prestations proposees en boutons, classees comme dans les garages (Midas, Speedy, Norauto, Feu Vert).
// SEULE liste de l'appli : interventions, previsions et pieces. La meme existe en Kotlin (domaine/Prestations.kt),
// un test verifie qu'elles sont identiques.
// `*` = une prestation, pas une piece (absente de l'ecran « Pieces »).
// Ne jamais ecrire « vidange » ou « revision » pour autre chose que l'huile moteur : ces mots
// remettent le rappel de vidange a zero.
const CATALOGUE = [
  ["Vidange et révision", "ENTRETIEN", ["Vidange*", "Révision*", "Filtre à huile", "Filtre à air", "Filtre à habitacle", "Filtre à carburant", "Bougies"]],
  ["Liquides", "ENTRETIEN", ["Liquide de frein", "Liquide de refroidissement", "Huile de boîte", "AdBlue"]],
  ["Pneus et géométrie", "ENTRETIEN", ["Pneus", "Permutation des pneus*", "Équilibrage*", "Crevaison*", "Géométrie / parallélisme*"]],
  ["Distribution et courroies", "ENTRETIEN", ["Courroie de distribution", "Pompe à eau", "Courroie d'accessoires"]],
  ["Climatisation et visibilité", "ENTRETIEN", ["Climatisation*", "Balais d'essuie-glace"]],
  ["Freinage", "REPARATION", ["Plaquettes de frein", "Disques de frein", "Étriers de frein", "Freins à tambour", "Frein à main"]],
  ["Direction et suspension", "REPARATION", ["Amortisseurs", "Rotules de direction", "Triangles de suspension", "Roulement de roue", "Cardans"]],
  ["Moteur et transmission", "REPARATION", ["Embrayage", "Radiateur", "Injecteurs", "Turbo", "Fuite d'huile*"]],
  ["Échappement et dépollution", "REPARATION", ["Échappement", "Catalyseur", "Filtre à particules", "Vanne EGR"]],
  ["Batterie et électricité", "REPARATION", ["Diagnostic électronique*", "Batterie", "Alternateur", "Démarreur", "Capteur / sonde"]],
  ["Vitrage, éclairage et carrosserie", "REPARATION", ["Pare-brise", "Phares / ampoules", "Rénovation des phares*", "Rétroviseur", "Lève-vitre", "Serrure / centralisation", "Carrosserie*"]],
];

const nom = (p) => p.replace(/\*$/, '');

/** Familles `{ titre, prestations }` pour ENTRETIEN, REPARATION, ou toutes si `type` est nul. */
export const familles = (type = null) => CATALOGUE.filter(([, t]) => type == null || t === type)
  .map(([titre, , liste]) => ({ titre, prestations: liste.map(nom) }));

/** Les memes familles, limitees aux pieces que l'on remplace. */
export const famillesPieces = () => CATALOGUE
  .map(([titre, , liste]) => ({ titre, prestations: liste.filter((p) => !p.endsWith('*')) }))
  .filter((f) => f.prestations.length > 0);
