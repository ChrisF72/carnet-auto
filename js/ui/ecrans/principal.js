// Ecran principal : barre du haut, onglets flottants, accueil et listes
// (port de Navigation.kt, ecrans/Accueil.kt et ecrans/Listes.kt).
import { etat, actions, aller, aJustificatif } from '../../app.js';
import { icone } from '../icones.js';
import * as F from '../../domaine/formats.js';
import { versDate, aujourdhui } from '../../domaine/dates.js';
import { prochainControle, JOURS_PROCHE_CT } from '../../domaine/rappels.js';
import { TypeIntervention, CategorieDepense, ResultatControle } from '../../domaine/modele.js';
import {
  esc, titreSection, ligneElement, etatVide, pastille, pastilleUrgence, couleursUrgence, menu, dialogue, message,
} from '../composants.js';

const ONGLETS = [
  ['accueil', 'Accueil', 'Dashboard', 'oDashboard'],
  ['carnet', 'Entretiens', 'Build', 'oBuild'],
  ['previsions', 'À prévoir', 'Event', 'oEvent'],
  ['controles', 'Contrôles', 'FactCheck', 'oFactCheck'],
  ['depenses', 'Dépenses', 'ReceiptLong', 'oReceiptLong'],
];
const AJOUT = {
  carnet: ['Intervention', '#/fiche/intervention/0'],
  previsions: ['Prévoir', '#/fiche/prevision/0'],
  controles: ['Contrôle', '#/fiche/controle/0'],
  depenses: ['Dépense', '#/fiche/depense/0'],
};

// Etat des listes conserve d'un affichage a l'autre (comme rememberSaveable)
const memo = { vue: 0, filtre: '', recherche: '', filtreDepense: '' };

export function bienvenue(el) {
  el.innerHTML = `
  <div class="ecran"><div class="bienvenue">
    <img src="icones/icone-512.png" alt="">
    <div class="headline-large" style="margin-top:24px">Carnet Auto</div>
    <p class="body-large discret">Entretiens, réparations, contrôles techniques et dépenses : tout l'historique de ton véhicule,
      exportable en PDF, Excel ou Word, et sauvegardé sur ton Google Drive.</p>
    <div style="height:20px"></div>
    <button class="btn plein" data-lien="#/vehicule/0">${icone('Edit')}Ajouter mon véhicule</button>
    <div style="height:12px"></div>
    <button class="btn contour" data-lien="#/sauvegarde">${icone('CloudDownload')}Restaurer ou importer mes données</button>
  </div></div>`;
  el.onclick = (e) => { const b = e.target.closest('[data-lien]'); if (b) aller(b.dataset.lien); };
}

export function principal(el, onglet) {
  const v = etat.vehicule;
  const corps = { accueil, carnet, previsions, controles, depenses }[onglet]();
  const ajout = AJOUT[onglet];
  el.innerHTML = `
  <div class="ecran principal">
    <header class="barre-haut">
      <button class="btn-texte" id="choix-vehicule" style="min-width:0;flex:1;justify-content:flex-start;color:var(--primary)">
        ${icone('DirectionsCar')}
        <span style="min-width:0;text-align:left">
          <span class="title-medium" style="display:block;color:var(--on-background);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(v?.nom ?? 'Carnet Auto')}</span>
          ${v?.immatriculation ? `<span class="label-small discret" style="display:block">${esc(v.immatriculation)}</span>` : ''}
        </span>
        ${icone('ArrowDropDown')}
      </button>
      <button class="btn-icone" data-lien="#/export" aria-label="Exporter / imprimer">${icone('Print')}</button>
      <button class="btn-icone" id="menu-principal" aria-label="Menu">${icone('MoreVert')}</button>
    </header>
    <main class="contenu">${corps}</main>
    ${ajout ? `<button class="btn-neon" data-lien="${ajout[1]}">${icone('Add')}${ajout[0]}</button>` : ''}
    <nav class="onglets" role="tablist">
      ${ONGLETS.map(([id, lib, plein, vide]) => `
        <button class="onglet ${id === onglet ? 'actif' : ''}" role="tab" aria-selected="${id === onglet}" data-onglet="${id}">
          ${icone(id === onglet ? plein : vide)}<span>${lib}</span><span class="trait"></span>
        </button>`).join('')}
    </nav>
  </div>`;

  el.onclick = async (e) => {
    const lien = e.target.closest('[data-lien]');
    if (lien) return aller(lien.dataset.lien);
    const o = e.target.closest('[data-onglet]');
    if (o) return aller(`#/${o.dataset.onglet}`, { remplacer: true });
    if (e.target.closest('#choix-vehicule')) {
      return menu(e.target.closest('#choix-vehicule'), [
        ...etat.vehicules.map((x) => ({
          ic: 'DirectionsCar', texte: x.nom + (x.immatriculation ? ` · ${x.immatriculation}` : ''),
          action: async () => { await actions.choisirVehicule(x.id); principal(el, onglet); },
        })),
        'sep',
        { ic: 'Add', texte: 'Ajouter un véhicule', action: () => aller('#/vehicule/0') },
        { ic: 'Settings', texte: 'Gérer les véhicules', action: () => aller('#/vehicules') },
      ]);
    }
    if (e.target.closest('#menu-principal')) {
      return menu(e.target.closest('#menu-principal'), [
        { ic: 'Print', texte: 'Exporter / imprimer', action: () => aller('#/export') },
        { ic: 'CloudUpload', texte: 'Sauvegarde Google Drive', action: () => aller('#/sauvegarde') },
        { ic: 'DirectionsCar', texte: 'Mes véhicules', action: () => aller('#/vehicules') },
        { ic: 'Settings', texte: 'Réglages', action: () => aller('#/reglages') },
      ]);
    }
    const act = e.target.closest('[data-action]');
    if (act) return actionListe(act.dataset.action, el, onglet);
    const seg = e.target.closest('[data-vue]');
    if (seg) { memo.vue = Number(seg.dataset.vue); return principal(el, onglet); }
    const f = e.target.closest('[data-filtre]');
    if (f) { memo.filtre = f.dataset.filtre; return principal(el, onglet); }
    const fd = e.target.closest('[data-filtre-depense]');
    if (fd) { memo.filtreDepense = fd.dataset.filtreDepense; return principal(el, onglet); }
  };
  const r = el.querySelector('#recherche');
  if (r) {
    r.oninput = () => {
      memo.recherche = r.value;
      const pos = r.selectionStart;
      principal(el, onglet);
      const n = el.querySelector('#recherche');
      n.focus(); n.setSelectionRange(pos, pos);
    };
  }
}

function actionListe(action, el, onglet) {
  if (action === 'km') return saisirKm(() => principal(el, onglet));
  const [type, id] = action.split(':');
  // Rappels : meme destination que naviguerRappel (Accueil.kt)
  if (type === 'PREVISION') return aller(`#/fiche/prevision/${id}`);
  if (type === 'CONTROLE_TECHNIQUE') return aller('#/fiche/controle/0');
  if (type === 'VIDANGE') return aller('#/fiche/intervention/0');
  if (type === 'ASSURANCE') return aller('#/vehicules');
}

function saisirKm(apres) {
  const v = etat.vehicule;
  dialogue(`
    <div class="headline-small">Kilométrage actuel</div>
    <label class="champ"><span class="saisie"><input id="km" inputmode="numeric" value="${v.kmActuel > 0 ? v.kmActuel : ''}" autocomplete="off"><span class="suffixe">km</span></span></label>
    <div class="body-small" id="alerte" style="color:var(--error)" hidden></div>
    <div class="actions"><button class="btn-texte" data-r="0">Annuler</button><button class="btn-texte" data-r="1">Enregistrer</button></div>`,
  (d, fermer) => {
    const champ = d.querySelector('#km');
    const ok = d.querySelector('[data-r="1"]');
    const verifier = () => {
      champ.value = champ.value.replace(/\D/g, '');
      const val = F.lireEntier(champ.value);
      ok.disabled = val == null;
      const alerte = d.querySelector('#alerte');
      alerte.hidden = !(val != null && val < v.kmActuel);
      alerte.textContent = `Attention : c'est moins que le dernier relevé (${F.km(v.kmActuel)}).`;
    };
    champ.oninput = verifier;
    verifier();
    setTimeout(() => champ.focus(), 50);
    d.querySelector('[data-r="0"]').onclick = fermer;
    ok.onclick = async () => { fermer(); await actions.mettreAJourKm(F.lireEntier(champ.value)); apres(); };
  });
}

// --- Accueil ---------------------------------------------------------------------------

const ICONE_RAPPEL = { CONTROLE_TECHNIQUE: 'FactCheck', VIDANGE: 'OilBarrel', PREVISION: 'Event', ASSURANCE: 'Security', GARANTIE: 'Verified' };

const carteRappel = (r) => {
  const [, couleur, fond] = couleursUrgence(r.urgence);
  return ligneElement({
    ic: ICONE_RAPPEL[r.type], titre: r.titre, sousTitre: r.detail, couleur, fond,
    action: `${r.type}:${r.idPrevision ?? ''}`, badges: pastilleUrgence(r.urgence),
  });
};

const tuile = (libelle, valeur) => `
  <div class="carte"><div class="label-medium discret">${esc(libelle.toUpperCase())}</div>
  <div class="headline-small" style="margin-top:6px">${esc(valeur)}</div></div>`;

const reparation = (i) => i.type === 'REPARATION';
const ligneIntervention = (i, avecDetail) => ligneElement({
  ic: reparation(i) ? 'CarRepair' : 'Build', titre: i.titre,
  sousTitre: avecDetail ? [F.date(i.date), i.km != null ? F.km(i.km) : null, i.garage || null].filter(Boolean).join(' · ')
    : `${F.date(i.date)} · ${F.km(i.km)}`,
  detail: avecDetail ? i.commentaires : null, montant: F.euros(i.cout), lien: `#/fiche/intervention/${i.id}`,
  pieceJointe: avecDetail && aJustificatif('INTERVENTION', i.id),
  couleur: reparation(i) ? 'var(--on-secondary-container)' : 'var(--primary)',
  fond: reparation(i) ? 'var(--secondary-container)' : 'var(--primary-container)',
});

/**
 * Etat de la sauvegarde en une ligne, en tete de l'accueil. Vert : tout va bien. Rouge : acces
 * au Drive expire ou derniere sauvegarde en echec. Gris : rien n'est sauvegarde. Touche : Sauvegarde.
 */
function voyantSauvegarde() {
  const r = etat.r ?? {};
  const derniere = r.derniereSauvegarde ? `Dernière sauvegarde le ${new Date(r.derniereSauvegarde).toLocaleDateString('fr-FR')}` : null;
  const [ic, couleur, titre, detail] = {
    NON_CONNECTE: ['CloudOff', 'var(--on-surface-variant)', 'Données non sauvegardées', 'Elles ne sont que sur ce téléphone. Touche pour activer la sauvegarde.'],
    RECONNEXION_NECESSAIRE: ['Warning', 'var(--error)', 'Sauvegarde arrêtée', "L'accès à ton Google Drive a expiré. Touche pour te reconnecter."],
    ECHEC: ['Warning', 'var(--error)', 'Sauvegarde en échec', r.echecSauvegarde ?? 'La dernière sauvegarde a échoué.'],
    AUTO_COUPEE: ['CloudOff', 'var(--on-surface-variant)', 'Sauvegarde automatique coupée', derniere ?? "Aucune sauvegarde pour l'instant."],
    EN_ATTENTE: ['CloudUpload', 'var(--primary)', 'Sauvegarde en attente', 'Les dernières modifications partent dans quelques minutes.'],
    A_JOUR: ['CloudDone', 'var(--primary)', 'Données sauvegardées', derniere ?? 'Sauvegarde à jour.'],
  }[etat.etatSauv] ?? ['CloudOff', 'var(--on-surface-variant)', 'Sauvegarde', 'Touche pour voir où en est la sauvegarde.'];
  const alerte = couleur === 'var(--error)';
  return `
  <button class="carte voyant" data-lien="#/sauvegarde" style="display:block;width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer">
    <div class="ligne">
      <span style="color:${couleur}">${icone(ic, 24)}</span>
      <div class="grandit">
        <div class="title-small" ${alerte ? `style="color:${couleur}"` : ''}>${esc(titre)}</div>
        <div class="body-small discret">${esc(detail)}</div>
      </div>
    </div>
  </button>`;
}

function accueil() {
  const d = etat.dossier;
  const v = d.vehicule;
  const b = etat.bilan;
  const titre = [v.marque, v.modele].filter(Boolean).join(' ') || v.nom;
  const infos = [v.annee, v.carburant || null].filter((x) => x != null && x !== '');
  let h = `
  ${voyantSauvegarde()}
  <section class="heros">
    <div class="ligne">
      <div class="grandit">
        <div class="label-medium discret">MON VÉHICULE</div>
        <div class="title-large">${esc(titre)}</div>
        ${infos.length ? `<div class="body-small discret">${esc(infos.join(' · '))}</div>` : ''}
      </div>
      ${v.immatriculation ? `<span class="plaque">${esc(v.immatriculation)}</span>` : ''}
    </div>
    <div style="height:18px"></div>
    <div class="label-medium discret">COMPTEUR</div>
    <div class="ligne" style="align-items:flex-end;gap:6px">
      ${v.kmActuel > 0
        ? `<span class="display-small">${esc(F.km(v.kmActuel).replace(/ km$/, ''))}</span><span class="title-medium" style="color:var(--primary);padding-bottom:6px">km</span>`
        : '<span class="headline-small">Non renseigné</span>'}
    </div>
    ${v.kmMisAJourLe != null ? `<div class="body-small discret">Relevé le ${F.date(v.kmMisAJourLe)}</div>` : ''}
    <div style="height:14px"></div>
    <button class="btn contour primaire" data-action="km">${icone('Speed', 18)}Mettre à jour le kilométrage</button>
  </section>`;

  if (b) {
    h += `<div class="deux">${tuile('Cette année', F.euros(b.totalAnnee))}${tuile('Depuis le début', F.euros(b.totalGeneral))}</div>`;
    const t = [];
    if (b.coutAuKm != null) t.push(tuile('Coût au km', `${F.nombre(b.coutAuKm, 3)} €`));
    if (b.consommationMoyenne != null) t.push(tuile('Consommation', `${F.nombre(b.consommationMoyenne, 1)} L/100 km`));
    if (t.length) h += `<div class="deux" ${t.length === 1 ? 'style="grid-template-columns:1fr"' : ''}>${t.join('')}</div>`;
  }

  h += titreSection('Échéances');
  const utiles = etat.rappels.filter((r) => r.urgence !== 'INFO' || r.type === 'CONTROLE_TECHNIQUE' || r.type === 'VIDANGE');
  h += utiles.length === 0
    ? `<div class="carte"><div class="ligne"><span style="color:var(--ok)">${icone('CheckCircle')}</span>
        <div class="body-medium">Rien d'urgent. Renseigne la date de mise en circulation et tes contrôles pour suivre les échéances.</div></div></div>`
    : utiles.slice(0, 6).map(carteRappel).join('');

  if (b && b.totalGeneral > 0) {
    const max = Math.max(...b.parMois.map(([, m]) => m)) || 1;
    h += titreSection('Dépenses des 12 derniers mois');
    h += `<div class="carte"><div class="graphique">${b.parMois.map(([, m]) => `
      <div class="colonne"><div class="fond"><div class="barre" style="height:${(m / max) * 100}%"></div></div></div>`).join('')}</div>
      <div class="mois">${b.parMois.map(([x]) => `<span>${F.moisNumero(x.mois)}</span>`).join('')}</div></div>`;
    const maxR = Math.max(...b.parRubrique.map(([, m]) => m)) || 1;
    h += titreSection('Répartition');
    h += `<div class="carte">${b.parRubrique.slice(0, 6).map(([rub, m], i) => `
      <div ${i ? 'style="margin-top:10px"' : ''}>
        <div class="ligne"><span class="body-medium grandit">${esc(rub)}</span><span class="title-small">${F.euros(m)}</span></div>
        <div class="jauge"><div style="width:${Math.max(1, (m / maxR) * 100)}%"></div></div>
      </div>`).join('')}</div>`;
  }

  if (d.interventions.length) {
    h += titreSection('Dernières interventions');
    h += d.interventions.slice(0, 3).map((i) => ligneIntervention(i, false)).join('');
  }
  return h;
}

// --- Listes ----------------------------------------------------------------------------

const annee = (j) => versDate(j).annee;
const correspond = (rech, ...champs) => !rech.trim() || champs.some((c) => (c ?? '').toLowerCase().includes(rech.trim().toLowerCase()));
const recherche = () => `<label class="saisie">${icone('Search')}<input id="recherche" placeholder="Rechercher" value="${esc(memo.recherche)}" autocomplete="off"></label>`;
const enteteAnnee = (an, total) =>
  `<div class="entete-annee"><span class="title-medium">${an}</span><span class="label-large discret">${F.euros(total)}</span></div>`;

/** Groupe par annee en gardant l'ordre de la liste (deja triee par date decroissante). */
function parAnnee(liste, montant, ligne) {
  const groupes = new Map();
  for (const x of liste) {
    const a = annee(x.date);
    if (!groupes.has(a)) groupes.set(a, []);
    groupes.get(a).push(x);
  }
  return [...groupes].map(([a, l]) => enteteAnnee(a, l.reduce((s, x) => s + montant(x), 0)) + l.map(ligne).join('')).join('');
}

function carnet() {
  const d = etat.dossier;
  let h = `<div class="segments">
    <button data-vue="0" class="${memo.vue === 0 ? 'choisi' : ''}">Interventions (${d.interventions.length})</button>
    <button data-vue="1" class="${memo.vue === 1 ? 'choisi' : ''}">Pièces (${d.pieces.length})</button></div>`;
  h += recherche();
  if (memo.vue === 0) {
    h += `<div class="puces">
      <button class="puce ${memo.filtre === '' ? 'choisie' : ''}" data-filtre="">Tout</button>
      ${Object.entries(TypeIntervention).map(([k, l]) => `<button class="puce ${memo.filtre === k ? 'choisie' : ''}" data-filtre="${k}">${l}s</button>`).join('')}
    </div>`;
    const liste = d.interventions.filter((i) => (!memo.filtre || i.type === memo.filtre) && correspond(memo.recherche, i.titre, i.garage, i.commentaires));
    if (liste.length === 0) h += etatVide('Build', 'Aucune intervention', 'Ajoute ta première vidange, révision ou réparation avec le bouton « Intervention ».');
    h += parAnnee(liste, (i) => i.cout, (i) => ligneIntervention(i, true));
  } else {
    h += `<div><button class="btn-texte" data-lien="#/fiche/piece/0">+ Ajouter une pièce remplacée</button></div>`;
    const liste = d.pieces.filter((p) => correspond(memo.recherche, p.nom, p.reference, p.marque, p.notes));
    if (liste.length === 0) h += etatVide('Settings', 'Aucune pièce', 'Note ici les pièces remplacées, leur référence et leur garantie.');
    const auj = aujourdhui();
    h += parAnnee(liste, (p) => p.cout, (p) => ligneElement({
      ic: 'Settings', titre: p.nom,
      sousTitre: [F.date(p.date), p.km != null ? F.km(p.km) : null, p.reference || null].filter(Boolean).join(' · '),
      montant: F.euros(p.cout), lien: `#/fiche/piece/${p.id}`, pieceJointe: aJustificatif('PIECE', p.id),
      badges: p.finGarantie == null ? '' : p.finGarantie >= auj
        ? pastille(`Garantie jusqu'au ${F.date(p.finGarantie)}`, 'var(--ok)', 'var(--ok-fond)')
        : pastille('Garantie terminée', 'var(--on-surface-variant)', 'var(--surface-variant)'),
    }));
  }
  return h;
}

const PRIORITES = {
  HAUTE: ['Priorité haute', 'var(--retard)', 'var(--retard-fond)'],
  MOYENNE: ['Priorité moyenne', 'var(--bientot)', 'var(--bientot-fond)'],
  BASSE: ['Priorité basse', 'var(--on-surface-variant)', 'var(--surface-variant)'],
};

function previsions() {
  const d = etat.dossier;
  const urgences = new Map(etat.rappels.filter((r) => r.idPrevision != null).map((r) => [r.idPrevision, r.urgence]));
  const aFaire = d.previsions.filter((p) => !p.realisee);
  const faites = d.previsions.filter((p) => p.realisee);
  let h = '';
  if (aFaire.length) {
    h += `<div class="carte"><div class="label-medium discret">Budget à prévoir</div>
      <div class="headline-small">${F.euros(aFaire.reduce((s, p) => s + (p.coutEstime ?? 0), 0))}</div>
      <div class="body-small discret">${aFaire.length} intervention(s) planifiée(s)</div></div>`;
  } else {
    h += etatVide('Event', 'Rien de prévu', 'Planifie ici les prochaines interventions (plaquettes, pneus, distribution...) avec une date ou un kilométrage.');
  }
  h += aFaire.map((p) => {
    const u = urgences.get(p.id);
    return ligneElement({
      ic: 'Event', titre: p.titre,
      sousTitre: [p.date != null ? `Le ${F.date(p.date)}` : null, p.km != null ? `à ${F.km(p.km)}` : null].filter(Boolean).join(' ou ') || 'Sans échéance',
      detail: p.notes, montant: p.coutEstime != null ? F.euros(p.coutEstime) : null, lien: `#/fiche/prevision/${p.id}`,
      badges: (u && u !== 'INFO' ? pastilleUrgence(u) : '') + pastille(...PRIORITES[p.priorite]),
    });
  }).join('');
  if (faites.length) {
    h += titreSection('Réalisées');
    h += faites.map((p) => ligneElement({
      ic: 'CheckCircle', titre: p.titre, sousTitre: p.date != null ? `Prévue le ${F.date(p.date)}` : 'Réalisée',
      lien: `#/fiche/prevision/${p.id}`, couleur: 'var(--ok)', fond: 'var(--ok-fond)',
    })).join('');
  }
  return h;
}

function controles() {
  const d = etat.dossier;
  const prochain = prochainControle(d);
  let h = '<div class="carte"><div class="label-medium discret">Prochain contrôle technique</div>';
  if (prochain == null) {
    h += `<div class="headline-small">Inconnu</div>
      <div class="body-small discret">Renseigne la date de mise en circulation du véhicule ou ton dernier contrôle.</div>`;
  } else {
    const reste = prochain - aujourdhui();
    h += `<div class="headline-small">${F.dateLongue(prochain)}</div><div style="margin-top:4px">${
      reste < 0 ? pastille(`Dépassé de ${-reste} jours`, 'var(--retard)', 'var(--retard-fond)')
        : reste <= JOURS_PROCHE_CT ? pastille(`Dans ${reste} jours`, 'var(--bientot)', 'var(--bientot-fond)')
          : pastille(`Dans ${Math.floor(reste / 30)} mois`, 'var(--ok)', 'var(--ok-fond)')}</div>`;
  }
  h += '</div>';
  h += d.controles.length === 0
    ? etatVide('FactCheck', 'Aucun contrôle enregistré', 'Ajoute tes contrôles techniques et joins la photo du procès-verbal.')
    : titreSection('Historique');
  const COUL = { FAVORABLE: ['var(--ok)', 'var(--ok-fond)'], DEFAVORABLE: ['var(--bientot)', 'var(--bientot-fond)'], CRITIQUE: ['var(--retard)', 'var(--retard-fond)'] };
  h += d.controles.map((c) => ligneElement({
    ic: 'FactCheck', titre: ResultatControle[c.resultat],
    sousTitre: [F.date(c.date), c.km != null ? F.km(c.km) : null, c.centre || null].filter(Boolean).join(' · '),
    detail: c.defaillances, montant: c.cout > 0 ? F.euros(c.cout) : null,
    couleur: COUL[c.resultat][0], fond: COUL[c.resultat][1], pieceJointe: aJustificatif('CONTROLE', c.id),
    lien: `#/fiche/controle/${c.id}`,
  })).join('');
  return h;
}

export const iconeDepense = (c) => (c === 'CARBURANT' ? 'LocalGasStation' : c === 'PEAGE_PARKING' ? 'Toll' : 'ReceiptLong');

function depenses() {
  const d = etat.dossier;
  const liste = d.depenses.filter((x) => !memo.filtreDepense || x.categorie === memo.filtreDepense);
  const anneeCourante = annee(aujourdhui());
  const somme = (l) => l.reduce((s, x) => s + x.montant, 0);
  let h = `<div class="deux">
    <div class="carte"><div class="label-medium discret">Cette année</div><div class="title-large">${F.euros(somme(liste.filter((x) => annee(x.date) === anneeCourante)))}</div></div>
    <div class="carte"><div class="label-medium discret">Total</div><div class="title-large">${F.euros(somme(liste))}</div></div></div>`;
  h += `<div class="puces defile">
    <button class="puce ${memo.filtreDepense === '' ? 'choisie' : ''}" data-filtre-depense="">Tout</button>
    ${Object.entries(CategorieDepense).map(([k, l]) => `<button class="puce ${memo.filtreDepense === k ? 'choisie' : ''}" data-filtre-depense="${k}">${esc(l)}</button>`).join('')}
  </div>`;
  if (liste.length === 0) h += etatVide('ReceiptLong', 'Aucune dépense', 'Pleins, assurance, péages, lavages... tout ce que coûte le véhicule en dehors du garage.');
  h += parAnnee(liste, (x) => x.montant, (x) => ligneElement({
    ic: iconeDepense(x.categorie), titre: CategorieDepense[x.categorie],
    sousTitre: [F.date(x.date), x.km != null ? F.km(x.km) : null, x.litres != null ? `${F.nombre(x.litres)} L` : null].filter(Boolean).join(' · '),
    detail: x.notes, montant: F.euros(x.montant), lien: `#/fiche/depense/${x.id}`,
    couleur: 'var(--on-tertiary-container)', fond: 'var(--tertiary-container)', pieceJointe: aJustificatif('DEPENSE', x.id),
  }));
  return h;
}

export { message };
