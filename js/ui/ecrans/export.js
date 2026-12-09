// Ecran « Exporter / imprimer » (port de EcranExport et Exporteur.kt).
import { etat } from '../../app.js';
import { icone } from '../icones.js';
import * as F from '../../domaine/formats.js';
import { aujourdhui, jour, versDate, ajouterMois, jourDepuisISO, versISO } from '../../domaine/dates.js';
import { CategorieDepense } from '../../domaine/modele.js';
import { construire, nomFichier, SECTIONS } from '../../export/rapport.js';
import { ecrireXlsx, ecrireDocx } from '../../export/bureautique.js';
import { ecrirePdf } from '../../export/pdf.js';
import { esc, titreSection, champ, interrupteur, message, attente } from '../composants.js';
import { preparerJustificatif } from '../photos.js';
import { telecharger } from './outils.js';

const FORMATS = {
  PDF: ['PDF', 'pdf', 'application/pdf'],
  EXCEL: ['Excel', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  WORD: ['Word', 'docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};
const PERIODES = { TOUT: "Tout l'historique", ANNEE: 'Cette année', PRECEDENTE: 'Année dernière', DOUZE: '12 derniers mois', PERSO: 'Choisir les dates' };

// Choix gardes d'un affichage a l'autre (comme rememberSaveable)
const choix = { format: 'PDF', periode: 'TOUT', du: null, au: null, sections: new Set(Object.keys(SECTIONS)), photos: true };

function bornes() {
  const auj = aujourdhui();
  const a = versDate(auj).annee;
  switch (choix.periode) {
    case 'ANNEE': return [jour(a, 1, 1), null];
    case 'PRECEDENTE': return [jour(a - 1, 1, 1), jour(a - 1, 12, 31)];
    case 'DOUZE': return [ajouterMois(auj, -12), null];
    case 'PERSO': return [choix.du, choix.au];
    default: return [null, null];
  }
}

/** Photos de factures et de PV des lignes retenues, une par page en annexe (JPEG). */
async function annexes(d, sections, du, au) {
  const dans = (j) => (du == null || j >= du) && (au == null || j <= au);
  const liste = [];
  const ajouter = async (cible, id, legende) => {
    const js = (await etat.depot.justificatifsDe(cible, id)).filter((j) => !j.fichier.endsWith('.pdf'));
    for (const [i, j] of js.entries()) {
      let blob = await etat.depot.lirePhoto(j.fichier);
      if (!blob) continue;
      let o = new Uint8Array(await blob.arrayBuffer());
      if (o[0] !== 0xFF || o[1] !== 0xD8) { // PNG ou autre : converti en JPEG
        try { blob = (await preparerJustificatif(blob)).blob; o = new Uint8Array(await blob.arrayBuffer()); } catch { continue; }
      }
      liste.push({ legende: i === 0 ? legende : `${legende} (${i + 1})`, jpeg: o });
    }
  };
  const trie = (l) => l.filter((x) => dans(x.date)).sort((a, b) => a.date - b.date);
  if (sections.has('INTERVENTIONS')) for (const x of trie(d.interventions)) await ajouter('INTERVENTION', x.id, `${x.titre} du ${F.date(x.date)}`);
  if (sections.has('PIECES')) for (const x of trie(d.pieces)) await ajouter('PIECE', x.id, `${x.nom} du ${F.date(x.date)}`);
  if (sections.has('CONTROLES')) for (const x of trie(d.controles)) await ajouter('CONTROLE', x.id, `Contrôle technique du ${F.date(x.date)}`);
  if (sections.has('DEPENSES')) for (const x of trie(d.depenses)) await ajouter('DEPENSE', x.id, `${CategorieDepense[x.categorie]} du ${F.date(x.date)}`);
  return liste;
}

async function fabriquer() {
  const d = etat.dossier;
  const [du, au] = bornes();
  const r = construire(d, { sections: choix.sections, du, au });
  const [, ext, type] = FORMATS[choix.format];
  const octets = choix.format === 'PDF' ? ecrirePdf(r, choix.photos ? await annexes(d, choix.sections, du, au) : [])
    : choix.format === 'EXCEL' ? ecrireXlsx(r) : ecrireDocx(r);
  return new File([octets], nomFichier(d, ext), { type });
}

/** Feuille de partage d'iOS (Mail, Drive, WhatsApp, Imprimer, Enregistrer dans Fichiers...). */
async function partager(fichier) {
  if (!navigator.canShare?.({ files: [fichier] })) { telecharger(fichier, fichier.name); return; }
  try {
    await navigator.share({ files: [fichier], title: fichier.name.replace(/\.\w+$/, '') });
  } catch (e) {
    // Safari exige un appui recent : la creation du document a pu prendre trop de temps.
    if (e.name === 'NotAllowedError') message('Document prêt', { texte: 'Envoyer', faire: () => partager(fichier) });
    else if (e.name !== 'AbortError') message("L'envoi n'a pas pu s'ouvrir");
  }
}

export function ecranExport(el, ecranSimple) {
  let travail = false;
  const dessiner = () => {
    ecranSimple(el, 'Exporter / imprimer', `
      <div class="body-medium discret">Crée un document propre et daté de l'historique du véhicule : pour une vente, un garage, une assurance ou tes archives.</div>
      ${titreSection('Format')}
      <div class="segments">${Object.entries(FORMATS).map(([k, [l]]) => `<button class="${choix.format === k ? 'choisi' : ''}" data-format="${k}">${l}</button>`).join('')}</div>
      ${titreSection('Période')}
      <div class="puces">${Object.entries(PERIODES).map(([k, l]) => `<button class="puce ${choix.periode === k ? 'choisie' : ''}" data-periode="${k}">${l}</button>`).join('')}</div>
      ${choix.periode === 'PERSO' ? champ({ nom: 'du', libelle: 'Du', type: 'date', effacable: true, valeur: choix.du == null ? '' : versISO(choix.du) })
        + champ({ nom: 'au', libelle: 'Au', type: 'date', effacable: true, valeur: choix.au == null ? '' : versISO(choix.au) }) : ''}
      ${titreSection('Rubriques')}
      <div>${Object.entries(SECTIONS).map(([k, l]) => `<label class="case"><input type="checkbox" data-section="${k}" ${choix.sections.has(k) ? 'checked' : ''}>${esc(l)}</label>`).join('')}</div>
      ${choix.format === 'PDF' ? interrupteur('photos', choix.photos, 'Joindre les photos des factures', 'Ajoutées en annexe, une par page.') : ''}
      <hr class="separateur">
      ${travail ? attente('Création du document…') : ''}
      ${choix.format === 'PDF' ? `<button class="btn plein" data-faire="imprimer" ${travail ? 'disabled' : ''}>${icone('Print')}Imprimer</button>` : ''}
      <button class="btn tonal" data-faire="envoyer" ${travail ? 'disabled' : ''}>${icone('Share')}Envoyer (mail, Drive, WhatsApp…)</button>
      <button class="btn contour" data-faire="enregistrer" ${travail ? 'disabled' : ''}>${icone('Save')}Enregistrer dans le téléphone</button>
      <button class="btn-texte" style="align-self:center" data-faire="apercu" ${travail ? 'disabled' : ''}>${icone('FileOpen')}Aperçu</button>`,
    '', surClic);
    el.querySelector('[name="photos"]')?.addEventListener('change', (e) => { choix.photos = e.target.checked; });
    for (const n of ['du', 'au']) el.querySelector(`[name="${n}"]`)?.addEventListener('change', (e) => { choix[n] = jourDepuisISO(e.target.value); });
    for (const c of el.querySelectorAll('[data-section]')) c.onchange = () => { if (c.checked) choix.sections.add(c.dataset.section); else choix.sections.delete(c.dataset.section); };
  };

  async function surClic(e) {
    const b = e.target.closest('[data-format],[data-periode],[data-faire],[data-effacer]');
    if (!b) return;
    if (b.dataset.effacer) { choix[b.dataset.effacer] = null; dessiner(); return; }
    if (b.dataset.format) { choix.format = b.dataset.format; dessiner(); return; }
    if (b.dataset.periode) { choix.periode = b.dataset.periode; dessiner(); return; }
    if (choix.sections.size === 0) { message('Choisis au moins une rubrique'); return; }
    // La fenetre d'apercu doit s'ouvrir pendant l'appui, avant la creation du document.
    const fenetre = b.dataset.faire === 'apercu' ? window.open('', '_blank') : null;
    travail = true; dessiner();
    let fichier;
    try { fichier = await fabriquer(); } catch (err) { console.error(err); }
    travail = false; dessiner();
    if (!fichier) { fenetre?.close(); message('La création du document a échoué'); return; }
    if (b.dataset.faire === 'enregistrer') { telecharger(fichier, fichier.name); message('Document enregistré'); }
    else if (b.dataset.faire === 'apercu') {
      const url = URL.createObjectURL(fichier);
      if (fenetre) fenetre.location.href = url; else telecharger(fichier, fichier.name);
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } else {
      if (b.dataset.faire === 'imprimer') message('Choisis « Imprimer » dans la liste qui s\'ouvre');
      await partager(fichier);
    }
  }

  dessiner();
}
