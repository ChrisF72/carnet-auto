// Port de sauvegarde/Archive.kt : `donnees.json` + `justificatifs/<fichier>`, comme l'Android.
import { creerZip, lireZip } from './zip.js';
import { normaliser } from '../domaine/modele.js';

export const PREFIXE = 'carnet-auto-';
const DONNEES = 'donnees.json';
const PHOTOS = 'justificatifs/';

const deux = (n) => String(n).padStart(2, '0');

/** `carnet-auto-AAAAMMJJ-HHMMSS.zip`, heure locale. */
export function nomArchive(d = new Date()) {
  return `${PREFIXE}${d.getFullYear()}${deux(d.getMonth() + 1)}${deux(d.getDate())}-` +
    `${deux(d.getHours())}${deux(d.getMinutes())}${deux(d.getSeconds())}.zip`;
}

/** `photos` : Map(fichier -> Uint8Array). Les justificatifs sans photo sont ignores, comme sur Android. */
export function fabriquerArchive(donnees, photos) {
  const entrees = [{ nom: DONNEES, octets: new TextEncoder().encode(JSON.stringify(normaliser(donnees))) }];
  for (const j of donnees.justificatifs ?? []) {
    const octets = photos.get(j.fichier);
    if (octets) entrees.push({ nom: PHOTOS + j.fichier, octets });
  }
  return creerZip(entrees);
}

/** Lit toute l'archive avant de rendre quoi que ce soit : en cas d'erreur, rien n'est touche. */
export async function lireArchive(octets) {
  const contenu = await lireZip(octets);
  const brut = contenu.get(DONNEES);
  if (!brut) throw new Error('Archive sans données');
  let objet;
  try {
    objet = JSON.parse(new TextDecoder().decode(brut));
  } catch {
    throw new Error('Les données de cette sauvegarde sont illisibles.');
  }
  const photos = new Map();
  for (const [nom, o] of contenu) {
    if (nom.startsWith(PHOTOS)) {
      const fichier = nom.split('/').pop(); // jamais de chemin relatif dans une archive
      if (fichier && fichier !== '..' && fichier !== '.') photos.set(fichier, o);
    }
  }
  return { donnees: normaliser(objet), photos };
}
