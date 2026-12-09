// Installation sur l'ecran d'accueil et mises a jour de l'application.
import { icone } from './icones.js';
import { message } from './composants.js';

const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * Dans Safari, tant que l'appli n'est pas sur l'ecran d'accueil : explique le geste
 * « Partager → Sur l'écran d'accueil ». Une fois refermee, l'aide revient au bout de 7 jours.
 */
export function proposerInstallation() {
  if (installee() || !iphone()) return;
  const masquee = Number(localStorage.getItem('ca.installation') || 0);
  if (Date.now() - masquee < 7 * 86400000) return;
  const aide = document.createElement('div');
  aide.className = 'installation';
  aide.innerHTML = `
    <div class="carte" style="box-shadow:0 8px 28px rgba(0,0,0,.35)">
      <div class="ligne">
        <img src="icones/icone-192.png" alt="" width="44" height="44" style="border-radius:11px">
        <div class="grandit">
          <div class="title-small">Installer Carnet Auto</div>
          <div class="body-small discret">Touche ${icone('Share', 16)} <b>Partager</b> en bas de Safari, puis <b>« Sur l'écran d'accueil »</b>.
            L'appli s'ouvrira alors en plein écran, comme une vraie application, et tes données seront mieux protégées.</div>
        </div>
        <button class="btn-icone" aria-label="Fermer">${icone('Clear')}</button>
      </div>
    </div>`;
  aide.querySelector('button').onclick = () => { localStorage.setItem('ca.installation', String(Date.now())); aide.remove(); };
  document.body.append(aide);
}

/** Fonctionnement hors ligne ; previent quand une nouvelle version est prete. */
export async function enregistrerServiceWorker() {
  let reg;
  try { reg = await navigator.serviceWorker.register('sw.js'); } catch { return; }
  const proposer = (sw) => message('Nouvelle version disponible', {
    texte: 'Mettre à jour',
    faire: () => sw.postMessage('activer'),
  });
  if (reg.waiting && navigator.serviceWorker.controller) proposer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const sw = reg.installing;
    sw?.addEventListener('statechange', () => {
      if (sw.state === 'installed' && navigator.serviceWorker.controller) proposer(sw);
    });
  });
  let recharge = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!recharge) { recharge = true; location.reload(); } });
  // Verifie les mises a jour a chaque retour dans l'appli
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
}
