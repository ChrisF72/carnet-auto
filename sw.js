// Fonctionnement hors ligne : tous les fichiers de l'appli sont gardes dans le telephone.
// Changer VERSION a chaque publication : l'appli propose alors « Mettre à jour ».
// Google (connexion, Drive) n'est JAMAIS mis en cache.
const VERSION = 'carnet-auto-1.1.6';
const FICHIERS = [
  './', 'index.html', 'manifest.webmanifest', 'confidentialite.html', 'css/app.css',
  'polices/sora.ttf', 'polices/inter.ttf',
  'icones/icone-192.png', 'icones/icone-512.png', 'icones/apple-touch-icon.png', 'icones/favicon-32.png',
  'js/app.js', 'js/domaine/dates.js', 'js/domaine/formats.js', 'js/domaine/modele.js', 'js/domaine/prestations.js', 'js/domaine/rappels.js',
  'js/domaine/statistiques.js', 'js/donnees/depot.js', 'js/donnees/entrepot.js', 'js/donnees/entrepotIndexedDB.js',
  'js/donnees/reglages.js', 'js/google/auth.js', 'js/google/config.js', 'js/google/drive.js',
  'js/sauvegarde/archive.js', 'js/sauvegarde/importAncien.js', 'js/sauvegarde/sauvegardeur.js', 'js/sauvegarde/zip.js',
  'js/export/rapport.js', 'js/export/bureautique.js', 'js/export/pdf.js',
  'js/ui/composants.js', 'js/ui/icones.js', 'js/ui/installation.js', 'js/ui/photos.js',
  'js/ui/ecrans/principal.js', 'js/ui/ecrans/formulaires.js', 'js/ui/ecrans/outils.js', 'js/ui/ecrans/export.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'activer') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Google & co : reseau direct
  // Navigation (y compris le retour de Google avec #access_token) : toujours la page d'accueil
  const requete = e.request.mode === 'navigate' ? 'index.html' : e.request;
  e.respondWith(caches.match(requete, { ignoreSearch: true }).then((r) => r ?? fetch(e.request)));
});
