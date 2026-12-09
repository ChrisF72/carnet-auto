// Port de donnees/Entites.kt. L'ordre des champs est celui de Kotlin : la sauvegarde JSON
// s'ecrit dans le meme ordre que celle de l'Android, et chaque champ y figure (defauts et null compris).

export const TypeIntervention = { ENTRETIEN: 'Entretien', REPARATION: 'Réparation' };
export const Priorite = { BASSE: 'Basse', MOYENNE: 'Moyenne', HAUTE: 'Haute' };
export const ResultatControle = {
  FAVORABLE: 'Favorable',
  DEFAVORABLE: 'Défavorable (contre-visite)',
  CRITIQUE: 'Défaillance critique',
};
export const CategorieDepense = {
  CARBURANT: 'Carburant / recharge',
  ASSURANCE: 'Assurance',
  PEAGE_PARKING: 'Péage / parking',
  LAVAGE: 'Lavage',
  EQUIPEMENT: 'Équipement / accessoire',
  AMENDE: 'Amende',
  AUTRE: 'Autre',
};
export const Cible = {
  INTERVENTION: 'Intervention',
  PIECE: 'Pièce',
  CONTROLE: 'Contrôle technique',
  DEPENSE: 'Dépense',
  PREVISION: 'Prévision',
};

// Types : 'i' entier, 'd' decimal, 's' texte, 'b' booleen, ou un objet d'enumeration.
// Suffixe '?' : nul permis. Les champs obligatoires en Kotlin recoivent un defaut neutre
// (0, '') pour qu'une sauvegarde abimee reste lisible.
const SCHEMAS = {
  vehicule: [
    ['id', 'i', 0], ['nom', 's', ''], ['marque', 's', ''], ['modele', 's', ''],
    ['immatriculation', 's', ''], ['annee', 'i?', null], ['vin', 's', ''], ['carburant', 's', ''],
    ['dateMiseCirculation', 'i?', null], ['kmActuel', 'i', 0], ['kmMisAJourLe', 'i?', null],
    ['echeanceAssurance', 'i?', null], ['assureur', 's', ''], ['intervalleVidangeKm', 'i', 15000],
    ['intervalleVidangeMois', 'i', 12], ['notes', 's', ''],
  ],
  intervention: [
    ['id', 'i', 0], ['vehiculeId', 'i', 0], ['type', TypeIntervention, 'ENTRETIEN'], ['date', 'i', 0],
    ['km', 'i?', null], ['titre', 's', ''], ['garage', 's', ''], ['cout', 'd', 0], ['commentaires', 's', ''],
  ],
  piece: [
    ['id', 'i', 0], ['vehiculeId', 'i', 0], ['date', 'i', 0], ['nom', 's', ''], ['reference', 's', ''],
    ['marque', 's', ''], ['km', 'i?', null], ['cout', 'd', 0], ['finGarantie', 'i?', null], ['notes', 's', ''],
  ],
  prevision: [
    ['id', 'i', 0], ['vehiculeId', 'i', 0], ['titre', 's', ''], ['date', 'i?', null], ['km', 'i?', null],
    ['coutEstime', 'd?', null], ['priorite', Priorite, 'MOYENNE'], ['realisee', 'b', false], ['notes', 's', ''],
  ],
  controle: [
    ['id', 'i', 0], ['vehiculeId', 'i', 0], ['date', 'i', 0], ['resultat', ResultatControle, 'FAVORABLE'],
    ['km', 'i?', null], ['centre', 's', ''], ['cout', 'd', 0], ['defaillances', 's', ''],
    ['prochaineEcheance', 'i?', null],
  ],
  depense: [
    ['id', 'i', 0], ['vehiculeId', 'i', 0], ['date', 'i', 0], ['categorie', CategorieDepense, 'CARBURANT'],
    ['montant', 'd', 0], ['km', 'i?', null], ['litres', 'd?', null], ['notes', 's', ''],
  ],
  justificatif: [
    ['id', 'i', 0], ['vehiculeId', 'i', 0], ['cible', Cible, 'INTERVENTION'], ['cibleId', 'i', 0],
    ['fichier', 's', ''], ['ajouteLe', 'i', 0],
  ],
};

function valeur(type, v, defaut) {
  const nullable = typeof type === 'string' && type.endsWith('?');
  if (v == null) return nullable ? null : defaut;
  if (typeof type === 'object') return Object.hasOwn(type, v) ? v : defaut;
  const n = Number(v);
  switch (type.replace('?', '')) {
    case 'i': return Number.isFinite(n) ? Math.trunc(n) : (nullable ? null : defaut);
    case 'd': return Number.isFinite(n) ? n : (nullable ? null : defaut);
    case 'b': return v === true || v === 'true';
    default: return String(v);
  }
}

/** Objet complet, dans l'ordre Kotlin ; les champs inconnus sont ignores. */
function fabriquer(schema, p = {}) {
  const o = {};
  for (const [nom, type, defaut] of schema) o[nom] = valeur(type, p[nom], defaut);
  return o;
}

export const vehicule = (p) => fabriquer(SCHEMAS.vehicule, p);
export const intervention = (p) => fabriquer(SCHEMAS.intervention, p);
export const piece = (p) => fabriquer(SCHEMAS.piece, p);
export const prevision = (p) => fabriquer(SCHEMAS.prevision, p);
export const controle = (p) => fabriquer(SCHEMAS.controle, p);
export const depense = (p) => fabriquer(SCHEMAS.depense, p);
export const justificatif = (p) => fabriquer(SCHEMAS.justificatif, p);

/** Nom de liste dans DonneesCompletes -> nom de table (et de schema). */
export const TABLES = {
  vehicules: 'vehicule', interventions: 'intervention', pieces: 'piece', previsions: 'prevision',
  controles: 'controle', depenses: 'depense', justificatifs: 'justificatif',
};

export function donneesCompletes(p = {}) {
  const d = { version: 1 };
  for (const [liste, table] of Object.entries(TABLES)) {
    d[liste] = Array.isArray(p[liste]) ? p[liste].map((x) => fabriquer(SCHEMAS[table], x ?? {})) : [];
  }
  return d;
}

/** Lecture tolerante d'un JSON de sauvegarde (Android ou web), comme `ignoreUnknownKeys`. */
export const normaliser = (objet) => donneesCompletes(objet && typeof objet === 'object' ? objet : {});
