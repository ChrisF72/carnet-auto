// Interface de stockage commune a IndexedDB (telephone) et a la memoire (tests).
//   lireTout(table) -> obj[]            ecrire(table, obj) -> id (id 0 => nouveau)
//   supprimer(table, id)                remplacerTout(donnees, photos) (une seule transaction)
//   lirePhoto(nom) -> Blob|null         ecrirePhoto(nom, blob)        supprimerPhoto(nom)
//   lireReglage(cle)                    ecrireReglage(cle, valeur)

export const TABLES = ['vehicule', 'intervention', 'piece', 'prevision', 'controle', 'depense', 'justificatif'];

/** Entrepot en memoire : sert aux tests, meme comportement que IndexedDB. */
export class EntrepotMemoire {
  constructor() {
    this.tables = Object.fromEntries(TABLES.map((t) => [t, new Map()]));
    this.photos = new Map();
    this.reglages = new Map();
    this.compteurs = Object.fromEntries(TABLES.map((t) => [t, 0]));
  }
  async lireTout(table) { return [...this.tables[table].values()].map((o) => structuredClone(o)); }
  async ecrire(table, obj) {
    const o = structuredClone(obj);
    if (!o.id) o.id = ++this.compteurs[table];
    else this.compteurs[table] = Math.max(this.compteurs[table], o.id);
    this.tables[table].set(o.id, o);
    return o.id;
  }
  async supprimer(table, id) { this.tables[table].delete(id); }
  async remplacerTout(donnees, photos) {
    for (const t of TABLES) { this.tables[t].clear(); this.compteurs[t] = 0; }
    this.photos.clear();
    for (const [liste, objets] of Object.entries(donnees)) {
      const t = liste.replace(/s$/, '');
      if (TABLES.includes(t)) for (const o of objets) await this.ecrire(t, o);
    }
    for (const [nom, blob] of photos) this.photos.set(nom, blob);
  }
  async lirePhoto(nom) { return this.photos.get(nom) ?? null; }
  async ecrirePhoto(nom, blob) { this.photos.set(nom, blob); }
  async supprimerPhoto(nom) { this.photos.delete(nom); }
  async lireReglage(cle) { return this.reglages.get(cle); }
  async ecrireReglage(cle, valeur) { this.reglages.set(cle, valeur); }
}
