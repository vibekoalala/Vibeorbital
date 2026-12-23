import type { EliteAffix, EnemyType } from './types';

/**
 * Caractéristiques individuelles d'une classe d'ennemi.
 */
export interface EnemyClassSpec {
  type: EnemyType;
  label: string;
  /** Rayon de collision du vaisseau ennemi (u). */
  radius: number;
  /** Points de vie de base avant difficulté, menace et affixe élite (PV). */
  hp: number;
  /** Accélération de propulsion de base (u/s²). */
  thrust: number;
  /** Vitesse relative maximale de poursuite (u/s). */
  maxRelSpeed: number;
  /** Distance d'engagement privilégiée autour du joueur (u). */
  standOffDistance: number;
  /** Dégâts infligés au joueur en cas de collision directe (PV). */
  ramDamage: number;
  /** Valeur totale des débris largués à la destruction (◆). */
  debrisValue: number;
  /** Nombre de fragments de débris largués (entier). */
  debrisCount: number;
  /** Expérience de base octroyée à la destruction (XP). */
  xpValue: number;
  /** Score de base octroyé à la destruction (pts). */
  scoreValue: number;
  /** Couleur principale de la coque (hex RGB 0xRRGGBB). */
  color: number;
  /** Intervalle de base entre deux tirs (s ; 0 = n'a pas d'arme). */
  fireCooldown: number;
  /** Portée maximale de tir (u ; 0 = n'a pas d'arme). */
  fireRange: number;
  /** Vitesse initiale des projectiles tirés (u/s ; 0 = n'a pas d'arme). */
  boltSpeed: number;
  /** Dégâts par projectile tiré (PV ; 0 = n'a pas d'arme). */
  boltDamage: number;
  /** Rayon de collision des projectiles tirés (u ; 0 = n'a pas d'arme). */
  boltRadius: number;
  /** Couleur des projectiles tirés (hex RGB 0xRRGGBB). */
  boltColor: number;
  /** Nombre de projectiles par salve (entier ; 0 = n'a pas d'arme). */
  burstCount: number;
  /** Dispersion angulaire de la salve (rad). */
  spread: number;
}

/**
 * Ordre canonique des 6 classes d'ennemis.
 */
export const ENEMY_ORDER: EnemyType[] = [
  'swarmer',
  'interceptor',
  'gunship',
  'dreadnought',
  'sniper',
  'boss',
];

/**
 * Liste des affixes élites tirables aléatoirement.
 */
export const ELITE_AFFIXES: EliteAffix[] = ['berserk', 'shielded', 'splitter'];

/**
 * Caractéristiques individuelles de chaque classe d'ennemi.
 * Point d'entrée principal pour l'équilibrage du bestiaire.
 */
export const ENEMY_SPECS: Record<EnemyType, EnemyClassSpec> = {
  swarmer: {
    type: 'swarmer',
    label: 'Essaimeur',
    radius: 4.0, // u
    hp: 2, // PV
    thrust: 210, // u/s²
    maxRelSpeed: 165, // u/s
    standOffDistance: 145, // u
    ramDamage: 12, // PV
    debrisValue: 7, // ◆
    debrisCount: 2, // fragments
    xpValue: 12, // XP
    scoreValue: 30, // pts
    color: 0xff595e, // 0xRRGGBB
    fireCooldown: 3.2, // s
    fireRange: 340, // u
    boltSpeed: 215, // u/s
    boltDamage: 3, // PV
    boltRadius: 2.0, // u
    boltColor: 0xff6b6b, // 0xRRGGBB
    burstCount: 1, // projectile
    spread: 0.14, // rad
  },
  interceptor: {
    type: 'interceptor',
    label: 'Intercepteur',
    radius: 6.2, // u
    hp: 4, // PV
    thrust: 230, // u/s²
    maxRelSpeed: 195, // u/s
    standOffDistance: 185, // u
    ramDamage: 15, // PV
    debrisValue: 16, // ◆
    debrisCount: 3, // fragments
    xpValue: 22, // XP
    scoreValue: 60, // pts
    color: 0xff924c, // 0xRRGGBB
    fireCooldown: 2.0, // s
    fireRange: 460, // u
    boltSpeed: 250, // u/s
    boltDamage: 8, // PV
    boltRadius: 2.6, // u
    boltColor: 0xff7b29, // 0xRRGGBB
    burstCount: 1, // projectile
    spread: 0.04, // rad
  },
  gunship: {
    type: 'gunship',
    label: 'Canonnière',
    radius: 9.5, // u
    hp: 10, // PV
    thrust: 155, // u/s²
    maxRelSpeed: 140, // u/s
    standOffDistance: 220, // u
    ramDamage: 15, // PV
    debrisValue: 36, // ◆
    debrisCount: 5, // fragments
    xpValue: 38, // XP
    scoreValue: 110, // pts
    color: 0xffca3a, // 0xRRGGBB
    fireCooldown: 2.4, // s
    fireRange: 540, // u
    boltSpeed: 230, // u/s
    boltDamage: 11, // PV
    boltRadius: 2.6, // u
    boltColor: 0xff7b29, // 0xRRGGBB
    burstCount: 2, // projectiles
    spread: 0.14, // rad
  },
  dreadnought: {
    type: 'dreadnought',
    label: 'Cuirassé',
    radius: 15.0, // u
    hp: 25, // PV
    thrust: 110, // u/s²
    maxRelSpeed: 100, // u/s
    standOffDistance: 280, // u
    ramDamage: 22, // PV
    debrisValue: 85, // ◆
    debrisCount: 9, // fragments
    xpValue: 75, // XP
    scoreValue: 220, // pts
    color: 0xd90429, // 0xRRGGBB
    fireCooldown: 2.8, // s
    fireRange: 600, // u
    boltSpeed: 210, // u/s
    boltDamage: 15, // PV
    boltRadius: 2.6, // u
    boltColor: 0xff4d6d, // 0xRRGGBB
    burstCount: 3, // projectiles
    spread: 0.28, // rad
  },
  sniper: {
    type: 'sniper',
    label: 'Frégate Sniper',
    radius: 7.4, // u
    hp: 7, // PV
    thrust: 175, // u/s²
    maxRelSpeed: 165, // u/s
    standOffDistance: 430, // u
    ramDamage: 15, // PV
    debrisValue: 28, // ◆
    debrisCount: 4, // fragments
    xpValue: 32, // XP
    scoreValue: 95, // pts
    color: 0xf72585, // 0xRRGGBB
    fireCooldown: 3.6, // s
    fireRange: 680, // u
    boltSpeed: 640, // u/s
    boltDamage: 24, // PV
    boltRadius: 3.1, // u
    boltColor: 0xf72585, // 0xRRGGBB
    burstCount: 1, // projectile
    spread: 0.0, // rad
  },
  boss: {
    type: 'boss',
    label: 'Léviathan Pirate',
    radius: 23.0, // u
    hp: 115, // PV
    thrust: 105, // u/s²
    maxRelSpeed: 95, // u/s
    standOffDistance: 310, // u
    ramDamage: 28, // PV
    debrisValue: 220, // ◆
    debrisCount: 16, // fragments
    xpValue: 240, // XP
    scoreValue: 800, // pts
    color: 0x9d4edd, // 0xRRGGBB
    fireCooldown: 2.5, // s
    fireRange: 660, // u
    boltSpeed: 245, // u/s
    boltDamage: 18, // PV
    boltRadius: 3.6, // u
    boltColor: 0xc77dff, // 0xRRGGBB
    burstCount: 5, // projectiles
    spread: 0.56, // rad
  },
};

/**
 * Paramètres globaux d'équilibrage des ennemis : plafonds, élites,
 * apparitions, aggro, tirs, navigation orbitale et esquive.
 */
export const ENEMY_BALANCE = {
  /** Plafonds de population et distances de despawn */
  limits: {
    /** Nombre maximal de poursuivants actifs simultanément (entier). */
    maxActivePursuers: 24,
    /** Nombre maximal total d'ennemis dans la galaxie (entier). */
    maxTotalEnemies: 95,
    /** Distance au joueur au-delà de laquelle un poursuivant actif despawn (u). */
    pursuerDespawnDist: 4_500,
    /** Distance au joueur au-delà de laquelle un poursuivant désengagé despawn (u). */
    disengagedPursuerDespawnDist: 2_800,
    /** Rayon de vérification d'autres poursuivants avant d'afficher « Patrouille semée » (u). */
    disengagedAlertCheckRadius: 2_000,
  },

  /** Multiplicateurs et comportements des ennemis Élites */
  elites: {
    /** Multiplicateur de PV des ennemis élites (sans unité). */
    hpMul: 1.75,
    /** Multiplicateur de rayon des ennemis élites (sans unité). */
    radiusMul: 1.15,
    /** Multiplicateur d'XP octroyée par un ennemi élite (sans unité). */
    xpMul: 1.8,
    /** Multiplicateur de score octroyé par un ennemi élite (sans unité). */
    scoreMul: 1.6,
    /** Multiplicateur de débris largués par un ennemi élite (sans unité). */
    debrisMul: 2.0,
    /** Multiplicateur de vitesse de recharge de tir sous affixe `berserk` (sans unité). */
    berserkCooldownRateMul: 1.33,
    /** Multiplicateur de poussée et vitesse sous affixe `berserk` (sans unité). */
    berserkSpeedMul: 1.3,
    /** Régénération continue de PV sous affixe `shielded` (PV/s). */
    shieldedHpRegenRate: 2.0,
    /** Nombre d'Essaimeurs libérés à la mort d'un élite `splitter` (entier). */
    splitterChildCount: 2,
    /** Décalage radial d'apparition des enfants `splitter` (u). */
    splitterSpawnOffset: 8,
    /** Impulsion initiale d'éjection des enfants `splitter` (u/s). */
    splitterLaunchSpeed: 75,
  },

  /** Mise à l'échelle par niveau de menace et statuts */
  scaling: {
    /** Poids du niveau de menace sur les PV des gardiens (sans unité ; 1 + (threat - 1) * 0.5). */
    guardianThreatHpWeight: 0.5,
    /** Multiplicateur de vitesse/poussée sous ralentissement Cryo (sans unité ; 0.68 = -32%). */
    cryoSlowSpeedMul: 0.68,
  },

  /** Paramètres d'apparition (vagues, gardiens, boss) */
  spawning: {
    /** Durée de base entre deux vagues de poursuivants avant facteur de difficulté (s). */
    waveBaseInterval: 15,
    /** Amplitude aléatoire ajoutée à l'intervalle entre vagues (s). */
    waveRandomInterval: 8,
    /** Probabilité qu'une vague soit une horde d'Essaimeurs (ratio [0..1]). */
    hordeWaveChance: 0.45,
    /** Nombre minimal d'Essaimeurs par horde (entier). */
    hordeBaseSwarmers: 5,
    /** Nombre maximal d'Essaimeurs aléatoires ajoutés à une horde (entier, borne exclusive). */
    hordeExtraSwarmersMax: 4,
    /** Probabilité qu'une horde soit accompagnée d'un chef d'escadrille (ratio [0..1]). */
    hordeLeaderChance: 0.65,
    /** Éliminations minimales du joueur avant qu'une Canonnière puisse mener une horde (entier). */
    hordeLeaderGunshipMinKills: 10,
    /** Éliminations minimales du joueur avant qu'un Cuirassé apparaisse en patrouille solo (entier). */
    soloDreadnoughtMinKills: 8,
    /** Distance minimale d'apparition d'une escadrille par rapport au joueur (u). */
    squadSpawnDistMin: 1_450,
    /** Plage aléatoire ajoutée à la distance d'apparition d'une escadrille (u). */
    squadSpawnDistRange: 550,
    /** Distance de repli si aucun point dégagé n'est trouvé (u). */
    squadSpawnFallbackDist: 1_700,
    /** Dispersion spatiale d'apparition des membres d'une escadrille (u). */
    squadSpawnJitter: 140,
    /** Vitesse initiale d'approche vers le joueur lors du spawn (u/s). */
    squadClosingSpeed: 70,
    /** Dispersion angulaire de la direction d'approche initiale (rad). */
    squadApproachJitter: 0.24,
    /** Probabilité qu'un soleil hors système de départ héberge un Boss gardien (ratio [0..1]). */
    guardianSunBossChance: 0.3,
    /** Probabilité qu'un soleil héberge une patrouille lourde gardienne (ratio [0..1]). */
    guardianSunPatrolChance: 0.45,
    /** Probabilité que cette patrouille solaire soit un Cuirassé plutôt qu'une Canonnière (ratio [0..1]). */
    guardianSunDreadnoughtChance: 0.35,
    /** Probabilité de présence de gardiens autour d'une planète avec station (ratio [0..1]). */
    guardianStationPlanetChance: 0.14,
    /** Probabilité de présence de gardiens autour d'une planète sans station (ratio [0..1]). */
    guardianPlanetChance: 0.34,
    /** Intervalle de déploiement de sbires par un Boss (s). */
    bossMinionSpawnInterval: 7.5,
    /** Nombre de sbires déployés par cycle de Boss (entier). */
    bossMinionSpawnCount: 2,
    /** Distance maximale au joueur pour qu'un Boss déploie des sbires (u). */
    bossMinionSpawnRange: 1_050,
    /** Décalage radial d'apparition des sbires autour du Boss (u). */
    bossMinionSpawnOffset: 14,
    /** Vitesse d'éjection initiale des sbires d'un Boss (u/s). */
    bossMinionLaunchSpeed: 65,
  },

  /** Résolution progressive des capteurs (tache radar floue -> vaisseau net) */
  detection: {
    /** Distance en dessous de laquelle l'ennemi devient net très rapidement (u ; > portée armes et > radar local). */
    sharpDistance: 1_250,
    /** Distance à partir de laquelle la résolution atteint sa vitesse minimale (u). */
    farDistance: 2_600,
    /** Distance maximale à laquelle les capteurs commencent à analyser un contact (u). */
    maxScanDistance: 3_200,
    /** Vitesse de résolution capteur à/sous sharpDistance (s⁻¹ ; ~0.45 s de 0 à 1). */
    nearResolveRate: 2.2,
    /** Vitesse minimale de résolution capteur à longue distance (s⁻¹ ; ~11 s de 0 à 1). */
    farResolveRate: 0.09,
    /** Seuil de netteté à partir duquel la silhouette réelle du vaisseau commence à apparaître ([0..1]). */
    hullRevealThreshold: 0.35,
    /** Seuil de netteté à partir duquel les détails tactiques (PV, affixe élite, laser, chevrons) apparaissent ([0..1]). */
    detailRevealThreshold: 0.65,
    /** Couleur neutre de la signature radar floue avant identification (0xRRGGBB). */
    neutralSignatureColor: 0xff8c42,
  },

  /** Détection, poursuite et désengagement (aggro) */
  aggro: {
    /** Rayon d'alerte par défaut d'un ennemi (u). */
    defaultAlertRadius: 500,
    /** Rayon d'alerte d'un gardien dont l'astre d'ancrage a disparu (u). */
    orphanGuardianAlertRadius: 950,
    /** Distance maximale de son astre au-delà de laquelle un gardien décroche (u). */
    guardianMaxAnchorDist: 1_700,
    /** Distance minimale au joueur requise pour qu'un gardien éloigné de son astre décroche (u). */
    guardianDisengagePlayerDist: 1_100,
    /** Distance au joueur déclenchant le timer de fuite d'un gardien (u). */
    guardianFleePlayerDist: 1_050,
    /** Durée de fuite continue avant qu'un gardien ne décroche (s). */
    guardianFleeDuration: 2.0,
    /** Distance au joueur déclenchant le timer de fuite d'un poursuivant (u). */
    pursuerFleePlayerDist: 1_250,
    /** Distance au joueur déclenchant le décrochage d'un poursuivant même sans fuite rapide (u). */
    pursuerForceDisengageDist: 2_200,
    /** Durée de fuite continue avant qu'un poursuivant ne décroche (s). */
    pursuerFleeDuration: 2.2,
    /** Distance au joueur à laquelle un poursuivant désengagé repasse en alerte (u). */
    pursuerReengageDist: 650,
    /** Vitesse d'éloignement du joueur considérée comme une fuite (u/s). */
    fleeOpeningSpeedThreshold: 95,
    /** Vitesse de décroissance du timer de fuite quand le joueur ne s'éloigne plus (s/s). */
    fleeTimerDecayRate: 1.5,
  },

  /** Paramètres de tir, verrouillage Sniper et collisions */
  combat: {
    /** Durée de verrouillage laser du Sniper avant tir (s). */
    sniperChargeDuration: 0.85,
    /** Vitesse de suivi angulaire du laser Sniper pendant la charge (s⁻¹). */
    sniperTrackRate: 4.5,
    /** Multiplicateur de gravité des tirs de Sniper (sans unité). */
    sniperBoltGravityScale: 0.45,
    /** Durée de vie maximale d'un tir de Sniper (s). */
    sniperBoltMaxAge: 2.6,
    /** Longueur du buffer de traînée d'un tir de Sniper (nombre de points). */
    sniperBoltTrailLength: 26,
    /** Décalage de spawn devant le nez du Sniper (u). */
    sniperSpawnOffset: 4,
    /** Multiplicateur de gravité des tirs ennemis standards (sans unité). */
    standardBoltGravityScale: 1.0,
    /** Durée de vie maximale d'un tir ennemi standard (s). */
    standardBoltMaxAge: 3.4,
    /** Longueur du buffer de traînée d'un tir ennemi standard (nombre de points). */
    standardBoltTrailLength: 20,
    /** Décalage de spawn devant le nez d'un ennemi standard (u). */
    standardSpawnOffset: 3,
    /** Horizon maximal d'anticipation de tir (lead) sur le joueur (s). */
    maxLeadTime: 0.7,
    /** Marge ajoutée au rayon d'un astre pour bloquer la ligne de tir ennemie (u). */
    lineOfFireBodyPadding: 2.5,
    /** Marge de séparation lors d'une collision ennemi-joueur (u). */
    ramBouncePadding: 2,
    /** Impulsion de rebond subie par l'ennemi après collision avec le joueur (u/s). */
    ramKnockbackSpeed: 160,
    /** Distance maximale au joueur pour qu'un ennemi écrasé sur un astre largue des débris (u). */
    crashDebrisDropMaxPlayerDist: 900,
  },

  /** Navigation IA, séparation boid et évitement d'astres */
  navigation: {
    /** Gain proportionnel du contrôleur de vitesse en orbite calme (s⁻¹). */
    idlePdGain: 5.2,
    /** Gain proportionnel du contrôleur de vitesse en combat (s⁻¹). */
    combatPdGain: 3.4,
    /** Marge de séparation boid entre deux ennemis (u). */
    separationPadding: 14,
    /** Accélération maximale de répulsion boid entre ennemis (u/s²). */
    separationAccel: 165,
    /** Marge de sécurité autour d'un trou noir (u). */
    clearanceMarginBlackHole: 140,
    /** Marge de sécurité autour d'un soleil (u). */
    clearanceMarginSun: 70,
    /** Marge de sécurité autour d'une planète (u). */
    clearanceMarginPlanet: 24,
    /** Marge de sécurité autour d'une lune (u). */
    clearanceMarginMoon: 16,
    /** Horizon de prédiction CPA autour d'un trou noir (s). */
    lookaheadBlackHole: 4.2,
    /** Horizon de prédiction CPA autour d'un soleil (s). */
    lookaheadSun: 3.2,
    /** Horizon de prédiction CPA autour d'une planète (s). */
    lookaheadPlanet: 2.2,
    /** Horizon de prédiction CPA autour d'une lune (s). */
    lookaheadMoon: 1.6,
  },

  /** Esquive de projectiles des ennemis légers (Essaimeur & Intercepteur) */
  dodge: {
    /** Portée de détection des projectiles du joueur pour l'esquive (u). */
    scanRange: 240,
    /** Temps minimal avant impact pour déclencher une esquive (s). */
    minTimeToImpact: 0.05,
    /** Temps maximal avant impact pour déclencher une esquive (s). */
    maxTimeToImpact: 0.55,
    /** Marge de proximité de passage déclenchant l'esquive (u). */
    missMargin: 26,
    /** Probabilité d'esquive d'un Essaimeur (ratio [0..1]). */
    swarmerChance: 0.55,
    /** Probabilité d'esquive d'un Intercepteur (ratio [0..1]). */
    interceptorChance: 0.45,
    /** Durée de l'impulsion d'esquive latérale (s). */
    duration: 0.26,
    /** Fraction de la poussée utilisée pendant l'esquive (sans unité). */
    thrustMul: 0.72,
    /** Temps de recharge minimal après une esquive réussie (s). */
    cooldownBase: 1.7,
    /** Amplitude aléatoire ajoutée au temps de recharge d'esquive (s). */
    cooldownRandom: 1.1,
    /** Temps de recharge court après un jet d'esquive raté (s). */
    missRollCooldown: 0.5,
  },
} as const;

/** Durée de charge laser du Sniper (s), alias pratique de `ENEMY_BALANCE.combat.sniperChargeDuration`. */
export const SNIPER_CHARGE_DURATION = ENEMY_BALANCE.combat.sniperChargeDuration;
