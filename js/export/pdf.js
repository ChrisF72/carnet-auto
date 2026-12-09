// Port de export/ExportPdf.kt : le rapport PDF ecrit a la main (aucune bibliotheque).
// A4 paysage, polices standard Helvetica (pas de fichier de police a embarquer), photos JPEG
// incluses telles quelles. Chaque page porte « Page 3 / 7 » : un document de tracabilite doit
// montrer qu'il est complet.
import * as F from '../domaine/formats.js';
import { colonneTotal } from './rapport.js';

const L = 842, H = 595, MARGE = 36, BAS = H - 34;
const BLEU = [0x1B, 0x3A, 0x8C], BLEU_CLAIR = [0xE8, 0xEE, 0xFB], GRIS = [0x66, 0x66, 0x66];
const BORDURE = [0xBF, 0xC7, 0xD5], ZEBRE = [0xF6, 0xF8, 0xFC], NOIR = [0, 0, 0], BLANC = [255, 255, 255];
const P = {
  titre: { t: 20, g: true, c: BLEU }, sousTitre: { t: 13, g: true, c: BLEU }, texte: { t: 8.5, g: false, c: NOIR },
  gras: { t: 8.5, g: true, c: NOIR }, entete: { t: 8.5, g: true, c: BLANC }, discret: { t: 8, g: false, c: GRIS },
  total: { t: 11, g: true, c: BLANC },
};

// Caracteres hors Latin-1 que l'encodage WinAnsi des polices standard sait afficher.
const WIN = { '€': 128, '‚': 130, '„': 132, '…': 133, 'Œ': 140, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, 'œ': 156, 'Ÿ': 159 };

/** Texte -> chaine PDF litterale en WinAnsi (octets > 127 en octal). */
export function winAnsi(s) {
  let r = '';
  for (const ch of String(s)) {
    let c = ch.codePointAt(0);
    if (ch === '\n' || ch === '\t' || c === 0x202F) c = 32;
    else if (WIN[ch]) c = WIN[ch];
    else if (c > 255 || c < 32 || (c > 126 && c < 160)) c = 63; // '?'
    if (c === 40 || c === 41 || c === 92) r += '\\' + ch;
    else if (c > 126) r += '\\' + c.toString(8);
    else r += String.fromCharCode(c);
  }
  return r;
}

let ctx = null;
/** Largeur d'un texte en points (Helvetica ; Arial a les memes chasses). */
export function mesureCanvas(texte, taille, gras) {
  ctx ??= document.createElement('canvas').getContext('2d');
  ctx.font = `${gras ? 'bold ' : ''}${taille}px Helvetica, Arial, sans-serif`;
  return ctx.measureText(texte).width;
}

/** Dimensions d'un JPEG lues dans son en-tete (marqueur SOF), nul si ce n'est pas un JPEG. */
export function dimensionsJpeg(o) {
  if (o[0] !== 0xFF || o[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < o.length) {
    if (o[i] !== 0xFF) { i++; continue; }
    const m = o[i + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      return { hauteur: (o[i + 5] << 8) | o[i + 6], largeur: (o[i + 7] << 8) | o[i + 8], composantes: o[i + 9] };
    }
    i += 2 + ((o[i + 2] << 8) | o[i + 3]);
  }
  return null;
}

/** Coupe un texte en lignes qui tiennent dans la largeur donnee. */
export function couper(t, largeur, mesure) {
  if (!t) return [];
  const res = [];
  for (const paragraphe of String(t).split('\n')) {
    let ligne = '';
    for (const mot of paragraphe.split(' ')) {
      const essai = ligne ? `${ligne} ${mot}` : mot;
      if (mesure(essai) <= largeur) { ligne = essai; continue; }
      if (ligne) res.push(ligne);
      let reste = mot;
      while (mesure(reste) > largeur && reste.length > 1) {
        let n = 1;
        while (n < reste.length && mesure(reste.slice(0, n + 1)) <= largeur) n++;
        res.push(reste.slice(0, n));
        reste = reste.slice(n);
      }
      ligne = reste;
    }
    res.push(ligne);
  }
  return res;
}

const n2 = (x) => String(Math.round(x * 100) / 100);
const rgb = (c) => c.map((v) => n2(v / 255)).join(' ');

/**
 * `annexes` : [{ legende, jpeg: Uint8Array }]. `mesure(texte, taille, gras)` : largeur en points.
 * Rend les octets du PDF.
 */
export function ecrirePdf(r, annexes = [], mesure = mesureCanvas) {
  const pages = []; // { ops: [], images: [index] }
  let page = null;
  let y = 0;
  const larg = (s, p) => mesure(s, p.t, p.g);
  const ecrire = (s, x, base, p) => {
    if (s) page.ops.push(`BT /F${p.g ? 2 : 1} ${p.t} Tf ${rgb(p.c)} rg ${n2(x)} ${n2(H - base)} Td (${winAnsi(s)}) Tj ET`);
  };
  const rect = (x, yy, w, h, c) => page.ops.push(`${rgb(c)} rg ${n2(x)} ${n2(H - yy - h)} ${n2(w)} ${n2(h)} re f`);
  const cadre = (x, yy, w, h) => page.ops.push(`0.5 w ${rgb(BORDURE)} RG ${n2(x)} ${n2(H - yy - h)} ${n2(w)} ${n2(h)} re S`);
  const arrondi = (x, yy, w, h, rr, c) => {
    const k = rr * 0.5523, x2 = x + w, b = H - yy - h, t = H - yy;
    page.ops.push(`${rgb(c)} rg ${n2(x + rr)} ${n2(b)} m ${n2(x2 - rr)} ${n2(b)} l ${n2(x2 - rr + k)} ${n2(b)} ${n2(x2)} ${n2(b + rr - k)} ${n2(x2)} ${n2(b + rr)} c `
      + `${n2(x2)} ${n2(t - rr)} l ${n2(x2)} ${n2(t - rr + k)} ${n2(x2 - rr + k)} ${n2(t)} ${n2(x2 - rr)} ${n2(t)} c ${n2(x + rr)} ${n2(t)} l `
      + `${n2(x + rr - k)} ${n2(t)} ${n2(x)} ${n2(t - rr + k)} ${n2(x)} ${n2(t - rr)} c ${n2(x)} ${n2(b + rr)} l ${n2(x)} ${n2(b + rr - k)} ${n2(x + rr - k)} ${n2(b)} ${n2(x + rr)} ${n2(b)} c f`);
  };

  const nouvellePage = () => {
    page = { ops: [], images: [] };
    pages.push(page);
    y = MARGE;
    if (pages.length > 1) { ecrire(r.titre, MARGE, y + 8, P.discret); y += 20; }
  };
  const place = (h) => { if (y + h > BAS) nouvellePage(); };

  const ligneTableau = (lignes, largeurs, colonnes, hauteur, fond, p) => {
    let x = MARGE;
    if (fond) rect(MARGE, y, L - 2 * MARGE, hauteur, fond);
    lignes.forEach((morceaux, i) => {
      cadre(x, y, largeurs[i], hauteur);
      morceaux.forEach((m, k) => {
        const tx = colonnes[i].aDroite ? x + largeurs[i] - 4 - larg(m, p) : x + 4;
        ecrire(m, tx, y + 11 + k * 11, p);
      });
      x += largeurs[i];
    });
    y += hauteur;
  };
  const enteteTableau = (s, largeurs) => {
    const lignes = s.colonnes.map((c, i) => couper(c.titre, largeurs[i] - 8, (t) => larg(t, P.entete)));
    ligneTableau(lignes, largeurs, s.colonnes, Math.max(...lignes.map((l) => l.length)) * 11 + 7, BLEU, P.entete);
  };

  // --- Premiere page : titre et fiche du vehicule sur deux colonnes
  nouvellePage();
  rect(MARGE, y, 5, 46, BLEU);
  ecrire(r.titre, MARGE + 14, y + 20, P.titre);
  ecrire(`Période : ${r.periode}`, MARGE + 14, y + 36, P.discret);
  y += 60;
  const moitie = Math.ceil(r.vehicule.length / 2) || 1;
  const largeurCol = (L - 2 * MARGE) / 2;
  const hFiche = moitie * 14 + 14;
  arrondi(MARGE, y, L - 2 * MARGE, hFiche, 6, BLEU_CLAIR);
  r.vehicule.forEach(([cle, val], i) => {
    const x = MARGE + 12 + Math.floor(i / moitie) * largeurCol;
    const yy = y + 18 + (i % moitie) * 14;
    ecrire(`${cle} :`, x, yy, P.discret);
    ecrire(val, x + 130, yy, P.gras);
  });
  y += hFiche + 18;

  // --- Sections
  for (const s of r.sections) {
    place(60);
    ecrire(s.titre, MARGE, y + 12, P.sousTitre);
    y += 22;
    if (s.lignes.length === 0) { ecrire('Aucune donnée sur la période.', MARGE, y + 8, P.discret); y += 22; continue; }
    const utile = L - 2 * MARGE;
    const somme = s.colonnes.reduce((a, c) => a + c.poids, 0);
    const largeurs = s.colonnes.map((c) => (c.poids / somme) * utile);
    enteteTableau(s, largeurs);
    s.lignes.forEach((cellules, n) => {
      const lignes = cellules.map((c, i) => couper(c.texte, largeurs[i] - 8, (t) => larg(t, P.texte)));
      const hauteur = Math.max(1, ...lignes.map((l) => l.length)) * 11 + 6;
      if (y + hauteur > BAS) { nouvellePage(); enteteTableau(s, largeurs); }
      ligneTableau(lignes, largeurs, s.colonnes, hauteur, n % 2 === 1 ? ZEBRE : null, P.texte);
    });
    const ct = colonneTotal(s);
    if (s.total != null && ct >= 0) {
      place(18);
      ligneTableau(s.colonnes.map((_, i) => (i === 0 ? ['Total'] : i === ct ? [F.euros(s.total)] : [])), largeurs, s.colonnes, 17, BLEU_CLAIR, P.gras);
    }
    y += 16;
  }

  // --- Total general
  place(36);
  arrondi(L - MARGE - 320, y, 320, 26, 6, BLEU);
  ecrire(`Total dépensé sur la période : ${F.euros(r.totalPeriode)}`, L - MARGE - 310, y + 17, P.total);
  y += 36;

  // --- Annexes : une photo par page, reduite pour tenir sous le titre
  const images = [];
  for (const a of annexes) {
    const dim = dimensionsJpeg(a.jpeg);
    if (!dim) continue;
    nouvellePage();
    ecrire(`Annexe — ${a.legende}`, MARGE, y + 12, P.sousTitre);
    y += 24;
    const dispoL = L - 2 * MARGE, dispoH = BAS - y - 6;
    const e = Math.min(dispoL / dim.largeur, dispoH / dim.hauteur, 1);
    const w = dim.largeur * e, h = dim.hauteur * e, x = MARGE + (dispoL - w) / 2;
    images.push({ ...dim, octets: a.jpeg });
    page.images.push(images.length);
    page.ops.push(`q ${n2(w)} 0 0 ${n2(h)} ${n2(x)} ${n2(H - y - h)} cm /Im${images.length} Do Q`);
  }

  // --- Pieds de page (le nombre total de pages est connu maintenant)
  pages.forEach((p, i) => {
    page = p;
    page.ops.push(`0.5 w ${rgb(BORDURE)} RG ${MARGE} ${n2(H - BAS - 6)} m ${L - MARGE} ${n2(H - BAS - 6)} l S`);
    ecrire(`Carnet Auto — document généré le ${r.genereLe}`, MARGE, BAS + 18, P.discret);
    const num = `Page ${i + 1} / ${pages.length}`;
    ecrire(num, L - MARGE - larg(num, P.discret), BAS + 18, P.discret);
  });

  return assembler(pages, images);
}

/** Ecrit les objets PDF et la table des positions (xref). */
function assembler(pages, images) {
  const enc = new TextEncoder();
  const objets = []; // chaque objet : liste de morceaux (texte ASCII ou octets)
  const ajouter = (...morceaux) => { objets.push(morceaux); return objets.length; };
  const flux = (dico, octets) => [`<< ${dico} /Length ${octets.length} >>\nstream\n`, octets, '\nendstream'];

  ajouter('<< /Type /Catalog /Pages 2 0 R >>');
  ajouter(''); // Pages, rempli plus bas
  ajouter('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  ajouter('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const idImages = images.map((im) => ajouter(...flux(
    `/Type /XObject /Subtype /Image /Width ${im.largeur} /Height ${im.hauteur} /ColorSpace /${im.composantes === 1 ? 'DeviceGray' : im.composantes === 4 ? 'DeviceCMYK' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode`,
    im.octets)));
  const idPages = pages.map((p) => {
    const contenu = ajouter(...flux('', enc.encode(p.ops.join('\n'))));
    const xo = p.images.length ? `/XObject << ${p.images.map((n) => `/Im${n} ${idImages[n - 1]} 0 R`).join(' ')} >>` : '';
    return ajouter(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${L} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${xo} >> /Contents ${contenu} 0 R >>`);
  });
  objets[1] = [`<< /Type /Pages /Kids [${idPages.map((i) => `${i} 0 R`).join(' ')}] /Count ${pages.length} >>`];

  const parties = [new Uint8Array([...enc.encode('%PDF-1.4\n%'), 0xE2, 0xE3, 0xCF, 0xD3, 10])]; // octets > 127 : fichier binaire
  let pos = parties[0].length;
  const positions = [];
  const pousser = (m) => { const o = typeof m === 'string' ? enc.encode(m) : m; parties.push(o); pos += o.length; };
  objets.forEach((morceaux, i) => {
    positions.push(pos);
    pousser(`${i + 1} 0 obj\n`);
    morceaux.forEach(pousser);
    pousser('\nendobj\n');
  });
  const xref = pos;
  pousser(`xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${positions.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`);
  pousser(`trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const total = new Uint8Array(pos);
  let k = 0;
  for (const p of parties) { total.set(p, k); k += p.length; }
  return total;
}
