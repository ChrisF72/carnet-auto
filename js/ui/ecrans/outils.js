// Ecrans Vehicules, Sauvegarde, Reglages et Export (port de ecrans/Outils.kt).
import { etat, actions, aller, retour, rafraichir, ADRESSE, reafficher } from '../../app.js';
import { icone } from '../icones.js';
import * as F from '../../domaine/formats.js';
import { NOM_DOSSIER_SAUVEGARDES } from '../../google/drive.js';
import { nomArchive } from '../../sauvegarde/archive.js';
import { esc, titreSection, ligneElement, etatVide, interrupteur, confirmer, message, attente } from '../composants.js';

export const VERSION = '1.1.3';

/** Squelette commun : barre avec retour et titre, contenu defilant. */
function ecranSimple(el, titre, corps, action = '', surClic = null) {
  el.innerHTML = `
  <div class="ecran">
    <header class="barre-haut fixe">
      <button class="btn-icone" id="retour" aria-label="Retour">${icone('ArrowBack')}</button>
      <div class="titre title-large" style="font-size:20px;flex:1">${esc(titre)}</div>${action}
    </header>
    <div class="contenu">${corps}<div style="height:32px"></div></div>
  </div>`;
  el.querySelector('#retour').onclick = () => retour();
  el.onclick = (e) => { const b = e.target.closest('[data-lien]'); if (b) aller(b.dataset.lien); else surClic?.(e); };
}

const dateHeure = (ms) => {
  const d = new Date(ms);
  return `${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
};

/** Fait telecharger un fichier (sur iPhone : apercu puis « Enregistrer dans Fichiers »). */
export function telecharger(octets, nom, type) {
  const url = URL.createObjectURL(octets instanceof Blob ? octets : new Blob([octets], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nom });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// --- Vehicules -------------------------------------------------------------------------------

export function vehicules(el) {
  const lignes = etat.vehicules.map((v) => ligneElement({
    ic: 'DirectionsCar',
    titre: v.nom + (v.id === etat.vehicule?.id ? '  (affiché)' : ''),
    sousTitre: [[v.marque, v.modele].filter(Boolean).join(' '), v.immatriculation, v.kmActuel > 0 ? F.km(v.kmActuel) : '']
      .filter(Boolean).join(' · ') || 'Fiche à compléter',
    lien: `#/vehicule/${v.id}`,
  })).join('');
  ecranSimple(el, 'Mes véhicules', `${lignes}
    <div class="body-small discret">Touche un véhicule pour modifier sa fiche (immatriculation, mise en circulation, assurance, rappel de vidange).
    Pour changer de véhicule affiché, utilise le menu en haut de l'écran principal.</div>`,
  `<button class="btn-icone" data-lien="#/vehicule/0" aria-label="Ajouter">${icone('Add')}</button>`);
}

// --- Sauvegarde ------------------------------------------------------------------------------

let occupe = null; // texte de l'operation en cours, garde d'un affichage a l'autre
let distantes = null; // liste des sauvegardes du Drive (nul : pas encore chargee)

export async function sauvegarde(el) {
  const r = etat.r = await etat.reglages.lire();
  const s = etat.session;
  const etatSauv = await etat.sauvegardeur.etat();
  const connecte = s.connu;
  const v = etat.vehicule;
  const enEchec = connecte && (etatSauv === 'RECONNEXION_NECESSAIRE' || etatSauv === 'ECHEC');

  let liste = '';
  if (connecte) {
    if (distantes == null) liste = '<div class="body-small">Chargement…</div>';
    else if (distantes.length === 0) liste = etatVide('History', 'Aucune sauvegarde', 'Touche « Sauvegarder maintenant » pour créer la première.');
    else {
      liste = distantes.map((f, i) => ligneElement({
        ic: 'History', titre: dateHeure(f.creeLe), sousTitre: `${F.nombre(f.taille / 1024, 0)} Ko · touche pour restaurer`, action: `restaurer:${i}`,
      })).join('');
    }
  }

  ecranSimple(el, 'Sauvegarde', `
    ${etatSauv === 'RECONNEXION_NECESSAIRE' ? `
      <div class="bandeau">${icone('Warning')}<div class="grandit body-medium">Google demande de te reconnecter pour continuer les sauvegardes.</div>
        <button class="btn-texte" data-action="connecter">Se reconnecter</button></div>` : ''}
    <div class="carte"><div class="ligne">
      <span style="color:${!connecte ? 'var(--on-surface-variant)' : enEchec ? 'var(--error)' : 'var(--primary)'}">${icone(!connecte ? 'CloudOff' : enEchec ? 'Warning' : 'CloudDone', 32)}</span>
      <div class="grandit">
        <div class="title-medium" ${enEchec ? 'style="color:var(--error)"' : ''}>${!connecte ? 'Non connecté'
    : etatSauv === 'RECONNEXION_NECESSAIRE' ? 'Accès au Drive expiré'
      : enEchec ? 'La dernière sauvegarde a échoué' : 'Google Drive connecté'}</div>
        <div class="body-small discret">${esc(r.compteEmail ?? "Tes données restent sur ce téléphone tant que tu n'as pas connecté ton compte.")}</div>
        ${r.derniereSauvegarde ? `<div class="body-small gras">Dernière sauvegarde réussie : ${dateHeure(r.derniereSauvegarde)}</div>` : ''}
        ${connecte && r.echecSauvegarde ? `<div class="body-small" style="color:var(--error)">${r.echecLe ? dateHeure(r.echecLe) + ' : ' : ''}${esc(r.echecSauvegarde)}</div>` : ''}
        ${connecte && etatSauv === 'EN_ATTENTE' ? '<div class="body-small discret">Des modifications attendent d\'être envoyées.</div>' : ''}
      </div>
    </div></div>
    <div class="body-small discret">Dans ton Google Drive, dossier « ${esc(NOM_DOSSIER_SAUVEGARDES)} ». Personne d'autre n'y a accès,
      et l'application ne voit aucun autre fichier de ton Drive. Chaque sauvegarde contient tous les véhicules, toutes les fiches
      et les photos des factures. L'application n'efface jamais une sauvegarde : c'est toi qui fais le tri si tu le souhaites.</div>
    ${occupe ? attente(occupe) : ''}
    ${!connecte
    ? `<button class="btn plein large" data-action="connecter" ${occupe ? 'disabled' : ''}>${icone('CloudUpload')}Se connecter avec Google</button>`
    : `<button class="btn plein large" data-action="sauvegarder" ${occupe ? 'disabled' : ''}>${icone('CloudUpload')}Sauvegarder maintenant</button>
      ${interrupteur('sauvegardeAuto', r.sauvegardeAuto, 'Sauvegarde automatique', "Quelques minutes après chaque modification, à l'ouverture de l'application si besoin. Un échec s'affiche sur l'accueil.")}
      ${titreSection('Sauvegardes sur le Drive', '<button class="btn-texte" data-action="actualiser">Actualiser</button>')}
      ${liste}
      <div><button class="btn-texte" data-action="deconnecter">Déconnecter le compte</button></div>`}
    <hr class="separateur">
    ${titreSection('Sur ce téléphone')}
    <div class="body-small discret">Une copie complète dans un fichier (app Fichiers, iCloud Drive, clé USB…), indépendante de Google.
      Elle se restaure ici, avec « Restaurer depuis un fichier ».</div>
    <button class="btn contour large" data-action="copie-fichier" ${occupe ? 'disabled' : ''}>${icone('Save')}Enregistrer une copie dans un fichier</button>
    <div><label class="btn contour large" ${occupe ? 'aria-disabled="true" style="opacity:.4;pointer-events:none"' : ''}>${icone('FileOpen')}Restaurer depuis un fichier
      <input type="file" accept=".zip,application/zip" hidden id="restaurer-fichier"></label></div>
    <hr class="separateur">
    ${titreSection('Ancienne application')}
    <div class="body-small discret">Importe le fichier « sauvegarde_vehicule.json » créé par l'ancienne page « Gestion de véhicule »
      (bouton « Sauvegarder sur disque »). ${v ? `Les lignes seront ajoutées au véhicule affiché : « ${esc(v.nom)} ».`
    : "Aucun véhicule pour l'instant : il sera créé automatiquement, tu pourras ensuite le renommer."}</div>
    <div><label class="btn contour">${icone('Upload')}Importer le fichier JSON
      <input type="file" accept="application/json,.json,text/plain" hidden id="import-ancien"></label></div>`);

  const charger = async () => {
    try { distantes = await etat.sauvegardeur.lister(); } catch (e) {
      distantes = distantes ?? [];
      if (e.jetonExpire || !s.jetonValide()) message('Connexion Google expirée : touche « Sauvegarder maintenant » pour la renouveler.');
      else message(e.message || 'Impossible de lire le Drive');
    }
    if (location.hash.startsWith('#/sauvegarde')) reafficher();
  };
  const connecter = () => s.partir({ silencieuse: false, indice: r.compteEmail, retour: ADRESSE(), ecran: '#/sauvegarde' });
  const occuper = async (texte, tache) => {
    occupe = texte; reafficher();
    try { await tache(); } finally { occupe = null; if (location.hash.startsWith('#/sauvegarde')) reafficher(); }
  };

  // Import en deux temps : on montre ce qui va etre ajoute, puis on enregistre.
  el.querySelector('#import-ancien').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const p = await actions.preparerImport(f);
    if (!p) return;
    const l = p.lignes;
    if (l.total === 0) { message('Rien de nouveau : tout le contenu de ce fichier est déjà dans le carnet'); return; }
    const reparations = l.interventions.filter((i) => i.type === 'REPARATION').length;
    const detail = [
      l.interventions.length ? `${l.interventions.length} interventions, dont ${reparations} classées en réparation` : '',
      l.controles.length ? `${l.controles.length} contrôles techniques` : '',
      l.pieces.length ? `${l.pieces.length} pièces` : '',
      l.previsions.length ? `${l.previsions.length} prévisions` : '',
    ].filter(Boolean).join(', ');
    const ou = p.vehiculeNom ? `dans « ${p.vehiculeNom} »` : 'dans un nouveau véhicule « Ma voiture »';
    const doublons = p.doublons > 0 ? ` ${p.doublons} lignes déjà présentes seront ignorées.` : '';
    if (!await confirmer(`Importer ${l.total} lignes ?`,
      `À ajouter ${ou} : ${detail}.${doublons} Tu pourras changer le type d'une intervention en l'ouvrant.`, 'Importer', { danger: false })) return;
    await actions.confirmerImport(p);
    reafficher();
  };

  // Restauration depuis un fichier .zip (copie enregistree, ou sauvegarde recuperee a la main)
  el.querySelector('#restaurer-fichier').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!await confirmer('Restaurer ce fichier ?', 'Toutes les données actuelles du téléphone seront remplacées par celles du fichier.', 'Restaurer')) return;
    if (etat.vehicules.length && await confirmer('Garder une copie ?', 'Avant de remplacer, enregistrer une copie des données actuelles dans les fichiers du téléphone ?', 'Enregistrer une copie', { danger: false })) {
      telecharger(await etat.sauvegardeur.copieLocale(), nomArchive(new Date()), 'application/zip');
    }
    await occuper('Restauration…', async () => {
      try {
        await etat.sauvegardeur.restaurerOctets(new Uint8Array(await f.arrayBuffer()));
        await rafraichir();
        message('Données restaurées');
      } catch (err) { message(err.message || 'Restauration impossible'); }
    });
  };
  el.querySelector('[name="sauvegardeAuto"]')?.addEventListener('change', (e) => etat.reglages.modifier('sauvegardeAuto', e.target.checked));
  el.onclick = async (e) => {
    if (e.target.closest('[data-lien]')) return aller(e.target.closest('[data-lien]').dataset.lien);
    const b = e.target.closest('[data-action]');
    if (!b) return;
    const [quoi, i] = b.dataset.action.split(':');
    if (quoi === 'connecter') connecter();
    else if (quoi === 'actualiser') { distantes = null; reafficher(); charger(); }
    else if (quoi === 'copie-fichier') {
      try { telecharger(await etat.sauvegardeur.copieLocale(), nomArchive(new Date()), 'application/zip'); } catch (err) { message(err.message); }
    } else if (quoi === 'deconnecter') {
      if (!await confirmer('Déconnecter le compte ?', 'Plus aucune sauvegarde ne sera envoyée sur ton Google Drive tant que tu ne te seras pas reconnecté. '
        + 'Les sauvegardes déjà sur le Drive restent en place.', 'Déconnecter')) return;
      s.deconnecter();
      await etat.reglages.modifier('compteEmail', null);
      distantes = null; reafficher();
    } else if (quoi === 'sauvegarder') {
      // Jeton expire : il faut repasser par Google (un appui, comme sur Android)
      if (!s.jetonValide()) { connecter(); return; }
      await occuper('Envoi de la sauvegarde…', async () => {
        try {
          await etat.sauvegardeur.sauvegarder();
          message('Sauvegarde envoyée sur ton Drive');
          distantes = null; charger();
        } catch (err) { message(err.message || 'Échec de la sauvegarde'); }
      });
    } else if (quoi === 'restaurer') {
      const f = distantes[Number(i)];
      if (!await confirmer('Restaurer cette sauvegarde ?', `Toutes les données actuelles du téléphone seront remplacées par celles du ${dateHeure(f.creeLe)}.`, 'Restaurer')) return;
      if (!s.jetonValide()) { connecter(); return; }
      // Filet de securite : copie de ce qu'il y a sur le telephone avant de tout remplacer
      if (etat.vehicules.length && await confirmer('Garder une copie ?', "Avant de remplacer, enregistrer une copie des données actuelles dans les fichiers du téléphone ?", 'Enregistrer une copie', { danger: false })) {
        telecharger(await etat.sauvegardeur.copieLocale(), nomArchive(new Date()), 'application/zip');
      }
      await occuper('Restauration…', async () => {
        try {
          await etat.sauvegardeur.restaurer(f);
          await rafraichir();
          message('Données restaurées');
        } catch (err) { message(err.message || 'Restauration impossible'); }
      });
    }
  };

  if (connecte && distantes == null && s.jetonValide()) charger();
  else if (connecte && distantes == null) distantes = [];
}

// --- Reglages --------------------------------------------------------------------------------

const MINI = { SYSTEME: null, CLAIR: false, SOMBRE: true };
function miniEcran(sombre) {
  const fond = (clair) => (clair ? '#F4F5FB' : '#07080F');
  const carte = (s) => (s ? '#181B2B' : '#fff');
  const fondCss = sombre == null ? `linear-gradient(90deg, ${fond(true)} 50%, ${fond(false)} 50%)` : fond(!sombre);
  const cartes = [24, 48].map((y) => (sombre == null
    ? `<i style="left:7px;top:${y}px;width:25px;background:${carte(false)}"></i><i style="left:32px;top:${y}px;width:25px;background:${carte(true)}"></i>`
    : `<i style="left:7px;top:${y}px;width:50px;background:${carte(sombre)}"></i>`)).join('');
  return `<div class="mini" style="background:${fondCss}">
    <i style="left:7px;top:7px;width:38px;height:8px;background:linear-gradient(90deg,#2EE6D6,#8B5CF6)"></i>${cartes}</div>`;
}

export async function reglages(el) {
  const r = etat.r = await etat.reglages.lire();
  const noms = { SYSTEME: 'Système', CLAIR: 'Clair', SOMBRE: 'Sombre' };
  ecranSimple(el, 'Réglages', `
    ${titreSection('Apparence')}
    <div class="themes" role="radiogroup">${Object.entries(noms).map(([t, n]) => `
      <button class="theme-choix ${r.theme === t ? 'choisi' : ''}" role="radio" aria-checked="${r.theme === t}" data-theme-choix="${t}">
        ${miniEcran(MINI[t])}<span class="label-large">${n}</span></button>`).join('')}</div>
    <div class="body-small discret">« Système » suit le réglage du téléphone, de jour comme de nuit.</div>
    ${titreSection('Rappels')}
    ${interrupteur('rappels', r.rappels, "Pastille sur l'icône", "Contrôle technique, vidange, interventions prévues et assurance : le nombre de rappels urgents s'affiche sur l'icône de l'application.")}
    ${titreSection('À propos')}
    <div class="body-medium">Carnet Auto — version ${VERSION} (iPhone)</div>
    <div class="body-small discret">Les données sont enregistrées sur ce téléphone et, si tu l'actives, sauvegardées dans ton propre Google Drive.
      Aucun serveur tiers, aucune publicité.</div>
    <div><a class="btn-texte" href="confidentialite.html" target="_blank" rel="noopener">Politique de confidentialité</a></div>`);
  el.onclick = async (e) => {
    const b = e.target.closest('[data-theme-choix]');
    if (!b) return;
    await etat.reglages.modifier('theme', b.dataset.themeChoix);
    await rafraichir();
    reafficher();
  };
  el.querySelector('[name="rappels"]').addEventListener('change', async (e) => { await etat.reglages.modifier('rappels', e.target.checked); await rafraichir(); });
}

// --- Export ----------------------------------------------------------------------------------

export async function exporter(el) {
  (await import('./export.js')).ecranExport(el, ecranSimple);
}
