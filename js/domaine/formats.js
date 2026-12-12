// Port de domaine/Formats.kt : memes rendus que l'application Android.
import { versDate } from './dates.js';

const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
  'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS_COURTS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];

/** Les espaces insecables de Intl sont remplacees par des espaces normales, comme sur Android. */
const espaces = (t) => t.replace(/[  ]/g, ' ');
const deux = (n) => String(n).padStart(2, '0');

export function date(j) {
  if (j == null) return '—';
  const d = versDate(j);
  return `${deux(d.jour)}/${deux(d.mois)}/${d.annee}`;
}

export function dateLongue(j) {
  if (j == null) return '—';
  const d = versDate(j);
  return `${d.jour} ${MOIS_LONGS[d.mois - 1]} ${d.annee}`;
}

export function mois(j) {
  return MOIS_COURTS[versDate(j).mois - 1];
}

export function moisNumero(numero) {
  return MOIS_COURTS[numero - 1];
}

const fmtEuros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const fmtEntier = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export function euros(montant) {
  if (montant == null || Number.isNaN(montant)) return '—';
  return espaces(fmtEuros.format(montant));
}

export function km(valeur) {
  if (valeur == null) return '—';
  return espaces(fmtEntier.format(valeur)) + ' km';
}

export function nombre(valeur, decimales = 2) {
  if (valeur == null || Number.isNaN(valeur)) return '—';
  return espaces(new Intl.NumberFormat('fr-FR', { maximumFractionDigits: decimales, minimumFractionDigits: 0 }).format(valeur));
}

const nettoyer = (texte) => String(texte ?? '').trim().replace(/[\s  ]/g, '');

/** Accepte « 12,5 », « 12.5 », « 1 250 » : le clavier francais met une virgule. */
export function lireNombre(texte) {
  const t = nettoyer(texte).replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/** Ajoute une suggestion au texte deja saisi (« Vidange + filtre à huile ») au lieu de le remplacer. */
export function ajouterSuggestion(texte, s) {
  const t = String(texte ?? '').trim().replace(/\+$/, '').trim();
  if (!t) return s;
  if (t.toLowerCase().includes(s.toLowerCase())) return t;
  return `${t} + ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
}

export function lireEntier(texte) {
  const t = nettoyer(texte);
  if (!/^-?\d+$/.test(t)) return null;
  return Number(t);
}
