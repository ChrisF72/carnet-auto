// Dates en « jour epoch » : nombre de jours depuis le 1970-01-01, comme LocalDate.toEpochDay()
// cote Android. Tous les calculs se font en UTC pour ne jamais dependre du fuseau horaire.

const MS_JOUR = 86400000;

export function jour(annee, mois, jourDuMois) {
  return Math.round(Date.UTC(annee, mois - 1, jourDuMois) / MS_JOUR);
}

export function versDate(j) {
  const d = new Date(j * MS_JOUR);
  return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, jour: d.getUTCDate() };
}

function joursDansMois(annee, mois) {
  return new Date(Date.UTC(annee, mois, 0)).getUTCDate();
}

/** Comme LocalDate.plusMonths : le jour est ramene au dernier jour du mois si besoin. */
export function ajouterMois(j, n) {
  const { annee, mois, jour: jj } = versDate(j);
  const total = annee * 12 + (mois - 1) + n;
  const a = Math.floor(total / 12);
  const m = total - a * 12 + 1;
  return jour(a, m, Math.min(jj, joursDansMois(a, m)));
}

export function ajouterAns(j, n) {
  return ajouterMois(j, n * 12);
}

/** Date du telephone (heure locale), en jour epoch. */
export function aujourdhui() {
  const d = new Date();
  return jour(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** "AAAA-MM-JJ" -> jour epoch, ou null si la date est invalide. */
export function jourDepuisISO(texte) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texte ?? '').trim());
  if (!m) return null;
  const [a, mo, j] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || j < 1 || j > joursDansMois(a, mo)) return null;
  return jour(a, mo, j);
}

/** jour epoch -> "AAAA-MM-JJ" (valeur des champs <input type="date">). */
export function versISO(j) {
  if (j == null) return '';
  const { annee, mois, jour: jj } = versDate(j);
  return `${String(annee).padStart(4, '0')}-${String(mois).padStart(2, '0')}-${String(jj).padStart(2, '0')}`;
}
