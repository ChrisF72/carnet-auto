// Connexion Google sans serveur (flux « jeton » par redirection). Le jeton vaut environ 1 h ;
// quand il a expire, on repart chez Google avec prompt=none : tant que la session Google est
// ouverte, Google renvoie aussitot un nouveau jeton, sans aucun appui de l'utilisateur.
import { CLIENT_ID, PORTEES, URL_AUTORISATION } from './config.js';

const MARGE_MS = 2 * 60 * 1000;
const ERREURS_ACTION = ['interaction_required', 'login_required', 'consent_required', 'access_denied', 'account_selection_required'];

export function urlAutorisation({ silencieuse = false, indice = null, etat, retour }) {
  const p = new URLSearchParams({
    client_id: CLIENT_ID, redirect_uri: retour, response_type: 'token', scope: PORTEES,
    include_granted_scopes: 'true', state: etat,
  });
  if (silencieuse) p.set('prompt', 'none');
  if (indice) p.set('login_hint', indice);
  return `${URL_AUTORISATION}?${p}`;
}

/** Lit le fragment `#access_token=...` ou `#error=...` au retour de Google. Nul sinon. */
export function lireRetour(hash, maintenant = Date.now()) {
  const h = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  const etat = h.get('state');
  if (h.get('access_token')) {
    return { jeton: h.get('access_token'), expireA: maintenant + Number(h.get('expires_in') || 3600) * 1000, erreur: null, etat };
  }
  if (h.get('error')) return { jeton: null, expireA: 0, erreur: h.get('error'), etat };
  return null;
}

/** Vrai quand Google demande une action de l'utilisateur (reconnexion silencieuse impossible). */
export const besoinAction = (erreur) => ERREURS_ACTION.includes(erreur);

/**
 * Etat de connexion, memorise dans `stockage` (localStorage dans le navigateur : il survit au
 * passage par Google, ce qui n'est pas garanti pour sessionStorage dans une appli installee).
 */
export class Session {
  constructor(stockage, naviguer = (url) => { location.href = url; }) {
    this.s = stockage;
    this.naviguer = naviguer;
  }

  jetonValide(maintenant = Date.now()) {
    const jeton = this.s.getItem('ca.jeton');
    const expire = Number(this.s.getItem('ca.expire') || 0);
    return jeton && maintenant < expire - MARGE_MS ? jeton : null;
  }

  /** Vrai si l'utilisateur s'est deja connecte un jour (et ne s'est pas deconnecte). */
  get connu() { return this.s.getItem('ca.connu') === '1'; }

  /** Vrai si Google a demande une action : on ne relance plus de reconnexion silencieuse. */
  get actionNecessaire() { return this.s.getItem('ca.action') === '1'; }

  /** Part chez Google. `ecran` : la route a retrouver au retour. */
  partir({ silencieuse, indice, retour, ecran }) {
    const etat = crypto.randomUUID();
    this.s.setItem('ca.etat', etat);
    this.s.setItem('ca.ecran', ecran ?? '');
    if (silencieuse) this.s.setItem('ca.tentative', String(Date.now()));
    this.naviguer(urlAutorisation({ silencieuse, indice, etat, retour }));
  }

  /**
   * A appeler au demarrage avec `location.hash`. Rend `{ ok, erreur, ecran }` si c'etait un
   * retour de Google (a retirer de l'adresse), nul sinon.
   */
  traiterRetour(hash, maintenant = Date.now()) {
    const r = lireRetour(hash, maintenant);
    if (!r) return null;
    const attendu = this.s.getItem('ca.etat');
    this.s.removeItem('ca.etat');
    const ecran = this.s.getItem('ca.ecran') || '';
    if (!attendu || r.etat !== attendu) return { ok: false, erreur: 'etat', ecran };
    if (r.jeton) {
      this.s.setItem('ca.jeton', r.jeton);
      this.s.setItem('ca.expire', String(r.expireA));
      this.s.setItem('ca.connu', '1');
      this.s.removeItem('ca.action');
      return { ok: true, erreur: null, ecran };
    }
    if (besoinAction(r.erreur)) this.s.setItem('ca.action', '1');
    return { ok: false, erreur: r.erreur, ecran };
  }

  /** Une reconnexion silencieuse est-elle permise maintenant ? (pas plus d'une par minute) */
  silencieusePossible(maintenant = Date.now()) {
    const derniere = Number(this.s.getItem('ca.tentative') || 0);
    return this.connu && !this.actionNecessaire && maintenant - derniere > 60 * 1000;
  }

  /** Jeton refuse par Drive (401) : il ne vaut plus rien. */
  oublierJeton() { this.s.removeItem('ca.jeton'); this.s.removeItem('ca.expire'); }

  deconnecter() {
    for (const k of ['ca.jeton', 'ca.expire', 'ca.connu', 'ca.action', 'ca.tentative']) this.s.removeItem(k);
  }
}
