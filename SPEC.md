# Vibeorbital — Spécification du projet (Édition Full Vibegalactic)

> **État documenté** : jeu spatial d'exploration, de combat orbital, de commerce interstellaire et de survie bâti sur une simulation galactique N-corps temps réel.

---

## 1. Vue d'ensemble

**Vibeorbital** est une application web 2D écrite en **TypeScript**, propulsée par **PixiJS v8** (`^8.24.0`) et **Vite** (`^8.4.5`).

Le joueur pilote un vaisseau spatial au sein d'une galaxie vivante régie par la gravitation newtonienne N-corps (trou noir central, soleils, planètes, lunes). La trajectoire future du vaisseau et celle des projectiles sont soumises à cette gravité. L'édition **Full Vibegalactic** réunit :
- **Deux modes de jeu** : mode **Survie** (coque, bouclier, énergie, Game Over et records persistants) et mode **Invincible** (navigation libre sans destruction), basculables depuis le HUD ;
- **Moteur audio procédural Web Audio** : synthèse sonore en temps réel (tirs, impacts, explosions, Warp Dash, EMP Nova, achats, contrats, frondes gravitationnelles) avec bouton muet dédié ;
- **Navigation orbitale avancée** : prédiction de trajectoire, collecteur d'énergie solaire à proximité des étoiles et **frondes gravitationnelles** ;
- **7 armes** (dont *Essaim Traqueur* guidé et *Orbe de Singularité* à vortex) et **8 améliorations** (dont *Bouclier Déflecteur*, *Réacteur Solaire* et *Drones de Défense* orbitaux) ;
- **Capacités actives** : *Warp Dash* et *EMP Nova* ;
- **6 classes d'ennemis** incluant *Sniper* (laser de visée chargé) et *Boss* (bannière dédiée, apparition de sbires, cibles de primes) ;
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

---

## 3. Modes de jeu, survie & records persistants

### 3.1 Mode Survie & Mode Invincible
- **Badge de mode** (`.mode-badge.is-survival` / `.mode-badge.is-invincible`) dans l'en-tête du HUD permettant d'alterner entre :
  - **Survie** : la coque (`hull`, base `100`), le bouclier (`shield`, base `80`, régénération après délai) et l'énergie (`energy`, base `100`) régissent la résistance et les capacités du vaisseau. La destruction de la coque déclenche l'écran **Game Over**.
  - **Invincible** : le vaisseau rebondit sur les astres avec un flash de bouclier et ne peut pas être détruit.
- **Énergie & Collecte solaire** (`solarScoopActive`) : s'approcher d'un soleil accélère la recharge énergétique (indicateur dédié dans les barres vitales).

### 3.2 Score, Combo & Records persistants
- **Score & Multiplicateur de combo** (`score`, `comboCount`, `comboTimer`, `maxCombo`) affichés en bannière dans le HUD.
- **Écran Game Over** (`.gameover-backdrop` / `.gameover-card`) : récapitule les statistiques de la partie, affiche un badge **Nouveau Record** (`.new-record-badge`) lorsque le meilleur score persistant est battu, et propose de relancer une partie.

---

## 4. Vaisseau, capacités & frondes gravitationnelles

### 4.1 Physique de vol & contrôles
- **Propulsion dans le repère du vaisseau** (`localThrust`) orienté vers le curseur souris, avec boost et frein relatif automatique (station, planète, soleil ou trou noir).
- **Prédiction de trajectoire** en temps réel (courbe Velocity-Verlet sans masse avec alerte de collision).
- **Frondes gravitationnelles** (`slingshotCount`, suivi par astre via `slingshotCooldownByBody`) : passer à grande vitesse au périgée d'un astre massif octroie des points, des débris bonus, un texte flottant et un retour sonore.

### 4.2 Capacités actives (`.ability-bar`)
- **Warp Dash** : impulsion/téléportation tactique rapide avec flash visuel et temps de recharge (`warpCooldown` / `warpMaxCooldown`).
- **EMP Nova** : décharge électromagnétique de zone qui étourdit les ennemis (`stunTimer`) et neutralise les menaces proches (`empCooldown` / `empMaxCooldown`).
- Les deux boutons affichent dynamiquement les états `.ready`, `.cooldown` et `.low-energy`.

---

## 5. Arsenal & améliorations ([catalog.ts](src/game/catalog.ts))

### 5.1 Les 7 armes (`WEAPON_ORDER`)

| # | Arme | Prix | Dégâts | Cadence | Vél. | Gravité | Particularité |
| - | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | **Canon à Impulsions** | `0 ◆` | `1.0` | `9.0 / s` | `520` | `1.00×` | Tir équilibré |
| 2 | **Double Autocanon** | `45 ◆` | `1.0` | `10.5 / s` | `560` | `1.00×` | `2` projectiles parallèles (`±2.2`) |
| 3 | **Canon Mitraille** | `90 ◆` | `1.2` | `3.6 / s` | `460` | `1.15×` | Salve de `5` projectiles |
| 4 | **Mortier Gravitationnel** | `150 ◆` | `5.0` | `2.1 / s` | `340` | `1.35×` | Explosion de **Zone** (`60 u`) |
| 5 | **Lance Railgun** | `240 ◆` | `7.0` | `2.7 / s` | `900` | `0.85×` | **Perce ×3** cibles |
| 6 | **Essaim Traqueur** | `195 ◆` | `1.9` | `2.5 / s` | `390` | `0.70×` | `3` micro-missiles **Guidés** (`homingTurnRate: 4.6`) |
| 7 | **Orbe de Singularité** | `340 ◆` | `8.5` | `1.15 / s` | `300` | `0.45×` | **Vortex** (`155 u`) attirant ennemis, débris et tirs avant implosion (`95 u`, perce `99`) |

### 5.2 Les 8 améliorations (`UPGRADE_ORDER`)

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

---

## 6. Ennemis, Sniper & Boss

- **6 classes d'ennemis** (`EnemyType`) :
  1. **Essaimeur** (`swarmer`) — assaut rapide en nuée ;
  2. **Intercepteur** (`interceptor`) — chasseur maniable ;
  3. **Canonnière** (`gunship`) — plate-forme blindée à rafales ;
  4. **Cuirassé** (`dreadnought`) — vaisseau lourd à salves multiples ;
  5. **Sniper** (`sniper`) — tireur longue portée doté d'une phase de verrouillage (`sniperChargeTimer`, `sniperAimAngle`) matérialisée par un faisceau laser de visée ;
  6. **Boss** (`boss`) — commandant lourd (notamment pour les contrats de prime) capable de déployer des sbires (`minionSpawnCooldown`) et affiché avec une **bannière de PV dédiée** (`.boss-banner`) en haut d'écran.
- **IA d'évitement d'astres à 3 couches** (ligne de visée tangentielle, évitement prédictif CPA, autopilote anti-puits gravitationnel) et séparation boid.

---

## 7. Environnement galactique : astéroïdes, trous de ver & power-ups

- **Astéroïdes minables** (`Asteroid`) : corps polygonaux rotatifs soumis à la gravité, existant en variantes standards et riches (`rich`), libérant des débris lors de leur destruction (par les armes du joueur ou les drones orbitaux).
- **Trous de ver appariés** (`Wormhole`) : paires de portails spatiaux (`pairId`) téléportant instantanément le vaisseau d'un secteur à l'autre avec délai de re-traversée (`wormholeCooldown`).
- **Bonus largués (Power-ups)** (`PowerUpPickup`) :
  - `repair` — répare la coque ;
  - `overdrive` — surcharge temporaire de combat (`overdriveTimer`) ;
  - `shield_boost` — sur-bouclier temporaire (`.vital-fill.overshield`) ;
  - `relic` — relique stellaire de grande valeur.

---

## 8. Économie, spécialités de stations, contrats & Hyperdrive ([economy.ts](src/game/economy.ts), [shopModal.ts](src/ui/shopModal.ts))

### 8.1 Spécialités des stations (`STATION_SPECIALTIES`)
Chaque station orbitale possède une spécialité influençant son marché et ses tarifs :

| Spécialité | Libellé | Avantage principal |
| --- | --- | --- |
| `mining` | **Colonie Minière** | Iridium bon marché ; demande en Cœurs Quantiques et Hélium-3 |
| `refinery` | **Raffinerie Orbitale** | Hélium-3 bon marché ; demande en Iridium et Reliques |
| `tech` | **Pôle Technologique** | **`-15%` Améliorations** ; Cœurs Quantiques bon marché |
| `military` | **Bastion Militaire** | **`-15%` Armes** ; demande en Hélium-3 et Cœurs Quantiques |
| `observatory` | **Observatoire Astral** | **Reliques très demandées** ; Cœurs Quantiques bon marché |

### 8.2 Marché Galactique (`COMMODITY_ORDER`)
4 marchandises négociables (soute de base `12`, extensible via *Stabilisateur d'Arrimage*) :
- **Minerai d'Iridium** (`18 ◆` de base)
- **Hélium-3 Raffiné** (`32 ◆` de base)
- **Cœurs Quantiques** (`58 ◆` de base)
- **Relique Stellaire** (`95 ◆` de base)

Chaque ligne du marché affiche stock, quantité en soute, prix d'achat/vente, étiquette de cours (`Bon marché` si ratio `<= 0.78`, `Forte demande` si `>= 1.25`, sinon `Standard`) et les actions `+1`, `Max`, `Vendre 1`, `Tout vendre`.

### 8.3 Contrats dynamiques
Chaque station propose jusqu'à 3 contrats renouvelés (un seul contrat actif à la fois, suivi dans le HUD via `.contract-hud-card`) :
- **Prime** (`bounty`) : détruire un dreadnought/boss nommé près d'une planète ou d'un soleil (`190`–`320 ◆`) ;
- **Courrier** (`delivery`) : livrer des données en s'arrimant à une autre station (`105`–`265 ◆`) ;
- **Analyse stellaire** (`stellar_scan`) : maintenir le vaisseau près d'un soleil (`3.5 s`) ou d'un trou noir (`4.5 s`) pour compléter le scan (`155` ou `240 ◆`).
Compléter un contrat rapporte la prime en `◆` et `+450` points de score.

### 8.4 Saut Hyperdrive
Depuis l'onglet **Contrats & Hyperdrive**, le joueur peut déclencher un saut instantané vers n'importe quelle station découverte ou vers le **Relais longue portée** (station inconnue la plus proche), pour un coût de `15 ◆` (ou **Gratuit** dès le niveau 3 du *Réacteur Solaire*).

---

## 9. Interface, Minimap, Secousses & Textes flottants

- **Minimap interactive** (`.minimap-card`, haut-droite) : bascule entre mode **Radar** local et vue **Galaxie** complète, avec possibilité de placer ou effacer un **Waypoint personnalisé** (`CustomWaypoint`) directement au clic sur le canvas de la minimap.
- **Textes flottants en monde** (`.floating-text-layer` / `.floating-world-text`) : retours visuels immédiats pour les dégâts, collectes de débris, frondes gravitationnelles, contrats et bonus.
- **Secousse caméra** (`pendingShake`) : déclenchée lors des explosions, tirs lourds, impacts, supernovas et sauts Hyperdrive.
- **Agencement HUD sans chevauchement** ([style.css](src/style.css)) :
  - Panneau principal haut-gauche (`292 px`, hauteur bornée à `calc(100vh - 150px)`) ;
  - Barre de capacités bas-gauche (`bottom: 78px`) au-dessus de la barre des 7 armes (`bottom: 38px`) ;
  - Panneau d'arrimage centré (`bottom: 118px`) au-dessus de l'aide clavier ;
  - Minimap haut-droite, alertes tactiques haut-centre et bannière de Boss centrée sous les alertes ;
  - Modale de station à 3 onglets (*Arsenal & Vaisseau*, *Marché Galactique*, *Contrats & Hyperdrive*) de largeur `min(1040px, 100%)`.
