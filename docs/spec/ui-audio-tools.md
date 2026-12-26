# Vibeorbital — Interface, Audio, Perf, Debug & Laboratoire d'Équilibrage

> Retour à l'index : [`SPEC.md`](../../SPEC.md)

## 10. Interface, Minimap, Secousses & Textes flottants

- **Minimap interactive (Radar Local)** (`.minimap-card`, haut-droite) : radar local (`1 100 u`, inférieur à la distance de netteté capteur `1 250 u`, affichant un écho diffus neutre pour tout contact encore non résolu), avec possibilité de placer ou effacer un **Waypoint personnalisé** (`CustomWaypoint`) directement au clic sur le canvas de la minimap.
- **Textes flottants en monde** (`.floating-text-layer` / `.floating-world-text`) : retours visuels immédiats pour les dégâts, collectes de débris, frondes gravitationnelles, contrats et bonus.
- **Secousse caméra** (`pendingShake`) : déclenchée lors des explosions, tirs lourds, impacts, supernovas et sauts Hyperdrive.
- **Fond stellaire & parallaxe adaptative au zoom** (`StarfieldController`, [starfield.ts](../../src/render/starfield.ts)) :
  - Déplacement de parallaxe intégré en pixels écran (`Δcaméra × zoom`), proportionnel à la vitesse réelle du monde à l'écran et sans glissement parasite lors du zoom ;
  - En **vue dézoomée / galaxie** (`zoom <= 0.14`), seules les étoiles lointaines quasi-fixes sont affichées afin de laisser la lecture du mouvement galactique claire ;
  - En **vue zoomée / vol** (`zoom` croissant entre `0.14` et `0.72+`), apparition progressive d'une couche d'étoiles intermédiaires puis de **particules de poussière cosmique** de premier plan avec légères traînées directionnelles de vitesse pour apprécier son cap et sa vitesse locale.
- **Agencement HUD & Modales** ([style.css](../../src/style.css), feuilles modulaires sous `src/styles/` : [`tokens.css`](../../src/styles/tokens.css), [`base.css`](../../src/styles/base.css), [`hud.css`](../../src/styles/hud.css), [`minimap.css`](../../src/styles/minimap.css), [`shop.css`](../../src/styles/shop.css), [`home.css`](../../src/styles/home.css), [`modals.css`](../../src/styles/modals.css), [`perf.css`](../../src/styles/perf.css)) :
  - Transition propre de masquage du HUD lorsque `body.in-home-screen` est actif ;
  - Panneau principal haut-gauche (`292 px`, hauteur bornée à `calc(100vh - 150px)`) incluant la barre d'XP (`.xp-banner`), la bande des perks actifs (`.perks-strip`), les jauges vitales, les statistiques de vol et les contrôles de session (sans tiroir de paramètres de simulation N-corps) ;
  - Barre de capacités bas-gauche (`bottom: 78px`) au-dessus de la barre des 6 armes (`bottom: 38px`) ;
  - Panneau d'arrimage centré (`bottom: 118px`) au-dessus de l'aide clavier ;
  - Minimap haut-droite, alertes tactiques haut-centre et bannière de Boss centrée sous les alertes ;
  - Écran d'accueil (`.home-backdrop` / `.home-card`, `min(1040px, 100%)`, `max-height: 90vh`), modale de sélection de module (`.perk-backdrop` / `.perk-modal-card`, grille 3 colonnes), modale de station à 3 onglets de **taille fixe** (`.shop-card`, `height: min(88vh, 790px)`, bouton `.shop-extract-btn` et disposition 3 colonnes `.contracts-layout` avec carte galactique centrale `.shop-galaxy-canvas`) et écran de bilan Game Over / Extraction (`.gameover-card`, `.gameover-card.is-extracted`, `.shards-breakdown`).
- **Moniteur de performances (`F3`)** ([perfMonitor.ts](../../src/perf/perfMonitor.ts), [perfOverlay.ts](../../src/ui/perfOverlay.ts)) :
  - Masqué par défaut avec **zéro surcoût** lorsqu'il est fermé (aucune mesure `performance.now()`, aucun enregistrement ni lecture mémoire).
  - Activé/masqué globalement via la touche **`F3`** (y compris sur l'écran d'accueil et lorsque les modales sont ouvertes) ou via le bouton dédié **`📊`** dans l'en-tête du HUD (réinitialise l'historique à chaque bascule).
  - Affiche en temps réel (rafraîchissement toutes les `0.2 s`) : **FPS**, **1% low**, **budget & durée de frame** (moyenne/pic), **charge et marge CPU**, **répartition par phase** (*Sim*, *Préd*, *Rendu*, *UI*), **substeps** (moyenne/max et alerte de saturation), **compteurs d'entités** (astres, ennemis, tirs, débris/astéroïdes), **RAM JS** (via `performance.memory` ; affiche `N/A (non supporté)` lorsque l'API est absente ou retourne `0`, ex. Firefox mobile) et **courbe sparkline sur 30 s** (agrégée par tranches de `200 ms`, jusqu'à `150` points) par rapport au budget.
- **Support mobile & contrôles tactiles** ([touchControls.ts](../../src/ui/touchControls.ts), [touch.css](../../src/styles/touch.css)) :
  - **Double joystick virtuel Twin-Stick** activé automatiquement sur les écrans tactiles (`pointer: coarse` / `maxTouchPoints > 0`) : stick gauche pour la **propulsion absolue** (direction à l'écran, deadzone `0.12`, champs `moveWorldX`/`moveWorldY` dans `PlayerControlsState`), stick droit pour la **visée (`aimAngle`) et le tir automatique** (deadzone `0.22`).
  - **Boutons tactiles dédiés** (arc pouce droit, cibles `≥ 48×48 px`) : *Boost* (maintien), *Frein* (maintien), *Warp*, *EMP* (états prêt/verrouillé/recharge/énergie faible), *Arrimer/Décoller* (contextuel), plus un bouton compact de recentrage caméra (`⌖`) placé à gauche du radar.
  - **Caméra multi-touch & tir direct** ([camera.ts](../../src/render/camera.ts), [cameraState.ts](../../src/render/cameraState.ts)) : un appui/glissement tactile à un doigt sur le canvas vise et tire vers le point touché (sans interférer avec le joystick gauche ni le stick de visée droit), tandis que le pincement à deux doigts effectue un *pinch-to-zoom* (`zoomByFactor`) en interrompant le tir.
  - **Ergonomie mobile** : HUD replié par défaut sous `900 px` de large ou `520 px` de haut avec **bouton `📊` Perf et bouton `🔊` Audio toujours accessibles**, aide clavier masquée sur tactile, bannière non bloquante sur l'écran d'accueil recommandant le mode paysage en portrait, modales/boutique/accueil responsives avec marges `env(safe-area-inset-*)`, méta-balises plein écran et manifeste PWA ([`public/manifest.webmanifest`](../../public/manifest.webmanifest), `display: "fullscreen"`, icônes PNG) dans [`index.html`](../../index.html), bouton plein écran dans l'en-tête du HUD ([fullscreen.ts](../../src/ui/fullscreen.ts), affiché uniquement si `fullscreenEnabled` est supporté, avec tentative de verrouillage paysage `orientation.lock('landscape')`), `height: 100dvh`, pause automatique sur `visibilitychange` (en vol actif uniquement, hors station/sélection de module, avec reprise garantie au désarrimage/Hyperdrive/choix de module), déverrouillage `AudioContext` (`suspended` / `interrupted`) et résolution PixiJS plafonnée à `1.5` sur mobile.

---

---

## Écran de debug / triche

- Ouverture : double-clic sur le bouton ?? Performances (hors écran d'accueil). Panneau non bloquant (le jeu continue), refermable via ? ; fermé automatiquement à chaque nouvelle partie.
- Actions : affichage en lecture seule de la seed de la run courante (`?seed=...`), **Snapshot (JSON)** (téléchargement `.json`, copier JSON dans le presse-papiers, import par fichier et chargement par collage texte avec resynchronisation `renderer.syncBodies`, caméra et HUD), accès au Laboratoire d’équilibrage (DPS / TTK), arrimage immédiat à la station la plus proche (sans conditions), +débris ?, +éclats ? (sauvegardés dans le profil), apparition d'ennemis (type au choix, quantité, option élite), suppression des ennemis, téléportation (stations, astres, origine ou coordonnées x/y), soin complet, invincibilité, toutes les armes, améliorations max, +500 XP (perks).
- Logique pure dans `src/game/debugTools.ts` (testée dans `tests/debugTools.test.ts`), incluant les helpers de scénario programmatiques (`debugSpawnEnemyAt`, `debugSpawnAsteroidAt`, `debugSpawnPowerUpAt`, `debugSpawnDebrisAt`, `debugPlacePlayerInOrbit`, `debugSetPlayerLoadout`, API pure pour tests headless sans nouveaux boutons UI) ; UI dans `src/ui/debugModal.ts`.

## Laboratoire d’équilibrage caché (DPS & TTK)

- Accès caché : via l’URL avec le hash `#balance` / `#equilibrage` (ou `#/balance`), ou via le bouton `⚖ Laboratoire DPS / TTK` dans le panneau de debug (double-clic sur Performances). La simulation est mise en pause tant que la page est ouverte.
- Calculs purs dans [`src/game/balanceStats.ts`](../../src/game/balanceStats.ts) (testés dans `tests/balanceStats.test.ts`), réutilisant directement `weaponConfig.ts`, `enemyConfig.ts`, `catalog.ts`, `rogueliteConfig.ts` et `PHYSICS_TIME_SCALE` (`0.35`, exporté par [`src/simulation/constants.ts`](../../src/simulation/constants.ts)) :
  - **DPS des armes** : dégâts/projectile, salve, cadence, DPS direct monocible avec barre comparative, efficacité `DPS / 100 ◆`, et métriques spéciales (perforation, explosion de zone, guidage, et vortex continu + implosion de l’Orbe de Singularité convertis en temps réel).
  - **Matrice de vitesse de destruction (TTK)** : `Arme × Ennemi` en heatmap (OS instantané à `t = 0`, nombre de salves, secondes réelles, `PV/s`, détection d’impossibilité face à la régénération de l’affixe `shielded`).
  - **Fiche de référence des ennemis** : PV de base et effectifs, vitesse, stand-off, dégâts de collision/salve, DPS offensif ennemi et récompenses.
  - **Scénario interactif** : classe de vaisseau, `caliber`, `overclock`, `meta_weapon`, `multishot`, `crit_lens`, `ricochet`, `solar_mastery`, `overdrive`, difficulté, rôle (`pursuer`/`guardian`), menace, élite, affixe bouclier, mode Singularité (`vortex_mid`/`vortex_center`/`direct`), tri et export **Markdown / JSON**.
- Interface dans [`src/ui/balanceModal.ts`](../../src/ui/balanceModal.ts) et styles dans [`src/styles/balance.css`](../../src/styles/balance.css).

## Musique générative adaptative

- **Synthèse 100% Web Audio chaleureuse basée sur des notes enveloppées** ([`src/audio/musicEngine.ts`](../../src/audio/musicEngine.ts)) sans nappe/bourdonnement continu : partage l’`AudioContext` de [`SoundEngine`](../../src/audio/soundEngine.ts) (`getAudioContext`) sur un bus `musicGain` doté d’un **filtre passe-bas global chaleureux** (`650–1 380 Hz`), d’une **réverbération procédurale douce** (`ConvolverNode` à impulsion filtrée `2,8 s`), d’un **chorus micro-désaccordé** et d’une **spatialisation stéréo** (`StereoPannerNode`), le tout indépendant du muet des effets sonores (`[M]`). Les notes mélodiques restent volontairement dans le registre médium-grave chaleureux (`130–622 Hz`, MIDI `48–75`).
- **4 positions sélectionnables** via le bouton dédié Musique présent dans le HUD et sur l’écran d’accueil (raccourci clavier **`[N]`**), persistées dans `MetaProfile.musicMode` (`ambient` par défaut) :
  1. **A — Ambient cosmique** (`ambient`, `🎵A`) : notes rondes éparses (`sine` doublé en chorus doux), basses ponctuelles à fondu lent et réverbération spatiale ;
  2. **B — Synth-space adaptatif** (`synth`, `🎵B`) : courtes phrases d’arpèges feutrés (timbre harpe/kalimba doux) et pulsation grave détachée qui s’éveillent en combat, face à un boss ou durant une tempête solaire ;
  3. **C — Cinématique minimaliste** (`cinematic`, `🎵C`) : accords égrenés façon piano feutré et notes isolées expressives, avec fort contraste de registre entre soleils et trou noir ;
  4. **Muet** (`off`, `🎵✕`) : musique coupée (indépendamment des effets sonores).
- **Modulation continue selon la situation** (progression d’accords Markov non répétitive, mise à jour à `~5 Hz` via les helpers purs `extractMusicSnapshot` et `computeMusicTargets`, testés dans [`tests/formatAndAudio.test.ts`](../../tests/formatAndAudio.test.ts)) :
  - **Vide interstellaire** : gamme lydienne suspendue, timbre aérien et notes espacées ;
  - **Proximité d’un soleil** (`solarScoopActive` / distance) : ouverture du filtre et de l’écho, registre plus aigu et scintillement harmonique plus lumineux ;
  - **Approche du trou noir central** : bascule grave/mystérieuse, basses ponctuelles descendant d’une octave, écho plus sombre et ralentissement du rythme des notes ;
  - **Coque / bouclier critiques** (`< 38%` coque) : bascule mineure tendue et pulsation grave discrète ;
  - **Arrimage, accueil, pause & arrière-plan** : atténuation douce et suspension automatique sur `visibilitychange`.
