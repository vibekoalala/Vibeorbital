# Vibeorbital — Roguelite, Accueil, Méta-progression & Perks

> Retour à l'index : [`SPEC.md`](../../SPEC.md)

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
