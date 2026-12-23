# Vibeorbital â€” SpÃ©cification du projet (Ã‰dition Roguelite Galactique)

> **Ã‰tat documentÃ©** : jeu spatial roguelite d'exploration, de combat orbital, de commerce interstellaire et de survie bÃ¢ti sur une simulation galactique N-corps temps rÃ©el.

---

## 1. Vue d'ensemble

**Vibeorbital** est une application web 2D Ã©crite en **TypeScript**, propulsÃ©e par **PixiJS v8** (`^8.24.0`) et **Vite** (`^8.4.5`).

Le joueur pilote un vaisseau spatial au sein d'une galaxie vivante rÃ©gie par la gravitation newtonienne N-corps (trou noir central, soleils, planÃ¨tes, lunes). La trajectoire future du vaisseau et celle des projectiles sont soumises Ã  cette gravitÃ©. L'Ã©dition **Roguelite Galactique** enrichit l'expÃ©rience complÃ¨te avec une boucle de mÃ©ta-progression persistante et une montÃ©e en puissance en cours de partie :
- **Ã‰cran d'accueil sur galaxie N-corps vivante** : sÃ©lection de vaisseau, choix du secteur de difficultÃ©, Atelier mÃ©ta permanent, Archives et Fiche de contrÃ´les superposÃ©s en verre dÃ©poli au-dessus de la simulation en direct ;
- **4 classes de vaisseaux dÃ©bloquables** (*Ã‰claireur Astral*, *Intercepteur Nova*, *Bastion Orbital*, *Archonte Gravitationnel*) ;
- **3 secteurs de difficultÃ©** (*Standard*, *Instable*, *SingularitÃ© Critique*) ;
- **Progression mÃ©ta en Ã‰clats Quantiques (`âœ¦`)** et **Atelier Ã  8 amÃ©liorations permanentes** (avec remboursement intÃ©gral Ã  100%) ;
- **SystÃ¨me XP / Niveaux & 15 modules tactiques (perks)** proposÃ©s par tirage de 3 cartes lors des montÃ©es de niveau ;
- **Ennemis Ã‰lites Ã  affixes** (`berserk`, `shielded`, `splitter`), **niveau de menace croissant** (`threatLevel`) et **Ã©vÃ©nements galactiques alÃ©atoires** ;
- **Extraction volontaire en station** octroyant un bonus de **`+25% âœ¦`** dÃ¨s la **vague 5** ou **1 boss vaincu** ;
- **Deux modes de jeu** : mode **Survie** (coque, bouclier, Ã©nergie, Game Over / Extraction et records persistants) et mode **Invincible** (navigation libre sans destruction), basculables depuis le HUD ;
- **Moteur audio procÃ©dural Web Audio** : synthÃ¨se sonore en temps rÃ©el (tirs, impacts, explosions, Warp Dash, EMP Nova, achats, contrats, frondes gravitationnelles) avec bouton muet dÃ©diÃ© ;
- **Navigation orbitale avancÃ©e** : prÃ©diction de trajectoire, collecteur d'Ã©nergie solaire Ã  proximitÃ© des Ã©toiles et **frondes gravitationnelles** ;
- **6 armes** (dont *Essaim Traqueur* guidÃ© et *Orbe de SingularitÃ©* Ã  vortex) et **11 amÃ©liorations de station** (dont le dÃ©blocage/amÃ©lioration du **Saut Warp**, de la **Nova IEM** et du **Calculateur de Trajectoire**, rÃ©partis par spÃ©cialitÃ© de station) ;
- **Ã‰conomie & Exploration** : commerce galactique sur 4 marchandises, 5 spÃ©cialitÃ©s de stations, contrats dynamiques, saut **Hyperdrive**, astÃ©roÃ¯des minables, trous de ver appariÃ©s, power-ups, secousses camÃ©ra, textes flottants en monde et minimap Radar/Galaxie avec points de navigation (waypoints).

---

## 2. Stack technique & commandes

- **Langage** : TypeScript (mode `strict`, `noUnusedLocals`, `noUnusedParameters`, cible `ES2022`)
- **Rendu** : PixiJS v8 (`^8.24.0`)
- **Audio** : Web Audio API procÃ©durale (zÃ©ro asset audio externe requis)
- **Bundler / Dev server** : Vite (`^8.4.5`)
- **Scripts** ([package.json](package.json)) :
  - `npm run dev` â€” lance le serveur de dÃ©veloppement Vite
  - `npm run build` â€” vÃ©rifie les types (`tsc --noEmit`) et gÃ©nÃ¨re le bundle dans `dist/`
  - `npm run preview` â€” prÃ©visualise le build de production
  - `npm test` â€” exÃ©cute la suite de tests automatisÃ©s (`node --test`)

---

## 3. Boucle Roguelite, Ã‰cran d'accueil & MÃ©ta-progression

### 3.1 Ã‰cran d'accueil sur galaxie N-corps vivante
- Au lancement (ou aprÃ¨s un retour au hangar), le jeu applique la classe `body.in-home-screen` qui estompe le HUD de vol (`opacity: 0; pointer-events: none`) pour laisser la galaxie N-corps vivre en arriÃ¨re-plan sous un voile radial semi-transparent (`.home-backdrop`, `.home-card`).
- L'interface d'accueil prÃ©sente l'en-tÃªte de l'Ã©dition, le compteur persistant d'**Ã‰clats Quantiques (`âœ¦`)** (`.shards-pill`) et **4 onglets** dÃ©diÃ©s (`.home-tabs`) :
  - **DÃ©ploiement** : grille 2Ã—2 des 4 classes de vaisseaux (`.ship-grid`, avec miniature vectorielle reflÃ©tant le skin Ã©quipÃ©), sÃ©lection des 3 secteurs de difficultÃ© (`.difficulty-grid`) et barre de lancement (`.home-launch-row`) ;
  - **Hangar** : magasin de livrÃ©es et skins de vaisseaux (`.skin-grid`) avec aperÃ§u vectoriel animÃ© en direct par classe (`.hangar-class-bar`, bascule *Boost* et vignette `1Ã— jeu`), achat permanent en Ã‰clats Quantiques (`âœ¦`) et Ã©quipement instantanÃ© ;
  - **Atelier MÃ©ta** : 8 amÃ©liorations mÃ©ta permanentes (`.meta-grid`) avec barre de remboursement intÃ©gral (`.meta-refund-row`) ;
  - **Archives & Commandes** : records, statistiques cumulÃ©es de carriÃ¨re (`.archives-grid`) et fiche synthÃ©tique des commandes clavier/souris (`.controls-sheet`).

### 3.2 Les 4 classes de vaisseaux (`ShipClassId`)
Chaque chÃ¢ssis modifie les statistiques de dÃ©part (`ShipRunBonuses` : coque, bouclier, Ã©nergie, poussÃ©e, cadence, dÃ©gÃ¢ts, butin, aimant, temps de recharge Warp/EMP, fronde, dÃ©bris initiaux, drones initiaux, arme de dÃ©part et livrÃ©e visuelle) :
1. **Ã‰claireur Astral** (`vanguard`) â€” vaisseau polyvalent disponible dÃ¨s le dÃ©part ;
2. **Intercepteur Nova** (`phantom`) â€” chÃ¢ssis lÃ©ger orientÃ© vitesse, agilitÃ© et cadence (**Saut Warp intÃ©grÃ©** dÃ¨s le dÃ©part, `warp_drive` niv. 1) ;
3. **Bastion Orbital** (`bastion`) â€” plate-forme blindÃ©e privilÃ©giant coque, bouclier et dÃ©fense ;
4. **Archonte Gravitationnel** (`archon`) â€” vaisseau avancÃ© axÃ© sur l'Ã©nergie, les capacitÃ©s et la maÃ®trise gravitationnelle (**Nova IEM intÃ©grÃ©e** dÃ¨s le dÃ©part, `emp_nova` niv. 1).

### 3.2 bis Magasin de skins du Hangar (`ShipSkinId`)
5 styles visuels persistants (`unlockedSkins`, `selectedSkin` dans `MetaProfile`, achetables via `unlockOrSelectSkin`) s'appliquant au vaisseau du joueur en jeu (avec gÃ©omÃ©trie dÃ©diÃ©e pour chacune des 4 classes, tuyÃ¨res/flammes multi-couches et compatibilitÃ© spaghettification) ainsi qu'aux aperÃ§us du Hangar et du DÃ©ploiement :
1. **Classique** (`classic`, `0 âœ¦`) â€” silhouette vectorielle triangulaire d'origine, dÃ©bloquÃ©e et Ã©quipÃ©e par dÃ©faut ;
2. **AÃ©ro-Tactique** (`aero`, `45 âœ¦`) â€” chasseur multi-couches en 3 plans, verriÃ¨re effilÃ©e et feux de navigation ;
3. **NÃ©o-Vectoriel** (`neon`, `60 âœ¦`) â€” coque sombre soulignÃ©e de doubles tracÃ©s nÃ©on haute lisibilitÃ© ;
4. **Hard Sci-Fi** (`scifi`, `75 âœ¦`) â€” alliage titane segmentÃ©, nacelles motrices sur pylÃ´nes et armement apparent ;
5. **Relique Stellaire** (`relic`, `95 âœ¦`) â€” courbes cÃ©lestes fluides avec ailettes et anneaux en lÃ©vitation magnÃ©tique.

### 3.3 Les 3 secteurs de difficultÃ© (`DifficultyId`)
1. **Standard** (`standard`) â€” Ã©quilibre nominal de la galaxie et des vagues ennemies ;
2. **Instable** (`unstable`) â€” intensitÃ© accrue, ennemis plus frÃ©quents/coriaces et multiplicateur de rÃ©compenses supÃ©rieur ;
3. **SingularitÃ© Critique** (`singularity`) â€” secteur extrÃªme Ã  haute menace offrant le plus fort multiplicateur d'Ã‰clats Quantiques.

### 3.4 Monnaie mÃ©ta : Ã‰clats Quantiques (`âœ¦`)
Les **Ã‰clats Quantiques (`âœ¦`)** constituent la ressource persistante conservÃ©e entre les runs pour dÃ©bloquer de nouvelles classes de vaisseaux et financer l'Atelier.
- **Formule de gain en fin de run** (dÃ©taillÃ©e dans `.shards-breakdown`, **sans composante de durÃ©e de survie** afin d'Ã©viter la stratÃ©gie passive) :
  `((ennemis / Ã©lites / boss vaincus) + (systÃ¨mes dÃ©couverts / contrats accomplis)) Ã— multiplicateurs` (dont le multiplicateur de secteur de difficultÃ©, le bonus mÃ©ta de rÃ©colte d'Ã©clats et le bonus d'extraction volontaire `+25% âœ¦`). Une partie sans Ã©limination ni objectif rapporte `0 âœ¦`.

### 3.5 Atelier mÃ©ta permanent (`MetaUpgradeId`)
8 amÃ©liorations permanentes achetables en `âœ¦` et remboursables Ã  **100%** Ã  tout moment via `.meta-refund-row` :
- `meta_hull` â€” renforcement structurel de la coque ;
- `meta_energy` â€” capacitÃ© et rÃ©gÃ©nÃ©ration du cÅ“ur Ã©nergÃ©tique ;
- `meta_thrust` â€” poussÃ©e des propulseurs ;
- `meta_weapon` â€” puissance de feu initiale ;
- `meta_starting_debris` â€” dotation de dÃ©bris (`â—†`) au dÃ©collage ;
- `meta_loot` â€” rendement du butin et des dÃ©bris ;
- `meta_cooldowns` â€” rÃ©duction des temps de recharge des capacitÃ©s ;
- `meta_shards` â€” bonus de gains en Ã‰clats Quantiques (`âœ¦`).

---

## 4. Progression en run : XP, Niveaux & 15 Modules Tactiques

### 4.1 Barre d'XP & MontÃ©es de niveau
- Ã‰liminer des ennemis et accomplir des actions de combat confÃ¨re de l'expÃ©rience (`xp`, `xpToNextLevel`, `level`), suivie dans le HUD via `.xp-banner`, `.xp-meta` et `.xp-fill`.
- Ã€ chaque niveau gagnÃ©, la partie se met en pause tactique et ouvre la modale de sÃ©lection de module (`.perk-backdrop` / `.perk-modal-card`). Si plusieurs niveaux sont franchis d'un coup, les tirages sont mis en file (`pendingPerkDrafts`) et enchaÃ®nÃ©s un par un.

### 4.2 Les 15 modules tactiques (`PerkId`)
Le joueur choisit **1 module parmi 3** cartes tirÃ©es (`.perk-grid` / `.perk-card`, sÃ©lectionnable au clic ou via les touches `1`, `2`, `3`). Les modules liÃ©s Ã  une capacitÃ© active (`reactive_emp`, `warp_shock`) ne sont proposÃ©s qu'une fois la capacitÃ© correspondante dÃ©bloquÃ©e. Les modules acquis sont cumulables (`.perk-stack-badge`) et rÃ©sumÃ©s dans la bande du HUD (`.perks-strip` / `.perk-chip`) :
1. **Tirs Ã  Ricochet** (`ricochet`, max 2) â€” les tirs rebondissent sur planÃ¨tes/lunes (`+1` rebond, `+25%` dÃ©gÃ¢ts aprÃ¨s rebond) ;
2. **Optique Critique** (`crit_lens`, max 3) â€” `+20%` de chance d'infliger un coup critique (`Ã—2` dÃ©gÃ¢ts) ;
3. **Siphon de Bouclier** (`shield_leech`, max 3) â€” chaque ennemi dÃ©truit restaure `+8` bouclier par niveau ;
4. **Nano-RÃ©cupÃ©rateur** (`hull_scavenger`, max 3) â€” `18%` de chance par niveau de rÃ©parer `+4` coque en ramassant des dÃ©bris ;
5. **Propulsion de Fronde** (`slingshot_drive`, max 2) â€” chaque fronde active `6 s` de Surcharge et `+50%` rÃ©compense par niveau ;
6. **Salve ParallÃ¨le** (`multishot`, max 2) â€” `+1` projectile par tir (dÃ©gÃ¢ts unitaires `Ã—0.88`) ;
7. **Munitions Cryo** (`cryo_rounds`, max 2) â€” ralentit les ennemis de `32%` pendant `2.6 s+` ;
8. **IEM RÃ©actif** (`reactive_emp`, max 1) â€” dÃ©clenche une Nova IEM gratuite lorsque le bouclier tombe Ã  `0` (recharge `12 s`) ;
9. **Onde de Saut** (`warp_shock`, max 2) â€” le Saut Warp libÃ¨re une dÃ©charge Ã  l'arrivÃ©e (dÃ©gÃ¢ts + Ã©tourdissement `1.2 s`) ;
10. **Drone Auxiliaire** (`free_drone`, max 2) â€” dÃ©ploie immÃ©diatement `+1` drone laser orbital supplÃ©mentaire ;
11. **Hyper-Aimant** (`hyper_magnet`, max 2) â€” `+80%` portÃ©e magnÃ©tique et `+25%` valeur de dÃ©bris par niveau ;
12. **MaÃ®trise Solaire** (`solar_mastery`, max 2) â€” prÃ¨s d'un soleil : `+25%` cadence de tir et `+18` bouclier/s par niveau ;
13. **RÃ©action en ChaÃ®ne** (`chain_blast`, max 2) â€” les ennemis dÃ©truits explosent en infligeant des dÃ©gÃ¢ts de zone (`55 u`) ;
14. **Blindage RÃ©actif** (`armor_plating`, max 3) â€” `+35` coque max & actuelle, et `-20%` dÃ©gÃ¢ts subis par niveau ;
15. **Calculateur Orbital** (`orbital_computer`, max 1) â€” dÃ©bloque la prÃ©diction de trajectoire dans le rÃ©fÃ©rentiel solaire et les orbites planÃ©taires (mutualisÃ©e avec la durÃ©e du *Calculateur de Trajectoire*).

---

## 5. Menace, Ã‰lites, Ã‰vÃ©nements & Extraction

### 5.1 Modes Survie / Invincible & Records
- **Badge de mode** (`.mode-badge.is-survival` / `.mode-badge.is-invincible`) dans l'en-tÃªte du HUD permettant d'alterner entre :
  - **Survie** : la coque (`hull`, base `100`), le bouclier (`shield`, base `80`, rÃ©gÃ©nÃ©ration aprÃ¨s dÃ©lai) et l'Ã©nergie (`energy`, base `100`) rÃ©gissent la rÃ©sistance et les capacitÃ©s du vaisseau. La destruction de la coque (`runEndReason: 'destroyed'`) dÃ©clenche l'Ã©cran **Game Over**.
  - **Invincible** : le vaisseau rebondit sur les astres avec un flash de bouclier et ne peut pas Ãªtre dÃ©truit.
- **Score, Combo & Records persistants** : suivis dans le HUD et rÃ©capitulÃ©s en fin de partie avec badge **Nouveau Record** (`.new-record-badge`). Les records (score, Ã©liminations, survie, systÃ¨mes, extractions, totaux de carriÃ¨re) et les `âœ¦` ne sont jamais mis Ã  jour si le mode Invincible a Ã©tÃ© utilisÃ© pendant la run. La simulation s'arrÃªte dÃ¨s que la run est terminÃ©e (`gameOver`).

### 5.2 Ennemis, Ã‰lites & Niveau de menace ([enemyConfig.ts](src/game/enemyConfig.ts))
- L'ensemble des paramÃ¨tres de configuration et d'Ã©quilibrage des ennemis (avec unitÃ©s explicites) est isolÃ© dans [`src/game/enemyConfig.ts`](src/game/enemyConfig.ts) :
  - `ENEMY_ORDER`, `ENEMY_SPECS` et `ELITE_AFFIXES` : caractÃ©ristiques individuelles de chaque classe (PV, rayon, propulsion, vitesse max, distance d'engagement, dÃ©gÃ¢ts de collision et de tir, cadence, portÃ©e, rÃ©compenses XP/score/dÃ©bris) ;
  - `ENEMY_BALANCE` : paramÃ¨tres globaux regroupÃ©s par domaine (`limits`, `elites`, `scaling`, `spawning`, `detection`, `aggro`, `combat`, `navigation`, `dodge`).
- **Apparition progressive par rÃ©solution capteur (`sensorClarity`)** : tout ennemi apparaÃ®t initialement sous forme d'une **tache radar floue neutre** (halos concentriques ambre-orangÃ© proportionnels Ã  sa taille ; une flottille serrÃ©e de chasseurs fusionne ainsi naturellement en une grosse signature diffuse). Sa nettetÃ© (`sensorClarity` dans `[0, 1]`) progresse d'autant plus vite qu'il s'approche du joueur (trÃ¨s rapidement sous `sharpDistance = 1 250 u`, plus lentement jusqu'Ã  `maxScanDistance = 3 200 u`). Tant qu'il n'est pas identifiÃ©, sa coque, sa couleur rÃ©elle, sa barre de PV, son aura d'Ã©lite, son laser de sniper et ses chevrons de bord d'Ã©cran restent masquÃ©s. Toutes les portÃ©es d'armes ennemies (`<= 680 u`) et le radar local (`1 100 u`) sont infÃ©rieurs Ã  `sharpDistance`.
- **6 classes d'ennemis** (`EnemyType`) :
  1. **Essaimeur** (`swarmer`) â€” assaut rapide en nuÃ©e qui poursuit et encercle le joueur avec des tirs lÃ©gers (faible cadence `3.2 s`, faibles dÃ©gÃ¢ts `3 PV`, portÃ©e `340 u`) ;
  2. **Intercepteur** (`interceptor`) â€” chasseur maniable ;
  3. **CanonniÃ¨re** (`gunship`) â€” plate-forme blindÃ©e Ã  rafales ;
  4. **CuirassÃ©** (`dreadnought`) â€” vaisseau lourd Ã  salves multiples ;
  5. **Sniper** (`sniper`) â€” tireur longue portÃ©e dotÃ© d'une phase de verrouillage (`sniperChargeTimer`, `sniperAimAngle`) matÃ©rialisÃ©e par un faisceau laser de visÃ©e ;
  6. **Boss** (`boss`) â€” commandant lourd capable de dÃ©ployer des sbires (`minionSpawnCooldown`) et affichÃ© avec une **banniÃ¨re de PV dÃ©diÃ©e** (`.boss-banner`) en haut d'Ã©cran.
- **Ennemis Ã‰lites (`EliteAffix`)** : variantes renforcÃ©es dotÃ©es d'affixes distinctifs :
  - `berserk` â€” agressivitÃ© et cadence accrues ;
  - `shielded` â€” rÃ©sistance renforcÃ©e ;
  - `splitter` â€” se fragmente en menaces secondaires Ã  la destruction.
- **Niveau de menace (`threatLevel`) & Ã‰vÃ©nements galactiques (`nextEventTimer`, `solarStormTimer`)** : la pression ennemie escalade au fil des vagues et du temps, ponctuÃ©e d'Ã©vÃ©nements galactiques alÃ©atoires (tels que les tempÃªtes solaires).
  - **IA d'Ã©vitement d'astres Ã  3 couches** (ligne de visÃ©e tangentielle, Ã©vitement prÃ©dictif CPA, autopilote anti-puits gravitationnel) et sÃ©paration boid, recalculÃ©e Ã  **30 Hz** (1 sous-pas sur 4, Ã©chelonnÃ© par ennemi via `aiTick`/`aiSteerX`/`aiSteerY`) tandis que la gravitÃ© et l'intÃ©gration restent Ã  120 Hz. Les gardiens fixes des systÃ¨mes stellaires ne sont **instanciÃ©s qu'Ã  l'approche du joueur** (`GUARDIAN_LAZY_SPAWN_RADIUS = 3 200 u`, une seule fois par systÃ¨me via `populatedGuardianSystems`, avec le `threatLevel` courant), et les gardiens non alertÃ©s Ã©loignÃ©s (`> 2 500 u`) suivent un chemin rapide $O(1)$ sur leur orbite circulaire sans gravitÃ© N-corps ni Ã©vitement.

### 5.3 Extraction volontaire en station
- Depuis une station arrimÃ©e, le joueur dispose d'un bouton dÃ©diÃ© **Extraction** (`.shop-extract-btn`) dÃ©verrouillÃ© dÃ¨s la **vague 5** ou aprÃ¨s **1 boss vaincu** (`bossKills >= 1`).
- RÃ©ussir une extraction volontaire (`runEndReason: 'extracted'`) met fin Ã  la run victorieusement avec un bonus de **`+25% âœ¦`** sur les Ã‰clats Quantiques gagnÃ©s et un Ã©cran de bilan spÃ©cifique aux accents Ã©meraude (`.gameover-card.is-extracted`).

---

## 6. Vaisseau, capacitÃ©s & frondes gravitationnelles

### 6.1 Physique de vol & contrÃ´les
- **Propulsion dans le repÃ¨re du vaisseau** (`localThrust`) orientÃ© vers le curseur souris, avec boost et frein relatif automatique (station, planÃ¨te, soleil ou trou noir).
- **PrÃ©diction de trajectoire** en temps rÃ©el ([prediction.ts](src/simulation/prediction.ts), [sceneRenderer.ts](src/render/sceneRenderer.ts)) : courbe Velocity-Verlet sans masse avec repÃ¨res temporels (`1 s`) et alerte de collision. La **durÃ©e de prÃ©diction** n'est plus pilotÃ©e par un curseur HUD : elle dÃ©marre Ã  `2.0 s` et progresse grÃ¢ce Ã  l'amÃ©lioration de station **Calculateur de Trajectoire** (`+2.0 s / niv.`, jusqu'Ã  `12.0 s`). En espace galactique profond, seule la courbe classique (rÃ©fÃ©rentiel trou noir / inertiel) est affichÃ©e. Une fois le module de montÃ©e de niveau **Calculateur Orbital** (`orbital_computer`) acquis, la **trajectoire relative au soleil** (`sun(0) + (S(t) - sun(t))`) â€” sÃ©lectionnÃ©e avec hystÃ©rÃ©sis aux frontiÃ¨res SOI pour Ã©viter tout clignotement â€” ainsi que les **anneaux orbitaux des planÃ¨tes du systÃ¨me** (sans arc prÃ©dit ni marqueur futur sur les planÃ¨tes) sont calculÃ©s avec la **mÃªme durÃ©e mutualisÃ©e** (sans bascule de rÃ©fÃ©rentiel sur les planÃ¨tes).
- **Ã‰nergie & Collecte solaire** (`solarScoopActive`) : s'approcher d'un soleil accÃ©lÃ¨re la recharge Ã©nergÃ©tique (indicateur dÃ©diÃ© dans les barres vitales).
- **Arrimage & dÃ©sarrimage sans dÃ©rive** (`dockedState`) : l'arrimage Ã  une station mÃ©morise et conserve l'Ã©tat cinÃ©matique exact du vaisseau (position, `prevPosition`, vitesse, orientation) par rapport Ã  la station, puis le restitue Ã  l'identique au dÃ©sarrimage sans tÃ©lÃ©portation ni impulsion parasite.
- **Frondes gravitationnelles** (`slingshotCount`, suivi par astre via `slingshotCooldownByBody`) : passer Ã  grande vitesse au pÃ©rigÃ©e d'un astre massif octroie des points, des dÃ©bris bonus, un texte flottant et un retour sonore.

### 6.2 CapacitÃ©s actives (`.ability-bar`)
- **Warp Dash** (`warp_drive`, dÃ©bloquÃ© dÃ¨s le niv. 1 en station ou intÃ©grÃ© Ã  l'*Intercepteur Nova*) : impulsion/tÃ©lÃ©portation tactique rapide avec flash visuel, portÃ©e, coÃ»t en Ã©nergie et temps de recharge Ã©volutifs du niveau 1 Ã  5 (`warpCooldown` / `warpMaxCooldown`).
- **EMP Nova** (`emp_nova`, dÃ©bloquÃ©e dÃ¨s le niv. 1 en station ou intÃ©grÃ©e Ã  l'*Archonte Gravitationnel*) : dÃ©charge Ã©lectromagnÃ©tique de zone qui Ã©tourdit les ennemis (`stunTimer`) et neutralise les menaces proches, avec rayon, dÃ©gÃ¢ts, durÃ©e d'Ã©tourdissement, coÃ»t et recharge Ã©volutifs du niveau 1 Ã  5 (`empCooldown` / `empMaxCooldown`).
- Les deux boutons affichent dynamiquement les Ã©tats `.is-locked` (*En station*), `.is-ready`, `.is-cooldown` et `.is-low-energy`.

---

## 7. Arsenal & amÃ©liorations en station ([weaponConfig.ts](src/game/weaponConfig.ts), [catalog.ts](src/game/catalog.ts))

L'ensemble des paramÃ¨tres de configuration et d'Ã©quilibrage des armes est isolÃ© dans [`src/game/weaponConfig.ts`](src/game/weaponConfig.ts) :
- `WEAPON_ORDER` et `WEAPONS` : ordre et caractÃ©ristiques individuelles de chaque arme (prix, dÃ©gÃ¢ts, cadence, vÃ©locitÃ©, gravitÃ©, salve, dispersion, rayon, durÃ©e de vie, perforation, zone d'impact, guidage, vortex, couleur) ;
- `WEAPON_BALANCE` : paramÃ¨tres globaux d'Ã©quilibrage regroupÃ©s par domaine (`projectiles`, `upgrades`, `modifiers`, `splash`, `homing`, `vortex`).

### 7.1 Les 6 armes (`WEAPON_ORDER`)

| # | Arme | Prix | DÃ©gÃ¢ts | Cadence | VÃ©l. | GravitÃ© | ParticularitÃ© |
| - | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | **Canon Ã  Impulsions** | `0 â—†` | `1.0` | `4.5 / s` | `520` | `1.00Ã—` | Tir Ã©quilibrÃ© |
| 2 | **Canon Mitraille** | `80 â—†` | `0.65` | `1.8 / s` | `460` | `1.15Ã—` | Salve de `5` projectiles |
| 3 | **Mortier Gravitationnel** | `150 â—†` | `5.0` | `1.05 / s` | `340` | `1.35Ã—` | Explosion de **Zone** (`60 u`) |
| 4 | **Lance Railgun** | `240 â—†` | `7.0` | `1.35 / s` | `900` | `0.85Ã—` | **Perce Ã—3** cibles |
| 5 | **Essaim Traqueur** | `195 â—†` | `1.9` | `1.25 / s` | `390` | `0.70Ã—` | `3` micro-missiles **GuidÃ©s** (`homingTurnRate: 4.6`) : poussÃ©e vectorielle directe + interception compensÃ©e en gravitÃ© (`homingTargetId`, `580 u` d'acquisition / `720 u` de maintien) |
| 6 | **Orbe de SingularitÃ©** | `340 â—†` | `8.5` | `0.65 / s` | `215` | `0.45Ã—` | **Mini trou noir** (`155 u`) rÃ©utilisant le visuel du trou noir central : forte attraction gravitationnelle avec amortissement de vitesse relative sur ennemis, astÃ©roÃ¯des, dÃ©bris et tirs, **dÃ©gÃ¢ts continus graduÃ©s** (faibles en pÃ©riphÃ©rie, intenses au centre), **spaghettification** visuelle des vaisseaux et astÃ©roÃ¯des Ã  proximitÃ© et implosion finale (`95 u`, perce `99`) |

### 7.2 Les 11 amÃ©liorations de station (`UPGRADE_ORDER`)

Formule de coÃ»t : `max(5, round((baseCost * 1.65^niveau * remise) / 5) * 5)`.

| AmÃ©lioration | CoÃ»t base | Niv. max | Effet par niveau |
| --- | ---: | ---: | --- |
| **Propulseurs** (`thrusters`) | `30 â—†` | `5` | `+22%` poussÃ©e et boost |
| **Stabilisateur d'Arrimage** (`stabilizer`) | `25 â—†` | `5` | `+30%` frein relatif, `+18%` tolÃ©rance d'arrimage, `+4` capacitÃ© de soute (base `12`) |
| **Cadence de Tir** (`overclock`) | `35 â—†` | `5` | `+18%` cadence de tir |
| **Surcharge Balistique** (`caliber`) | `40 â—†` | `5` | `+20%` dÃ©gÃ¢ts, `+10%` vÃ©locitÃ© initiale |
| **Collecteur MagnÃ©tique** (`magnet`) | `25 â—†` | `5` | `+45%` portÃ©e d'aimant (base `95 u`), `+28%` vitesse d'attraction |
| **Bouclier DÃ©flecteur** (`shields`) | `35 â—†` | `5` | `+28` bouclier max (base `80`), `+25` coque max (base `100`), `+9/s` rÃ©gÃ©nÃ©ration de bouclier |
| **RÃ©acteur Solaire** (`reactor`) | `35 â—†` | `5` | `+25` Ã©nergie max (base `100`), `+32%` recharge Ã©nergÃ©tique ; **Niv. 3+ : saut Hyperdrive gratuit** |
| **Drones de DÃ©fense** (`drones`) | `65 â—†` | `3` | `+1` drone laser orbital autonome ciblant ennemis et astÃ©roÃ¯des |
| **Module Saut Warp** (`warp_drive`) | `50 â—†` | `5` | Niv. 1 : dÃ©bloque le **Saut Warp [X]** ; niv. 2â€“5 : `+35 u` portÃ©e, `-12%` recharge, `-3` coÃ»t Ã©nergie |
| **GÃ©nÃ©rateur Nova IEM** (`emp_nova`) | `55 â—†` | `5` | Niv. 1 : dÃ©bloque la **Nova IEM [C]** ; niv. 2â€“5 : `+35 u` rayon, `+1.4` dÃ©gÃ¢ts base, `+0.4 s` Ã©tourdissement, `-12%` recharge, `-4` coÃ»t Ã©nergie |
| **Calculateur de Trajectoire** (`trajectory_computer`) | `25 â—†` | `5` | `+2.0 s` de prÃ©diction de trajectoire (base `2.0 s` â†’ `12.0 s`, mutualisÃ©e avec le *Calculateur Orbital*) |

---

## 8. Environnement galactique : dÃ©part en bordure, astÃ©roÃ¯des, trous de ver & power-ups

- **Point de dÃ©part en bordure galactique** (`Avant-poste Bordure`) : la station initiale et le vaisseau du joueur apparaissent en pÃ©riphÃ©rie de la galaxie, placÃ©s en orbite circulaire stable autour d'un des systÃ¨mes solaires les plus externes (au-delÃ  des orbites planÃ©taires du systÃ¨me, Ã  environ `1 250 â€“ 1 650 u` de son Ã©toile) afin de rester liÃ©s Ã  la galaxie dans la durÃ©e.
- **AstÃ©roÃ¯des minables** (`Asteroid`) : corps polygonaux rotatifs soumis Ã  la gravitÃ©, existant en variantes standards et riches (`rich`), libÃ©rant des dÃ©bris lors de leur destruction (par les armes du joueur ou les drones orbitaux).
- **Trous de ver appariÃ©s** (`Wormhole`) : paires de portails spatiaux (`pairId`) tÃ©lÃ©portant instantanÃ©ment le vaisseau d'un secteur Ã  l'autre avec dÃ©lai de re-traversÃ©e (`wormholeCooldown`).
- **Bonus larguÃ©s (Power-ups)** (`PowerUpPickup`) :
  - `repair` â€” rÃ©pare la coque ;
  - `overdrive` â€” surcharge temporaire de combat (`overdriveTimer`) ;
  - `shield_boost` â€” sur-bouclier temporaire (`.vital-fill.overshield`) ;
  - `relic` â€” relique stellaire de grande valeur.

---

## 9. Ã‰conomie, spÃ©cialitÃ©s de stations, contrats & Hyperdrive ([trade.ts](src/game/trade.ts), [contracts.ts](src/game/contracts.ts), [hyperdrive.ts](src/game/hyperdrive.ts))

### 9.1 SpÃ©cialitÃ©s des stations (`STATION_SPECIALTIES`)
Chaque station orbitale possÃ¨de une spÃ©cialitÃ© influenÃ§ant son marchÃ©, ses tarifs et le **sous-ensemble cohÃ©rent d'armes et d'amÃ©liorations** proposÃ© dans l'onglet *Arsenal & Vaisseau* (les armes dÃ©jÃ  possÃ©dÃ©es restent toujours Ã©quipables depuis n'importe quelle station) :

| SpÃ©cialitÃ© | LibellÃ© | Avantage principal | Arsenal en stock (Armes / AmÃ©liorations) |
| --- | --- | --- | --- |
| `mining` | **Colonie MiniÃ¨re** | Iridium bon marchÃ© ; demande en CÅ“urs Quantiques et HÃ©lium-3 | *Canon Ã  Impulsions, Mitraille, Mortier* / *Propulseurs, Stabilisateur, Aimant, Boucliers, RÃ©acteur* |
| `refinery` | **Raffinerie Orbitale** | HÃ©lium-3 bon marchÃ© ; demande en Iridium et Reliques | *Canon Ã  Impulsions, Mitraille, Essaim Traqueur* / *Propulseurs, Stabilisateur, RÃ©acteur, Cadence, Saut Warp* |
| `tech` | **PÃ´le Technologique** | **`-15%` AmÃ©liorations** ; CÅ“urs Quantiques bon marchÃ© | *Canon Ã  Impulsions, Railgun, Essaim Traqueur, SingularitÃ©* / *RÃ©acteur, Saut Warp, Nova IEM, Calc. Trajectoire, Drones, Aimant* |
| `military` | **Bastion Militaire** | **`-15%` Armes** ; Iridium bon marchÃ© ; demande en HÃ©lium-3 et CÅ“urs Quantiques | *Canon Ã  Impulsions, Mitraille, Mortier, Railgun, Essaim Traqueur* / *Cadence, Surcharge Balistique, Boucliers, Drones, Nova IEM* |
| `observatory` | **Observatoire Astral** | **Reliques trÃ¨s demandÃ©es** ; CÅ“urs Quantiques bon marchÃ© | *Canon Ã  Impulsions, Railgun, SingularitÃ©* / *Propulseurs, Boucliers, Calc. Trajectoire, Saut Warp, Nova IEM, Surcharge Balistique* |

### 9.2 MarchÃ© Galactique (`COMMODITY_ORDER`)
4 marchandises nÃ©gociables (soute de base `12`, extensible via *Stabilisateur d'Arrimage*) :
- **Minerai d'Iridium** (`18 â—†` de base)
- **HÃ©lium-3 RaffinÃ©** (`32 â—†` de base)
- **CÅ“urs Quantiques** (`58 â—†` de base)
- **Relique Stellaire** (`95 â—†` de base)

Chaque ligne du marchÃ© affiche stock, quantitÃ© en soute, prix d'achat/vente, Ã©tiquette de cours (`Bon marchÃ©` si ratio `<= 0.78`, `Forte demande` si `>= 1.25`, sinon `Standard`) et les actions `+1`, `Max`, `Vendre 1`, `Tout vendre`.

### 9.3 Contrats dynamiques
Chaque station propose jusqu'Ã  3 contrats renouvelÃ©s ciblant **un autre systÃ¨me solaire** (un seul contrat actif Ã  la fois, suivi dans le HUD via `.contract-hud-card`) et rÃ©partis en **3 paliers de distance** (`near` *Proche*, `relay` *Relais voisin* avec station relais suggÃ©rÃ©e dans un systÃ¨me voisin, et `deep` *Espace profond* Ã©loignÃ© de tout relais Hyperdrive) :
- **Prime** (`bounty`) : dÃ©truire un dreadnought/boss nommÃ© prÃ¨s d'une planÃ¨te ou d'un soleil â€” annulÃ© sans rÃ©compense si la cible est dÃ©truite hors combat (collision avec un astre) ;
- **Courrier** (`delivery`) : livrer des donnÃ©es en s'arrimant Ã  une autre station ;
- **Analyse stellaire** (`stellar_scan`) : maintenir le vaisseau prÃ¨s d'un soleil (`3.5 s`) ou d'un trou noir (`4.5 s`) pour complÃ©ter le scan.
La rÃ©compense dÃ©pend du type de contrat, de la distance directe, de la distance de trajet restante depuis le relais le plus proche et du multiplicateur de palier (`Ã—1.00`, `Ã—1.15`, `Ã—1.35`). ComplÃ©ter un contrat rapporte la prime en `â—†`, `+450` points de score, `+90 XP` et contribue aux objectifs de fin de run (`âœ¦`).

### 9.4 Saut Hyperdrive, Carte Galactique de station & dÃ©couverte de systÃ¨mes
Depuis l'onglet **Contrats & Hyperdrive**, le joueur peut dÃ©clencher un saut instantanÃ© vers des stations d'autres systÃ¨mes (stations dÃ©couvertes, **Relais proche mission** voisin affichÃ© dÃ¨s la proposition des contrats et pendant la mission active, ou **Relais longue portÃ©e** inconnu choisi Ã  distance significative `>= 5 000 u` plutÃ´t qu'un systÃ¨me adjacent), pour un coÃ»t de `15 â—†` (ou **Gratuit** dÃ¨s le niveau 3 du *RÃ©acteur Solaire*). Le saut direct vers le **systÃ¨me exact de la mission active** est bloquÃ© (`blockedReason`), incitant Ã  passer par un systÃ¨me voisin. Une **Carte Galactique interactive** centrale (`.shop-galaxy-canvas`) indique la position actuelle du joueur (`VOUS`), la mission active et met dynamiquement en Ã©vidence le systÃ¨me survolÃ© : pour un contrat de type *Relais voisin*, elle trace sÃ©parÃ©ment le saut Hyperdrive vers le relais (tiretÃ©s cyan) puis le vol final vers la cible (pointillÃ©s dorÃ©s). DÃ©couvrir un systÃ¨me par survol, arrimage ou saut Hyperdrive rÃ©vÃ¨le toutes ses stations sÅ“urs et octroie le bonus unique (`+20 â—†`, `+200` score, `+45 XP`).

---

## 10. Interface, Minimap, Secousses & Textes flottants

- **Minimap interactive (Radar Local)** (`.minimap-card`, haut-droite) : radar local (`1 100 u`, infÃ©rieur Ã  la distance de nettetÃ© capteur `1 250 u`, affichant un Ã©cho diffus neutre pour tout contact encore non rÃ©solu), avec possibilitÃ© de placer ou effacer un **Waypoint personnalisÃ©** (`CustomWaypoint`) directement au clic sur le canvas de la minimap.
- **Textes flottants en monde** (`.floating-text-layer` / `.floating-world-text`) : retours visuels immÃ©diats pour les dÃ©gÃ¢ts, collectes de dÃ©bris, frondes gravitationnelles, contrats et bonus.
- **Secousse camÃ©ra** (`pendingShake`) : dÃ©clenchÃ©e lors des explosions, tirs lourds, impacts, supernovas et sauts Hyperdrive.
- **Fond stellaire & parallaxe adaptative au zoom** (`StarfieldController`, [starfield.ts](src/render/starfield.ts)) :
  - DÃ©placement de parallaxe intÃ©grÃ© en pixels Ã©cran (`Î”camÃ©ra Ã— zoom`), proportionnel Ã  la vitesse rÃ©elle du monde Ã  l'Ã©cran et sans glissement parasite lors du zoom ;
  - En **vue dÃ©zoomÃ©e / galaxie** (`zoom <= 0.14`), seules les Ã©toiles lointaines quasi-fixes sont affichÃ©es afin de laisser la lecture du mouvement galactique claire ;
  - En **vue zoomÃ©e / vol** (`zoom` croissant entre `0.14` et `0.72+`), apparition progressive d'une couche d'Ã©toiles intermÃ©diaires puis de **particules de poussiÃ¨re cosmique** de premier plan avec lÃ©gÃ¨res traÃ®nÃ©es directionnelles de vitesse pour apprÃ©cier son cap et sa vitesse locale.
- **Agencement HUD & Modales** ([style.css](src/style.css), feuilles modulaires sous `src/styles/` : [`tokens.css`](src/styles/tokens.css), [`base.css`](src/styles/base.css), [`hud.css`](src/styles/hud.css), [`minimap.css`](src/styles/minimap.css), [`shop.css`](src/styles/shop.css), [`home.css`](src/styles/home.css), [`modals.css`](src/styles/modals.css), [`perf.css`](src/styles/perf.css)) :
  - Transition propre de masquage du HUD lorsque `body.in-home-screen` est actif ;
  - Panneau principal haut-gauche (`292 px`, hauteur bornÃ©e Ã  `calc(100vh - 150px)`) incluant la barre d'XP (`.xp-banner`), la bande des perks actifs (`.perks-strip`), les jauges vitales, les statistiques de vol et les contrÃ´les de session (sans tiroir de paramÃ¨tres de simulation N-corps) ;
  - Barre de capacitÃ©s bas-gauche (`bottom: 78px`) au-dessus de la barre des 6 armes (`bottom: 38px`) ;
  - Panneau d'arrimage centrÃ© (`bottom: 118px`) au-dessus de l'aide clavier ;
  - Minimap haut-droite, alertes tactiques haut-centre et banniÃ¨re de Boss centrÃ©e sous les alertes ;
  - Ã‰cran d'accueil (`.home-backdrop` / `.home-card`, `min(1040px, 100%)`, `max-height: 90vh`), modale de sÃ©lection de module (`.perk-backdrop` / `.perk-modal-card`, grille 3 colonnes), modale de station Ã  3 onglets de **taille fixe** (`.shop-card`, `height: min(88vh, 790px)`, bouton `.shop-extract-btn` et disposition 3 colonnes `.contracts-layout` avec carte galactique centrale `.shop-galaxy-canvas`) et Ã©cran de bilan Game Over / Extraction (`.gameover-card`, `.gameover-card.is-extracted`, `.shards-breakdown`).
- **Moniteur de performances (`F3`)** ([perfMonitor.ts](src/perf/perfMonitor.ts), [perfOverlay.ts](src/ui/perfOverlay.ts)) :
  - MasquÃ© par dÃ©faut avec **zÃ©ro surcoÃ»t** lorsqu'il est fermÃ© (aucune mesure `performance.now()`, aucun enregistrement ni lecture mÃ©moire).
  - ActivÃ©/masquÃ© globalement via la touche **`F3`** (y compris sur l'Ã©cran d'accueil et lorsque les modales sont ouvertes) ou via le bouton dÃ©diÃ© **`ðŸ“Š`** dans l'en-tÃªte du HUD (rÃ©initialise l'historique Ã  chaque bascule).
  - Affiche en temps rÃ©el (rafraÃ®chissement toutes les `0.2 s`) : **FPS**, **1% low**, **budget & durÃ©e de frame** (moyenne/pic), **charge et marge CPU**, **rÃ©partition par phase** (*Sim*, *PrÃ©d*, *Rendu*, *UI*), **substeps** (moyenne/max et alerte de saturation), **compteurs d'entitÃ©s** (astres, ennemis, tirs, dÃ©bris/astÃ©roÃ¯des), **RAM JS** (via `performance.memory` ; affiche `N/A (non supportÃ©)` lorsque l'API est absente ou retourne `0`, ex. Firefox mobile) et **courbe sparkline sur 30 s** (agrÃ©gÃ©e par tranches de `200 ms`, jusqu'Ã  `150` points) par rapport au budget.
- **Support mobile & contrÃ´les tactiles** ([touchControls.ts](src/ui/touchControls.ts), [touch.css](src/styles/touch.css)) :
  - **Double joystick virtuel Twin-Stick** activÃ© automatiquement sur les Ã©crans tactiles (`pointer: coarse` / `maxTouchPoints > 0`) : stick gauche pour la **propulsion absolue** (direction Ã  l'Ã©cran, deadzone `0.12`, champs `moveWorldX`/`moveWorldY` dans `PlayerControlsState`), stick droit pour la **visÃ©e (`aimAngle`) et le tir automatique** (deadzone `0.22`).
  - **Boutons tactiles dÃ©diÃ©s** (arc pouce droit, cibles `â‰¥ 48Ã—48 px`) : *Boost* (maintien), *Frein* (maintien), *Warp*, *EMP* (Ã©tats prÃªt/verrouillÃ©/recharge/Ã©nergie faible), *Arrimer/DÃ©coller* (contextuel), plus un bouton compact de recentrage camÃ©ra (`âŒ–`) placÃ© Ã  gauche du radar.
  - **CamÃ©ra multi-touch & tir direct** ([camera.ts](src/render/camera.ts), [cameraState.ts](src/render/cameraState.ts)) : un appui/glissement tactile Ã  un doigt sur le canvas vise et tire vers le point touchÃ© (sans interfÃ©rer avec le joystick gauche ni le stick de visÃ©e droit), tandis que le pincement Ã  deux doigts effectue un *pinch-to-zoom* (`zoomByFactor`) en interrompant le tir.
  - **Ergonomie mobile** : HUD repliÃ© par dÃ©faut sous `900 px` de large ou `520 px` de haut avec **bouton `ðŸ“Š` Perf et bouton `ðŸ”Š` Audio toujours accessibles**, aide clavier masquÃ©e sur tactile, banniÃ¨re non bloquante sur l'Ã©cran d'accueil recommandant le mode paysage en portrait, modales/boutique/accueil responsives avec marges `env(safe-area-inset-*)`, mÃ©ta-balises plein Ã©cran et manifeste PWA ([`public/manifest.webmanifest`](public/manifest.webmanifest), `display: "fullscreen"`, icÃ´nes PNG) dans [`index.html`](index.html), bouton plein Ã©cran dans l'en-tÃªte du HUD ([fullscreen.ts](src/ui/fullscreen.ts), affichÃ© uniquement si `fullscreenEnabled` est supportÃ©, avec tentative de verrouillage paysage `orientation.lock('landscape')`), `height: 100dvh`, pause automatique sur `visibilitychange` (en vol actif uniquement, hors station/sÃ©lection de module, avec reprise garantie au dÃ©sarrimage/Hyperdrive/choix de module), dÃ©verrouillage `AudioContext` (`suspended` / `interrupted`) et rÃ©solution PixiJS plafonnÃ©e Ã  `1.5` sur mobile.

---

## 11. Architecture interne & modules partagÃ©s (`src/core/`, `src/simulation/`)

- **Noyau partagÃ© (`src/core/`)** :
  - [`math.ts`](src/core/math.ts) â€” utilitaires mathÃ©matiques et gÃ©omÃ©triques partagÃ©s (`clamp`, `lerp`, `randRange`, `hillRadius`, `isInBounds`, `computeCircularOrbitState`) ;
  - [`effects.ts`](src/core/effects.ts) â€” types `VisualEffectKind` et `VisualEffectEvent` dÃ©couplÃ©s du module de collisions ;
  - [`audio.ts`](src/core/audio.ts) â€” interface `AudioSink` (`playShoot(weaponId: string)`) et implÃ©mentation neutre `NOOP_AUDIO` sans dÃ©pendance vers `src/game/` (implÃ©mentÃ©e par `SoundEngine` dans [`soundEngine.ts`](src/audio/soundEngine.ts)) afin de dÃ©coupler la logique de jeu du moteur Web Audio ;
  - [`context.ts`](src/core/context.ts) â€” type `Rng`, interface `StepContext` et fabrique `createStepContext`.
- **Simulation & dÃ©terminisme (`src/simulation/`)** :
  - [`constants.ts`](src/simulation/constants.ts) â€” constantes partagÃ©es du trou noir central (`BASE_BLACK_HOLE_MASS`, `BASE_BLACK_HOLE_RADIUS`, `MAX_BLACK_HOLE_RADIUS`) ;
  - [`body.ts`](src/simulation/body.ts) â€” utilitaire `forEachTrailPoint` pour parcourir les tampons circulaires de traÃ®nÃ©e dans l'ordre chronologique ;
  - [`physics.ts`](src/simulation/physics.ts) â€” noyau gravitationnel SoA partagÃ© `accumulatePairwiseAccelerations` sans allocation par pas, rÃ©utilisÃ© par `computeAccelerations`, `stepVelocityVerlet` et la prÃ©diction de trajectoire ;
  - [`collisions.ts`](src/simulation/collisions.ts) â€” dÃ©tection et rÃ©solution dÃ©composÃ©es (`detectCollisionPairs` avec prÃ©-rejet AABB balayÃ© avant `minSegmentDistanceSq`, `resolveBlackHoleAccretion`, `resolveSupernova`, `resolveSolarImpact`, `resolvePlanetaryMerger`, `retireEscapedBodies`) ; zÃ©ro allocation sur les sous-pas inactifs via des collections vides partagÃ©es en lecture seule (`ReadonlySet` / `ReadonlyMap` / `readonly VisualEffectEvent[]`) ;
  - [`prediction.ts`](src/simulation/prediction.ts) â€” rÃ©utilisation du noyau `accumulatePairwiseAccelerations`, sÃ©lection de rÃ©fÃ©rentiel solaire SOI avec hystÃ©rÃ©sis (`selectReferenceSun`) et dÃ©tection de collision vaisseau-astre par distance balayÃ©e relative (`minSegmentDistanceSq`) avec interpolation au point d'impact exact (anti-tunneling) ;
  - [`initialState.ts`](src/simulation/initialState.ts) â€” gÃ©nÃ©ration galactique dÃ©terministe via `rng` optionnel et allocateur local d'identifiants dans `createGalaxy` (aucun Ã©tat global mutable partagÃ© entre runs), factorisation de recherche de crÃ©neau orbital (`findOpenSystemSlot`) et gÃ©nÃ©ration d'ID non-collisionnants pour `spawnNewStarSystem`.
- **StabilitÃ©, dÃ©couplage (`src/game/`) & cohÃ©rence** :
  - Modules feuilles et sÃ©paration des responsabilitÃ©s sans cycles d'importation : [`feedback.ts`](src/game/feedback.ts) (`pushAlert`, `pushFloatingText`), [`projectileUtils.ts`](src/game/projectileUtils.ts) (`MAX_PROJECTILES`, `enforceProjectileCap`), [`enemyFactory.ts`](src/game/enemyFactory.ts) (`createEnemy`, `configureSpawnedEnemy`, rÃ©solution capteur), [`enemySpawning.ts`](src/game/enemySpawning.ts) (apparition des gardiens, boss de prime, escadrons Ã©lites et vagues), [`enemyNavigation.ts`](src/game/enemyNavigation.ts) (ligne de tir, dÃ©tour tangentiel, Ã©vitement prÃ©dictif CPA / anti-puits, esquive de tirs et sÃ©paration boid) et [`enemyRewards.ts`](src/game/enemyRewards.ts) (`awardEnemyKillRewards`) ;
  - DÃ©coupage de l'Ã©conomie en trois modules dÃ©diÃ©s : [`trade.ts`](src/game/trade.ts) (spÃ©cialitÃ©s, marchÃ© et soute), [`contracts.ts`](src/game/contracts.ts) (contrats dynamiques et `stepContracts` via `StepContext`) et [`hyperdrive.ts`](src/game/hyperdrive.ts) (ciblage et saut Hyperdrive) ;
  - DÃ©coupage de l'ancien module d'anomalies en domaines dÃ©diÃ©s adoptant `StepContext` : [`asteroids.ts`](src/game/asteroids.ts), [`wormholes.ts`](src/game/wormholes.ts), [`powerups.ts`](src/game/powerups.ts), [`drones.ts`](src/game/drones.ts) (compactage immÃ©diat des ennemis abattus hors de `state.enemies`) et [`debris.ts`](src/game/debris.ts) (`stepDebris` dÃ©terministe via `ctx.rng()`) ;
  - DÃ©coupage de la couche roguelite en trois modules spÃ©cialisÃ©s : [`rogueliteConfig.ts`](src/game/rogueliteConfig.ts) (spÃ©cifications des vaisseaux, difficultÃ©s, mÃ©ta-amÃ©liorations, perks et `PERK_BALANCE`), [`metaProfile.ts`](src/game/metaProfile.ts) (persistance via `StorageLike`, atelier mÃ©ta et calculs de bonus/Ã©clats) et [`perks.ts`](src/game/perks.ts) (XP, niveaux et tirage de modules via `Rng`) ;
  - Extraction des capacitÃ©s actives du vaisseau ([`abilities.ts`](src/game/abilities.ts) : `triggerEmpPulse`, `tryTriggerWarpDash`, `tryTriggerEmpNova`), dÃ©composition de [`ship.ts`](src/game/ship.ts) (`computePlayerDamageSplit`) et de [`weapons.ts`](src/game/weapons.ts) (vortex, collisions astres et impacts), et adoption gÃ©nÃ©ralisÃ©e de `StepContext` dans `stepGameWorld` et ses systÃ¨mes (`stepPlayerShip`, `tryFirePlayerWeapon`, `stepEnemies`, `stepProjectiles`, `stepProgression`) ;
  - `stepEnemies` ([`enemies.ts`](src/game/enemies.ts)) adopte `StepContext` (`physics`, `effects`, `audio`, `rng`) ;
  - `spawnDebrisBurst` ([`debris.ts`](src/game/debris.ts)) centralise le largage de dÃ©bris (ennemis et astÃ©roÃ¯des) avec application systÃ©matique du plafond `MAX_ACTIVE_DEBRIS` ;
  - `spawnBountyBoss` ([`enemySpawning.ts`](src/game/enemySpawning.ts)) applique la mise Ã  l'Ã©chelle `difficulty` / `threatLevel` du run en cours ;
  - `CameraState` ([`cameraState.ts`](src/render/cameraState.ts)) et `CameraController` ([`camera.ts`](src/render/camera.ts)) â€” sÃ©paration de l'Ã©tat pur/dÃ©terministe (`CameraState` : transformations `screenToWorld`/`worldToScreen`/`worldToScreenInto` incluant le dÃ©calage de secousse, `zoomAtScreenPoint`, `panByScreenDelta`, `frameGalaxy`, `toggleGalaxyView`, `recenterOnShip`, `snapToShip`, `addShake` via `Rng`) et du contrÃ´leur DOM (`CameraController`, avec cache `getBoundingClientRect()` invalidÃ© sur `resize`/`scroll` et `dispose()`), rÃ©utilisÃ© sans allocation par `TacticalOverlayRenderer` et `FloatingTextOverlay` ;
  - `SoundEngine` ([`soundEngine.ts`](src/audio/soundEngine.ts)) â€” dÃ©couplÃ© de `src/game/types.ts` via une table dÃ©clarative `WEAPON_SOUND_CUES` avec repli par dÃ©faut, helpers purs `computeDistanceAttenuation` / `computeComboPitchMultiplier`, horloge injectable pour `canPlayCue` et nettoyage via `dispose()` ;
  - Couche application (`src/app/`) : [`inputController.ts`](src/app/inputController.ts) (`InputController` gÃ©rant `pressedKeys`, `PlayerControlsState`, raccourcis clavier AZERTY/QWERTY et `dispose()`) et [`runRecords.ts`](src/app/runRecords.ts) (`finalizeRunRewardsAndRecords`, `checkMidRunRecords` avec `StorageLike` injectable), allÃ©geant [`main.ts`](src/main.ts) ;
  - `ShopModalController.sync` ([`shopModal.ts`](src/ui/shopModal.ts)) conserve `lastBodies` lorsque `bodies` n'est pas fourni.
- **Couche de rendu (`src/render/`)** :
  - FaÃ§ade orchestratrice [`sceneRenderer.ts`](src/render/sceneRenderer.ts) (`SceneRenderer`, avec `syncBodies`, `addEffects`, `clearAll`, `render`, `dispose`) composant six sous-rendus spÃ©cialisÃ©s et [`starfield.ts`](src/render/starfield.ts) (`StarfieldController`, `getParticleScreenPosInto` sans allocation par particule, `smoothstep` protÃ©gÃ© contre `edge1 === edge0`) :
  - [`blackHoleVisual.ts`](src/render/blackHoleVisual.ts) (`drawBlackHoleVisual`, `computeSpaghettification`, `applySpaghettificationOffset`) â€” rendu partagÃ© du trou noir (astre central et projectiles de SingularitÃ©) et dÃ©formation de **spaghettification** par effet de marÃ©e des vaisseaux (ennemis, joueur) et astÃ©roÃ¯des Ã  proximitÃ© d'un trou noir ;
  - [`bodySpriteLayer.ts`](src/render/bodySpriteLayer.ts) (`BodySpriteLayer`) â€” gestion incrÃ©mentale des graphismes Pixi des astres, interpolation et mise Ã  l'Ã©chelle LOD ;
  - [`trajectoryRenderer.ts`](src/render/trajectoryRenderer.ts) (`TrajectoryRenderer`) â€” traÃ®nÃ©es orbitales via `forEachTrailPoint` et prÃ©dictions inertielles / relatives SOI ;
  - [`entityRenderer.ts`](src/render/entityRenderer.ts) (`EntityRenderer`) â€” couronnes solaires, scan stellaire, trous de ver, stations, astÃ©roÃ¯des, bonus, dÃ©bris, projectiles, ennemis (flou radar capteur) et vaisseau joueur + drones, avec `isInBounds`, `drawHealthBar`, `drawSwirlArcs` et `drawRotatedPoly` sans allocation ;
  - [`playerShipRenderer.ts`](src/render/playerShipRenderer.ts) (`drawPlayerHull`, `drawPlayerThrusters`, `getPlayerSkinPalette`) â€” rendu vectoriel PixiJS sans allocation des 5 skins joueur (`classic`, `aero`, `neon`, `scifi`, `relic`) sur les 4 classes de chÃ¢ssis avec flammes multi-couches et support de la spaghettification ;
  - [`vfxRenderer.ts`](src/render/vfxRenderer.ts) (`VfxRenderer`) â€” effets transitoires plafonnÃ©s Ã  `MAX_ACTIVE_EFFECTS = 160` (suppression des plus anciens en dÃ©passement) ;
  - [`tacticalOverlayRenderer.ts`](src/render/tacticalOverlayRenderer.ts) (`TacticalOverlayRenderer`, `computeEdgeChevronPose`) â€” chevrons de bord d'Ã©cran, rÃ©ticules de contrat/balise, plus proches stations/ennemis (tampon prÃ©-allouÃ©) et viseur ;
  - [`floatingTextOverlay.ts`](src/render/floatingTextOverlay.ts) (`FloatingTextOverlay`) â€” pool DOM de `24` emplacements avec vÃ©rification d'Ã©tat sale (*dirty-checking*) par propriÃ©tÃ©.
- **Couche interface (`src/ui/`)** :
  - [`dom.ts`](src/ui/dom.ts) â€” utilitaires partagÃ©s purs et DOM/Canvas (`toHexColor`, `renderLevelPips`, `resolveContractTargetPosition`, `queryRequired`, `setTextIfChanged`, `setWidthIfChanged`, `drawGalaxyMapBackdrop`) ;
  - [`format.ts`](src/ui/format.ts) â€” formatage numÃ©rique et temporel partagÃ© (`formatInt`, `formatDuration`, `formatMultiplier`) ;
  - [`hud.ts`](src/ui/hud.ts) (`HudController`) â€” panneau principal, dÃ©lÃ©gation vers [`hud/actionBars.ts`](src/ui/hud/actionBars.ts) (`HudActionBars` : barre de capacitÃ©s Warp/IEM et barre d'armes 1â€“6) et [`hud/overlays.ts`](src/ui/hud/overlays.ts) (`HudOverlays` : banniÃ¨re de boss, pile d'alertes indexÃ©e par ID et panneau d'arrimage), avec Ã©critures DOM conditionnelles (*dirty-checking*) et `dispose()` ;
  - [`shopModal.ts`](src/ui/shopModal.ts) (`ShopModalController`) â€” coquille de la modale de station, en-tÃªte, bouton d'extraction, navigation par onglets, `hide()` / `dispose()`, dÃ©lÃ©gation vers [`shop/arsenalTab.ts`](src/ui/shop/arsenalTab.ts) (`ShopArsenalTab`), [`shop/marketTab.ts`](src/ui/shop/marketTab.ts) (`ShopMarketTab`) et [`shop/contractsTab.ts`](src/ui/shop/contractsTab.ts) (`ShopContractsTab` + carte galactique interactive) ;
  - [`homeModal.ts`](src/ui/homeModal.ts) (`HomeModalController`) â€” Ã©cran d'accueil Ã  4 onglets (*DÃ©ploiement*, *Hangar*, *Atelier MÃ©ta*, *Archives & Commandes*) avec rendu limitÃ© Ã  l'onglet actif lors de `sync()`, animation des aperÃ§us du Hangar uniquement lorsque l'onglet est visible, et `dispose()` ;
  - [`shipSkinPreview.ts`](src/ui/shipSkinPreview.ts) (`renderShipSkinPreview`) â€” adaptateur Canvas 2D rÃ©utilisant directement `playerShipRenderer.ts` pour garantir une paritÃ© visuelle 1:1 entre les aperÃ§us du Hangar / DÃ©ploiement et le jeu PixiJS ;
  - [`perkModal.ts`](src/ui/perkModal.ts) (`PerkModalController`), [`gameOverModal.ts`](src/ui/gameOverModal.ts) (`GameOverModalController`), [`minimap.ts`](src/ui/minimap.ts) (`MinimapController`) et [`perfOverlay.ts`](src/ui/perfOverlay.ts) (`PerfOverlayController`) â€” cycle de vie homogÃ©nÃ©isÃ© (`hide()` sur les modales et `dispose()` sur tous les contrÃ´leurs UI) ;
  - Feuilles de style modulaires sous `src/styles/` (`tokens`, `base`, `hud`, `minimap`, `shop`, `home`, `modals`, `perf`, `touch`) importÃ©es dans l'ordre exact de cascade par [`style.css`](src/style.css).


## Écran de debug / triche

- Ouverture : double-clic sur le bouton ?? Performances (hors écran d'accueil). Panneau non bloquant (le jeu continue), refermable via ? ; fermé automatiquement à chaque nouvelle partie.
- Actions : accès au Laboratoire d’équilibrage (DPS / TTK), arrimage immédiat à la station la plus proche (sans conditions), +débris ?, +éclats ? (sauvegardés dans le profil), apparition d'ennemis (type au choix, quantité, option élite), suppression des ennemis, téléportation (stations, astres, origine ou coordonnées x/y), soin complet, invincibilité, toutes les armes, améliorations max, +500 XP (perks).
- Logique pure dans `src/game/debugTools.ts` (testée dans `tests/debugTools.test.ts`), UI dans `src/ui/debugModal.ts`.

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


