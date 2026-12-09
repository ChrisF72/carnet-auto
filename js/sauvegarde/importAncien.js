// Port de sauvegarde/ImportAncien.kt : lit `sauvegarde_vehicule.json` de l'ancienne page
// `gestion_vehicule2.html`. Une ligne illisible est ignoree plutot que de faire echouer l'import.
import { jour } from '../domaine/dates.js';
import * as M from '../domaine/modele.js';

const texte = (v) => (v == null ? '' : String(v).trim());

function decimal(v) {
  const t = texte(v).replace(/ /g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function entier(v) {
  const t = texte(v).replace(/ /g, '');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function dateValide(a, m, j) {
  if (m < 1 || m > 12 || j < 1) return null;
  const r = jour(a, m, j);
  const fin = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return j <= fin ? r : null;
}

/** Accepte AAAA-MM-JJ (format de la page), AAAA/MM/JJ et JJ/MM/AAAA (saisie a la main). */
export function lireDate(v) {
  const t = texte(v);
  if (!t) return null;
  let m = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(t);
  if (m) return dateValide(+m[1], +m[2], +m[3]);
  m = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(t);
  if (m) return dateValide(+m[3], +m[2], +m[1]);
  return null;
}

// Meme classement que l'Android (sauvegarde/ImportAncien.kt, objet Classement).
const MOTS_REPARATION = [
  'répar', 'repar', 'panne', 'casse', 'cassé', 'fuite', 'joint de culasse', 'culasse',
  'embrayage', 'démarreur', 'demarreur', 'alternateur', 'radiateur', 'amortisseur',
  'silent', 'turbo', 'injecteur', 'boîte de vitesse', 'boite de vitesse', 'cardan',
  'rotule', 'triangle', 'échappement', 'echappement', 'catalyseur',
  'vanne egr', 'carrosserie', 'pare-brise', 'pare brise', 'dépannage', 'depannage',
  'remorquage', 'crevaison',
];

/** Une panne ou une casse est une reparation ; le reste est de l'entretien. */
export function estReparation(titre) {
  const t = String(titre).toLowerCase();
  return MOTS_REPARATION.some((m) => t.includes(m));
}

/**
 * L'ancienne page n'avait qu'un champ « commentaires », ou l'on notait le plus souvent le
 * garage. Un texte court (3 mots au plus, sans chiffre) part dans le champ garage.
 */
export function garageOuCommentaire(texteBrut) {
  const t = String(texteBrut ?? '').trim();
  const court = t.length >= 1 && t.length <= 30 && t.split(/\s+/).length <= 3 && !/\d/.test(t);
  return court ? [t, ''] : ['', t];
}

const cle = (...champs) => champs.map((c) => (c == null ? '' : String(c).trim().toLowerCase())).join('|');
const CLES = {
  interventions: (o) => cle(o.date, o.titre, o.km, o.cout),
  pieces: (o) => cle(o.date, o.nom, o.km, o.cout),
  previsions: (o) => cle(o.titre, o.date, o.km),
  controles: (o) => cle(o.date, o.km, o.resultat),
};

/**
 * Retire de l'import ce qui est deja dans le vehicule (et les lignes en double dans le fichier) :
 * importer deux fois le meme fichier ne cree aucun doublon.
 */
export function sansDoublons(imp, existant = {}) {
  const res = {};
  for (const [nom, f] of Object.entries(CLES)) {
    const vues = new Set((existant[nom] ?? []).map(f));
    res[nom] = imp[nom].filter((o) => { const k = f(o); if (vues.has(k)) return false; vues.add(k); return true; });
  }
  res.total = res.interventions.length + res.pieces.length + res.previsions.length + res.controles.length;
  return res;
}

/** Leve une erreur en francais si le fichier n'est pas un JSON de l'ancienne page. */
export function lireAncien(contenu, vehiculeId) {
  let racine;
  try {
    racine = JSON.parse(contenu);
  } catch {
    throw new Error("Ce fichier n'est pas une sauvegarde de l'ancienne application");
  }
  if (!racine || typeof racine !== 'object' || Array.isArray(racine)) {
    throw new Error("Ce fichier n'est pas une sauvegarde de l'ancienne application");
  }
  const liste = (cle) => (Array.isArray(racine[cle]) ? racine[cle].filter((o) => o && typeof o === 'object') : []);

  const interventions = liste('historique').flatMap((o) => {
    const date = lireDate(o.date);
    if (date == null) return [];
    const titre = texte(o.type) || 'Entretien';
    const [garage, commentaires] = garageOuCommentaire(texte(o.commentaires));
    return [M.intervention({
      vehiculeId, date, titre, garage, commentaires,
      type: estReparation(titre) ? 'REPARATION' : 'ENTRETIEN',
      km: entier(o.kilometrage), cout: decimal(o.cout) ?? 0,
    })];
  });

  const pieces = liste('pieces').flatMap((o) => {
    const date = lireDate(o.date);
    if (date == null) return [];
    return [M.piece({
      vehiculeId, date, nom: texte(o.piece) || 'Pièce',
      km: entier(o.kilometrage), cout: decimal(o.cout) ?? 0, finGarantie: lireDate(o.garantie),
    })];
  });

  const previsions = liste('planification').flatMap((o) => {
    const titre = texte(o.type);
    if (!titre) return [];
    const p = texte(o.priorite).toLowerCase();
    return [M.prevision({
      vehiculeId, titre, date: lireDate(o.date), km: entier(o.kilometrage), coutEstime: decimal(o.cout),
      priorite: p === 'haute' ? 'HAUTE' : p === 'basse' ? 'BASSE' : 'MOYENNE',
    })];
  });

  const controles = liste('controles').flatMap((o) => {
    const date = lireDate(o.date);
    if (date == null) return [];
    const r = texte(o.resultat).toLowerCase();
    return [M.controle({
      vehiculeId, date, km: entier(o.kilometrage),
      resultat: r.includes('critique') ? 'CRITIQUE' : r.startsWith('d') ? 'DEFAVORABLE' : 'FAVORABLE',
      defaillances: texte(o.defaillances),
    })];
  });

  return {
    interventions, pieces, previsions, controles,
    total: interventions.length + pieces.length + previsions.length + controles.length,
  };
}
