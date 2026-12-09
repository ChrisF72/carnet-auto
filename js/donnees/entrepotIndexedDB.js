// Stockage sur le telephone (IndexedDB). Meme interface que EntrepotMemoire (entrepot.js).
import { TABLES } from './entrepot.js';

const NOM_BASE = 'carnet-auto';
const VERSION = 1;

const attendre = (requete) => new Promise((ok, ko) => {
  requete.onsuccess = () => ok(requete.result);
  requete.onerror = () => ko(requete.error);
});
const finTransaction = (tx) => new Promise((ok, ko) => {
  tx.oncomplete = () => ok();
  tx.onerror = () => ko(tx.error);
  tx.onabort = () => ko(tx.error ?? new Error('Transaction annulée'));
});

export async function ouvrirEntrepot() {
  const requete = indexedDB.open(NOM_BASE, VERSION);
  requete.onupgradeneeded = () => {
    const base = requete.result;
    for (const t of TABLES) base.createObjectStore(t, { keyPath: 'id', autoIncrement: true });
    base.createObjectStore('photo');
    base.createObjectStore('reglage');
  };
  return new EntrepotIndexedDB(await attendre(requete));
}

class EntrepotIndexedDB {
  constructor(base) { this.base = base; }

  magasin(nom, mode = 'readonly') { return this.base.transaction(nom, mode).objectStore(nom); }

  lireTout(table) { return attendre(this.magasin(table).getAll()); }

  async ecrire(table, obj) {
    const o = { ...obj };
    if (!o.id) delete o.id; // la base attribue l'identifiant
    const tx = this.base.transaction(table, 'readwrite');
    const id = await attendre(tx.objectStore(table).put(o));
    await finTransaction(tx);
    return id;
  }

  async supprimer(table, id) {
    const tx = this.base.transaction(table, 'readwrite');
    tx.objectStore(table).delete(id);
    await finTransaction(tx);
  }

  /** Tout ou rien : une seule transaction pour les fiches ET les photos. */
  async remplacerTout(donnees, photos) {
    const tx = this.base.transaction([...TABLES, 'photo'], 'readwrite');
    for (const t of TABLES) tx.objectStore(t).clear();
    tx.objectStore('photo').clear();
    for (const t of TABLES) for (const o of donnees[t + 's'] ?? []) tx.objectStore(t).put(o);
    for (const [nom, blob] of photos) tx.objectStore('photo').put(blob, nom);
    await finTransaction(tx);
  }

  async lirePhoto(nom) { return (await attendre(this.magasin('photo').get(nom))) ?? null; }

  async ecrirePhoto(nom, blob) {
    const tx = this.base.transaction('photo', 'readwrite');
    tx.objectStore('photo').put(blob, nom);
    await finTransaction(tx);
  }

  async supprimerPhoto(nom) {
    const tx = this.base.transaction('photo', 'readwrite');
    tx.objectStore('photo').delete(nom);
    await finTransaction(tx);
  }

  lireReglage(cle) { return attendre(this.magasin('reglage').get(cle)); }

  async ecrireReglage(cle, valeur) {
    const tx = this.base.transaction('reglage', 'readwrite');
    tx.objectStore('reglage').put(valeur, cle);
    await finTransaction(tx);
  }
}
