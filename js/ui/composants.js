// Briques d'interface (port de ui/Composants.kt). Chaque fonction rend du HTML ; les textes
// venant de l'utilisateur passent TOUJOURS par esc().
import { icone } from './icones.js';
import { ajouterSuggestion } from '../domaine/formats.js';

export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const titreSection = (texte, action = '') =>
  `<div class="titre-section"><div class="title-medium">${esc(texte)}</div>${action}</div>`;

export const pastille = (texte, couleur, fond) =>
  `<span class="pastille" style="color:${couleur};background:${fond}">${esc(texte)}</span>`;

const ETATS = {
  DEPASSE: ['En retard', 'var(--retard)', 'var(--retard-fond)'],
  PROCHE: ['Bientôt', 'var(--bientot)', 'var(--bientot-fond)'],
  INFO: ['À jour', 'var(--ok)', 'var(--ok-fond)'],
};
export const couleursUrgence = (u) => ETATS[u];
export const pastilleUrgence = (u) => pastille(...ETATS[u]);

export const etatVide = (ic, titre, texte, action = '') => `
  <div class="etat-vide">
    <div class="rond">${icone(ic, 36)}</div>
    <div class="title-medium">${esc(titre)}</div>
    <div class="body-medium discret">${esc(texte)}</div>
    ${action}
  </div>`;

/** Ligne de liste : pastille d'icone, titre, details, montant a droite. `lien` : route ouverte au toucher. */
export function ligneElement({ ic, titre, sousTitre, montant = null, lien = null, action = null, couleur = 'var(--primary)', fond = 'var(--primary-container)', pieceJointe = false, detail = null, badges = '' }) {
  const attr = lien ? `data-lien="${esc(lien)}"` : action ? `data-action="${esc(action)}"` : '';
  return `
  <button class="carte" ${attr}>
    <div class="ligne">
      <div class="pastille-icone" style="background:${fond};color:${couleur}">${icone(ic)}</div>
      <div class="grandit">
        <div class="ligne" style="gap:4px">
          <div class="title-small coupe2">${esc(titre)}</div>
          ${pieceJointe ? `<span class="discret" title="Justificatif joint">${icone('AttachFile', 16)}</span>` : ''}
        </div>
        <div class="body-small discret">${esc(sousTitre)}</div>
        ${detail ? `<div class="body-small discret coupe2">${esc(detail)}</div>` : ''}
        ${badges ? `<div class="badges">${badges}</div>` : ''}
      </div>
      ${montant != null ? `<div class="montant">${esc(montant)}</div>` : ''}
    </div>
  </button>`;
}

// --- Champs de saisie -------------------------------------------------------------------

/** `type` : texte | entier | decimal | date | zone. Les nombres utilisent un clavier numerique. */
export function champ({ nom, libelle, valeur = '', type = 'texte', suffixe = '', majuscules = false, erreur = null, effacable = false }) {
  let saisie;
  if (type === 'zone') {
    saisie = `<textarea name="${nom}" rows="3" autocapitalize="sentences">${esc(valeur)}</textarea>`;
  } else if (type === 'date') {
    saisie = `<input type="date" name="${nom}" value="${esc(valeur)}">` +
      (effacable ? `<button type="button" class="btn-icone" data-effacer="${nom}" aria-label="Effacer la date">${icone('Clear')}</button>` : icone('CalendarMonth'));
  } else {
    const clavier = type === 'entier' ? 'inputmode="numeric"' : type === 'decimal' ? 'inputmode="decimal"' : '';
    const cap = majuscules ? 'autocapitalize="characters"' : type === 'texte' ? 'autocapitalize="sentences"' : 'autocapitalize="off"';
    saisie = `<input type="text" name="${nom}" value="${esc(valeur)}" ${clavier} ${cap} autocomplete="off">`;
  }
  return `
  <label class="champ ${erreur ? 'erreur' : ''}" data-champ="${nom}">
    <span class="libelle">${esc(libelle)}</span>
    <span class="saisie">${saisie}${suffixe ? `<span class="suffixe">${esc(suffixe)}</span>` : ''}</span>
    <span class="message-erreur" ${erreur ? '' : 'hidden'}>${esc(erreur ?? '')}</span>
  </label>`;
}

/** Puces de choix (FilterChip). `options` : [[valeur, libelle]]. */
export const choix = (nom, libelle, options, choisi) => `
  <div class="champ">
    ${libelle ? `<span class="label-large discret">${esc(libelle)}</span>` : ''}
    <div class="puces" data-choix="${nom}">
      ${options.map(([v, l]) => `<button type="button" class="puce ${v === choisi ? 'choisie' : ''}" data-valeur="${esc(v)}">${esc(l)}</button>`).join('')}
    </div>
  </div>`;

/** Suggestions (AssistChip) qui remplissent un champ. Toutes visibles : une ligne defilante est inutilisable a la souris. */
export const suggestions = (cible, liste) => liste.length === 0 ? '' : `
  <div class="puces">${liste.map((s) => `<button type="button" class="puce" data-suggestion="${cible}" data-valeur="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;

export const interrupteur = (nom, coche, libelle, aide = '') => `
  <label class="ligne">
    <div class="grandit"><div class="body-large">${esc(libelle)}</div>${aide ? `<div class="body-small discret">${esc(aide)}</div>` : ''}</div>
    <span class="interrupteur"><input type="checkbox" name="${nom}" ${coche ? 'checked' : ''}><span></span></span>
  </label>`;

/** Suggestions rangees par famille, comme dans les menus des garages. */
export const suggestionsFamilles = (cible, familles) => `<div class="familles">${familles.map((f) => `
  <div class="famille"><div class="libelle-famille">${esc(f.titre)}</div>${suggestions(cible, f.prestations)}</div>`).join('')}</div>`;

/** Branche les puces de choix et les suggestions d'un formulaire. */
export function brancherChamps(racine, surChoix = () => {}) {
  racine.addEventListener('click', (e) => {
    const puce = e.target.closest('[data-choix] .puce');
    if (puce) {
      const groupe = puce.parentElement;
      const deja = puce.classList.contains('choisie');
      const basculer = groupe.dataset.basculer === '1';
      for (const p of groupe.children) p.classList.remove('choisie');
      if (!(basculer && deja)) puce.classList.add('choisie');
      surChoix(groupe.dataset.choix, groupe.querySelector('.choisie')?.dataset.valeur ?? '');
      return;
    }
    const s = e.target.closest('[data-suggestion]');
    if (s) {
      const champ = racine.querySelector(`[name="${s.dataset.suggestion}"]`);
      // L'intitule d'une intervention cumule les suggestions ; les autres champs sont remplaces.
      champ.value = s.dataset.suggestion === 'titre' ? ajouterSuggestion(champ.value, s.dataset.valeur) : s.dataset.valeur;
      champ.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const eff = e.target.closest('[data-effacer]');
    if (eff) {
      e.preventDefault();
      racine.querySelector(`[name="${eff.dataset.effacer}"]`).value = '';
    }
  });
}

export const valeurChoix = (racine, nom) => racine.querySelector(`[data-choix="${nom}"] .choisie`)?.dataset.valeur ?? '';

/** Affiche ou efface l'erreur sous un champ. Rend vrai s'il y a une erreur. */
export function marquerErreur(racine, nom, message) {
  const c = racine.querySelector(`[data-champ="${nom}"]`);
  if (!c) return Boolean(message);
  c.classList.toggle('erreur', Boolean(message));
  const m = c.querySelector('.message-erreur');
  m.hidden = !message;
  m.textContent = message ?? '';
  return Boolean(message);
}

// --- Dialogues, menus, messages ---------------------------------------------------------

/** Dialogue de confirmation. Rend une promesse : vrai si confirme, faux si `annuler`, nul si touche a cote. */
export function confirmer(titre, texte, action, { danger = true, annuler = 'Annuler' } = {}) {
  return new Promise((ok) => {
    const voile = document.createElement('div');
    voile.className = 'voile';
    voile.innerHTML = `
      <div class="dialogue" role="dialog" aria-modal="true">
        <div class="headline-small">${esc(titre)}</div>
        <div class="body-medium discret">${esc(texte)}</div>
        <div class="actions">
          <button class="btn-texte" data-r="0">${esc(annuler)}</button>
          <button class="btn-texte" data-r="1" ${danger ? 'style="color:var(--error)"' : ''}>${esc(action)}</button>
        </div>
      </div>`;
    voile.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (b || e.target === voile) { voile.remove(); ok(b ? b.dataset.r === '1' : null); }
    });
    document.body.append(voile);
  });
}

/** Dialogue libre : `contenu` HTML, `brancher(dialogue, fermer)` pour les evenements. */
export function dialogue(contenuHtml, brancher) {
  const voile = document.createElement('div');
  voile.className = 'voile';
  voile.innerHTML = `<div class="dialogue" role="dialog" aria-modal="true">${contenuHtml}</div>`;
  const fermer = () => voile.remove();
  voile.addEventListener('click', (e) => { if (e.target === voile) fermer(); });
  document.body.append(voile);
  brancher(voile.querySelector('.dialogue'), fermer);
  return fermer;
}

/** Menu deroulant sous `ancre`. `entrees` : [{ ic, texte, action }] ou 'sep'. */
export function menu(ancre, entrees) {
  const voile = document.createElement('div');
  voile.className = 'voile transparent';
  const r = ancre.getBoundingClientRect();
  const html = entrees.map((e, i) => e === 'sep' ? '<hr>'
    : `<button data-i="${i}">${e.ic ? icone(e.ic) : ''}<span>${esc(e.texte)}</span></button>`).join('');
  voile.innerHTML = `<div class="menu" role="menu">${html}</div>`;
  const m = voile.firstElementChild;
  document.body.append(voile);
  const largeur = m.offsetWidth;
  m.style.top = `${r.bottom + 4}px`;
  m.style.left = `${Math.max(12, Math.min(r.left, innerWidth - largeur - 12))}px`;
  voile.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    voile.remove();
    if (b) entrees[Number(b.dataset.i)].action();
  });
}

let minuteurMessage = null;
/** Message bref en bas de l'ecran (equivalent du « snackbar » Android). */
export function message(texte, action = null) {
  document.querySelector('.message')?.remove();
  clearTimeout(minuteurMessage);
  const m = document.createElement('div');
  m.className = 'message body-medium';
  m.setAttribute('role', 'status');
  m.innerHTML = `<span>${esc(texte)}</span>${action ? `<button class="btn-texte">${esc(action.texte)}</button>` : ''}`;
  if (action) m.querySelector('button').onclick = () => { m.remove(); action.faire(); };
  document.body.append(m);
  minuteurMessage = setTimeout(() => m.remove(), action ? 8000 : 4000);
}

export const attente = (texte) => `<div class="attente"><div class="roue"></div><span>${esc(texte)}</span></div>`;
