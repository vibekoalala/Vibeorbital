# Vibeorbital — Menace, Ennemis, Vaisseau, Capacités & Arsenal

> Retour à l'index : [`SPEC.md`](../../SPEC.md)

## 5. Menace, Élites, Événements & Extraction

### 5.1 Modes Survie / Invincible & Records
- **Accès au mode Invincible** : le jeu démarre systématiquement en mode **Survie** (aucun mode Bac à Sable dans le menu d'accueil, ni badge/bouton ou raccourci `I` de bascule dans le HUD). Le bouton **Reset** du HUD relance également une expédition en mode **Survie**. Le mode **Invincible** est uniquement accessible depuis le panneau de debug/triche ou via le bouton « Continuer en Invincible (0 ✦) » de l'écran de fin de partie (après destruction).
  - **Survie** : la coque (`hull`, base `100`), le bouclier (`shield`, base `80`, régénération après délai) et l'énergie (`energy`, base `100`) régissent la résistance et les capacités du vaisseau. La destruction de la coque (`runEndReason: 'destroyed'`) déclenche l'écran **Game Over**.
  - **Invincible** : le vaisseau rebondit sur les astres avec un flash de bouclier et ne peut pas être détruit.
- **Score, Combo & Records persistants** : suivis dans le HUD et récapitulés en fin de partie avec badge **Nouveau Record** (`.new-record-badge`). Les records (score, éliminations, survie, systèmes, extractions, totaux de carrière) et les `✦` ne sont jamais mis à jour si le mode Invincible a été utilisé pendant la run. La simulation s'arrête dès que la run est terminée (`gameOver`).

### 5.2 Ennemis, Élites & Niveau de menace ([enemyConfig.ts](../../src/game/enemyConfig.ts))
- L'ensemble des paramètres de configuration et d'équilibrage des ennemis (avec unités explicites) est isolé dans [`src/game/enemyConfig.ts`](../../src/game/enemyConfig.ts) :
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
- **Prédiction de trajectoire** en temps réel ([prediction.ts](../../src/simulation/prediction.ts), [sceneRenderer.ts](../../src/render/sceneRenderer.ts)) : courbe Velocity-Verlet sans masse avec repères temporels (`1 s`) et alerte de collision. La **durée de prédiction** n'est plus pilotée par un curseur HUD : elle démarre à `2.0 s` et progresse grâce à l'amélioration de station **Calculateur de Trajectoire** (`+2.0 s / niv.`, jusqu'à `12.0 s`). En espace galactique profond, seule la courbe classique (référentiel trou noir / inertiel) est affichée. Une fois le module de montée de niveau **Calculateur Orbital** (`orbital_computer`) acquis, la **trajectoire relative au soleil** (`sun(0) + (S(t) - sun(t))`) — sélectionnée avec hystérésis aux frontières SOI pour éviter tout clignotement — ainsi que les **anneaux orbitaux des planètes du système** (sans arc prédit ni marqueur futur sur les planètes) sont calculés avec la **même durée mutualisée** (sans bascule de référentiel sur les planètes).
- **Énergie & Collecte solaire** (`solarScoopActive`) : s'approcher d'un soleil accélère la recharge énergétique (indicateur dédié dans les barres vitales).
- **Collisions solaires anti-frustration** ([ship.ts](../../src/game/ship.ts)) :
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

## 7. Arsenal & améliorations en station ([weaponConfig.ts](../../src/game/weaponConfig.ts), [catalog.ts](../../src/game/catalog.ts))

L'ensemble des paramètres de configuration et d'équilibrage des armes est isolé dans [`src/game/weaponConfig.ts`](../../src/game/weaponConfig.ts) :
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
