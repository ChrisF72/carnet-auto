// Client Google Drive v3 (REST). Memes regles que sauvegarde/Drive.kt (Android) :
// sauvegardes dans le dossier visible « Carnet Auto - sauvegardes », retrouve par sa marque
// appProperties { carnetAuto: 'sauvegardes' } ; seuls les fichiers `carnet-auto-*` comptent ;
// aucune suppression.
import { PREFIXE } from '../sauvegarde/archive.js';

const API = 'https://www.googleapis.com/drive/v3';
const ENVOI = 'https://www.googleapis.com/upload/drive/v3/files';
const TYPE_DOSSIER = 'application/vnd.google-apps.folder';
export const NOM_DOSSIER_SAUVEGARDES = 'Carnet Auto - sauvegardes';
export const MARQUE_SAUVEGARDES = { carnetAuto: 'sauvegardes' };

export class ErreurDrive extends Error {
  constructor(message, { jetonExpire = false, droitsManquants = false } = {}) {
    super(message);
    this.jetonExpire = jetonExpire;
    this.droitsManquants = droitsManquants;
  }
}

/** Valeur placee entre apostrophes dans une requete `q`. */
export const echapper = (v) => String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export const requeteMarque = (proprietes, dossier = true) =>
  [
    ...(dossier ? [`mimeType='${TYPE_DOSSIER}'`] : []),
    'trashed=false',
    ...Object.entries(proprietes).map(([k, v]) => `appProperties has { key='${echapper(k)}' and value='${echapper(v)}' }`),
  ].join(' and ');

const lireFichier = (o) => ({
  id: o.id, nom: o.name ?? '', creeLe: o.createdTime ? Date.parse(o.createdTime) : 0, taille: Number(o.size ?? 0),
});

export class ClientDrive {
  /** `jetonFn()` rend le jeton valide ou nul. */
  constructor(fetchFn, jetonFn) {
    this.fetch = fetchFn;
    this.jeton = jetonFn;
  }

  async appel(url, options = {}) {
    const jeton = this.jeton();
    if (!jeton) throw new ErreurDrive('Connexion Google à renouveler.', { jetonExpire: true });
    let r;
    try {
      r = await this.fetch(url, { ...options, headers: { ...(options.headers ?? {}), Authorization: `Bearer ${jeton}` } });
    } catch {
      throw new ErreurDrive('Pas de connexion internet.');
    }
    if (r.status === 401) throw new ErreurDrive('Connexion Google à renouveler.', { jetonExpire: true });
    if (!r.ok) {
      const texte = await r.text().catch(() => '');
      if (r.status === 403 && texte.includes('storageQuotaExceeded')) throw new ErreurDrive('Ton Google Drive est plein.');
      if (r.status === 403 && /insufficient/i.test(texte)) {
        throw new ErreurDrive("Autorise l'accès à ton Google Drive pour sauvegarder.", { droitsManquants: true });
      }
      throw new ErreurDrive(`Le Drive a refusé la demande (erreur ${r.status}).`);
    }
    return r;
  }

  async chercher(q) {
    const p = new URLSearchParams({ q, fields: 'files(id,name,createdTime,size)', orderBy: 'createdTime desc', pageSize: '1000' });
    const r = await this.appel(`${API}/files?${p}`);
    return ((await r.json()).files ?? []).map(lireFichier);
  }

  async trouverDossier(proprietes) {
    return (await this.chercher(requeteMarque(proprietes)))[0]?.id ?? null;
  }

  async creerDossier(nom, parentId, proprietes) {
    const meta = { name: nom, mimeType: TYPE_DOSSIER, appProperties: proprietes, ...(parentId ? { parents: [parentId] } : {}) };
    const r = await this.appel(`${API}/files?fields=id`, {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(meta),
    });
    return (await r.json()).id;
  }

  async dossierSauvegardes() {
    return (await this.trouverDossier(MARQUE_SAUVEGARDES))
      ?? this.creerDossier(NOM_DOSSIER_SAUVEGARDES, null, MARQUE_SAUVEGARDES);
  }

  async envoyerFichier(meta, octets, typeMime) {
    const limite = `carnet-auto-${crypto.randomUUID()}`;
    const corps = new Blob([
      `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
      `--${limite}\r\nContent-Type: ${typeMime}\r\n\r\n`, octets, `\r\n--${limite}--`,
    ]);
    const r = await this.appel(`${ENVOI}?uploadType=multipart&fields=id,name,createdTime,size`, {
      method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${limite}` }, body: corps,
    });
    return lireFichier(await r.json());
  }

  /** Envoie une sauvegarde dans le dossier visible. */
  async envoyer(nom, octets) {
    return this.envoyerFichier({ name: nom, parents: [await this.dossierSauvegardes()] }, octets, 'application/zip');
  }

  /** Sauvegardes Carnet Auto, les plus recentes d'abord. */
  async lister() {
    const dossier = await this.dossierSauvegardes();
    return (await this.chercher(`'${echapper(dossier)}' in parents and trashed=false`))
      .filter((f) => f.nom.startsWith(PREFIXE));
  }

  async telecharger(id) {
    const r = await this.appel(`${API}/files/${encodeURIComponent(id)}?alt=media`);
    return new Uint8Array(await r.arrayBuffer());
  }

  /** Facture copiee dans un dossier visible. Rend l'identifiant Drive. */
  async envoyerVisible(nom, octets, typeMime, parentId, proprietes) {
    return (await this.envoyerFichier({ name: nom, parents: [parentId], appProperties: proprietes }, octets, typeMime)).id;
  }

  /** Un fichier portant cette marque existe-t-il (hors corbeille) ? */
  async existeMarque(proprietes) {
    return (await this.chercher(requeteMarque(proprietes, false))).length > 0;
  }

  /** Adresse du compte connecte (portee drive.file suffisante). */
  async email() {
    const r = await this.appel(`${API}/about?fields=user(emailAddress)`);
    return (await r.json()).user?.emailAddress ?? null;
  }
}

/** Vrai si Google repond vraiment (`navigator.onLine` reste vrai sur un Wi-Fi sans internet). */
export async function googleJoignable(http = (u, o) => fetch(u, o), enLigne = navigator.onLine) {
  if (!enLigne) return false;
  try {
    await http('https://www.googleapis.com/generate_204', { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(3000) });
    return true;
  } catch { return false; }
}
