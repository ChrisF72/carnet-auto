// Port de donnees/Preferences.kt (+ ce dont le web a besoin en plus).
export const DEFAUTS = {
  vehiculeCourant: null,
  compteEmail: null,
  sauvegardeAuto: true,
  derniereSauvegarde: null,
  theme: 'SYSTEME', // SYSTEME | CLAIR | SOMBRE
  rappels: true,
  sauvegardeEnAttente: false,
  stockagePersistant: false,
  facturesCopiees: [],
  empreinte: null, // empreinte des donnees de la derniere sauvegarde envoyee
  echecSauvegarde: null, // raison du dernier echec ; nul quand la derniere tentative a reussi
  echecLe: null,
  sauvegardeVueLe: null, // date (horloge du Drive) de la sauvegarde la plus recente envoyee, restauree ou ecartee ici
};

export const THEMES = { SYSTEME: 'Comme le téléphone', CLAIR: 'Clair', SOMBRE: 'Sombre' };

export class Reglages {
  constructor(entrepot) {
    this.entrepot = entrepot;
    this.abonnes = new Set();
  }

  async lire() {
    const r = { ...DEFAUTS };
    for (const cle of Object.keys(DEFAUTS)) {
      const v = await this.entrepot.lireReglage(cle);
      if (v !== undefined) r[cle] = v;
    }
    return r;
  }

  async modifier(cle, valeur) {
    await this.entrepot.ecrireReglage(cle, valeur);
    for (const f of this.abonnes) f(cle, valeur);
  }

  /** Previent quand un reglage change (pour rafraichir l'ecran). Rend la fonction de desabonnement. */
  abonner(f) { this.abonnes.add(f); return () => this.abonnes.delete(f); }
}
