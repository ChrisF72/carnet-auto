// Port de donnees/Depot.kt (+ les tris des requetes de BaseAuto.kt).
import * as M from '../domaine/modele.js';
import { TABLES } from './entrepot.js';

export const ERREUR_ECRITURE = "Impossible d'enregistrer sur ce téléphone (mémoire pleine ?)";

const FABRIQUES = {
  vehicule: M.vehicule, intervention: M.intervention, piece: M.piece, prevision: M.prevision,
  controle: M.controle, depense: M.depense, justificatif: M.justificatif,
};
const CIBLE_DE = { intervention: 'INTERVENTION', piece: 'PIECE', controle: 'CONTROLE', depense: 'DEPENSE', prevision: 'PREVISION' };

const parDateDesc = (a, b) => b.date - a.date || b.id - a.id;
const previsionsTriees = (a, b) =>
  (a.realisee - b.realisee) || ((a.date == null) - (b.date == null)) ||
  ((a.date ?? 0) - (b.date ?? 0)) || ((a.km ?? -1) - (b.km ?? -1));

export const extension = (typeMime) =>
  (typeMime ?? '').includes('pdf') ? 'pdf' : (typeMime ?? '').includes('png') ? 'png' : 'jpg';

export class Depot {
  constructor(entrepot, surModification = () => {}) {
    this.entrepot = entrepot;
    this.surModification = surModification;
  }

  async ecriture(action) {
    let r;
    try {
      r = await action();
    } catch (e) {
      console.error(e);
      throw new Error(ERREUR_ECRITURE);
    }
    this.surModification();
    return r;
  }

  async vehicules() {
    return (await this.entrepot.lireTout('vehicule'))
      .sort((a, b) => a.nom.toLowerCase().localeCompare(b.nom.toLowerCase()));
  }

  async element(table, id) {
    return (await this.entrepot.lireTout(table)).find((o) => o.id === id) ?? null;
  }

  /** Enregistre (cree si id = 0) et rend l'identifiant. */
  enregistrer(table, obj) {
    return this.ecriture(() => this.entrepot.ecrire(table, FABRIQUES[table](obj)));
  }

  /** Supprime aussi les justificatifs lies et leurs photos ; un vehicule emporte tout ce qui en depend. */
  supprimer(table, id) {
    return this.ecriture(async () => {
      if (table === 'vehicule') {
        for (const t of TABLES.filter((t) => t !== 'vehicule')) {
          for (const o of await this.entrepot.lireTout(t)) {
            if (o.vehiculeId !== id) continue;
            if (t === 'justificatif') await this.entrepot.supprimerPhoto(o.fichier);
            await this.entrepot.supprimer(t, o.id);
          }
        }
      } else {
        for (const j of await this.justificatifsDe(CIBLE_DE[table], id)) await this.retirerJustificatif(j);
      }
      await this.entrepot.supprimer(table, id);
    });
  }

  async retirerJustificatif(j) {
    await this.entrepot.supprimerPhoto(j.fichier);
    await this.entrepot.supprimer('justificatif', j.id);
  }

  supprimerJustificatif(j) { return this.ecriture(() => this.retirerJustificatif(j)); }

  async justificatifsDe(cible, cibleId) {
    return (await this.entrepot.lireTout('justificatif'))
      .filter((j) => j.cible === cible && j.cibleId === cibleId)
      .sort((a, b) => a.ajouteLe - b.ajouteLe);
  }

  /** `cible` : nom de table (intervention...) ou nom d'enumeration (INTERVENTION...). */
  ajouterJustificatif(vehiculeId, cible, cibleId, blob, typeMime) {
    return this.ecriture(async () => {
      const fichier = `${crypto.randomUUID()}.${extension(typeMime)}`;
      await this.entrepot.ecrirePhoto(fichier, blob);
      const j = M.justificatif({ vehiculeId, cible: CIBLE_DE[cible] ?? cible, cibleId, fichier, ajouteLe: Date.now() });
      j.id = await this.entrepot.ecrire('justificatif', j);
      return j;
    });
  }

  lirePhoto(nom) { return this.entrepot.lirePhoto(nom); }

  /** Toutes les donnees d'un vehicule, triees comme sur Android. Nul si le vehicule n'existe pas. */
  async dossier(vehiculeId) {
    const vehicule = await this.element('vehicule', vehiculeId);
    if (!vehicule) return null;
    const de = async (t) => (await this.entrepot.lireTout(t)).filter((o) => o.vehiculeId === vehiculeId);
    return {
      vehicule,
      interventions: (await de('intervention')).sort(parDateDesc),
      pieces: (await de('piece')).sort(parDateDesc),
      previsions: (await de('prevision')).sort(previsionsTriees),
      controles: (await de('controle')).sort(parDateDesc),
      depenses: (await de('depense')).sort(parDateDesc),
      justificatifs: await de('justificatif'),
    };
  }

  async toutLire() {
    const d = { version: 1 };
    for (const t of TABLES) d[t + 's'] = await this.entrepot.lireTout(t);
    return M.normaliser(d);
  }

  /** Remplace tout (restauration). `photos` : Map(fichier -> Blob). Ne declenche pas de sauvegarde. */
  async remplacerTout(donnees, photos) {
    try {
      await this.entrepot.remplacerTout(M.normaliser(donnees), photos);
    } catch (e) {
      console.error(e);
      throw new Error(ERREUR_ECRITURE);
    }
  }

  /** Photos de tous les justificatifs, pour l'archive : Map(fichier -> Uint8Array). */
  async photosPourArchive(justificatifs) {
    const photos = new Map();
    for (const j of justificatifs) {
      const blob = await this.entrepot.lirePhoto(j.fichier);
      if (blob) photos.set(j.fichier, new Uint8Array(await blob.arrayBuffer()));
    }
    return photos;
  }
}
