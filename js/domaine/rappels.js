// Port 1:1 de domaine/Rappels.kt : memes regles, memes textes.
// Controle technique : premier avant les 4 ans, puis tous les 2 ans ; contre-visite sous
// 2 mois apres un resultat defavorable ; le jour meme apres une defaillance critique.
import { ajouterAns, ajouterMois } from './dates.js';
import * as F from './formats.js';

export const JOURS_PROCHE_CT = 60;
export const JOURS_PROCHE = 30;
export const KM_PROCHE = 1000;

export const Urgence = { DEPASSE: 'DEPASSE', PROCHE: 'PROCHE', INFO: 'INFO' };
const ORDRE_URGENCE = ['DEPASSE', 'PROCHE', 'INFO'];

const rappel = (type, titre, detail, urgence, echeance, idPrevision = null) =>
  ({ type, titre, detail, urgence, echeance, idPrevision });

const dernierControle = (d) =>
  d.controles.reduce((m, c) => (m == null || c.date > m.date ? c : m), null);

export function prochainControle(d) {
  const dernier = dernierControle(d);
  if (dernier) {
    if (dernier.prochaineEcheance != null) return dernier.prochaineEcheance;
    if (dernier.resultat === 'DEFAVORABLE') return ajouterMois(dernier.date, 2);
    if (dernier.resultat === 'CRITIQUE') return dernier.date;
    return ajouterAns(dernier.date, 2);
  }
  const mec = d.vehicule.dateMiseCirculation;
  return mec == null ? null : ajouterAns(mec, 4);
}

export function calculer(d, aujourdhui) {
  const liste = [];
  const km = d.vehicule.kmActuel;

  const ech = prochainControle(d);
  if (ech != null) {
    const reste = ech - aujourdhui;
    const dernier = dernierControle(d);
    liste.push(rappel(
      'CONTROLE_TECHNIQUE',
      dernier && dernier.resultat !== 'FAVORABLE' ? 'Contre-visite' : 'Contrôle technique',
      reste < 0 ? `Échéance dépassée depuis le ${F.date(ech)}` : `À faire avant le ${F.date(ech)}`,
      reste < 0 ? 'DEPASSE' : reste <= JOURS_PROCHE_CT ? 'PROCHE' : 'INFO',
      ech,
    ));
  }

  const v = vidange(d, aujourdhui);
  if (v) liste.push(v);

  const assurance = d.vehicule.echeanceAssurance;
  if (assurance != null) {
    const reste = assurance - aujourdhui;
    if (reste <= JOURS_PROCHE) {
      liste.push(rappel(
        'ASSURANCE', 'Assurance',
        reste < 0 ? `Échéance passée le ${F.date(assurance)}` : `Échéance le ${F.date(assurance)}`,
        reste < 0 ? 'DEPASSE' : 'PROCHE', assurance,
      ));
    }
  }

  for (const p of d.previsions.filter((p) => !p.realisee)) {
    const parDate = p.date == null ? null : p.date - aujourdhui;
    const parKm = p.km == null ? null : p.km - km;
    const depasse = (parDate != null && parDate < 0) || (parKm != null && parKm < 0);
    const proche = (parDate != null && parDate <= JOURS_PROCHE) || (parKm != null && parKm <= KM_PROCHE);
    const morceaux = [];
    if (p.date != null) morceaux.push(`le ${F.date(p.date)}`);
    if (p.km != null) morceaux.push(`à ${F.km(p.km)}`);
    liste.push(rappel(
      'PREVISION', p.titre,
      morceaux.length === 0 ? 'Sans échéance' : 'Prévu ' + morceaux.join(' ou '),
      depasse ? 'DEPASSE' : proche ? 'PROCHE' : 'INFO',
      p.date, p.id,
    ));
  }

  for (const piece of d.pieces) {
    const fin = piece.finGarantie;
    if (fin == null) continue;
    const reste = fin - aujourdhui;
    if (reste >= 0 && reste <= JOURS_PROCHE) {
      liste.push(rappel('GARANTIE', `Garantie : ${piece.nom}`, `Se termine le ${F.date(fin)}`, 'INFO', fin));
    }
  }

  return liste.sort((a, b) =>
    ORDRE_URGENCE.indexOf(a.urgence) - ORDRE_URGENCE.indexOf(b.urgence)
    || (a.echeance ?? Infinity) - (b.echeance ?? Infinity));
}

const VIDANGE = /vidange|r[ée]vision/i;

/** Derniere vidange connue : titre ou commentaire contenant « vidange » ou « révision » (une révision comprend la vidange). */
export function vidange(d, aujourdhui) {
  const v = d.vehicule;
  if (v.intervalleVidangeKm <= 0 && v.intervalleVidangeMois <= 0) return null;
  const derniere = d.interventions
    .filter((i) => VIDANGE.test(i.titre) || VIDANGE.test(i.commentaires))
    .reduce((m, i) => (m == null || i.date > m.date ? i : m), null);
  if (!derniere) return null;
  const prochaineDate = v.intervalleVidangeMois > 0 ? ajouterMois(derniere.date, v.intervalleVidangeMois) : null;
  const prochainKm = v.intervalleVidangeKm > 0 && derniere.km != null ? derniere.km + v.intervalleVidangeKm : null;
  const resteJours = prochaineDate == null ? null : prochaineDate - aujourdhui;
  const resteKm = prochainKm == null ? null : prochainKm - v.kmActuel;
  const depasse = (resteJours != null && resteJours < 0) || (resteKm != null && resteKm < 0);
  const proche = (resteJours != null && resteJours <= JOURS_PROCHE) || (resteKm != null && resteKm <= KM_PROCHE);
  const morceaux = [];
  if (prochaineDate != null) morceaux.push(`le ${F.date(prochaineDate)}`);
  if (prochainKm != null) morceaux.push(`à ${F.km(prochainKm)}`);
  return rappel(
    'VIDANGE', 'Vidange',
    'Prochaine ' + morceaux.join(' ou ') + ` (dernière le ${F.date(derniere.date)})`,
    depasse ? 'DEPASSE' : proche ? 'PROCHE' : 'INFO',
    prochaineDate,
  );
}
