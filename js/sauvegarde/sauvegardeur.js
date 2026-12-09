// Port de sauvegarde/Sauvegardeur.kt + travaux/TravailSauvegarde.kt.
// - Chaque modification (re)lance un minuteur de 3 minutes : dix saisies = un seul envoi.
// - Rien n'est jamais efface du Drive.
// - Jeton expire : la sauvegarde reste « en attente » ; la reconnexion silencieuse (qui quitte
//   la page un instant) n'est lancee qu'a l'ouverture de l'application, jamais pendant une saisie.
import { fabriquerArchive, lireArchive, nomArchive } from './archive.js';

/** Une sauvegarde sans aucun vehicule ne protege rien : jamais envoyee ni restauree. */
export const estVide = (donnees) => !donnees?.vehicules?.length;

export const DELAI_MS = 3 * 60 * 1000;

export async function empreinte(donnees) {
  const octets = new TextEncoder().encode(JSON.stringify(donnees));
  const h = await crypto.subtle.digest('SHA-256', octets);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class Sauvegardeur {
  /**
   * `session` : Session de auth.js ; `reconnecter()` : part chez Google en silence ;
   * `apres()` : appele apres chaque sauvegarde reussie (factures visibles).
   */
  constructor({ depot, reglages, drive, session, reconnecter = () => {}, apres = async () => {}, horloge = globalThis }) {
    Object.assign(this, { depot, reglages, drive, session, reconnecter, apres, horloge });
    this.minuteur = null;
    this.enCours = null;
    this.abonnes = new Set();
  }

  abonner(f) { this.abonnes.add(f); return () => this.abonnes.delete(f); }
  prevenir() { for (const f of this.abonnes) f(); }

  /** Appele a chaque modification des donnees. */
  async programmer() {
    await this.reglages.modifier('sauvegardeEnAttente', true);
    this.horloge.clearTimeout(this.minuteur);
    this.minuteur = this.horloge.setTimeout(() => { this.minuteur = null; return this.reprendre(false); }, DELAI_MS);
    this.prevenir();
  }

  /**
   * Envoie la sauvegarde si possible. `auDemarrage` : seul moment ou l'on se permet la
   * reconnexion silencieuse quand le jeton manque.
   */
  async reprendre(auDemarrage = false) {
    const r = await this.reglages.lire();
    if (!r.sauvegardeEnAttente || !r.sauvegardeAuto || !this.session.connu) return;
    if (this.session.jetonValide()) {
      await this.sauvegarder({ seulementSiChange: true }).catch(() => {});
    } else if (auDemarrage && this.session.silencieusePossible()) {
      this.reconnecter();
    }
  }

  /** Rend le fichier envoye, ou nul si rien n'avait change (`seulementSiChange`). */
  sauvegarder({ seulementSiChange = false } = {}) {
    // Un seul envoi a la fois : un deuxieme appel attend le premier.
    const precedent = this.enCours ?? Promise.resolve();
    const tache = precedent.then(() => this.envoyer(seulementSiChange));
    const suivi = tache.catch(() => {}).finally(() => { if (this.enCours === suivi) this.enCours = null; });
    this.enCours = suivi;
    return tache;
  }

  async envoyer(seulementSiChange) {
    const donnees = await this.depot.toutLire();
    // Un carnet vide n'est jamais envoye : il ferait croire a une sauvegarde recente qui ne contient rien.
    if (estVide(donnees)) {
      if (seulementSiChange) { await this.reglages.modifier('sauvegardeEnAttente', false); this.prevenir(); return null; }
      throw new Error("Rien à sauvegarder : aucun véhicule dans l'application.");
    }
    const e = await empreinte(donnees);
    const r = await this.reglages.lire();
    let fichier = null;
    try {
      if (!seulementSiChange || e !== r.empreinte) {
        const photos = await this.depot.photosPourArchive(donnees.justificatifs);
        fichier = await this.drive.envoyer(nomArchive(new Date(this.maintenant())), fabriquerArchive(donnees, photos));
        await this.reglages.modifier('derniereSauvegarde', this.maintenant());
        await this.reglages.modifier('empreinte', e);
      }
      // Une modification faite pendant l'envoi garde la sauvegarde en attente.
      if (e === await empreinte(await this.depot.toutLire())) await this.reglages.modifier('sauvegardeEnAttente', false);
      await this.reglages.modifier('echecSauvegarde', null);
      await this.reglages.modifier('echecLe', null);
    } catch (err) {
      if (err.jetonExpire) this.session.oublierJeton();
      // L'echec n'est plus jamais silencieux : il est retenu et affiche (accueil, ecran Sauvegarde).
      await this.reglages.modifier('echecSauvegarde', err.jetonExpire
        ? "L'accès à ton Google Drive a expiré : reconnecte-toi dans Sauvegarde."
        : (err.message || 'La sauvegarde a échoué.'));
      await this.reglages.modifier('echecLe', this.maintenant());
      this.prevenir();
      throw err;
    }
    await this.apres().catch(() => {});
    this.prevenir();
    return fichier;
  }

  maintenant() { return this.horloge.Date ? this.horloge.Date.now() : Date.now(); }

  lister() { return this.drive.lister(); }

  /** Archive de l'etat actuel du telephone, a proposer en telechargement avant une restauration. */
  async copieLocale() {
    const donnees = await this.depot.toutLire();
    if (estVide(donnees)) throw new Error("Rien à enregistrer : aucun véhicule dans l'application.");
    return fabriquerArchive(donnees, await this.depot.photosPourArchive(donnees.justificatifs));
  }

  /** Telecharge et lit TOUTE l'archive avant de toucher a quoi que ce soit. */
  async restaurer(fichier) {
    return this.restaurerOctets(await this.drive.telecharger(fichier.id));
  }

  /** Restaure une archive (Drive ou fichier du telephone). Refuse une archive illisible ou vide. */
  async restaurerOctets(octets) {
    let lu;
    try { lu = await lireArchive(octets); } catch { throw new Error("Ce fichier n'est pas une sauvegarde Carnet Auto lisible."); }
    const { donnees, photos } = lu;
    if (estVide(donnees)) throw new Error("Cette sauvegarde est vide : rien n'a été remplacé.");
    const blobs = new Map([...photos].map(([nom, o]) => [nom, new Blob([o])]));
    await this.depot.remplacerTout(donnees, blobs);
    await this.reglages.modifier('vehiculeCourant', donnees.vehicules[0]?.id ?? null);
    await this.reglages.modifier('empreinte', await empreinte(await this.depot.toutLire()));
    await this.reglages.modifier('sauvegardeEnAttente', false);
    await this.reglages.modifier('facturesCopiees', []);
    this.prevenir();
  }

  /** Telephone vide + connecte + au moins une sauvegarde : la plus recente, sinon nul. */
  async proposerAuPremierLancement() {
    if (!this.session.jetonValide()) return null;
    if ((await this.depot.vehicules()).length > 0) return null;
    return (await this.lister().catch(() => []))[0] ?? null;
  }

  async etat() {
    const r = await this.reglages.lire();
    if (!this.session.connu) return 'NON_CONNECTE';
    if (this.session.actionNecessaire) return 'RECONNEXION_NECESSAIRE';
    if (r.echecSauvegarde) return 'ECHEC';
    if (!r.sauvegardeAuto) return 'AUTO_COUPEE';
    return r.sauvegardeEnAttente ? 'EN_ATTENTE' : 'A_JOUR';
  }
}
