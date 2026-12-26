# Vibeorbital — Spécification du projet (Édition Roguelite Galactique)

> **État documenté** : jeu spatial roguelite d'exploration, de combat orbital, de commerce interstellaire et de survie bâti sur une simulation galactique N-corps temps réel.

---

## 1. Vue d'ensemble

**Vibeorbital** est une application web 2D écrite en **TypeScript**, propulsée par **PixiJS v8** (`^8.24.0`) et **Vite** (`^8.4.5`).

Le joueur pilote un vaisseau spatial au sein d'une galaxie vivante régie par la gravitation newtonienne N-corps (trou noir central, soleils, planètes, lunes). La trajectoire future du vaisseau et celle des projectiles sont soumises à cette gravité. L'édition **Roguelite Galactique** enrichit l'expérience complète avec une boucle de méta-progression persistante et une montée en puissance en cours de partie :
- **Écran d'accueil sur galaxie N-corps vivante** : sélection de vaisseau, choix du secteur de difficulté, Atelier méta permanent, Archives et Fiche de contrôles superposés en verre dépoli au-dessus de la simulation en direct ;
- **4 classes de vaisseaux débloquables** (*Éclaireur Astral*, *Intercepteur Nova*, *Bastion Orbital*, *Archonte Gravitationnel*) ;
- **3 secteurs de difficulté** (*Standard*, *Instable*, *Singularité Critique*) ;
- **Progression méta en Éclats Quantiques (`✦`)** et **Atelier à 8 améliorations permanentes** (avec remboursement intégral à 100%) ;
- **Système XP / Niveaux & 16 modules tactiques (perks)** proposés par tirage de 3 cartes lors des montées de niveau ;
- **Ennemis Élites à affixes** (`berserk`, `shielded`, `splitter`), **niveau de menace croissant** (`threatLevel`) et **événements galactiques aléatoires** ;
- **Extraction volontaire en station** octroyant un bonus de **`+25% ✦`** dès la **vague 5** ou **1 boss vaincu** ;
- **Deux modes de jeu** : mode **Survie** (coque, bouclier, énergie, Game Over / Extraction et records persistants) et mode **Invincible** (navigation libre sans destruction), accessible uniquement via le panneau de debug/triche ou le choix en fin de partie (après destruction) ;
- **Moteur audio procédural Web Audio** : synthèse sonore en temps réel (tirs, impacts, explosions, Warp Dash, EMP Nova, achats, contrats, frondes gravitationnelles) avec bouton muet dédié ;
- **Navigation orbitale avancée** : prédiction de trajectoire, collecteur d'énergie solaire à proximité des étoiles et **frondes gravitationnelles** ;
- **6 armes** (dont *Essaim Traqueur* guidé et *Orbe de Singularité* à vortex) et **11 améliorations de station** (dont le déblocage/amélioration du **Saut Warp**, de la **Nova IEM** et du **Calculateur de Trajectoire**, répartis par spécialité de station) ;
- **Économie & Exploration** : commerce galactique sur 4 marchandises, 5 spécialités de stations, contrats dynamiques, saut **Hyperdrive**, astéroïdes minables, trous de ver appariés, power-ups, secousses caméra, textes flottants en monde et minimap Radar/Galaxie avec points de navigation (waypoints).

---

## 2. Stack technique & commandes

- **Langage** : TypeScript (mode `strict`, `noUnusedLocals`, `noUnusedParameters`, cible `ES2022`)
- **Rendu** : PixiJS v8 (`^8.24.0`)
- **Audio** : Web Audio API procédurale (zéro asset audio externe requis)
- **Bundler / Dev server** : Vite (`^8.4.5`)
- **Scripts** ([package.json](package.json)) :
  - `npm run dev` — lance le serveur de développement Vite
  - `npm run build` — vérifie les types (`tsc --noEmit`) et génère le bundle dans `dist/`
  - `npm run preview` — prévisualise le build de production
  - `npm test` — exécute la suite de tests automatisés (`node --test`)

---

## 3. Boucle Roguelite, Écran d'accueil & Méta-progression

### 3.1 Écran d'accueil sur galaxie N-corps vivante
- Au lancement (ou après un retour au hangar), le jeu applique la classe `body.in-home-screen` qui estompe le HUD de vol (`opacity: 0; pointer-events: none`) pour laisser la galaxie N-corps vivre en arrière-plan sous un voile radial semi-transparent (`.home-backdrop`, `.home-card`).
- L'interface d'accueil présente l'en-tête de l'édition, le compteur persistant d'**Éclats Quantiques (`✦`)** (`.shards-pill`) et **4 onglets** dédiés (`.home-tabs`) :
  - **Déploiement** : bandeau **Expédition en cours** (affiché automatiquement s'il existe une sauvegarde active en `localStorage`, résumant vaisseau, difficulté, niveau, score, durée, vague, débris et statut arrimé/invincible, avec bouton **`▶ Reprendre l'Expédition`** et confirmation inline avant écrasement au lancement d'une nouvelle partie), grille 2×2 des 4 classes de vaisseaux (`.ship-grid`, avec miniature vectorielle reflétant le skin équipé), sélection des 3 secteurs de difficulté (`.difficulty-grid`) et barre de lancement (`.home-launch-row`) ;
  - **Hangar** : magasin de livrées et skins de vaisseaux (`.skin-grid`) avec aperçu vectoriel animé en direct par classe (`.hangar-class-bar`, bascule *Boost* et vignette `1× jeu`), achat permanent en Éclats Quantiques (`✦`) et équipement instantané ;
  - **Atelier Méta** : 8 améliorations méta permanentes (`.meta-grid`) avec barre de remboursement intégral (`.meta-refund-row`) ;
  - **Archives & Commandes** : records, statistiques cumulées de carrière (`.archives-grid`) et fiche synthétique des commandes clavier/souris (`.controls-sheet`).

### 3.2 Les 4 classes de vaisseaux (`ShipClassId`)
Chaque châssis modifie les statistiques de départ (`ShipRunBonuses` : coque, bouclier, énergie, poussée, cadence, dégâts, butin, aimant, temps de recharge Warp/EMP, fronde, débris initiaux, drones initiaux, arme de départ et livrée visuelle) :
1. **Éclaireur Astral** (`vanguard`) — vaisseau polyvalent disponible dès le départ ;
2. **Intercepteur Nova** (`phantom`) — châssis léger orienté vitesse, agilité et cadence (**Saut Warp intégré** dès le départ, `warp_drive` niv. 1) ;
3. **Bastion Orbital** (`bastion`) — plate-forme blindée privilégiant coque, bouclier et défense ;
4. **Archonte Gravitationnel** (`archon`) — vaisseau avancé axé sur l'énergie, les capacités et la maîtrise gravitationnelle (**Nova IEM intégrée** dès le départ, `emp_nova` niv. 1).

### 3.2 bis Magasin de skins du Hangar (`ShipSkinId`)
5 styles visuels persistants (`unlockedSkins`, `selectedSkin` dans `MetaProfile`, achetables via `unlockOrSelectSkin`) s'appliquant au vaisseau du joueur en jeu (avec géométrie dédiée pour chacune des 4 classes, tuyères/flammes multi-couches et compatibilité spaghettification) ainsi qu'aux aperçus du Hangar et du Déploiement :
1. **Classique** (`classic`, `0 ✦`) — silhouette vectorielle triangulaire d'origine, débloquée et équipée par défaut ;
2. **Aéro-Tactique** (`aero`, `45 ✦`) — chasseur multi-couches en 3 plans, verrière effilée et feux de navigation ;
3. **Néo-Vectoriel** (`neon`, `60 ✦`) — coque sombre soulignée de doubles tracés néon haute lisibilité ;
4. **Hard Sci-Fi** (`scifi`, `75 ✦`) — alliage titane segmenté, nacelles motrices sur pylônes et armement apparent ;
5. **Relique Stellaire** (`relic`, `95 ✦`) — courbes célestes fluides avec ailettes et anneaux en lévitation magnétique.

### 3.3 Les 3 secteurs de difficulté (`DifficultyId`)
1. **Standard** (`standard`) — équilibre nominal de la galaxie et des vagues ennemies ;
2. **Instable** (`unstable`) — intensité accrue, ennemis plus fréquents/coriaces et multiplicateur de récompenses supérieur ;
3. **Singularité Critique** (`singularity`) — secteur extrême à haute menace offrant le plus fort multiplicateur d'Éclats Quantiques.

### 3.4 Monnaie méta : Éclats Quantiques (`✦`)
Les **Éclats Quantiques (`✦`)** constituent la ressource persistante conservée entre les runs pour débloquer de nouvelles classes de vaisseaux et financer l'Atelier.
- **Formule de gain en fin de run** (détaillée dans `.shards-breakdown`, **sans composante de durée de survie** afin d'éviter la stratégie passive) :
  `((ennemis / élites / boss vaincus) + (systèmes découverts / contrats accomplis)) × multiplicateurs` (dont le multiplicateur de secteur de difficulté, le bonus méta de récolte d'éclats et le bonus d'extraction volontaire `+25% ✦`). Une partie sans élimination ni objectif rapporte `0 ✦`.

### 3.5 Atelier méta permanent (`MetaUpgradeId`)
8 améliorations permanentes achetables en `✦` et remboursables à **100%** à tout moment via `.meta-refund-row` :
- `meta_hull` — renforcement structurel de la coque ;
- `meta_energy` — capacité et régénération du cœur énergétique ;
- `meta_thrust` — poussée des propulseurs ;
- `meta_weapon` — puissance de feu initiale ;
- `meta_starting_debris` — dotation de débris (`◆`) au décollage ;
- `meta_loot` — rendement du butin et des débris ;
- `meta_cooldowns` — réduction des temps de recharge des capacités ;
- `meta_shards` — bonus de gains en Éclats Quantiques (`✦`).

---

## 4. Progression en run : XP, Niveaux & 16 Modules Tactiques

### 4.1 Barre d'XP & Montées de niveau
- Éliminer des ennemis et accomplir des actions de combat confère de l'expérience (`xp`, `xpToNextLevel`, `level`), suivie dans le HUD via `.xp-banner`, `.xp-meta` et `.xp-fill`.
- À chaque niveau gagné, la partie se met en pause tactique et ouvre la modale de sélection de module (`.perk-backdrop` / `.perk-modal-card`). Si plusieurs niveaux sont franchis d'un coup, les tirages sont mis en file (`pendingPerkDrafts`) et enchaînés un par un.

### 4.2 Les 16 modules tactiques (`PerkId`)
Le joueur choisit **1 module parmi 3** cartes tirées (`.perk-grid` / `.perk-card`, sélectionnable au clic ou via les touches `1`, `2`, `3`). Les modules dépendant d'une capacité active (`reactive_emp`, `warp_shock`) ou d'un module de base (`targeted_ricochet`) ne sont proposés qu'une fois le prérequis acquis. Les modules acquis sont cumulables (`.perk-stack-badge`) et résumés dans la bande du HUD (`.perks-strip` / `.perk-chip`) :
1. **Tirs à Ricochet** (`ricochet`, max 2) — les tirs ricochent dans une direction aléatoire sur ennemis et astéroïdes (`+1` rebond/niv., dégâts `×0.75` après rebond) ;
2. **Ricochet Guidé** (`targeted_ricochet`, max 1, requiert `ricochet`) — les ricochets visent automatiquement l'ennemi ou l'astéroïde le plus proche (portée `520 u`) ;
3. **Optique Critique** (`crit_lens`, max 3) — `+20%` de chance d'infliger un coup critique (`×2` dégâts) ;
4. **Siphon de Bouclier** (`shield_leech`, max 3) — chaque ennemi détruit restaure `+8` bouclier par niveau ;
5. **Nano-Récupérateur** (`hull_scavenger`, max 3) — `18%` de chance par niveau de réparer `+4` coque en ramassant des débris ;
6. **Propulsion de Fronde** (`slingshot_drive`, max 2) — chaque fronde active `6 s` de Surcharge et `+50%` récompense par niveau ;
7. **Salve Parallèle** (`multishot`, max 2) — `+1` projectile par tir (dégâts unitaires `×0.88`) ;
8. **Munitions Cryo** (`cryo_rounds`, max 2) — ralentit les ennemis de `32%` pendant `2.6 s+` ;
9. **IEM Réactif** (`reactive_emp`, max 1) — déclenche une Nova IEM gratuite lorsque le bouclier tombe à `0` (recharge `12 s`) ;
10. **Onde de Saut** (`warp_shock`, max 2) — le Saut Warp libère une décharge à l'arrivée (dégâts + étourdissement `1.2 s`) ;
11. **Drone Auxiliaire** (`free_drone`, max 2) — déploie immédiatement `+1` drone laser orbital supplémentaire ;
12. **Hyper-Aimant** (`hyper_magnet`, max 2) — `+80%` portée magnétique et `+25%` valeur de débris par niveau ;
13. **Maîtrise Solaire** (`solar_mastery`, max 2) — près d'un soleil : `+25%` cadence de tir et `+18` bouclier/s par niveau ;
14. **Réaction en Chaîne** (`chain_blast`, max 2) — les ennemis détruits explosent en infligeant des dégâts de zone (`55 u`) ;
15. **Blindage Réactif** (`armor_plating`, max 3) — `+35` coque max & actuelle, et `-20%` dégâts subis par niveau ;
16. **Calculateur Orbital** (`orbital_computer`, max 1) — débloque la prédiction de trajectoire dans le référentiel solaire et les orbites planétaires (mutualisée avec la durée du *Calculateur de Trajectoire*).

---

## 5. Menace, Élites, Événements & Extraction

### 5.1 Modes Survie / Invincible & Records
- **Accès au mode Invincible** : le jeu démarre systématiquement en mode **Survie** (aucun mode Bac à Sable dans le menu d'accueil, ni badge/bouton ou raccourci `I` de bascule dans le HUD). Le bouton **Reset** du HUD relance également une expédition en mode **Survie**. Le mode **Invincible** est uniquement accessible depuis le panneau de debug/triche ou via le bouton « Continuer en Invincible (0 ✦) » de l'écran de fin de partie (après destruction).
  - **Survie** : la coque (`hull`, base `100`), le bouclier (`shield`, base `80`, régénération après délai) et l'énergie (`energy`, base `100`) régissent la résistance et les capacités du vaisseau. La destruction de la coque (`runEndReason: 'destroyed'`) déclenche l'écran **Game Over**.
  - **Invincible** : le vaisseau rebondit sur les astres avec un flash de bouclier et ne peut pas être détruit.
- **Score, Combo & Records persistants** : suivis dans le HUD et récapitulés en fin de partie avec badge **Nouveau Record** (`.new-record-badge`). Les records (score, éliminations, survie, systèmes, extractions, totaux de carrière) et les `✦` ne sont jamais mis à jour si le mode Invincible a été utilisé pendant la run. La simulation s'arrête dès que la run est terminée (`gameOver`).

### 5.2 Ennemis, Élites & Niveau de menace ([enemyConfig.ts](src/game/enemyConfig.ts))
- L'ensemble des paramètres de configuration et d'équilibrage des ennemis (avec unités explicites) est isolé dans [`src/game/enemyConfig.ts`](src/game/enemyConfig.ts) :
  - `ENEMY_ORDER`, `ENEMY_SPECS` et `ELITE_AFFIXES` : caractéristiques individuelles de chaque classe (PV, rayon, propulsion, vitesse max, distance d'engagement, dégâts de collision et de tir, cadence, portée, récompenses XP/score/débris) ;
  - `ENEMY_BALANCE` : paramètres globaux regroupés par domaine (`limits`, `elites`, `scaling`, `spawning`, `detection`, `aggro`, `combat`, `navigation`, `dodge`).
- **Apparition progressive par résolution capteur (`sensorClarity`)** : tout ennemi apparaît initialement sous forme d'une **tache radar floue neutre** (halos concentriques ambre-orangé proportionnels à sa taille ; une flottille serrée de chasseurs fusionne ainsi naturellement en une grosse signature diffuse). Sa netteté (`sensorClarity` dans `[0, 1]`) progresse d'autant plus vite qu'il s'approche du joueur (très rapidement sous `sharpDistance = 1 250 u`, plus lentement jusqu'à `maxScanDistance = 3 200 u`). Tant qu'il n'est pas identifié, sa coque, sa couleur réelle, sa barre de PV, son aura d'élite, son laser de sniper et ses chevrons de bord d'écran restent masqués. Toutes les portées d'armes ennemies (`<= 680 u`) et le radar local (`1 100 u`) sont inférieurs à `sharpDistance`.
- **6 classes d'ennemis** (`EnemyType`) :
  1. **Essaimeur** (`swarmer`) — assaut rapide en nuée qui poursuit et encercle le joueur avec des tirs légers (faible cadence `3.2 s`, faibles dégâts `3 PV`, portée `340 u`) ;
  2. **Intercepteur** (`interceptor`) — chasseur maniable ;
  3. **Canonnière** (`gunship`) — plate-forme blindée à rafales ;
  4. **Cuirassé** (`dreadnought`) — vaisseau lourd à salves multiples ;
  5. **Sniper** (`sniper`) — tireur longue portée doté d'une phase de verrouillage (`sniperChargeTimer`, `sniperAimAngle`) matérialisée par un faisceau laser de visée ;
  6. **Boss** (`boss`) — commandant lourd capable de déployer des sbires (`minionSpawnCooldown`) et affiché avec une **bannière de PV dédiée** (`.boss-banner`) en haut d'écran.
- **Ennemis Élites (`EliteAffix`)** : variantes renforcées dotées d'affixes distinctifs :
  - `berserk` — agressivité et cadence accrues ;
  - `shielded` — résistance renforcée ;
  - `splitter` — se fragmente en menaces secondaires à la destruction.
- **Niveau de menace (`threatLevel`) & Événements galactiques (`nextEventTimer`, `solarStormTimer`)** : la pression ennemie escalade au fil des vagues et du temps, ponctuée d'événements galactiques aléatoires (tels que les tempêtes solaires).
  - **IA d'évitement d'astres à 3 couches** (ligne de visée tangentielle, évitement prédictif CPA, autopilote anti-puits gravitationnel) et séparation boid, recalculée à **30 Hz** (1 sous-pas sur 4, échelonné par ennemi via `aiTick`/`aiSteerX`/`aiSteerY`) tandis que la gravité et l'intégration restent à 120 Hz. Les gardiens fixes des systèmes stellaires ne sont **instanciés qu'à l'approche du joueur** (`GUARDIAN_LAZY_SPAWN_RADIUS = 3 200 u`, une seule fois par système via `populatedGuardianSystems`, avec le `threatLevel` courant), et les gardiens non alertés éloignés (`> 2 500 u`) suivent un chemin rapide $O(1)$ sur leur orbite circulaire sans gravité N-corps ni évitement.

### 5.3 Extraction volontaire en station
- Depuis une station arrimée, le joueur dispose d'un bouton dédié **Extraction** (`.shop-extract-btn`) déverrouillé dès la **vague 5** ou après **1 boss vaincu** (`bossKills >= 1`).
- Réussir une extraction volontaire (`runEndReason: 'extracted'`) met fin à la run victorieusement avec un bonus de **`+25% ✦`** sur les Éclats Quantiques gagnés et un écran de bilan spécifique aux accents émeraude (`.gameover-card.is-extracted`).

---

## 6. Vaisseau, capacités & frondes gravitationnelles

### 6.1 Physique de vol & contrôles
- **Propulsion dans le repère du vaisseau** (`localThrust`) orienté vers le curseur souris, avec boost et frein relatif automatique (station, planète, soleil ou trou noir).
- **Prédiction de trajectoire** en temps réel ([prediction.ts](src/simulation/prediction.ts), [sceneRenderer.ts](src/render/sceneRenderer.ts)) : courbe Velocity-Verlet sans masse avec repères temporels (`1 s`) et alerte de collision. La **durée de prédiction** n'est plus pilotée par un curseur HUD : elle démarre à `2.0 s` et progresse grâce à l'amélioration de station **Calculateur de Trajectoire** (`+2.0 s / niv.`, jusqu'à `12.0 s`). En espace galactique profond, seule la courbe classique (référentiel trou noir / inertiel) est affichée. Une fois le module de montée de niveau **Calculateur Orbital** (`orbital_computer`) acquis, la **trajectoire relative au soleil** (`sun(0) + (S(t) - sun(t))`) — sélectionnée avec hystérésis aux frontières SOI pour éviter tout clignotement — ainsi que les **anneaux orbitaux des planètes du système** (sans arc prédit ni marqueur futur sur les planètes) sont calculés avec la **même durée mutualisée** (sans bascule de référentiel sur les planètes).
- **Énergie & Collecte solaire** (`solarScoopActive`) : s'approcher d'un soleil accélère la recharge énergétique (indicateur dédié dans les barres vitales).
- **Collisions solaires anti-frustration** ([ship.ts](src/game/ship.ts)) :
  - **Rebond sub-échappement par budget énergétique** (`SOLAR_BOUNCE_ESCAPE_RATIO = 0.92`, `SOLAR_BOUNCE_MIN_RADIAL_RATIO = 0.2`) : un contact avec un soleil calcule le budget radial restant (`sqrt(max(0, (0.92 * v_esc)² - v_t²))`, avec un plancher radial de `20%` de `v_esc`). Un impact direct reçoit `92%` de la vitesse de libération locale (obligeant à pousser activement pour s'extraire), tandis qu'un frôlement tangentiel à grande vitesse reçoit seulement une légère impulsion radiale afin de ne pas éjecter le vaisseau hors du système.
  - **Dégâts modulés par l'impact** : `clamp(|vn| * 0.035, 12, 36)` selon la composante normale `|vn|` (frôlement moins punitif qu'un plongeon frontal).
  - **Shield Gating solaire uniquement** : lorsqu'un bouclier est actif (`shield > 0`), le surplus de dégâts d'un impact solaire ne déborde pas sur la coque (le bouclier tombe à `0` et `reactive_emp` peut se déclencher) ; sans bouclier, `100%` des dégâts frappent la coque. Les collisions planétaires et les attaques ennemies conservent le débordement standard.
- **Arrimage & désarrimage sans dérive** (`dockedState`) : l'arrimage à une station mémorise et conserve l'état cinématique exact du vaisseau (position, `prevPosition`, vitesse, orientation) par rapport à la station, puis le restitue à l'identique au désarrimage sans téléportation ni impulsion parasite.
- **Frondes gravitationnelles** (`slingshotCount`, suivi par astre via `slingshotCooldownByBody`) : passer à grande vitesse au périgée d'un astre massif octroie des points, des débris bonus, un texte flottant et un retour sonore.

### 6.2 Capacités actives (`.ability-bar`)
- **Warp Dash** (`warp_drive`, débloqué dès le niv. 1 en station ou intégré à l'*Intercepteur Nova*) : impulsion/téléportation tactique rapide avec flash visuel, portée, coût en énergie et temps de recharge évolutifs du niveau 1 à 5 (`warpCooldown` / `warpMaxCooldown`).
- **EMP Nova** (`emp_nova`, débloquée dès le niv. 1 en station ou intégrée à l'*Archonte Gravitationnel*) : décharge électromagnétique de zone qui étourdit les ennemis (`stunTimer`) et neutralise les menaces proches, avec rayon, dégâts, durée d'étourdissement, coût et recharge évolutifs du niveau 1 à 5 (`empCooldown` / `empMaxCooldown`).
- Les deux boutons affichent dynamiquement les états `.is-locked` (*En station*), `.is-ready`, `.is-cooldown` et `.is-low-energy`.

---

## 7. Arsenal & améliorations en station ([weaponConfig.ts](src/game/weaponConfig.ts), [catalog.ts](src/game/catalog.ts))

L'ensemble des paramètres de configuration et d'équilibrage des armes est isolé dans [`src/game/weaponConfig.ts`](src/game/weaponConfig.ts) :
- `WEAPON_ORDER` et `WEAPONS` : ordre et caractéristiques individuelles de chaque arme (prix, dégâts, cadence, vélocité, gravité, salve, dispersion, rayon, durée de vie, perforation, zone d'impact, guidage, vortex, couleur) ;
- `WEAPON_BALANCE` : paramètres globaux d'équilibrage regroupés par domaine (`projectiles`, `upgrades`, `modifiers`, `splash`, `homing`, `vortex`).

### 7.1 Les 6 armes (`WEAPON_ORDER`)

| # | Arme | Prix | Dégâts | Cadence | Vél. | Gravité | Particularité |
| - | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | **Canon à Impulsions** | `0 ◆` | `1.0` | `4.5 / s` | `520` | `1.00×` | Tir équilibré |
| 2 | **Canon Mitraille** | `80 ◆` | `0.65` | `1.8 / s` | `460` | `1.15×` | Salve de `5` projectiles |
| 3 | **Mortier Gravitationnel** | `150 ◆` | `5.0` | `1.05 / s` | `340` | `1.35×` | Explosion de **Zone** (`60 u`) |
| 4 | **Lance Railgun** | `240 ◆` | `7.0` | `1.35 / s` | `900` | `0.85×` | **Perce ×3** cibles |
| 5 | **Essaim Traqueur** | `195 ◆` | `1.9` | `1.25 / s` | `390` | `0.70×` | `3` micro-missiles **Guidés** (`homingTurnRate: 4.6`) : poussée vectorielle directe + interception compensée en gravité (`homingTargetId`, `580 u` d'acquisition / `720 u` de maintien) |
| 6 | **Orbe de Singularité** | `340 ◆` | `8.5` | `0.65 / s` | `215` | `0.45×` | **Mini trou noir** (`155 u`) réutilisant le visuel du trou noir central : forte attraction gravitationnelle avec amortissement de vitesse relative sur ennemis, astéroïdes, débris et tirs, **dégâts continus gradués** (faibles en périphérie, intenses au centre), **spaghettification** visuelle des vaisseaux et astéroïdes à proximité et implosion finale (`95 u`, perce `99`) |

### 7.2 Les 11 améliorations de station (`UPGRADE_ORDER`)

Formule de coût : `max(5, round((baseCost * 1.65^niveau * remise) / 5) * 5)`.

| Amélioration | Coût base | Niv. max | Effet par niveau |
| --- | ---: | ---: | --- |
| **Propulseurs** (`thrusters`) | `30 ◆` | `5` | `+22%` poussée et boost |
| **Stabilisateur d'Arrimage** (`stabilizer`) | `25 ◆` | `5` | `+30%` frein relatif, `+18%` tolérance d'arrimage, `+4` capacité de soute (base `12`) |
| **Cadence de Tir** (`overclock`) | `35 ◆` | `5` | `+18%` cadence de tir |
| **Surcharge Balistique** (`caliber`) | `40 ◆` | `5` | `+20%` dégâts, `+10%` vélocité initiale |
| **Collecteur Magnétique** (`magnet`) | `25 ◆` | `5` | `+45%` portée d'aimant (base `95 u`), `+28%` vitesse d'attraction |
| **Bouclier Déflecteur** (`shields`) | `35 ◆` | `5` | `+28` bouclier max (base `80`), `+25` coque max (base `100`), `+9/s` régénération de bouclier |
| **Réacteur Solaire** (`reactor`) | `35 ◆` | `5` | `+25` énergie max (base `100`), `+32%` recharge énergétique ; **Niv. 3+ : saut Hyperdrive gratuit** |
| **Drones de Défense** (`drones`) | `65 ◆` | `3` | `+1` drone laser orbital autonome ciblant ennemis et astéroïdes |
| **Module Saut Warp** (`warp_drive`) | `50 ◆` | `5` | Niv. 1 : débloque le **Saut Warp [X]** ; niv. 2–5 : `+35 u` portée, `-12%` recharge, `-3` coût énergie |
| **Générateur Nova IEM** (`emp_nova`) | `55 ◆` | `5` | Niv. 1 : débloque la **Nova IEM [C]** ; niv. 2–5 : `+35 u` rayon, `+1.4` dégâts base, `+0.4 s` étourdissement, `-12%` recharge, `-4` coût énergie |
| **Calculateur de Trajectoire** (`trajectory_computer`) | `25 ◆` | `5` | `+2.0 s` de prédiction de trajectoire (base `2.0 s` → `12.0 s`, mutualisée avec le *Calculateur Orbital*) |

---

## 8. Environnement galactique : départ en bordure, astéroïdes, trous de ver & power-ups

- **Point de départ en bordure galactique** (`Avant-poste Bordure`) : la station initiale et le vaisseau du joueur apparaissent en périphérie de la galaxie, placés en orbite circulaire stable autour d'un des systèmes solaires les plus externes (au-delà des orbites planétaires du système, à environ `1 250 – 1 650 u` de son étoile) afin de rester liés à la galaxie dans la durée.
- **Astéroïdes minables** (`Asteroid`) : corps polygonaux rotatifs soumis à la gravité, existant en variantes standards et riches (`rich`), libérant des débris lors de leur destruction (par les armes du joueur ou les drones orbitaux).
- **Trous de ver appariés** (`Wormhole`) : paires de portails spatiaux (`pairId`) téléportant instantanément le vaisseau d'un secteur à l'autre avec délai de re-traversée (`wormholeCooldown`).
- **Bonus largués (Power-ups)** (`PowerUpPickup`) :
  - `repair` — répare la coque ;
  - `overdrive` — surcharge temporaire de combat (`overdriveTimer`) ;
  - `shield_boost` — sur-bouclier temporaire (`.vital-fill.overshield`) ;
  - `relic` — relique stellaire de grande valeur.

---

## 9. Économie, spécialités de stations, contrats & Hyperdrive ([trade.ts](src/game/trade.ts), [contracts.ts](src/game/contracts.ts), [hyperdrive.ts](src/game/hyperdrive.ts))

### 9.1 Spécialités des stations (`STATION_SPECIALTIES`)
Chaque station orbitale possède une spécialité influençant son marché, ses tarifs et le **sous-ensemble cohérent d'armes et d'améliorations** proposé dans l'onglet *Arsenal & Vaisseau* (les armes déjà possédées restent toujours équipables depuis n'importe quelle station) :

| Spécialité | Libellé | Avantage principal | Arsenal en stock (Armes / Améliorations) |
| --- | --- | --- | --- |
| `mining` | **Colonie Minière** | Iridium bon marché ; demande en Cœurs Quantiques et Hélium-3 | *Canon à Impulsions, Mitraille, Mortier* / *Propulseurs, Stabilisateur, Aimant, Boucliers, Réacteur* |
| `refinery` | **Raffinerie Orbitale** | Hélium-3 bon marché ; demande en Iridium et Reliques | *Canon à Impulsions, Mitraille, Essaim Traqueur* / *Propulseurs, Stabilisateur, Réacteur, Cadence, Saut Warp* |
| `tech` | **Pôle Technologique** | **`-15%` Améliorations** ; Cœurs Quantiques bon marché | *Canon à Impulsions, Railgun, Essaim Traqueur, Singularité* / *Réacteur, Saut Warp, Nova IEM, Calc. Trajectoire, Drones, Aimant* |
| `military` | **Bastion Militaire** | **`-15%` Armes** ; Iridium bon marché ; demande en Hélium-3 et Cœurs Quantiques | *Canon à Impulsions, Mitraille, Mortier, Railgun, Essaim Traqueur* / *Cadence, Surcharge Balistique, Boucliers, Drones, Nova IEM* |
| `observatory` | **Observatoire Astral** | **Reliques très demandées** ; Cœurs Quantiques bon marché | *Canon à Impulsions, Railgun, Singularité* / *Propulseurs, Boucliers, Calc. Trajectoire, Saut Warp, Nova IEM, Surcharge Balistique* |

### 9.2 Marché Galactique (`COMMODITY_ORDER`)
4 marchandises négociables (soute de base `12`, extensible via *Stabilisateur d'Arrimage*) :
- **Minerai d'Iridium** (`18 ◆` de base)
- **Hélium-3 Raffiné** (`32 ◆` de base)
- **Cœurs Quantiques** (`58 ◆` de base)
- **Relique Stellaire** (`95 ◆` de base)

Chaque ligne du marché affiche stock, quantité en soute, prix d'achat/vente, étiquette de cours (`Bon marché` si ratio `<= 0.78`, `Forte demande` si `>= 1.25`, sinon `Standard`) et les actions `+1`, `Max`, `Vendre 1`, `Tout vendre`.

### 9.3 Contrats dynamiques
Chaque station propose jusqu'à 3 contrats renouvelés ciblant **un autre système solaire** (un seul contrat actif à la fois, suivi dans le HUD via `.contract-hud-card`) et répartis en **3 paliers de distance** (`near` *Proche*, `relay` *Relais voisin* avec station relais suggérée dans un système voisin, et `deep` *Espace profond* éloigné de tout relais Hyperdrive) :
- **Prime** (`bounty`) : détruire un dreadnought/boss nommé près d'une planète ou d'un soleil — annulé sans récompense si la cible est détruite hors combat (collision avec un astre) ;
- **Courrier** (`delivery`) : livrer des données en s'arrimant à une autre station ;
- **Analyse stellaire** (`stellar_scan`) : maintenir le vaisseau près d'un soleil (`3.5 s`) ou d'un trou noir (`4.5 s`) pour compléter le scan.
La récompense dépend du type de contrat, de la distance directe, de la distance de trajet restante depuis le relais le plus proche et du multiplicateur de palier (`×1.00`, `×1.15`, `×1.35`). Compléter un contrat rapporte la prime en `◆`, `+450` points de score, `+90 XP` et contribue aux objectifs de fin de run (`✦`).

### 9.4 Saut Hyperdrive, Carte Galactique de station & découverte de systèmes
Depuis l'onglet **Contrats & Hyperdrive**, le joueur peut déclencher un saut instantané vers des stations d'autres systèmes (stations découvertes, **Relais proche mission** voisin affiché dès la proposition des contrats et pendant la mission active, ou **Relais longue portée** inconnu choisi à distance significative `>= 5 000 u` plutôt qu'un système adjacent), pour un coût de `15 ◆` (ou **Gratuit** dès le niveau 3 du *Réacteur Solaire*). Le saut direct vers le **système exact de la mission active** est bloqué (`blockedReason`), incitant à passer par un système voisin. Une **Carte Galactique interactive** centrale (`.shop-galaxy-canvas`) indique la position actuelle du joueur (`VOUS`), la mission active et met dynamiquement en évidence le système survolé : pour un contrat de type *Relais voisin*, elle trace séparément le saut Hyperdrive vers le relais (tiretés cyan) puis le vol final vers la cible (pointillés dorés). Découvrir un système par survol, arrimage ou saut Hyperdrive révèle toutes ses stations sœurs et octroie le bonus unique (`+20 ◆`, `+200` score, `+45 XP`).

---

## 10. Interface, Minimap, Secousses & Textes flottants

- **Minimap interactive (Radar Local)** (`.minimap-card`, haut-droite) : radar local (`1 100 u`, inférieur à la distance de netteté capteur `1 250 u`, affichant un écho diffus neutre pour tout contact encore non résolu), avec possibilité de placer ou effacer un **Waypoint personnalisé** (`CustomWaypoint`) directement au clic sur le canvas de la minimap.
- **Textes flottants en monde** (`.floating-text-layer` / `.floating-world-text`) : retours visuels immédiats pour les dégâts, collectes de débris, frondes gravitationnelles, contrats et bonus.
- **Secousse caméra** (`pendingShake`) : déclenchée lors des explosions, tirs lourds, impacts, supernovas et sauts Hyperdrive.
- **Fond stellaire & parallaxe adaptative au zoom** (`StarfieldController`, [starfield.ts](src/render/starfield.ts)) :
  - Déplacement de parallaxe intégré en pixels écran (`Δcaméra × zoom`), proportionnel à la vitesse réelle du monde à l'écran et sans glissement parasite lors du zoom ;
  - En **vue dézoomée / galaxie** (`zoom <= 0.14`), seules les étoiles lointaines quasi-fixes sont affichées afin de laisser la lecture du mouvement galactique claire ;
  - En **vue zoomée / vol** (`zoom` croissant entre `0.14` et `0.72+`), apparition progressive d'une couche d'étoiles intermédiaires puis de **particules de poussière cosmique** de premier plan avec légères traînées directionnelles de vitesse pour apprécier son cap et sa vitesse locale.
- **Agencement HUD & Modales** ([style.css](src/style.css), feuilles modulaires sous `src/styles/` : [`tokens.css`](src/styles/tokens.css), [`base.css`](src/styles/base.css), [`hud.css`](src/styles/hud.css), [`minimap.css`](src/styles/minimap.css), [`shop.css`](src/styles/shop.css), [`home.css`](src/styles/home.css), [`modals.css`](src/styles/modals.css), [`perf.css`](src/styles/perf.css)) :
  - Transition propre de masquage du HUD lorsque `body.in-home-screen` est actif ;
  - Panneau principal haut-gauche (`292 px`, hauteur bornée à `calc(100vh - 150px)`) incluant la barre d'XP (`.xp-banner`), la bande des perks actifs (`.perks-strip`), les jauges vitales, les statistiques de vol et les contrôles de session (sans tiroir de paramètres de simulation N-corps) ;
  - Barre de capacités bas-gauche (`bottom: 78px`) au-dessus de la barre des 6 armes (`bottom: 38px`) ;
  - Panneau d'arrimage centré (`bottom: 118px`) au-dessus de l'aide clavier ;
  - Minimap haut-droite, alertes tactiques haut-centre et bannière de Boss centrée sous les alertes ;
  - Écran d'accueil (`.home-backdrop` / `.home-card`, `min(1040px, 100%)`, `max-height: 90vh`), modale de sélection de module (`.perk-backdrop` / `.perk-modal-card`, grille 3 colonnes), modale de station à 3 onglets de **taille fixe** (`.shop-card`, `height: min(88vh, 790px)`, bouton `.shop-extract-btn` et disposition 3 colonnes `.contracts-layout` avec carte galactique centrale `.shop-galaxy-canvas`) et écran de bilan Game Over / Extraction (`.gameover-card`, `.gameover-card.is-extracted`, `.shards-breakdown`).
- **Moniteur de performances (`F3`)** ([perfMonitor.ts](src/perf/perfMonitor.ts), [perfOverlay.ts](src/ui/perfOverlay.ts)) :
  - Masqué par défaut avec **zéro surcoût** lorsqu'il est fermé (aucune mesure `performance.now()`, aucun enregistrement ni lecture mémoire).
  - Activé/masqué globalement via la touche **`F3`** (y compris sur l'écran d'accueil et lorsque les modales sont ouvertes) ou via le bouton dédié **`📊`** dans l'en-tête du HUD (réinitialise l'historique à chaque bascule).
  - Affiche en temps réel (rafraîchissement toutes les `0.2 s`) : **FPS**, **1% low**, **budget & durée de frame** (moyenne/pic), **charge et marge CPU**, **répartition par phase** (*Sim*, *Préd*, *Rendu*, *UI*), **substeps** (moyenne/max et alerte de saturation), **compteurs d'entités** (astres, ennemis, tirs, débris/astéroïdes), **RAM JS** (via `performance.memory` ; affiche `N/A (non supporté)` lorsque l'API est absente ou retourne `0`, ex. Firefox mobile) et **courbe sparkline sur 30 s** (agrégée par tranches de `200 ms`, jusqu'à `150` points) par rapport au budget.
- **Support mobile & contrôles tactiles** ([touchControls.ts](src/ui/touchControls.ts), [touch.css](src/styles/touch.css)) :
  - **Double joystick virtuel Twin-Stick** activé automatiquement sur les écrans tactiles (`pointer: coarse` / `maxTouchPoints > 0`) : stick gauche pour la **propulsion absolue** (direction à l'écran, deadzone `0.12`, champs `moveWorldX`/`moveWorldY` dans `PlayerControlsState`), stick droit pour la **visée (`aimAngle`) et le tir automatique** (deadzone `0.22`).
  - **Boutons tactiles dédiés** (arc pouce droit, cibles `≥ 48×48 px`) : *Boost* (maintien), *Frein* (maintien), *Warp*, *EMP* (états prêt/verrouillé/recharge/énergie faible), *Arrimer/Décoller* (contextuel), plus un bouton compact de recentrage caméra (`⌖`) placé à gauche du radar.
  - **Caméra multi-touch & tir direct** ([camera.ts](src/render/camera.ts), [cameraState.ts](src/render/cameraState.ts)) : un appui/glissement tactile à un doigt sur le canvas vise et tire vers le point touché (sans interférer avec le joystick gauche ni le stick de visée droit), tandis que le pincement à deux doigts effectue un *pinch-to-zoom* (`zoomByFactor`) en interrompant le tir.
  - **Ergonomie mobile** : HUD replié par défaut sous `900 px` de large ou `520 px` de haut avec **bouton `📊` Perf et bouton `🔊` Audio toujours accessibles**, aide clavier masquée sur tactile, bannière non bloquante sur l'écran d'accueil recommandant le mode paysage en portrait, modales/boutique/accueil responsives avec marges `env(safe-area-inset-*)`, méta-balises plein écran et manifeste PWA ([`public/manifest.webmanifest`](public/manifest.webmanifest), `display: "fullscreen"`, icônes PNG) dans [`index.html`](index.html), bouton plein écran dans l'en-tête du HUD ([fullscreen.ts](src/ui/fullscreen.ts), affiché uniquement si `fullscreenEnabled` est supporté, avec tentative de verrouillage paysage `orientation.lock('landscape')`), `height: 100dvh`, pause automatique sur `visibilitychange` (en vol actif uniquement, hors station/sélection de module, avec reprise garantie au désarrimage/Hyperdrive/choix de module), déverrouillage `AudioContext` (`suspended` / `interrupted`) et résolution PixiJS plafonnée à `1.5` sur mobile.

---

## 11. Architecture interne & modules partagés (`src/core/`, `src/simulation/`)

- **Noyau partagé (`src/core/`)** :
  - [`math.ts`](src/core/math.ts) — utilitaires mathématiques et géométriques partagés (`clamp`, `lerp`, `randRange`, `hillRadius`, `isInBounds`, `computeCircularOrbitState`) ;
  - [`effects.ts`](src/core/effects.ts) — types `VisualEffectKind` et `VisualEffectEvent` découplés du module de collisions ;
  - [`audio.ts`](src/core/audio.ts) — interface `AudioSink` (`playShoot(weaponId: string)`) et implémentation neutre `NOOP_AUDIO` sans dépendance vers `src/game/` (implémentée par `SoundEngine` dans [`soundEngine.ts`](src/audio/soundEngine.ts)) afin de découpler la logique de jeu du moteur Web Audio ;
  - [`context.ts`](src/core/context.ts) — type `Rng`, interface `StepContext` et fabrique `createStepContext` ;
  - [`rng.ts`](src/core/rng.ts) — PRNG Mulberry32 seedé et sérialisable (`SeededRng` avec `next()`, `getState()`/`setState()` en `uint32` et `fork(label)` pour dériver des sous-flux indépendants sans muter le parent), `normalizeSeed` (hash déterministe pour chaînes et flottants), `parseSeedParam` (lecture de seed URL/CLI en entier sûr ou chaîne) et `createSeededRng`.
- **Simulation & déterminisme (`src/simulation/`)** :
  - [`constants.ts`](src/simulation/constants.ts) — constantes partagées du trou noir central (`BASE_BLACK_HOLE_MASS`, `BASE_BLACK_HOLE_RADIUS`, `MAX_BLACK_HOLE_RADIUS`) ;
  - [`body.ts`](src/simulation/body.ts) — utilitaire `forEachTrailPoint` pour parcourir les tampons circulaires de traînée dans l'ordre chronologique ;
  - [`physics.ts`](src/simulation/physics.ts) — noyau gravitationnel SoA partagé `accumulatePairwiseAccelerations` sans allocation par pas, réutilisé par `computeAccelerations`, `stepVelocityVerlet` et la prédiction de trajectoire ;
  - [`collisions.ts`](src/simulation/collisions.ts) — détection et résolution décomposées (`detectCollisionPairs` avec pré-rejet AABB balayé avant `minSegmentDistanceSq`, `resolveBlackHoleAccretion`, `resolveSupernova`, `resolveSolarImpact`, `resolvePlanetaryMerger`, `retireEscapedBodies`) ; zéro allocation sur les sous-pas inactifs via des collections vides partagées en lecture seule (`ReadonlySet` / `ReadonlyMap` / `readonly VisualEffectEvent[]`) ;
  - [`prediction.ts`](src/simulation/prediction.ts) — réutilisation du noyau `accumulatePairwiseAccelerations`, sélection de référentiel solaire SOI avec hystérésis (`selectReferenceSun`), détection du périgée/apogée par extrema locaux de distance affinés par interpolation parabolique (`findRelativeApsides`, `OrbitalApsis`) et détection de collision vaisseau-astre par distance balayée relative (`minSegmentDistanceSq`) avec interpolation au point d'impact exact (anti-tunneling) ;
  - [`initialState.ts`](src/simulation/initialState.ts) — génération galactique déterministe via `rng` optionnel et allocateur local d'identifiants dans `createGalaxy` (aucun état global mutable partagé entre runs), factorisation de recherche de créneau orbital (`findOpenSystemSlot`) et génération d'ID non-collisionnants pour `spawnNewStarSystem`.
- **Stabilité, découplage (`src/game/`) & cohérence** :
  - Modules feuilles et séparation des responsabilités sans cycles d'importation : [`feedback.ts`](src/game/feedback.ts) (`pushAlert`, `pushFloatingText`), [`projectileUtils.ts`](src/game/projectileUtils.ts) (`MAX_PROJECTILES`, `enforceProjectileCap`), [`enemyFactory.ts`](src/game/enemyFactory.ts) (`createEnemy`, `configureSpawnedEnemy`, résolution capteur), [`enemySpawning.ts`](src/game/enemySpawning.ts) (apparition des gardiens, boss de prime, escadrons élites et vagues), [`enemyNavigation.ts`](src/game/enemyNavigation.ts) (ligne de tir, détour tangentiel, évitement prédictif CPA / anti-puits, esquive de tirs et séparation boid) et [`enemyRewards.ts`](src/game/enemyRewards.ts) (`awardEnemyKillRewards`) ;
  - Découpage de l'économie en trois modules dédiés : [`trade.ts`](src/game/trade.ts) (spécialités, marché et soute), [`contracts.ts`](src/game/contracts.ts) (contrats dynamiques et `stepContracts` via `StepContext`) et [`hyperdrive.ts`](src/game/hyperdrive.ts) (ciblage et saut Hyperdrive) ;
  - Découpage de l'ancien module d'anomalies en domaines dédiés adoptant `StepContext` : [`asteroids.ts`](src/game/asteroids.ts), [`wormholes.ts`](src/game/wormholes.ts), [`powerups.ts`](src/game/powerups.ts), [`drones.ts`](src/game/drones.ts) (compactage immédiat des ennemis abattus hors de `state.enemies`) et [`debris.ts`](src/game/debris.ts) (`stepDebris` déterministe via `ctx.rng()`) ;
  - Découpage de la couche roguelite en trois modules spécialisés : [`rogueliteConfig.ts`](src/game/rogueliteConfig.ts) (spécifications des vaisseaux, difficultés, méta-améliorations, perks et `PERK_BALANCE`), [`metaProfile.ts`](src/game/metaProfile.ts) (persistance via `StorageLike`, atelier méta et calculs de bonus/éclats) et [`perks.ts`](src/game/perks.ts) (XP, niveaux et tirage de modules via `Rng`) ;
  - Extraction des capacités actives du vaisseau ([`abilities.ts`](src/game/abilities.ts) : `triggerEmpPulse`, `tryTriggerWarpDash`, `tryTriggerEmpNova`), décomposition de [`ship.ts`](src/game/ship.ts) (`computePlayerDamageSplit`) et de [`weapons.ts`](src/game/weapons.ts) (vortex, collisions astres et impacts), et adoption généralisée de `StepContext` dans `stepGameWorld` et ses systèmes (`stepPlayerShip`, `tryFirePlayerWeapon`, `stepEnemies`, `stepProjectiles`, `stepProgression`) ;
  - `stepEnemies` ([`enemies.ts`](src/game/enemies.ts)) adopte `StepContext` (`physics`, `effects`, `audio`, `rng`) ;
  - Propagation optionnelle de `Rng` (`Math.random` par défaut pour préserver la rétrocompatibilité) à toute la génération du monde et à l'ensemble de la boucle de simulation (zéro appel direct à `Math.random()` dans `src/game/` et `src/simulation/`) : `createGameState`, `stepGameWorld` (événements aléatoires, `createStepContext`, sous-systèmes), `onNewStarSystemSpawned`, `dockAtNearestStation` ([`gameWorld.ts`](src/game/gameWorld.ts)), stations ([`stations.ts`](src/game/stations.ts)), marché ([`trade.ts`](src/game/trade.ts)), contrats et `acceptContract`/`completeActiveContract` ([`contracts.ts`](src/game/contracts.ts)), astéroïdes et butins bonus ([`asteroids.ts`](src/game/asteroids.ts)), trous de ver ([`wormholes.ts`](src/game/wormholes.ts)), débris ([`debris.ts`](src/game/debris.ts)), bonus/powerups ([`powerups.ts`](src/game/powerups.ts)), apparition/création/configuration/récompenses ennemis ([`enemySpawning.ts`](src/game/enemySpawning.ts), [`enemyFactory.ts`](src/game/enemyFactory.ts), [`enemyRewards.ts`](src/game/enemyRewards.ts), [`enemies.ts`](src/game/enemies.ts)), armes/drones/capacités/vaisseau ([`weapons.ts`](src/game/weapons.ts), [`drones.ts`](src/game/drones.ts), [`abilities.ts`](src/game/abilities.ts), [`ship.ts`](src/game/ship.ts)), XP/perks et progression ([`perks.ts`](src/game/perks.ts), [`progression.ts`](src/game/progression.ts)), Hyperdrive ([`hyperdrive.ts`](src/game/hyperdrive.ts)) et outils de debug ([`debugTools.ts`](src/game/debugTools.ts)) ;
  - Câblage de la seed de run dans [`main.ts`](src/main.ts) : lecture du paramètre d'URL optionnel `?seed=...` via `parseSeedParam` (sinon génération aléatoire d'une seed `uint32`), dérivation de sous-flux dédiés `SeededRng.fork('galaxy' | 'world' | 'sim')` alimentant `createGalaxy`, `createGameState`, `stepGameWorld`, `spawnNewStarSystem`, `onNewStarSystemSpawned`, `rollNextSystemMargin` et les actions joueur/debug ;
  - Système de snapshots JSON ([`snapshot.ts`](src/game/snapshot.ts)) : `WORLD_SNAPSHOT_VERSION = 1`, `WorldSnapshot`, `serializeWorldSnapshot` (option `includeTrails?: boolean`, clonage profond sans références partagées, conversion des `Set` `discoveredSystems`/`populatedGuardianSystems`/`hitEnemyIds`, de la `Map` `slingshotCooldownByBody` et des `TrailBuffer` `Float64Array`, omission de `dockingStatus`, états PRNG `rngStates` en `uint32`, `seed: number | string`), `deserializeWorldSnapshot` (validation stricte du schéma et de `version`, clonage profond, recalcul de `dockingStatus` via `evaluateDocking`) et `parseWorldSnapshotJson` ;
  - Contrôle de scénario dans [`gameWorld.ts`](src/game/gameWorld.ts) : paramètre optionnel `StepWorldOptions` (`disableWaveSpawning`, `disableGuardianSpawning`, `disableRandomEvents`) transmis à `stepGameWorld`, et déclencheur direct `triggerWorldEvent(state, bodies, physics, kind, rng)` (`'asteroid_rain' | 'elite_squad' | 'solar_storm'`) ;
  - Nettoyage strict des références d'entités à la destruction d'un astre ou d'une station : `stepStations` ([`stations.ts`](src/game/stations.ts)) réinitialise `hostPlanetId = ''`, `stepEnemies` ([`enemies.ts`](src/game/enemies.ts)) nettoie `anchorBodyId` (et promeut les gardiens orphelins en `pursuer`, y compris sous étourdissement IEM) et `evadeBodyId`, `stepProgression` ([`progression.ts`](src/game/progression.ts)) purge `slingshotCooldownByBody`, et `stepPlayerShip` ([`ship.ts`](src/game/ship.ts)) ferme `shopOpen` si la station arrimée est détruite ;
  - **Harnais headless, invariants & tests de non-régression scénarisés** ([`tests/helpers/headlessRunner.ts`](tests/helpers/headlessRunner.ts), [`tests/regressionPlaythrough.test.ts`](tests/regressionPlaythrough.test.ts)) :
    - `createHeadlessRun({ seed, difficulty, shipClass, stepOptions, snapshot, checkInvariantsEvery })` reproduisant à l'identique la boucle fixe de `main.ts` (`FIXED_DT = 1 / 120` : `stepVelocityVerlet` → `resolveCollisionsAndEscapes` → `stepGameWorld` → auto-respawn stellaire → échantillonnage de traînées), avec `stepTicks`, `stepSeconds`, `stepUntil` (diagnostic JSON en cas de timeout), `snapshot`/`restore`, `summarize`, wrappers d'actions câblés sur `simRng`/`spyAudio` (`dock`, `undock`, `extract`, `buyUpgrade`, `buyOrEquipWeapon`, `buyCommodity`, `sellCommodity`, `acceptContract`, `abandonContract`, `pickPerk`, `triggerEmp`, `triggerWarp`), `createSpyAudio()` (`AudioSink` espion), `assertWorldInvariants(bodies, state)` (absence de `NaN`/`Infinity`, bornes coque/énergie/bouclier/débris/stocks, unicité des IDs et zéro référence orpheline, exécuté périodiquement par défaut tous les `12` ticks + en fin d'appel), et mini-pilotes `aimAt` / `controlsToward` ;
    - Suite de scénarios de non-régression sur seed fixe (`regressionPlaythrough.test.ts`) : déterminisme strict sur 30 s, minage d'astéroïde & collecte (`playPickup`), combat/kill/XP/montée de niveau & perk, arrimage réel + boutique/commerce/contrat, et embranchement via snapshot (EMP Nova vs fuite/tir).
  - `spawnDebrisBurst` ([`debris.ts`](src/game/debris.ts)) centralise le largage de débris (ennemis et astéroïdes) avec application systématique du plafond `MAX_ACTIVE_DEBRIS` ;
  - `spawnBountyBoss` ([`enemySpawning.ts`](src/game/enemySpawning.ts)) applique la mise à l'échelle `difficulty` / `threatLevel` du run en cours ;
  - `CameraState` ([`cameraState.ts`](src/render/cameraState.ts)) et `CameraController` ([`camera.ts`](src/render/camera.ts)) — séparation de l'état pur/déterministe (`CameraState` : transformations `screenToWorld`/`worldToScreen`/`worldToScreenInto` incluant le décalage de secousse, `zoomAtScreenPoint`, `panByScreenDelta`, `frameGalaxy`, `toggleGalaxyView`, `recenterOnShip`, `snapToShip`, `addShake` via `Rng`) et du contrôleur DOM (`CameraController`, avec cache `getBoundingClientRect()` invalidé sur `resize`/`scroll` et `dispose()`), réutilisé sans allocation par `TacticalOverlayRenderer` et `FloatingTextOverlay` ;
  - `SoundEngine` ([`soundEngine.ts`](src/audio/soundEngine.ts)) — découplé de `src/game/types.ts` via une table déclarative `WEAPON_SOUND_CUES` avec repli par défaut, helpers purs `computeDistanceAttenuation` / `computeComboPitchMultiplier`, horloge injectable pour `canPlayCue` et nettoyage via `dispose()` ;
  - Couche application (`src/app/`) : [`inputController.ts`](src/app/inputController.ts) (`InputController` gérant `pressedKeys`, `PlayerControlsState`, raccourcis clavier AZERTY/QWERTY et `dispose()`), [`runRecords.ts`](src/app/runRecords.ts) (`finalizeRunRewardsAndRecords`, `checkMidRunRecords` avec `StorageLike` injectable) et [`runSave.ts`](src/app/runSave.ts) (sauvegarde automatique de la partie active en `localStorage` sous la clé `vibeorbital_active_run_v1` via [`serializeWorldSnapshot`](src/game/snapshot.ts) avec `includeTrails: false`, `saveActiveRun`, `readSavedRunSummary`, `loadActiveRun`, `clearActiveRun` et `RunAutosaveTracker`), allégeant [`main.ts`](src/main.ts) :
    - **Déclencheurs automatiques** : cadence régulière toutes les `25 s` de jeu actif, accostage / désarrimage / achats / commerce / contrats / saut Hyperdrive en station, montée de niveau et sélection de module tactique (perk), gros gain d'XP (`>= 45 XP` sur une frame : découverte de système, contrat, boss, dreadnought, élite), clic sur le bouton **Menu**, mise en arrière-plan (`visibilitychange`) et fermeture/rafraîchissement de page (`pagehide`), y compris pour les runs en mode Invincible ;
    - **Retour visuel & reprise** : pastille discrète fugace (`💾 Sauvegardé`, `.hud-save-toast`, ~`1,8 s`) dans le HUD, et restauration complète depuis le menu d'accueil (y compris modale de station ou tirage de perk ouverts, sans ré-incrémenter `runsPlayed`) ;
    - **Protection anti-reprise après fin de run** : suppression immédiate (`clearActiveRun`) dès la mort du joueur (`runEndReason: 'destroyed'`), l'extraction volontaire (`runEndReason: 'extracted'`) ou le lancement d'une nouvelle expédition (`Reset` / nouvelle partie), refus de sauvegarder un état `gameOver: true` et purge automatique des sauvegardes corrompues ou de version incompatible ;
  - `ShopModalController.sync` ([`shopModal.ts`](src/ui/shopModal.ts)) conserve `lastBodies` lorsque `bodies` n'est pas fourni.
- **Couche de rendu (`src/render/`)** :
  - Façade orchestratrice [`sceneRenderer.ts`](src/render/sceneRenderer.ts) (`SceneRenderer`, avec `syncBodies`, `addEffects`, `clearAll`, `render`, `dispose`) composant six sous-rendus spécialisés et [`starfield.ts`](src/render/starfield.ts) (`StarfieldController`, `getParticleScreenPosInto` sans allocation par particule, `smoothstep` protégé contre `edge1 === edge0`) :
  - [`arc.ts`](src/render/arc.ts) (`strokeArc`) — tracé d'arcs circulaires ouverts en segments `moveTo` / `lineTo` strictement distincts (contournement du bug PixiJS v8 `moveTo().arc()` qui duplique le point de départ et génère des normales `NaN` rabattues vers `(0, 0)` sur certains GPU mobiles) ;
  - [`blackHoleVisual.ts`](src/render/blackHoleVisual.ts) (`drawBlackHoleVisual`, `computeSpaghettification`, `applySpaghettificationOffset`) — rendu partagé du trou noir (astre central et projectiles de Singularité) et déformation de **spaghettification** par effet de marée des vaisseaux (ennemis, joueur) et astéroïdes à proximité d'un trou noir ;
  - [`bodySpriteLayer.ts`](src/render/bodySpriteLayer.ts) (`BodySpriteLayer`) — gestion incrémentale des graphismes Pixi des astres, interpolation et mise à l'échelle LOD ;
  - [`trajectoryRenderer.ts`](src/render/trajectoryRenderer.ts) (`TrajectoryRenderer`) — traînées orbitales via `forEachTrailPoint`, prédictions inertielles / relatives SOI et indicateurs visuels discrets de périgée/apogée (fine droite radiale transparente depuis l'astre jusqu'à la courbe et point translucide à l'intersection) ;
  - [`entityRenderer.ts`](src/render/entityRenderer.ts) (`EntityRenderer`) — couronnes solaires, scan stellaire, trous de ver, stations, astéroïdes, bonus, débris, projectiles, ennemis (flou radar capteur) et vaisseau joueur + drones, avec `isInBounds`, `drawHealthBar`, `drawSwirlArcs` (via `strokeArc`) et `drawRotatedPoly` sans allocation ;
  - [`playerShipRenderer.ts`](src/render/playerShipRenderer.ts) (`drawPlayerHull`, `drawPlayerThrusters`, `getPlayerSkinPalette`) — rendu vectoriel PixiJS sans allocation des 5 skins joueur (`classic`, `aero`, `neon`, `scifi`, `relic`) sur les 4 classes de châssis avec flammes multi-couches et support de la spaghettification ;
  - [`vfxRenderer.ts`](src/render/vfxRenderer.ts) (`VfxRenderer`) — effets transitoires plafonnés à `MAX_ACTIVE_EFFECTS = 160` (suppression des plus anciens en dépassement), arcs de fronde gravitationnelle tracés via `strokeArc` ;
  - [`tacticalOverlayRenderer.ts`](src/render/tacticalOverlayRenderer.ts) (`TacticalOverlayRenderer`, `computeEdgeChevronPose`) — chevrons de bord d'écran, réticules de contrat/balise, plus proches stations/ennemis (tampon pré-alloué) et viseur ;
  - [`floatingTextOverlay.ts`](src/render/floatingTextOverlay.ts) (`FloatingTextOverlay`) — pool DOM de `24` emplacements avec vérification d'état sale (*dirty-checking*) par propriété.
- **Couche interface (`src/ui/`)** :
  - [`dom.ts`](src/ui/dom.ts) — utilitaires partagés purs et DOM/Canvas (`toHexColor`, `renderLevelPips`, `resolveContractTargetPosition`, `queryRequired`, `setTextIfChanged`, `setWidthIfChanged`, `drawGalaxyMapBackdrop`) ;
  - [`format.ts`](src/ui/format.ts) — formatage numérique et temporel partagé (`formatInt`, `formatDuration`, `formatMultiplier`) ;
  - [`hud.ts`](src/ui/hud.ts) (`HudController`) — panneau principal, délégation vers [`hud/actionBars.ts`](src/ui/hud/actionBars.ts) (`HudActionBars` : barre de capacités Warp/IEM et barre d'armes 1–6) et [`hud/overlays.ts`](src/ui/hud/overlays.ts) (`HudOverlays` : bannière de boss, pile d'alertes indexée par ID et panneau d'arrimage), avec écritures DOM conditionnelles (*dirty-checking*) et `dispose()` ;
  - [`shopModal.ts`](src/ui/shopModal.ts) (`ShopModalController`) — coquille de la modale de station, en-tête, bouton d'extraction, navigation par onglets, `hide()` / `dispose()`, délégation vers [`shop/arsenalTab.ts`](src/ui/shop/arsenalTab.ts) (`ShopArsenalTab`), [`shop/marketTab.ts`](src/ui/shop/marketTab.ts) (`ShopMarketTab`) et [`shop/contractsTab.ts`](src/ui/shop/contractsTab.ts) (`ShopContractsTab` + carte galactique interactive) ;
  - [`homeModal.ts`](src/ui/homeModal.ts) (`HomeModalController`) — écran d'accueil à 4 onglets (*Déploiement*, *Hangar*, *Atelier Méta*, *Archives & Commandes*) avec rendu limité à l'onglet actif lors de `sync()`, animation des aperçus du Hangar uniquement lorsque l'onglet est visible, et `dispose()` ;
  - [`shipSkinPreview.ts`](src/ui/shipSkinPreview.ts) (`renderShipSkinPreview`) — adaptateur Canvas 2D réutilisant directement `playerShipRenderer.ts` pour garantir une parité visuelle 1:1 entre les aperçus du Hangar / Déploiement et le jeu PixiJS ;
  - [`perkModal.ts`](src/ui/perkModal.ts) (`PerkModalController`), [`gameOverModal.ts`](src/ui/gameOverModal.ts) (`GameOverModalController`), [`minimap.ts`](src/ui/minimap.ts) (`MinimapController`) et [`perfOverlay.ts`](src/ui/perfOverlay.ts) (`PerfOverlayController`) — cycle de vie homogénéisé (`hide()` sur les modales et `dispose()` sur tous les contrôleurs UI) ;
  - Feuilles de style modulaires sous `src/styles/` (`tokens`, `base`, `hud`, `minimap`, `shop`, `home`, `modals`, `perf`, `touch`) importées dans l'ordre exact de cascade par [`style.css`](src/style.css).


## Écran de debug / triche

- Ouverture : double-clic sur le bouton ?? Performances (hors écran d'accueil). Panneau non bloquant (le jeu continue), refermable via ? ; fermé automatiquement à chaque nouvelle partie.
- Actions : affichage en lecture seule de la seed de la run courante (`?seed=...`), **Snapshot (JSON)** (téléchargement `.json`, copier JSON dans le presse-papiers, import par fichier et chargement par collage texte avec resynchronisation `renderer.syncBodies`, caméra et HUD), accès au Laboratoire d’équilibrage (DPS / TTK), arrimage immédiat à la station la plus proche (sans conditions), +débris ?, +éclats ? (sauvegardés dans le profil), apparition d'ennemis (type au choix, quantité, option élite), suppression des ennemis, téléportation (stations, astres, origine ou coordonnées x/y), soin complet, invincibilité, toutes les armes, améliorations max, +500 XP (perks).
- Logique pure dans `src/game/debugTools.ts` (testée dans `tests/debugTools.test.ts`), incluant les helpers de scénario programmatiques (`debugSpawnEnemyAt`, `debugSpawnAsteroidAt`, `debugSpawnPowerUpAt`, `debugSpawnDebrisAt`, `debugPlacePlayerInOrbit`, `debugSetPlayerLoadout`, API pure pour tests headless sans nouveaux boutons UI) ; UI dans `src/ui/debugModal.ts`.

## Laboratoire d’équilibrage caché (DPS & TTK)

- Accès caché : via l’URL avec le hash `#balance` / `#equilibrage` (ou `#/balance`), ou via le bouton `⚖ Laboratoire DPS / TTK` dans le panneau de debug (double-clic sur Performances). La simulation est mise en pause tant que la page est ouverte.
- Calculs purs dans [`src/game/balanceStats.ts`](src/game/balanceStats.ts) (testés dans `tests/balanceStats.test.ts`), réutilisant directement `weaponConfig.ts`, `enemyConfig.ts`, `catalog.ts`, `rogueliteConfig.ts` et `PHYSICS_TIME_SCALE` (`0.35`, exporté par [`src/simulation/constants.ts`](src/simulation/constants.ts)) :
  - **DPS des armes** : dégâts/projectile, salve, cadence, DPS direct monocible avec barre comparative, efficacité `DPS / 100 ◆`, et métriques spéciales (perforation, explosion de zone, guidage, et vortex continu + implosion de l’Orbe de Singularité convertis en temps réel).
  - **Matrice de vitesse de destruction (TTK)** : `Arme × Ennemi` en heatmap (OS instantané à `t = 0`, nombre de salves, secondes réelles, `PV/s`, détection d’impossibilité face à la régénération de l’affixe `shielded`).
  - **Fiche de référence des ennemis** : PV de base et effectifs, vitesse, stand-off, dégâts de collision/salve, DPS offensif ennemi et récompenses.
  - **Scénario interactif** : classe de vaisseau, `caliber`, `overclock`, `meta_weapon`, `multishot`, `crit_lens`, `ricochet`, `solar_mastery`, `overdrive`, difficulté, rôle (`pursuer`/`guardian`), menace, élite, affixe bouclier, mode Singularité (`vortex_mid`/`vortex_center`/`direct`), tri et export **Markdown / JSON**.
- Interface dans [`src/ui/balanceModal.ts`](src/ui/balanceModal.ts) et styles dans [`src/styles/balance.css`](src/styles/balance.css).

## Musique générative adaptative

- **Synthèse 100% Web Audio chaleureuse basée sur des notes enveloppées** ([`src/audio/musicEngine.ts`](src/audio/musicEngine.ts)) sans nappe/bourdonnement continu : partage l’`AudioContext` de [`SoundEngine`](src/audio/soundEngine.ts) (`getAudioContext`) sur un bus `musicGain` doté d’un **filtre passe-bas global chaleureux** (`650–1 380 Hz`), d’une **réverbération procédurale douce** (`ConvolverNode` à impulsion filtrée `2,8 s`), d’un **chorus micro-désaccordé** et d’une **spatialisation stéréo** (`StereoPannerNode`), le tout indépendant du muet des effets sonores (`[M]`). Les notes mélodiques restent volontairement dans le registre médium-grave chaleureux (`130–622 Hz`, MIDI `48–75`).
- **4 positions sélectionnables** via le bouton dédié Musique présent dans le HUD et sur l’écran d’accueil (raccourci clavier **`[N]`**), persistées dans `MetaProfile.musicMode` (`ambient` par défaut) :
  1. **A — Ambient cosmique** (`ambient`, `🎵A`) : notes rondes éparses (`sine` doublé en chorus doux), basses ponctuelles à fondu lent et réverbération spatiale ;
  2. **B — Synth-space adaptatif** (`synth`, `🎵B`) : courtes phrases d’arpèges feutrés (timbre harpe/kalimba doux) et pulsation grave détachée qui s’éveillent en combat, face à un boss ou durant une tempête solaire ;
  3. **C — Cinématique minimaliste** (`cinematic`, `🎵C`) : accords égrenés façon piano feutré et notes isolées expressives, avec fort contraste de registre entre soleils et trou noir ;
  4. **Muet** (`off`, `🎵✕`) : musique coupée (indépendamment des effets sonores).
- **Modulation continue selon la situation** (progression d’accords Markov non répétitive, mise à jour à `~5 Hz` via les helpers purs `extractMusicSnapshot` et `computeMusicTargets`, testés dans [`tests/formatAndAudio.test.ts`](tests/formatAndAudio.test.ts)) :
  - **Vide interstellaire** : gamme lydienne suspendue, timbre aérien et notes espacées ;
  - **Proximité d’un soleil** (`solarScoopActive` / distance) : ouverture du filtre et de l’écho, registre plus aigu et scintillement harmonique plus lumineux ;
  - **Approche du trou noir central** : bascule grave/mystérieuse, basses ponctuelles descendant d’une octave, écho plus sombre et ralentissement du rythme des notes ;
  - **Coque / bouclier critiques** (`< 38%` coque) : bascule mineure tendue et pulsation grave discrète ;
  - **Arrimage, accueil, pause & arrière-plan** : atténuation douce et suspension automatique sur `visibilitychange`.


