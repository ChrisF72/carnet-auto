// Fiches de saisie (port de ecrans/Formulaires.kt et de SectionJustificatifs).
import { etat, actions, aller, retour } from '../../app.js';
import { icone } from '../icones.js';
import * as F from '../../domaine/formats.js';
import { aujourdhui, ajouterAns, ajouterMois, jourDepuisISO, versISO } from '../../domaine/dates.js';
import { TypeIntervention, Priorite, ResultatControle, CategorieDepense } from '../../domaine/modele.js';
import {
  esc, champ, choix, suggestions, interrupteur, titreSection, brancherChamps, valeurChoix, marquerErreur, confirmer, message,
} from '../composants.js';
import { preparerJustificatif } from '../photos.js';

// Ne jamais ecrire « vidange » ou « revision » pour autre chose que l'huile moteur : ces mots remettent le rappel de vidange a zero.
export const SUGGESTIONS_ENTRETIEN = ['Vidange', 'Révision', 'Filtre à huile', 'Filtre à air', 'Filtre à habitacle', 'Filtre à carburant', 'Bougies',
  'Courroie de distribution', 'Liquide de frein', 'Climatisation', 'Géométrie / parallélisme',
  "Courroie d'accessoires", 'Liquide de refroidissement', 'Huile de boîte', 'Permutation des pneus', 'Essuie-glaces', 'AdBlue'];
export const SUGGESTIONS_REPARATION = ['Plaquettes de frein', 'Disques de frein', 'Pneus', 'Batterie', 'Embrayage', 'Amortisseurs',
  'Échappement', 'Pare-brise', 'Carrosserie', 'Démarreur', 'Alternateur',
  'Étriers de frein', 'Rotules', 'Triangles de suspension', 'Roulement de roue', 'Cardans', 'Direction', 'Radiateur', 'Pompe à eau',
  'Turbo', 'Injecteurs', 'Vanne EGR', 'Filtre à particules', 'Capteur / sonde', "Fuite d'huile", 'Phares / ampoules',
  'Rénovation des phares', 'Rétroviseur', 'Lève-vitre', 'Serrure / centralisation'];
export const SUGGESTIONS_PIECES = ['Filtre à huile', 'Filtre à air', 'Pneus', 'Plaquettes de frein', 'Disques de frein', 'Batterie',
  "Balais d'essuie-glace", 'Ampoule', 'Bougies', 'Kit distribution',
  'Filtre à habitacle', 'Filtre à carburant', 'Amortisseurs', 'Embrayage', 'Alternateur', 'Démarreur', "Courroie d'accessoires",
  'Pompe à eau', 'Rotules', 'Phare', 'Rétroviseur', "Pot d'échappement"];
const CARBURANTS = ['Essence', 'Diesel', 'Hybride', 'Électrique', 'GPL', 'E85'];
const CIBLE = { intervention: 'INTERVENTION', piece: 'PIECE', prevision: 'PREVISION', controle: 'CONTROLE', depense: 'DEPENSE' };
const LISTE = { intervention: 'interventions', piece: 'pieces', prevision: 'previsions', controle: 'controles', depense: 'depenses' };

const texteKm = (km) => (km == null ? '' : String(km));
const texteMontant = (m) => (m == null ? '' : F.nombre(m).replace(/ /g, ''));
const iso = (j) => (j == null ? '' : versISO(j));
const enum2 = (e) => Object.entries(e);

/** Erreur a afficher sous un champ numerique mal saisi. */
function erreurNombre(texte, entier) {
  if (!texte.trim()) return null;
  if (entier && F.lireEntier(texte) == null) return 'Nombre entier attendu';
  if (!entier && F.lireNombre(texte) == null) return 'Montant invalide';
  return null;
}

/** Squelette commun : barre avec retour, supprimer, Enregistrer ; contenu defilant. */
function squelette(el, titre, avecSupprimer, corps) {
  el.innerHTML = `
  <div class="ecran">
    <header class="barre-haut fixe">
      <button class="btn-icone" id="retour" aria-label="Retour">${icone('ArrowBack')}</button>
      <div class="titre title-large" style="font-size:20px">${esc(titre)}</div>
      ${avecSupprimer ? `<button class="btn-icone" id="supprimer" aria-label="Supprimer">${icone('Delete')}</button>` : ''}
      <button class="btn-texte" id="enregistrer" style="font-weight:700">Enregistrer</button>
    </header>
    <form class="contenu" id="fiche" novalidate>${corps}<div style="height:32px"></div></form>
  </div>`;
  el.onclick = null;
  el.querySelector('#retour').onclick = () => retour();
  const form = el.querySelector('#fiche');
  form.onsubmit = (e) => e.preventDefault();
  brancherChamps(form);
  return form;
}

const val = (form, nom) => form.elements[nom]?.value ?? '';

/** Verifie un champ numerique en direct (message sous le champ). */
function surveillerNombres(form, entiers, decimaux) {
  form.addEventListener('input', (e) => {
    const n = e.target.name;
    if (entiers.includes(n)) marquerErreur(form, n, erreurNombre(e.target.value, true));
    if (decimaux.includes(n)) marquerErreur(form, n, erreurNombre(e.target.value, false));
  });
}

// --- Fiches du carnet --------------------------------------------------------------------

const DEFINITIONS = {
  intervention: {
    titres: ['Nouvelle intervention', 'Intervention'],
    corps(x, d, p) {
      const type = x?.type ?? (p.get('reparation') === '1' ? 'REPARATION' : 'ENTRETIEN');
      const garages = [...new Set([...d.interventions.map((i) => i.garage), ...d.controles.map((c) => c.centre)].filter(Boolean))].slice(0, 8);
      return choix('type', 'Type', enum2(TypeIntervention), type)
        + champ({ nom: 'titre', libelle: 'Intervention *', valeur: x?.titre ?? '' })
        + `<div id="sugg-titre">${suggestions('titre', type === 'ENTRETIEN' ? SUGGESTIONS_ENTRETIEN : SUGGESTIONS_REPARATION)}</div>`
        + champ({ nom: 'date', libelle: 'Date', type: 'date', valeur: iso(x?.date ?? aujourdhui()) })
        + champ({ nom: 'km', libelle: 'Kilométrage', type: 'entier', suffixe: 'km', valeur: texteKm(x ? x.km : (d.vehicule.kmActuel || null)) })
        + champ({ nom: 'garage', libelle: 'Garage / réalisé par', valeur: x?.garage ?? '' })
        + suggestions('garage', garages)
        + champ({ nom: 'cout', libelle: 'Coût total', type: 'decimal', suffixe: '€', valeur: texteMontant(x?.cout || null) })
        + champ({ nom: 'commentaires', libelle: 'Détail / commentaires', type: 'zone', valeur: x?.commentaires ?? '' });
    },
    brancher(form) {
      form.addEventListener('click', (e) => {
        const p = e.target.closest('[data-choix="type"] .puce');
        if (p) form.querySelector('#sugg-titre').innerHTML = suggestions('titre', p.dataset.valeur === 'ENTRETIEN' ? SUGGESTIONS_ENTRETIEN : SUGGESTIONS_REPARATION);
      });
    },
    entiers: ['km'], decimaux: ['cout'],
    construire(form) {
      if (marquerErreur(form, 'titre', val(form, 'titre').trim() ? null : 'Indique ce qui a été fait')) return null;
      return {
        type: valeurChoix(form, 'type'), date: jourDepuisISO(val(form, 'date')) ?? aujourdhui(), km: F.lireEntier(val(form, 'km')),
        titre: val(form, 'titre').trim(), garage: val(form, 'garage').trim(), cout: F.lireNombre(val(form, 'cout')) ?? 0,
        commentaires: val(form, 'commentaires').trim(),
      };
    },
    supprime: 'Intervention supprimée',
  },

  piece: {
    titres: ['Nouvelle pièce', 'Pièce remplacée'],
    corps(x, d) {
      return champ({ nom: 'nom', libelle: 'Pièce *', valeur: x?.nom ?? '' })
        + suggestions('nom', SUGGESTIONS_PIECES)
        + champ({ nom: 'date', libelle: 'Date du remplacement', type: 'date', valeur: iso(x?.date ?? aujourdhui()) })
        + `<div class="deux">${champ({ nom: 'reference', libelle: 'Référence', majuscules: true, valeur: x?.reference ?? '' })}${champ({ nom: 'marque', libelle: 'Marque', valeur: x?.marque ?? '' })}</div>`
        + champ({ nom: 'km', libelle: 'Kilométrage', type: 'entier', suffixe: 'km', valeur: texteKm(x ? x.km : (d.vehicule.kmActuel || null)) })
        + champ({ nom: 'cout', libelle: 'Coût', type: 'decimal', suffixe: '€', valeur: texteMontant(x?.cout || null) })
        + champ({ nom: 'finGarantie', libelle: "Garantie jusqu'au", type: 'date', effacable: true, valeur: iso(x?.finGarantie) })
        + `<div class="puces">${[1, 2, 3].map((a) => `<button type="button" class="puce" data-garantie="${a}">${a} an${a > 1 ? 's' : ''}</button>`).join('')}</div>`
        + champ({ nom: 'notes', libelle: 'Notes', type: 'zone', valeur: x?.notes ?? '' });
    },
    brancher(form) {
      form.addEventListener('click', (e) => {
        const g = e.target.closest('[data-garantie]');
        if (g) {
          const depart = jourDepuisISO(val(form, 'date')) ?? aujourdhui();
          form.elements.finGarantie.value = versISO(ajouterAns(depart, Number(g.dataset.garantie)));
        }
      });
    },
    entiers: ['km'], decimaux: ['cout'],
    construire(form) {
      if (marquerErreur(form, 'nom', val(form, 'nom').trim() ? null : 'Indique la pièce')) return null;
      return {
        date: jourDepuisISO(val(form, 'date')) ?? aujourdhui(), nom: val(form, 'nom').trim(),
        reference: val(form, 'reference').trim(), marque: val(form, 'marque').trim(), km: F.lireEntier(val(form, 'km')),
        cout: F.lireNombre(val(form, 'cout')) ?? 0, finGarantie: jourDepuisISO(val(form, 'finGarantie')), notes: val(form, 'notes').trim(),
      };
    },
    supprime: 'Pièce supprimée',
  },

  prevision: {
    titres: ['Prévoir une intervention', 'Intervention prévue'],
    corps(x) {
      return champ({ nom: 'titre', libelle: 'Intervention *', valeur: x?.titre ?? '' })
        + '<div class="body-small discret">Entretien</div>' + suggestions('titre', SUGGESTIONS_ENTRETIEN)
        + '<div class="body-small discret">Réparation</div>' + suggestions('titre', SUGGESTIONS_REPARATION)
        + '<div class="body-small discret">Échéance : une date, un kilométrage, ou les deux (le premier atteint déclenche le rappel).</div>'
        + champ({ nom: 'date', libelle: 'Date prévue', type: 'date', effacable: true, valeur: iso(x?.date) })
        + champ({ nom: 'km', libelle: 'Kilométrage prévu', type: 'entier', suffixe: 'km', valeur: texteKm(x?.km) })
        + champ({ nom: 'cout', libelle: 'Coût estimé', type: 'decimal', suffixe: '€', valeur: texteMontant(x?.coutEstime) })
        + choix('priorite', 'Priorité', enum2(Priorite), x?.priorite ?? 'MOYENNE')
        + champ({ nom: 'notes', libelle: 'Notes', type: 'zone', valeur: x?.notes ?? '' })
        + interrupteur('realisee', x?.realisee ?? false, 'Déjà réalisée')
        + (x && !x.realisee ? `<button type="button" class="btn plein" id="realiser">C'est fait : l'ajouter au carnet d'entretien</button>` : '');
    },
    brancher(form, x) {
      form.querySelector('#realiser')?.addEventListener('click', async () => {
        const id = await actions.realiser(x);
        aller(`#/fiche/intervention/${id}`, { remplacer: true });
      });
    },
    entiers: ['km'], decimaux: ['cout'],
    construire(form) {
      if (marquerErreur(form, 'titre', val(form, 'titre').trim() ? null : 'Indique ce qui est à faire')) return null;
      return {
        titre: val(form, 'titre').trim(), date: jourDepuisISO(val(form, 'date')), km: F.lireEntier(val(form, 'km')),
        coutEstime: F.lireNombre(val(form, 'cout')), priorite: valeurChoix(form, 'priorite') || 'MOYENNE',
        realisee: form.elements.realisee.checked, notes: val(form, 'notes').trim(),
      };
    },
    supprime: 'Prévision supprimée',
  },

  controle: {
    titres: ['Nouveau contrôle technique', 'Contrôle technique'],
    corps(x, d) {
      return champ({ nom: 'date', libelle: 'Date du contrôle', type: 'date', valeur: iso(x?.date ?? aujourdhui()) })
        + choix('resultat', 'Résultat', enum2(ResultatControle), x?.resultat ?? 'FAVORABLE')
        + champ({ nom: 'km', libelle: 'Kilométrage', type: 'entier', suffixe: 'km', valeur: texteKm(x ? x.km : (d.vehicule.kmActuel || null)) })
        + champ({ nom: 'centre', libelle: 'Centre de contrôle', valeur: x?.centre ?? '' })
        + champ({ nom: 'cout', libelle: 'Prix', type: 'decimal', suffixe: '€', valeur: texteMontant(x?.cout || null) })
        + champ({ nom: 'defaillances', libelle: 'Défaillances relevées', type: 'zone', valeur: x?.defaillances ?? '' })
        + titreSection('Prochaine échéance')
        + '<div class="body-small discret" id="echeance-calculee"></div>'
        + champ({ nom: 'prochaineEcheance', libelle: 'Autre date (si le PV indique une échéance différente)', type: 'date', effacable: true, valeur: iso(x?.prochaineEcheance) });
    },
    brancher(form) {
      const maj = () => {
        const date = jourDepuisISO(val(form, 'date')) ?? aujourdhui();
        const r = valeurChoix(form, 'resultat');
        form.querySelector('#echeance-calculee').textContent =
          r === 'FAVORABLE' ? `Calculée automatiquement : ${F.dateLongue(ajouterAns(date, 2))} (2 ans).`
            : r === 'DEFAVORABLE' ? `Contre-visite avant le ${F.dateLongue(ajouterMois(date, 2))} (2 mois).`
              : "Défaillance critique : le véhicule ne peut plus circuler après le jour du contrôle, jusqu'à réparation.";
      };
      form.addEventListener('click', () => setTimeout(maj));
      form.addEventListener('input', maj);
      maj();
    },
    entiers: ['km'], decimaux: ['cout'],
    construire(form) {
      return {
        date: jourDepuisISO(val(form, 'date')) ?? aujourdhui(), resultat: valeurChoix(form, 'resultat') || 'FAVORABLE',
        km: F.lireEntier(val(form, 'km')), centre: val(form, 'centre').trim(), cout: F.lireNombre(val(form, 'cout')) ?? 0,
        defaillances: val(form, 'defaillances').trim(), prochaineEcheance: jourDepuisISO(val(form, 'prochaineEcheance')),
      };
    },
    supprime: 'Contrôle supprimé',
  },

  depense: {
    titres: ['Nouvelle dépense', 'Dépense'],
    corps(x) {
      const cat = x?.categorie ?? 'CARBURANT';
      return choix('categorie', 'Catégorie', enum2(CategorieDepense), cat)
        + champ({ nom: 'date', libelle: 'Date', type: 'date', valeur: iso(x?.date ?? aujourdhui()) })
        + champ({ nom: 'montant', libelle: 'Montant *', type: 'decimal', suffixe: '€', valeur: texteMontant(x?.montant) })
        + `<div id="carburant" ${cat === 'CARBURANT' ? '' : 'hidden'}>
            <div class="deux">${champ({ nom: 'litres', libelle: 'Litres', type: 'decimal', suffixe: 'L', valeur: texteMontant(x?.litres) })}
            ${champ({ nom: 'kmPlein', libelle: 'Compteur', type: 'entier', suffixe: 'km', valeur: texteKm(x?.km) })}</div>
            <div class="body-small discret" style="margin-top:8px">Avec les litres et le compteur à chaque plein, l'application calcule ta consommation moyenne.</div>
          </div>
          <div id="autre" ${cat === 'CARBURANT' ? 'hidden' : ''}>${champ({ nom: 'km', libelle: 'Kilométrage (facultatif)', type: 'entier', suffixe: 'km', valeur: texteKm(x?.km) })}</div>`
        + champ({ nom: 'notes', libelle: 'Notes', type: 'zone', valeur: x?.notes ?? '' });
    },
    brancher(form) {
      form.addEventListener('click', (e) => {
        const p = e.target.closest('[data-choix="categorie"] .puce');
        if (!p) return;
        const carbu = p.dataset.valeur === 'CARBURANT';
        // le compteur saisi suit d'un champ a l'autre
        if (carbu) form.elements.kmPlein.value ||= form.elements.km.value; else form.elements.km.value ||= form.elements.kmPlein.value;
        form.querySelector('#carburant').hidden = !carbu;
        form.querySelector('#autre').hidden = carbu;
      });
    },
    entiers: ['km', 'kmPlein'], decimaux: ['montant', 'litres'],
    construire(form) {
      const carbu = valeurChoix(form, 'categorie') === 'CARBURANT';
      const m = F.lireNombre(val(form, 'montant'));
      if (marquerErreur(form, 'montant', m == null ? 'Indique le montant' : null)) return null;
      return {
        date: jourDepuisISO(val(form, 'date')) ?? aujourdhui(), categorie: valeurChoix(form, 'categorie') || 'CARBURANT', montant: m,
        km: F.lireEntier(val(form, carbu ? 'kmPlein' : 'km')), litres: carbu ? F.lireNombre(val(form, 'litres')) : null,
        notes: val(form, 'notes').trim(),
      };
    },
    supprime: 'Dépense supprimée',
  },
};

export function formulaire(el, type, id, params) {
  const def = DEFINITIONS[type];
  const d = etat.dossier;
  if (!def || !d) return aller('#/accueil', { remplacer: true });
  let idCourant = id || null;
  const init = idCourant ? d[LISTE[type]].find((x) => x.id === idCourant) : null;
  if (idCourant && !init) return aller('#/accueil', { remplacer: true });

  const form = squelette(el, def.titres[init ? 1 : 0], Boolean(init),
    def.corps(init, d, params) + `<div id="justificatifs"></div>`);
  def.brancher?.(form, init);
  surveillerNombres(form, def.entiers, def.decimaux);

  /** Valide et enregistre ; rend l'identifiant ou nul si la saisie est incomplete. */
  async function enregistrer() {
    const nombresFaux = [...def.entiers.map((n) => [n, true]), ...def.decimaux.map((n) => [n, false])]
      .map(([n, ent]) => marquerErreur(form, n, erreurNombre(val(form, n), ent))).some(Boolean);
    const x = def.construire(form);
    if (!x || nombresFaux) { form.querySelector('.champ.erreur')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return null; }
    try {
      const base = idCourant ? etat.dossier[LISTE[type]].find((o) => o.id === idCourant) : {};
      idCourant = await actions.enregistrer(type, { ...base, ...x, id: idCourant ?? 0, vehiculeId: d.vehicule.id });
      return idCourant;
    } catch (e) {
      message(e.message);
      return null;
    }
  }

  el.querySelector('#enregistrer').onclick = async () => { if (await enregistrer()) retour(); };
  el.querySelector('#supprimer')?.addEventListener('click', async () => {
    if (await confirmer('Supprimer ?', 'Cette fiche et ses justificatifs seront définitivement effacés.', 'Supprimer')) {
      await actions.supprimer(type, idCourant, def.supprime);
      retour();
    }
  });
  sectionJustificatifs(form.querySelector('#justificatifs'), CIBLE[type], () => idCourant, enregistrer);
}

// --- Justificatifs -------------------------------------------------------------------------

/**
 * Photos de factures et PV d'une fiche. Sur une fiche jamais enregistree, ajouter une photo
 * l'enregistre d'abord : on peut photographier la facture sans quitter le formulaire.
 */
async function sectionJustificatifs(zone, cible, idActuel, assurerId) {
  const urls = [];
  async function dessiner() {
    urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
    const id = idActuel();
    const liste = id ? await etat.depot.justificatifsDe(cible, id) : [];
    const vignettes = [];
    for (const j of liste) {
      const blob = await etat.depot.lirePhoto(j.fichier);
      const url = blob ? URL.createObjectURL(blob) : '';
      urls.push(url);
      vignettes.push(`
        <div class="vignette" data-ouvrir="${esc(url)}" data-pdf="${j.fichier.endsWith('.pdf') ? 1 : 0}" role="button" aria-label="Ouvrir le justificatif">
          ${j.fichier.endsWith('.pdf') ? icone('Description', 40) : `<img src="${esc(url)}" alt="Justificatif">`}
          <button type="button" class="retirer" data-retirer="${j.id}" aria-label="Retirer">${icone('Clear', 18)}</button>
        </div>`);
    }
    zone.innerHTML = titreSection('Justificatifs (factures, PV...)')
      + `<div class="vignettes" style="margin:8px 0">${vignettes.join('')}</div>`
      + `<div class="body-small discret">${liste.length === 0
        ? 'Photographie la facture : elle sera jointe aux exports PDF et sauvegardée sur ton Drive.'
        : 'Touche pour ouvrir, la croix pour retirer.'}</div>`
      + `<div class="puces" style="margin-top:8px">
          <label class="puce">${icone('PhotoCamera', 18)}Photo<input type="file" accept="image/*" capture="environment" hidden data-ajout></label>
          <label class="puce">${icone('PhotoLibrary', 18)}Galerie<input type="file" accept="image/*" hidden data-ajout></label>
          <label class="puce">${icone('Description', 18)}PDF<input type="file" accept="application/pdf,image/*" hidden data-ajout></label>
        </div>`;
    zone._liste = liste;
  }

  zone.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-retirer]');
    if (r) {
      e.stopPropagation();
      const j = zone._liste.find((x) => x.id === Number(r.dataset.retirer));
      if (j && await confirmer('Retirer ce justificatif ?', "Le fichier sera supprimé de l'application.", 'Retirer')) {
        await etat.depot.supprimerJustificatif(j);
        await dessiner();
      }
      return;
    }
    const o = e.target.closest('[data-ouvrir]');
    if (o) ouvrir(o.dataset.ouvrir, o.dataset.pdf === '1');
  });

  zone.addEventListener('change', async (e) => {
    const entree = e.target.closest('[data-ajout]');
    const fichier = entree?.files?.[0];
    if (!fichier) return;
    entree.value = '';
    const id = idActuel() ?? await assurerId();
    if (!id) return;
    try {
      const { blob, typeMime } = await preparerJustificatif(fichier);
      await etat.depot.ajouterJustificatif(etat.vehicule.id, cible, id, blob, typeMime);
      message('Justificatif ajouté');
    } catch (err) {
      message(err.message);
    }
    await dessiner();
  });

  await dessiner();
}

/** Affiche une photo en plein ecran ; un PDF s'ouvre dans le lecteur du telephone. */
function ouvrir(url, pdf) {
  if (pdf) { window.open(url, '_blank'); return; }
  const voile = document.createElement('div');
  voile.className = 'voile';
  voile.style.background = 'rgba(0,0,0,.92)';
  voile.innerHTML = `<img src="${esc(url)}" alt="Justificatif" style="max-width:100%;max-height:100%;object-fit:contain">
    <button class="btn-icone" style="position:fixed;top:calc(8px + env(safe-area-inset-top));right:8px;color:#fff" aria-label="Fermer">${icone('Clear')}</button>`;
  voile.onclick = () => voile.remove();
  document.body.append(voile);
}

// --- Vehicule ------------------------------------------------------------------------------

export function formulaireVehicule(el, id) {
  const init = id ? etat.vehicules.find((v) => v.id === id) : null;
  if (id && !init) return aller('#/vehicules', { remplacer: true });
  const x = init ?? {};
  const form = squelette(el, init ? 'Fiche du véhicule' : 'Nouveau véhicule', Boolean(init), `
    <div class="deux">${champ({ nom: 'marque', libelle: 'Marque', valeur: x.marque ?? '' })}${champ({ nom: 'modele', libelle: 'Modèle', valeur: x.modele ?? '' })}</div>
    ${champ({ nom: 'nom', libelle: 'Nom affiché', valeur: x.nom ?? '' })}
    <div class="body-small discret">Par exemple « Clio de Chris ». Vide : marque et modèle.</div>
    <div class="deux" style="grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)">${champ({ nom: 'immatriculation', libelle: 'Immatriculation', majuscules: true, valeur: x.immatriculation ?? '' })}
      ${champ({ nom: 'annee', libelle: 'Année', type: 'entier', valeur: x.annee ?? '' })}</div>
    ${choix('carburant', 'Énergie', CARBURANTS.map((c) => [c, c]), x.carburant ?? '')}
    ${champ({ nom: 'dateMiseCirculation', libelle: 'Date de 1re mise en circulation (carte grise, case B)', type: 'date', effacable: true, valeur: iso(x.dateMiseCirculation) })}
    ${champ({ nom: 'kmActuel', libelle: 'Kilométrage actuel', type: 'entier', suffixe: 'km', valeur: x.kmActuel > 0 ? x.kmActuel : '' })}
    ${champ({ nom: 'vin', libelle: 'N° de série / VIN (case E)', majuscules: true, valeur: x.vin ?? '' })}
    ${titreSection('Assurance')}
    ${champ({ nom: 'assureur', libelle: 'Assureur', valeur: x.assureur ?? '' })}
    ${champ({ nom: 'echeanceAssurance', libelle: 'Échéance du contrat', type: 'date', effacable: true, valeur: iso(x.echeanceAssurance) })}
    ${titreSection('Rappel de vidange')}
    <div class="deux">${champ({ nom: 'vidKm', libelle: 'Tous les', type: 'entier', suffixe: 'km', valeur: x.intervalleVidangeKm ?? 15000 })}
      ${champ({ nom: 'vidMois', libelle: 'ou tous les', type: 'entier', suffixe: 'mois', valeur: x.intervalleVidangeMois ?? 12 })}</div>
    <div class="body-small discret">Mets 0 pour désactiver. Le rappel part de la dernière intervention contenant « vidange » ou « révision ».</div>
    ${champ({ nom: 'notes', libelle: 'Notes', type: 'zone', valeur: x.notes ?? '' })}`);
  form.querySelector('[data-choix="carburant"]').dataset.basculer = '1';
  surveillerNombres(form, ['kmActuel'], []);
  form.elements.annee.addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
  for (const n of ['vidKm', 'vidMois']) form.elements[n].addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, ''); });

  el.querySelector('#enregistrer').onclick = async () => {
    const nomFinal = (val(form, 'nom').trim() || [val(form, 'marque'), val(form, 'modele')].map((s) => s.trim()).filter(Boolean).join(' ')).trim();
    const errNom = marquerErreur(form, 'nom', nomFinal ? null : 'Donne un nom ou une marque');
    const errKm = marquerErreur(form, 'kmActuel', erreurNombre(val(form, 'kmActuel'), true));
    if (errNom || errKm) return;
    const nouveauKm = F.lireEntier(val(form, 'kmActuel')) ?? 0;
    const v = {
      ...x, id: init?.id ?? 0, nom: nomFinal, marque: val(form, 'marque').trim(), modele: val(form, 'modele').trim(),
      immatriculation: val(form, 'immatriculation').trim().toUpperCase(), annee: F.lireEntier(val(form, 'annee')),
      vin: val(form, 'vin').trim().toUpperCase(), carburant: valeurChoix(form, 'carburant'),
      dateMiseCirculation: jourDepuisISO(val(form, 'dateMiseCirculation')), kmActuel: nouveauKm,
      kmMisAJourLe: nouveauKm !== (init?.kmActuel ?? 0) ? aujourdhui() : (init?.kmMisAJourLe ?? null),
      assureur: val(form, 'assureur').trim(), echeanceAssurance: jourDepuisISO(val(form, 'echeanceAssurance')),
      intervalleVidangeKm: F.lireEntier(val(form, 'vidKm')) ?? 0, intervalleVidangeMois: F.lireEntier(val(form, 'vidMois')) ?? 0,
      notes: val(form, 'notes').trim(),
    };
    try {
      await actions.enregistrer('vehicule', v);
      if (init) retour(); else aller('#/accueil', { remplacer: true });
    } catch (e) { message(e.message); }
  };
  el.querySelector('#supprimer')?.addEventListener('click', async () => {
    if (await confirmer('Supprimer ?', 'Ce véhicule, toutes ses fiches et ses justificatifs seront définitivement effacés.', 'Supprimer')) {
      await actions.supprimer('vehicule', init.id, `« ${init.nom} » supprimé`);
      aller(etat.vehicules.length ? '#/vehicules' : '#/accueil', { remplacer: true });
    }
  });
}
