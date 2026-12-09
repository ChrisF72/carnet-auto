// Port de domaine/Statistiques.kt.
import { versDate } from './dates.js';
import { TypeIntervention, CategorieDepense } from './modele.js';

/** Une ligne de cout, quelle que soit son origine : c'est la base de tous les totaux. */
export function lignes(d) {
  return [
    ...d.interventions.map((i) => ({ jour: i.date, rubrique: TypeIntervention[i.type], montant: i.cout })),
    ...d.pieces.map((p) => ({ jour: p.date, rubrique: 'Pièces', montant: p.cout })),
    ...d.controles.map((c) => ({ jour: c.date, rubrique: 'Contrôle technique', montant: c.cout })),
    ...d.depenses.map((x) => ({ jour: x.date, rubrique: CategorieDepense[x.categorie], montant: x.montant })),
  ].filter((l) => l.montant !== 0);
}

const somme = (liste) => liste.reduce((s, l) => s + l.montant, 0);

/** `aujourdhui` en jour epoch. `parMois` : 12 derniers mois, du plus ancien au plus recent. */
export function bilan(d, aujourdhui) {
  const toutes = lignes(d);
  const auj = versDate(aujourdhui);
  const parMois = [];
  for (let k = 11; k >= 0; k--) {
    const index = auj.annee * 12 + (auj.mois - 1) - k;
    const mois = { annee: Math.floor(index / 12), mois: (index % 12) + 1 };
    parMois.push([mois, somme(toutes.filter((l) => {
      const x = versDate(l.jour);
      return x.annee === mois.annee && x.mois === mois.mois;
    }))]);
  }

  // Cout au km : total depense divise par la distance couverte par les releves connus.
  const kms = [d.interventions, d.pieces, d.controles, d.depenses]
    .flatMap((l) => l.map((x) => x.km)).filter((k) => k != null);
  if (d.vehicule.kmActuel > 0) kms.push(d.vehicule.kmActuel);
  const distance = kms.length >= 2 ? Math.max(...kms) - Math.min(...kms) : 0;
  const total = somme(toutes);

  const rubriques = new Map();
  for (const l of toutes) rubriques.set(l.rubrique, (rubriques.get(l.rubrique) ?? 0) + l.montant);

  return {
    totalGeneral: total,
    totalAnnee: somme(toutes.filter((l) => versDate(l.jour).annee === auj.annee)),
    parRubrique: [...rubriques].sort((a, b) => b[1] - a[1]),
    parMois,
    coutAuKm: distance > 0 ? total / distance : null,
    consommationMoyenne: consommation(d),
  };
}

/**
 * Consommation moyenne (L/100 km) a partir des pleins qui portent un kilometrage et des
 * litres. Le premier plein sert de point de depart : ses litres ne comptent pas.
 */
export function consommation(d) {
  const pleins = d.depenses
    .filter((x) => x.categorie === 'CARBURANT' && x.km != null && x.litres != null && x.litres > 0)
    .sort((a, b) => a.km - b.km);
  if (pleins.length < 2) return null;
  const distance = pleins.at(-1).km - pleins[0].km;
  if (distance <= 0) return null;
  const litres = pleins.slice(1).reduce((s, x) => s + x.litres, 0);
  return (litres / distance) * 100;
}
