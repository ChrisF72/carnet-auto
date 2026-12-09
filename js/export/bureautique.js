// Port de export/Bureautique.kt : Excel (.xlsx) et Word (.docx) ecrits a la main
// (archives ZIP de fichiers XML), sans bibliotheque.
import { creerZip } from '../sauvegarde/zip.js';
import * as F from '../domaine/formats.js';
import { colonneTotal } from './rapport.js';

export const xml = (s) => String(s).replace(/[&<>"']|[\x00-\x08\x0B\x0C\x0E-\x1F]/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c] ?? ' '));

const ENTETE = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const zip = (fichiers) => creerZip(fichiers.map(([nom, t]) => ({ nom, octets: new TextEncoder().encode(t) })));
const RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// --- Excel -------------------------------------------------------------------------------------

const S_TITRE = 1, S_ENTETE = 2, S_TEXTE = 3, S_EUROS = 4, S_ENTIER = 5, S_DECIMAL = 6, S_POURCENT = 7,
  S_TOTAL_LIBELLE = 8, S_TOTAL_EUROS = 9, S_GRIS = 10, S_DATE = 11;
/** Excel compte les jours depuis le 30/12/1899 : le jour epoch 0 (01/01/1970) vaut 25569. */
export const DECALAGE_EXCEL = 25569;

/** Excel limite le nom d'une feuille a 31 caracteres, sans [ ] : * ? / \ et unique. */
export function nomFeuille(titre, existants) {
  let nom = titre.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim();
  let n = 2;
  while (existants.includes(nom)) nom = `${titre.slice(0, 28).trim()} ${n++}`;
  return nom;
}

export function colonne(index) {
  let i = index + 1;
  let s = '';
  while (i > 0) { s = String.fromCharCode(65 + ((i - 1) % 26)) + s; i = Math.floor((i - 1) / 26); }
  return s;
}

class Feuilleur {
  constructor() { this.lignes = ''; this.ligne = 0; }
  ajouter(...cellules) { this.ligne++; this.lignes += `<row r="${this.ligne}">${cellules.join('')}</row>`; }
  texte(c, t, s) { return `<c r="${colonne(c)}${this.ligne + 1}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${xml(t)}</t></is></c>`; }
  nombre(c, v, s) { return `<c r="${colonne(c)}${this.ligne + 1}" s="${s}"><v>${v}</v></c>`; }
}

function feuille(largeurs, contenu, figer, filtre) {
  return `${ENTETE}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + (figer != null ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${figer}" topLeftCell="A${figer + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : '')
    + `<cols>${largeurs.map((l, i) => `<col min="${i + 1}" max="${i + 1}" width="${l}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${contenu}</sheetData>`
    + (filtre ? `<autoFilter ref="${filtre}"/>` : '')
    + '<pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>';
}

function synthese(r) {
  const f = new Feuilleur();
  f.ajouter(f.texte(0, r.titre, S_TITRE));
  f.ajouter(f.texte(0, `Période : ${r.periode}`, S_GRIS));
  f.ajouter(f.texte(0, `Document généré le ${r.genereLe}`, S_GRIS));
  f.ajouter();
  f.ajouter(f.texte(0, 'Fiche du véhicule', S_ENTETE), f.texte(1, '', S_ENTETE));
  for (const [cle, val] of r.vehicule) f.ajouter(f.texte(0, cle, S_TEXTE), f.texte(1, val, S_TEXTE));
  f.ajouter();
  f.ajouter(f.texte(0, 'Section', S_ENTETE), f.texte(1, 'Lignes', S_ENTETE), f.texte(2, 'Total', S_ENTETE));
  for (const s of r.sections.filter((x) => x.cle !== 'BILAN')) {
    f.ajouter(f.texte(0, s.titre, S_TEXTE), f.nombre(1, s.lignes.length, S_ENTIER),
      s.total != null ? f.nombre(2, s.total, S_EUROS) : f.texte(2, '', S_TEXTE));
  }
  f.ajouter(f.texte(0, 'Total dépensé sur la période', S_TOTAL_LIBELLE), f.texte(1, '', S_TOTAL_LIBELLE), f.nombre(2, r.totalPeriode, S_TOTAL_EUROS));
  return feuille([38, 40, 16], f.lignes, null, null);
}

function celluleXlsx(f, i, c) {
  // Une vraie date Excel : la colonne se trie et se filtre par date, pas par texte.
  if (c.jour != null) return f.nombre(i, c.jour + DECALAGE_EXCEL, S_DATE);
  if (c.nombre == null) return f.texte(i, c.texte, S_TEXTE);
  const style = c.texte.endsWith('€') ? S_EUROS : c.texte.endsWith('km') ? S_ENTIER : c.texte.endsWith('%') ? S_POURCENT : S_DECIMAL;
  return f.nombre(i, style === S_POURCENT ? c.nombre / 100 : c.nombre, style);
}

function sectionXlsx(s) {
  const f = new Feuilleur();
  f.ajouter(...s.colonnes.map((c, i) => f.texte(i, c.titre, S_ENTETE)));
  for (const cellules of s.lignes) f.ajouter(...cellules.map((c, i) => celluleXlsx(f, i, c)));
  const ct = colonneTotal(s);
  if (s.total != null && s.lignes.length && ct >= 0) {
    f.ajouter(...s.colonnes.map((_, i) => (i === 0 ? f.texte(i, 'Total', S_TOTAL_LIBELLE)
      : i === ct ? f.nombre(i, s.total, S_TOTAL_EUROS) : f.texte(i, '', S_TOTAL_LIBELLE))));
  }
  const filtre = s.lignes.length ? `A1:${colonne(s.colonnes.length - 1)}${s.lignes.length + 1}` : null;
  return feuille(s.colonnes.map((c) => Math.min(60, Math.max(10, Math.round(c.poids * 110) / 10))), f.lignes, 1, filtre);
}

export function ecrireXlsx(r) {
  const feuilles = [['Synthèse', synthese(r)]];
  for (const s of r.sections) feuilles.push([nomFeuille(s.titre, feuilles.map((x) => x[0])), sectionXlsx(s)]);
  const n = feuilles.length;
  const idx = [...Array(n).keys()];
  return zip([
    ['[Content_Types].xml', `${ENTETE}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + idx.map((i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '</Types>'],
    ['_rels/.rels', `${ENTETE}<Relationships xmlns="${RELS}"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${ENTETE}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFFICE}"><sheets>`
      + feuilles.map(([nom], i) => `<sheet name="${xml(nom)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', `${ENTETE}<Relationships xmlns="${RELS}">`
      + idx.map((i) => `<Relationship Id="rId${i + 1}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${n + 1}" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...feuilles.map(([, x], i) => [`xl/worksheets/sheet${i + 1}.xml`, x]),
  ]);
}

const STYLES = `${ENTETE}
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="4">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="16"/><color rgb="FF1B3A8C"/><name val="Calibri"/></font>
<font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1B3A8C"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEFB"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFBFC7D5"/></left><right style="thin"><color rgb="FFBFC7D5"/></right><top style="thin"><color rgb="FFBFC7D5"/></top><bottom style="thin"><color rgb="FFBFC7D5"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="12">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="10" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// --- Word --------------------------------------------------------------------------------------

const BLEU = '1B3A8C';
const CLAIR = 'E8EEFB';

function run(texte, taille, gras, italique, couleur) {
  const rpr = '<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>' + (gras ? '<w:b/>' : '') + (italique ? '<w:i/>' : '')
    + (couleur ? `<w:color w:val="${couleur}"/>` : '') + `<w:sz w:val="${taille}"/><w:szCs w:val="${taille}"/></w:rPr>`;
  // Les retours a la ligne d'un commentaire deviennent de vrais sauts de ligne Word.
  return `<w:r>${rpr}${String(texte).split('\n').map((t) => `<w:t xml:space="preserve">${xml(t)}</w:t>`).join('<w:br/>')}</w:r>`;
}

const paragraphe = (texte, { taille = 22, gras = false, italique = false, couleur = null, apres = 120, aDroite = false } = {}) =>
  `<w:p><w:pPr><w:spacing w:before="0" w:after="${apres}"/>${aDroite ? '<w:jc w:val="right"/>' : ''}</w:pPr>${run(texte, taille, gras, italique, couleur)}</w:p>`;

const titre = (t) => `<w:p><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="${BLEU}"/></w:pBdr></w:pPr>${run(t, 28, true, false, BLEU)}</w:p>`;

const celluleDocx = (texte, largeur, fond, gras, couleur, aDroite) =>
  `<w:tc><w:tcPr><w:tcW w:w="${largeur}" w:type="dxa"/>${fond ? `<w:shd w:val="clear" w:color="auto" w:fill="${fond}"/>` : ''}</w:tcPr>`
  + paragraphe(texte, { taille: 18, gras, couleur, apres: 0, aDroite }) + '</w:tc>';

function tableau(colonnes, lignes, total) {
  const largeurTotale = 15138; // largeur utile en paysage, en vingtiemes de point
  const somme = colonnes.reduce((s, c) => s + c.poids, 0);
  const largeurs = colonnes.map((c) => Math.trunc((c.poids / somme) * largeurTotale));
  let t = `<w:tbl><w:tblPr><w:tblW w:w="${largeurTotale}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>`
    + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="BFC7D5"/>`).join('')
    + '</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>'
    + largeurs.map((l) => `<w:gridCol w:w="${l}"/>`).join('') + '</w:tblGrid>';
  // Ligne d'en-tete, repetee en haut de chaque page.
  t += '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + colonnes.map((c, i) => celluleDocx(c.titre, largeurs[i], BLEU, true, 'FFFFFF', c.aDroite)).join('') + '</w:tr>';
  lignes.forEach((l, n) => {
    t += '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + l.map((c, i) => celluleDocx(c.texte, largeurs[i], n % 2 === 1 ? 'F6F8FC' : null, false, null, colonnes[i].aDroite)).join('') + '</w:tr>';
  });
  const ct = colonneTotal({ colonnes });
  if (total != null && ct >= 0) {
    t += '<w:tr>' + colonnes.map((c, i) => celluleDocx(i === 0 ? 'Total' : i === ct ? F.euros(total) : '', largeurs[i], CLAIR, true, null, c.aDroite)).join('') + '</w:tr>';
  }
  return t + '</w:tbl>';
}

export function ecrireDocx(r) {
  let corps = paragraphe(r.titre, { taille: 36, gras: true, couleur: BLEU, apres: 60 })
    + paragraphe(`Période : ${r.periode}`, { taille: 20, italique: true, couleur: '666666', apres: 0 })
    + paragraphe(`Document généré le ${r.genereLe}`, { taille: 20, italique: true, couleur: '666666', apres: 240 })
    + titre('Fiche du véhicule')
    + tableau([{ titre: 'Information', poids: 1.3 }, { titre: 'Valeur', poids: 2.7 }], r.vehicule.map(([c, v]) => [{ texte: c }, { texte: v }]), null);
  for (const s of r.sections) {
    corps += titre(s.titre) + (s.lignes.length === 0
      ? paragraphe('Aucune donnée sur la période.', { taille: 20, italique: true, couleur: '666666' })
      : tableau(s.colonnes, s.lignes, s.total));
  }
  corps += paragraphe('') + paragraphe(`Total dépensé sur la période : ${F.euros(r.totalPeriode)}`, { taille: 24, gras: true, couleur: BLEU });
  const document = `${ENTETE}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${corps}`
    // A4 paysage, marges de 1,5 cm : les tableaux ont jusqu'a sept colonnes.
    + '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>';
  return zip([
    ['[Content_Types].xml', `${ENTETE}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['_rels/.rels', `${ENTETE}<Relationships xmlns="${RELS}"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/document.xml', document],
  ]);
}
