// Preparation des justificatifs : photos reduites (cote le plus long <= 1600 px, JPEG 0,85),
// PDF gardes tels quels.
const MAX_OCTETS = 10 * 1024 * 1024;

export function dimensionsReduites(largeur, hauteur, max = 1600) {
  const plusLong = Math.max(largeur, hauteur);
  if (plusLong <= max) return { largeur, hauteur };
  const f = max / plusLong;
  return { largeur: Math.round(largeur * f), hauteur: Math.round(hauteur * f) };
}

/** `File` -> `{ blob, typeMime }`. Leve une erreur en francais si le fichier ne convient pas. */
export async function preparerJustificatif(fichier) {
  if (fichier.type === 'application/pdf' || /\.pdf$/i.test(fichier.name)) {
    if (fichier.size > MAX_OCTETS) throw new Error('Ce PDF dépasse 10 Mo.');
    return { blob: fichier, typeMime: 'application/pdf' };
  }
  let image;
  try {
    image = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Impossible de lire ce fichier');
  }
  const { largeur, hauteur } = dimensionsReduites(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = largeur;
  canvas.height = hauteur;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; // fond blanc pour les PNG transparents
  g.fillRect(0, 0, largeur, hauteur);
  g.drawImage(image, 0, 0, largeur, hauteur);
  image.close?.();
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob) throw new Error('Impossible de lire ce fichier');
  return { blob, typeMime: 'image/jpeg' };
}
