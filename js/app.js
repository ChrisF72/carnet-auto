// Demarrage, etat partage et navigation (port de CarnetViewModel.kt + Navigation.kt).
import { ouvrirEntrepot } from './donnees/entrepotIndexedDB.js';
import { Depot } from './donnees/depot.js';
import { Reglages } from './donnees/reglages.js';
import { Session } from './google/auth.js';
import { ClientDrive, googleJoignable } from './google/drive.js';
import { Sauvegardeur } from './sauvegarde/sauvegardeur.js';
import { lireAncien, sansDoublons } from './sauvegarde/importAncien.js';
import * as R from './domaine/rappels.js';
import * as S from './domaine/statistiques.js';
import { aujourdhui } from './domaine/dates.js';
import { confirmer, message, esc } from './ui/composants.js';

export const etat = {
  depot: null, reglages: null, session: null, drive: null, sauvegardeur: null,
  r: null, etatSauv: null, vehicules: [], vehicule: null, dossier: null, rappels: [], bilan: null, pj: new Map(),
};

/** Adresse exacte de retour declaree chez Google (sans « index.html »). */
export const ADRESSE = () => location.origin + location.pathname.replace(/index\.html$/, '');

// --- Etat ------------------------------------------------------------------------------

export async function rafraichir() {
  etat.r = await etat.reglages.lire();
  etat.vehicules = await etat.depot.vehicules();
  etat.vehicule = etat.vehicules.find((v) => v.id === etat.r.vehiculeCourant) ?? etat.vehicules[0] ?? null;
  etat.dossier = etat.vehicule ? await etat.depot.dossier(etat.vehicule.id) : null;
  const auj = aujourdhui();
  etat.rappels = etat.dossier ? R.calculer(etat.dossier, auj) : [];
  etat.bilan = etat.dossier ? S.bilan(etat.dossier, auj) : null;
  etat.pj = new Map();
  for (const j of etat.dossier?.justificatifs ?? []) {
    const k = `${j.cible}:${j.cibleId}`;
    etat.pj.set(k, (etat.pj.get(k) ?? 0) + 1);
  }
  etat.etatSauv = etat.sauvegardeur ? await etat.sauvegardeur.etat() : null;
  appliquerTheme();
  mettreAJourPastille();
}

export const aJustificatif = (cible, id) => (etat.pj.get(`${cible}:${id}`) ?? 0) > 0;

function appliquerTheme() {
  const t = etat.r.theme;
  const sombre = t === 'SOMBRE' || (t === 'SYSTEME' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = sombre ? 'SOMBRE' : 'CLAIR';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sombre ? '#07080F' : '#F4F5FB');
}

/** Pastille sur l'icone de l'application : nombre de rappels en retard ou proches. */
function mettreAJourPastille() {
  if (!('setAppBadge' in navigator)) return;
  const n = etat.r.rappels ? etat.rappels.filter((r) => r.urgence !== 'INFO').length : 0;
  (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

// --- Actions (CarnetViewModel) ---------------------------------------------------------

/** Un kilometrage saisi plus eleve que celui du vehicule devient le kilometrage actuel. */
async function suivreKm(km) {
  const v = etat.vehicule;
  if (v && km != null && km > v.kmActuel) {
    await etat.depot.enregistrer('vehicule', { ...v, kmActuel: km, kmMisAJourLe: aujourdhui() });
  }
}

export const actions = {
  async choisirVehicule(id) { await etat.reglages.modifier('vehiculeCourant', id); await rafraichir(); },

  async enregistrer(table, obj) {
    const id = await etat.depot.enregistrer(table, obj);
    if (table === 'vehicule' && !obj.id) await etat.reglages.modifier('vehiculeCourant', id);
    if (['intervention', 'piece', 'controle', 'depense'].includes(table)) await suivreKm(obj.km);
    await rafraichir();
    return id;
  },

  async supprimer(table, id, texte) {
    await etat.depot.supprimer(table, id);
    await rafraichir();
    if (texte) message(texte);
  },

  async mettreAJourKm(km) {
    await etat.depot.enregistrer('vehicule', { ...etat.vehicule, kmActuel: km, kmMisAJourLe: aujourdhui() });
    await rafraichir();
    message('Kilométrage mis à jour');
  },

  /** Marque la prevision comme faite et cree l'intervention pre-remplie. Rend son identifiant. */
  async realiser(p) {
    await etat.depot.enregistrer('prevision', { ...p, realisee: true });
    const id = await etat.depot.enregistrer('intervention', {
      vehiculeId: p.vehiculeId, date: aujourdhui(), km: etat.vehicule?.kmActuel > 0 ? etat.vehicule.kmActuel : null,
      titre: p.titre, cout: p.coutEstime ?? 0, commentaires: p.notes,
    });
    await rafraichir();
    return id;
  },

  /**
   * Lit le fichier de l'ancienne page sans rien enregistrer. Rend ce qui serait ajoute (lignes
   * deja presentes ecartees), ou nul apres avoir affiche le probleme.
   */
  async preparerImport(fichier) {
    let imp;
    try {
      imp = lireAncien(await fichier.text(), 0);
    } catch (e) {
      message(e.message); return null;
    }
    if (imp.total === 0) { message('Ce fichier ne contient aucune ligne à importer'); return null; }
    const v = etat.vehicule;
    const lignes = sansDoublons(imp, v ? await etat.depot.dossier(v.id) : {});
    return { lignes, doublons: imp.total - lignes.total, vehiculeNom: v?.nom ?? null };
  },

  /** Enregistre l'import prepare ; cree le vehicule s'il n'y en a encore aucun. */
  async confirmerImport({ lignes, doublons }) {
    if (lignes.total === 0) return message('Rien de nouveau : tout était déjà dans le carnet');
    const kms = [...lignes.interventions, ...lignes.controles, ...lignes.pieces].map((o) => o.km).filter((k) => k != null);
    const kmMax = kms.length ? Math.max(...kms) : null;
    let v = etat.vehicule;
    if (!v) {
      const id = await etat.depot.enregistrer('vehicule', { id: 0, nom: 'Ma voiture', kmActuel: kmMax ?? 0, kmMisAJourLe: kmMax != null ? aujourdhui() : null });
      await etat.reglages.modifier('vehiculeCourant', id);
      await rafraichir();
      v = etat.vehicule;
    }
    for (const [table, liste] of [['intervention', lignes.interventions], ['piece', lignes.pieces], ['prevision', lignes.previsions], ['controle', lignes.controles]]) {
      for (const o of liste) await etat.depot.enregistrer(table, { ...o, vehiculeId: v.id });
    }
    if (kmMax != null) await suivreKm(kmMax);
    await rafraichir();
    message(`${lignes.total} lignes importées dans « ${v.nom} »${doublons > 0 ? ` (${doublons} déjà présentes, ignorées)` : ''}`);
  },
};

// --- Navigation ------------------------------------------------------------------------

let profondeur = 0;
const racine = () => document.getElementById('app');

export function aller(route, { remplacer = false } = {}) {
  if (remplacer) { history.replaceState(null, '', route); afficher(); return; }
  profondeur++;
  location.hash = route.replace(/^#/, '');
}

export function retour() {
  if (profondeur > 0) { profondeur--; history.back(); } else aller('#/accueil', { remplacer: true });
}

const ONGLETS = ['accueil', 'carnet', 'previsions', 'controles', 'depenses'];

async function afficher() {
  const [chemin, requete = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const morceaux = chemin.split('/').filter(Boolean);
  const params = new URLSearchParams(requete);
  const el = racine();
  window.scrollTo(0, 0);
  try {
    if (etat.vehicules.length === 0 && !['vehicule', 'sauvegarde', 'reglages'].includes(morceaux[0])) {
      (await import('./ui/ecrans/principal.js')).bienvenue(el);
    } else if (morceaux.length === 0 || ONGLETS.includes(morceaux[0])) {
      (await import('./ui/ecrans/principal.js')).principal(el, morceaux[0] ?? 'accueil');
    } else if (morceaux[0] === 'fiche') {
      (await import('./ui/ecrans/formulaires.js')).formulaire(el, morceaux[1], Number(morceaux[2] ?? 0), params);
    } else if (morceaux[0] === 'vehicule') {
      (await import('./ui/ecrans/formulaires.js')).formulaireVehicule(el, Number(morceaux[1] ?? 0));
    } else {
      const outils = await import('./ui/ecrans/outils.js');
      const ecran = { vehicules: outils.vehicules, sauvegarde: outils.sauvegarde, reglages: outils.reglages, export: outils.exporter }[morceaux[0]];
      if (ecran) await ecran(el); else aller('#/accueil', { remplacer: true });
    }
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="contenu"><p class="body-large">Un problème est survenu à l'affichage.</p><p class="body-small discret">${esc(e.message)}</p>
      <button class="btn plein" id="recharger">Recharger</button></div>`;
    el.querySelector('#recharger').onclick = () => { location.hash = '#/accueil'; location.reload(); };
  }
}

export const reafficher = afficher;

// --- Demarrage -------------------------------------------------------------------------

async function demarrer() {
  const entrepot = await ouvrirEntrepot();
  etat.reglages = new Reglages(entrepot);
  etat.session = new Session(localStorage);
  etat.drive = new ClientDrive((u, o) => fetch(u, o), () => etat.session.jetonValide());
  etat.sauvegardeur = new Sauvegardeur({
    depot: null, reglages: etat.reglages, drive: etat.drive, session: etat.session,
    reconnecter: async () => etat.session.partir({
      silencieuse: true, indice: (await etat.reglages.lire()).compteEmail, retour: ADRESSE(), ecran: location.hash,
    }),
  });
  etat.depot = new Depot(entrepot, () => etat.sauvegardeur.programmer());
  etat.sauvegardeur.depot = etat.depot;
  // Etat de la sauvegarde change : le voyant de l'accueil et l'ecran Sauvegarde se mettent a jour.
  etat.sauvegardeur.abonner(async () => {
    etat.r = await etat.reglages.lire();
    etat.etatSauv = await etat.sauvegardeur.etat();
    if (/^#\/(sauvegarde|accueil)\b/.test(location.hash) || location.hash === '') afficher();
  });

  // Retour de Google apres une connexion
  const retourGoogle = etat.session.traiterRetour(location.hash);
  if (retourGoogle) {
    history.replaceState(null, '', retourGoogle.ecran || '#/accueil');
    if (retourGoogle.ok) {
      const email = await etat.drive.email().catch(() => null);
      if (email) await etat.reglages.modifier('compteEmail', email);
    } else if (retourGoogle.erreur === 'access_denied') {
      message("Sans accès au Drive, la sauvegarde ne peut pas fonctionner.");
    }
  }

  // Connexion expiree : la renouveler avant d'afficher quoi que ce soit (aucune saisie en cours).
  // Pas au retour de Google : un refus ne doit pas relancer un aller-retour.
  if (!retourGoogle) await etat.sauvegardeur.renouvelerConnexion(googleJoignable).catch(() => {});

  // Stockage persistant : Safari n'efface pas les donnees d'une appli installee qui l'a obtenu.
  if (navigator.storage?.persist) {
    const ok = await navigator.storage.persisted() || await navigator.storage.persist().catch(() => false);
    await etat.reglages.modifier('stockagePersistant', Boolean(ok));
  }

  await rafraichir();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => appliquerTheme());
  addEventListener('hashchange', afficher);
  await afficher();
  document.getElementById('demarrage')?.remove();

  // Sauvegarde plus recente sur le Drive (faite sur un autre appareil, ou appareil neuf) : la proposer
  const recente = await etat.sauvegardeur.plusRecenteQueLAppareil().catch(() => null);
  if (recente) {
    const { fichier: f, saisiesNonSauvegardees } = recente;
    const quand = new Date(f.creeLe).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
    const choix = await confirmer('Sauvegarde plus récente',
      `Une sauvegarde plus récente existe sur ton Google Drive (faite le ${quand}), sans doute depuis un autre appareil. `
        + 'La récupérer remplace le carnet de cet appareil.'
        + (saisiesNonSauvegardees ? " Des saisies faites ici ne sont pas encore sur le Drive : elles y seront d'abord envoyées à part, rien ne sera perdu." : '')
        + " Rien n'est jamais effacé du Drive.",
      'Récupérer', { danger: false, annuler: 'Ignorer' });
    if (choix === true) {
      try {
        await etat.sauvegardeur.recupererPlusRecente(f);
        await rafraichir();
        aller('#/accueil', { remplacer: true });
        message(`Sauvegarde du ${quand} récupérée`);
      } catch (e) { message(e.message); }
    } else if (choix === false) {
      await etat.sauvegardeur.ecarter(f);
    }
  }

  // Sauvegarde en attente : on l'envoie (ou on renouvelle la connexion en silence).
  // Apres la question ci-dessus : sinon l'envoi masquerait la sauvegarde faite ailleurs.
  await etat.sauvegardeur.reprendre(true);
  addEventListener('online', () => etat.sauvegardeur.reprendre(false));

  (await import('./ui/installation.js')).proposerInstallation();
  // Pas de cache hors ligne pendant les essais sur l'ordinateur : chaque modification se voit aussitot.
  if ('serviceWorker' in navigator && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) (await import('./ui/installation.js')).enregistrerServiceWorker();
}

demarrer().catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="contenu"><p class="body-large">L'application n'a pas pu démarrer.</p>
    <p class="body-small discret">Si tu es en navigation privée, ouvre-la dans une fenêtre normale. (${esc(e.message)})</p></div>`;
});
