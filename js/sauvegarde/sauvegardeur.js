// Port de sauvegarde/Sauvegardeur.kt + travaux/TravailSauvegarde.kt.
// - Chaque modification (re)lance un minuteur de 3 minutes : dix saisies = un seul envoi.
// - Rien n'est jamais efface du Drive.
// - Jeton expire (environ 1 h) : renouvele a chaque ouverture de l'application, sinon une sauvegarde
//   plus recente faite ailleurs passerait inapercue. La reconnexion silencieuse quitte la page un
//   instant : jamais pendant une saisie.
import { fabriquerArchive, lireArchive, nomArchive } from './archive.js';

/** Une sauvegarde sans aucun vehicule ne protege rien : jamais envoyee ni restauree. */
export const estVide = (donnees) => !donnees?.vehicules?.length;

export const DELAI_MS = 3 * 60 * 1000;

/**
 * Saisies de l'appareil envoyees juste avant une recuperation : gardees sur le Drive pour ne rien
 * perdre, mais jamais proposees a l'ouverture (sinon les deux appareils se les renverraient).
 */
export const SUFFIXE_AVANT_RECUPERATION = '-avant-recuperation.zip';

/** Une minute de marge : l'horloge de l'appareil et celle du Drive ne sont jamais tout a fait d'accord. */
const MARGE_HORLOGE_MS = 60 * 1000;

/**
 * La sauvegarde du Drive a proposer a l'ouverture : la plus recente, si elle est posterieure a
 * tout ce que cet appareil a deja envoye, restaure ou ecarte. Nul sinon. (Meme regle qu'Android.)
 */
export function sauvegardePlusRecente(liste, vueLe, derniereSauvegarde) {
  const f = liste.filter((x) => !x.nom.endsWith(SUFFIXE_AVANT_RECUPERATION))
    .reduce((m, x) => (m == null || (x.creeLe ?? 0) > (m.creeLe ?? 0) ? x : m), null);
  if (!f) return null;
  const reference = Math.max(vueLe ?? 0, derniereSauvegarde ?? 0);
  return reference === 0 || (f.creeLe ?? 0) > reference + MARGE_HORLOGE_MS ? f : null;
}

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

  /**
   * A l'ouverture : renouvelle le jeton expire, meme si rien n'attend d'etre envoye. `enLigne()`
   * est verifie avant : hors ligne, partir chez Google afficherait une page d'erreur a la place
   * du carnet. Rend vrai si la page part chez Google.
   */
  async renouvelerConnexion(enLigne) {
    if (this.session.jetonValide() || !this.session.silencieusePossible() || !await enLigne()) return false;
    await this.reconnecter();
    return true;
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
        await this.marquerVue(fichier?.creeLe);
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
    await this.restaurerOctets(await this.drive.telecharger(fichier.id));
    await this.marquerVue(fichier.creeLe);
  }

  /** Ne recule jamais : restaurer une ancienne sauvegarde ne fait pas oublier les plus recentes deja vues. */
  async marquerVue(creeLe) {
    if (creeLe > ((await this.reglages.lire()).sauvegardeVueLe ?? 0)) await this.reglages.modifier('sauvegardeVueLe', creeLe);
  }

  /** Vrai si l'appareil contient des saisies qui ne sont dans aucune sauvegarde envoyee. */
  async saisiesNonSauvegardees() {
    const donnees = await this.depot.toutLire();
    return !estVide(donnees) && await empreinte(donnees) !== (await this.reglages.lire()).empreinte;
  }

  /**
   * A l'ouverture : la sauvegarde du Drive plus recente que tout ce que connait l'appareil
   * (y compris un appareil neuf et vide), avec l'indication de saisies locales non envoyees.
   * Nul si rien de neuf, si le Drive n'est pas joignable ou en cas d'erreur.
   */
  async plusRecenteQueLAppareil() {
    if (!this.session.jetonValide()) return null;
    const r = await this.reglages.lire();
    const fichier = sauvegardePlusRecente(await this.lister().catch(() => []), r.sauvegardeVueLe, r.derniereSauvegarde);
    return fichier && { fichier, saisiesNonSauvegardees: await this.saisiesNonSauvegardees() };
  }

  /**
   * Recupere la sauvegarde proposee a l'ouverture. Les saisies de l'appareil absentes du Drive y
   * sont d'abord envoyees a part : si cet envoi echoue, rien n'est remplace.
   */
  async recupererPlusRecente(fichier) {
    if (await this.saisiesNonSauvegardees()) {
      const donnees = await this.depot.toutLire();
      const nom = nomArchive(new Date(this.maintenant())).replace(/\.zip$/, SUFFIXE_AVANT_RECUPERATION);
      await this.drive.envoyer(nom, fabriquerArchive(donnees, await this.depot.photosPourArchive(donnees.justificatifs)));
    }
    await this.restaurer(fichier);
  }

  /** L'utilisateur a refuse de recuperer `fichier` : ne plus le lui proposer. */
  ecarter(fichier) { return this.marquerVue(fichier.creeLe); }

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

  async etat() {
    const r = await this.reglages.lire();
    if (!this.session.connu) return 'NON_CONNECTE';
    if (this.session.actionNecessaire) return 'RECONNEXION_NECESSAIRE';
    if (r.echecSauvegarde) return 'ECHEC';
    if (!r.sauvegardeAuto) return 'AUTO_COUPEE';
    return r.sauvegardeEnAttente ? 'EN_ATTENTE' : 'A_JOUR';
  }
}
