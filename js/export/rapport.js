// Port de export/Rapport.kt : le contenu du document, commun au PDF, a Excel et a Word.
import * as F from '../domaine/formats.js';
import * as S from '../domaine/statistiques.js';
import { prochainControle } from '../domaine/rappels.js';
import { TypeIntervention, ResultatControle, Priorite, CategorieDepense } from '../domaine/modele.js';

/** Une cellule garde sa valeur brute (pour Excel) et son texte (pour PDF et Word). */
const cel = (texte, nombre = null, jour = null) => ({ texte, nombre, jour });
const C = {
  t: (s) => cel(String(s ?? '').trim()),
  euros: (v) => cel(F.euros(v), v ?? null),
  km: (v) => cel(F.km(v), v ?? null),
  date: (j) => cel(j == null ? '' : F.date(j), null, j ?? null),
};
const col = (titre, poids, aDroite = false) => ({ titre, poids, aDroite });

export const SECTIONS = {
  INTERVENTIONS: 'Entretiens et réparations',
  PIECES: 'Pièces remplacées',
  CONTROLES: 'Contrôles techniques',
  PREVISIONS: 'Interventions prévues',
  DEPENSES: 'Autres dépenses',
  BILAN: 'Bilan des coûts',
};

const somme = (l, f) => l.reduce((s, x) => s + (f(x) ?? 0), 0);
const parDate = (a, b) => a.date - b.date;
const deux = (n) => String(n).padStart(2, '0');

/** `o` : { sections: Set de cles SECTIONS, du, au } (jours epoch, nuls = sans limite). */
export function construire(d, o = {}, maintenant = new Date()) {
  const sections = o.sections ?? new Set(Object.keys(SECTIONS));
  const { du = null, au = null } = o;
  const dans = (j) => j == null || ((du == null || j >= du) && (au == null || j <= au));
  const v = d.vehicule;
  const res = [];
  const ajouter = (cle, colonnes, lignes, total) => res.push({ cle, titre: SECTIONS[cle], colonnes, lignes, total });

  const interventions = d.interventions.filter((x) => dans(x.date)).sort(parDate);
  const pieces = d.pieces.filter((x) => dans(x.date)).sort(parDate);
  const controles = d.controles.filter((x) => dans(x.date)).sort(parDate);
  const depenses = d.depenses.filter((x) => dans(x.date)).sort(parDate);

  if (sections.has('INTERVENTIONS')) ajouter('INTERVENTIONS',
    [col('Date', 1.1), col('Type', 1.1), col('Intervention', 2.4), col('Kilométrage', 1.2, true), col('Garage', 1.5), col('Coût', 1.1, true), col('Commentaires', 2.4)],
    interventions.map((x) => [C.date(x.date), C.t(TypeIntervention[x.type]), C.t(x.titre), C.km(x.km), C.t(x.garage), C.euros(x.cout), C.t(x.commentaires)]),
    somme(interventions, (x) => x.cout));

  if (sections.has('PIECES')) ajouter('PIECES',
    [col('Date', 1.1), col('Pièce', 2.2), col('Référence / marque', 1.8), col('Kilométrage', 1.2, true), col('Coût', 1.1, true), col("Garantie jusqu'au", 1.3)],
    pieces.map((x) => [C.date(x.date), C.t(x.nom), C.t([x.reference, x.marque].filter((s) => s?.trim()).join(' · ')), C.km(x.km), C.euros(x.cout), C.date(x.finGarantie)]),
    somme(pieces, (x) => x.cout));

  if (sections.has('CONTROLES')) ajouter('CONTROLES',
    [col('Date', 1.1), col('Résultat', 1.7), col('Kilométrage', 1.2, true), col('Centre', 1.5), col('Coût', 1, true), col('Défaillances', 3)],
    controles.map((x) => [C.date(x.date), C.t(ResultatControle[x.resultat]), C.km(x.km), C.t(x.centre), C.euros(x.cout), C.t(x.defaillances)]),
    somme(controles, (x) => x.cout));

  if (sections.has('PREVISIONS')) {
    const prev = d.previsions.filter((x) => !x.realisee);
    ajouter('PREVISIONS',
      [col('Échéance', 1.1), col('Intervention', 2.6), col('Kilométrage', 1.2, true), col('Coût estimé', 1.2, true), col('Priorité', 1), col('Notes', 2.2)],
      prev.map((x) => [C.date(x.date), C.t(x.titre), C.km(x.km), C.euros(x.coutEstime), C.t(Priorite[x.priorite]), C.t(x.notes)]),
      somme(prev, (x) => x.coutEstime));
  }

  if (sections.has('DEPENSES')) ajouter('DEPENSES',
    [col('Date', 1.1), col('Catégorie', 1.8), col('Kilométrage', 1.2, true), col('Litres', 0.9, true), col('Montant', 1.1, true), col('Notes', 2.4)],
    depenses.map((x) => [C.date(x.date), C.t(CategorieDepense[x.categorie]), C.km(x.km),
      cel(x.litres == null ? '' : F.nombre(x.litres), x.litres ?? null), C.euros(x.montant), C.t(x.notes)]),
    somme(depenses, (x) => x.montant));

  const totalPeriode = somme(interventions, (x) => x.cout) + somme(pieces, (x) => x.cout)
    + somme(controles, (x) => x.cout) + somme(depenses, (x) => x.montant);

  if (sections.has('BILAN')) {
    const parRubrique = new Map();
    for (const l of S.lignes({ ...d, interventions, pieces, controles, depenses })) {
      parRubrique.set(l.rubrique, (parRubrique.get(l.rubrique) ?? 0) + l.montant);
    }
    ajouter('BILAN', [col('Rubrique', 3), col('Montant', 1.2, true), col('Part', 1, true)],
      [...parRubrique].sort((a, b) => b[1] - a[1]).map(([rubrique, montant]) => {
        const part = totalPeriode > 0 ? (montant / totalPeriode) * 100 : 0;
        return [C.t(rubrique), C.euros(montant), cel(`${F.nombre(part, 1)} %`, part)];
      }),
      totalPeriode);
  }

  const ct = prochainControle(d);
  const fiche = [
    ['Véhicule', v.nom],
    ['Marque / modèle', [v.marque, v.modele].filter((s) => s?.trim()).join(' ')],
    ['Immatriculation', v.immatriculation],
    ['N° de série (VIN)', v.vin],
    ['Carburant', v.carburant],
    ['Mise en circulation', v.dateMiseCirculation != null ? F.date(v.dateMiseCirculation) : (v.annee?.toString() ?? '')],
    ['Kilométrage actuel', v.kmActuel > 0 ? F.km(v.kmActuel) : ''],
    ['Prochain contrôle technique', ct != null ? F.date(ct) : ''],
  ].filter(([, val]) => String(val ?? '').trim());

  const periode = du == null && au == null ? "Tout l'historique"
    : du == null ? `Jusqu'au ${F.date(au)}`
      : au == null ? `Depuis le ${F.date(du)}`
        : `Du ${F.date(du)} au ${F.date(au)}`;

  const m = maintenant;
  return {
    titre: `Carnet d'entretien — ${v.nom}`,
    vehicule: fiche,
    periode,
    genereLe: `${deux(m.getDate())}/${deux(m.getMonth() + 1)}/${m.getFullYear()} à ${deux(m.getHours())}:${deux(m.getMinutes())}`,
    sections: res,
    totalPeriode,
  };
}

export function nomFichier(d, extension, maintenant = new Date()) {
  const base = (d.vehicule.nom.trim() || 'vehicule').replace(/[^A-Za-z0-9À-ÿ_-]+/g, '-').replace(/^-+|-+$/g, '');
  const m = maintenant;
  return `carnet-${base}-${m.getFullYear()}-${deux(m.getMonth() + 1)}-${deux(m.getDate())}.${extension}`;
}

/** Colonne qui recoit le total en pied de tableau. */
export const colonneTotal = (s) => s.colonnes.findIndex((c) => c.titre.startsWith('Coût') || c.titre === 'Montant');
