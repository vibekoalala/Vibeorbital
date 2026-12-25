import type { WeaponId, WeaponSpec } from './types';

/**
 * Ordre d'affichage et de sélection clavier (touches 1-6) des armes du joueur.
 */
export const WEAPON_ORDER: WeaponId[] = [
  'pulse_cannon',
  'scatter_flak',
  'grav_mortar',
  'rail_lance',
  'seeker_swarm',
  'singularity_cannon',
];

/**
 * Caractéristiques individuelles de chaque arme du joueur.
 * Point d'entrée principal pour l'équilibrage de l'arsenal.
 *
 * Unités des champs (`WeaponSpec`) :
 * - `price`            : débris (◆, entier ; 0 = gratuit)
 * - `damage`           : PV par impact (avant multiplicateurs)
 * - `fireRate`         : tirs / seconde (s⁻¹)
 * - `muzzleSpeed`      : unités monde / seconde (u/s)
 * - `gravityScale`     : facteur sans unité (1.0 = gravité normale, 0 = insensible)
 * - `count`            : projectiles par tir (entier)
 * - `spread`           : radians (rad ; cône total en salve ou aléa ±spread/2 en tir unique)
 * - `radius`           : unités monde (u, rayon de collision)
 * - `maxAge`           : secondes (s, durée de vie max)
 * - `pierce`           : nombre de cibles traversées (entier)
 * - `splashRadius`     : unités monde (u ; 0 = pas de zone)
 * - `color`            : couleur hexadécimale RGB (0xRRGGBB)
 * - `homingTurnRate`   : radians / seconde (rad/s, optionnel)
 * - `vortexPullRadius` : unités monde (u, optionnel)
 */
export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pulse_cannon: {
    id: 'pulse_cannon',
    name: 'Canon à Impulsions',
    shortName: 'Impulsion',
    description: 'Tir rapide équilibré qui suit la gravité locale.',
    price: 0, // ◆
    damage: 1, // PV
    fireRate: 4.5, // tirs/s
    muzzleSpeed: 520, // u/s
    gravityScale: 1.0, // × gravité
    count: 1, // projectiles
    spread: 0.01, // rad
    radius: 2.2, // u
    maxAge: 3.6, // s
    pierce: 1, // cibles
    splashRadius: 0, // u
    color: 0x56cfe1, // 0xRRGGBB
  },
  scatter_flak: {
    id: 'scatter_flak',
    name: 'Canon Mitraille',
    shortName: 'Mitraille',
    description: 'Salve de 5 projectiles incurvés pour les hordes.',
    price: 80, // ◆
    damage: 0.65, // PV
    fireRate: 1.8, // tirs/s
    muzzleSpeed: 460, // u/s
    gravityScale: 1.15, // × gravité
    count: 5, // projectiles
    spread: 0.34, // rad
    radius: 2.3, // u
    maxAge: 2.4, // s
    pierce: 1, // cibles
    splashRadius: 0, // u
    color: 0xffbe55, // 0xRRGGBB
  },
  grav_mortar: {
    id: 'grav_mortar',
    name: 'Mortier Gravitationnel',
    shortName: 'Mortier',
    description: 'Obus lourd très courbé avec explosion de zone.',
    price: 150, // ◆
    damage: 5, // PV
    fireRate: 1.05, // tirs/s
    muzzleSpeed: 340, // u/s
    gravityScale: 1.35, // × gravité
    count: 1, // projectiles
    spread: 0.01, // rad
    radius: 4.0, // u
    maxAge: 5.5, // s
    pierce: 1, // cibles
    splashRadius: 60, // u
    color: 0xff6b6b, // 0xRRGGBB
  },
  rail_lance: {
    id: 'rail_lance',
    name: 'Lance Railgun',
    shortName: 'Railgun',
    description: 'Trait hyper-véloce perforant jusqu’à 3 cibles.',
    price: 240, // ◆
    damage: 7, // PV
    fireRate: 1.35, // tirs/s
    muzzleSpeed: 900, // u/s
    gravityScale: 0.85, // × gravité
    count: 1, // projectiles
    spread: 0.0, // rad
    radius: 2.8, // u
    maxAge: 4.5, // s
    pierce: 3, // cibles
    splashRadius: 0, // u
    color: 0xc77dff, // 0xRRGGBB
  },
  seeker_swarm: {
    id: 'seeker_swarm',
    name: 'Essaim Traqueur',
    shortName: 'Traqueurs',
    description: 'Salve de 3 micro-missiles guidés vers les ennemis proches.',
    price: 195, // ◆
    damage: 1.9, // PV
    fireRate: 0.25, // tirs/s
    muzzleSpeed: 390, // u/s
    gravityScale: 0.7, // × gravité
    count: 3, // projectiles
    spread: 0.42, // rad
    radius: 2.4, // u
    maxAge: 2, // s
    pierce: 1, // cibles
    splashRadius: 0, // u
    color: 0x00f5d4, // 0xRRGGBB
    homingTurnRate: 4.6, // rad/s
  },
  singularity_cannon: {
    id: 'singularity_cannon',
    name: 'Orbe de Singularité',
    shortName: 'Singularité',
    description: 'Mini trou noir attirant ennemis, débris et tirs en les broyant au centre avant d’imploser.',
    price: 340, // ◆
    damage: 8.5, // PV
    fireRate: 0.65, // tirs/s
    muzzleSpeed: 215, // u/s
    gravityScale: 0.45, // × gravité
    count: 1, // projectiles
    spread: 0, // rad
    radius: 5.5, // u
    maxAge: 3.5, // s
    pierce: 99, // cibles
    splashRadius: 95, // u
    color: 0x9d4edd, // 0xRRGGBB
    vortexPullRadius: 155, // u
  },
};

/**
 * Paramètres globaux d'équilibrage des armes, projectiles, guidage,
 * zones d'explosion, vortex et modificateurs de tir (upgrades / perks).
 */
export const WEAPON_BALANCE = {
  /** Limites et paramètres généraux des projectiles */
  projectiles: {
    /** Nombre maximal de projectiles actifs simultanément (entier). */
    maxActive: 240,
    /** Décalage de spawn devant le nez du vaisseau (u). */
    spawnNoseOffset: 5,
    /** Gigue angulaire aléatoire ajoutée à chaque projectile d'une salve (rad). */
    multiShotJitter: 0.04,
    /** Longueur du buffer de traînée par défaut (nombre de points). */
    defaultTrailLength: 28,
    /** Longueur du buffer de traînée de l'Orbe de Singularité (nombre de points). */
    singularityTrailLength: 32,
    /** Marge ajoutée au rayon de collision contre les ennemis (u). */
    enemyHitPadding: 2.0,
    /** Marge ajoutée au rayon de collision contre les astéroïdes (u). */
    asteroidHitPadding: 1.5,
    /** Marge ajoutée au rayon de collision des tirs ennemis contre le joueur (u). */
    playerHitPadding: 2.0,
  },

  /** Multiplicateurs issus des améliorations de station liées aux armes */
  upgrades: {
    /** Gain de cadence par niveau d'Overclock (ratio sans unité ; 0.18 = +18% / niv.). */
    overclockFireRatePerLevel: 0.18,
    /** Gain de dégâts par niveau de Surcharge Balistique (ratio sans unité ; 0.2 = +20% / niv.). */
    caliberDamagePerLevel: 0.2,
    /** Gain de vélocité initiale par niveau de Surcharge Balistique (ratio sans unité ; 0.1 = +10% / niv.). */
    caliberMuzzleSpeedPerLevel: 0.1,
  },

  /** Bonus temporaires et modules tactiques (perks) affectant les tirs */
  modifiers: {
    /** Multiplicateur de cadence sous Overdrive (sans unité ; 1.45 = ×1.45). */
    overdriveFireRateMul: 1.45,
    /** Gain de cadence près d'un soleil par niveau de Maîtrise Solaire (ratio sans unité ; 0.25 = +25% / niv.). */
    solarMasteryFireRatePerStack: 0.25,
    /** Dispersion minimale imposée avec Salve Parallèle (rad). */
    multishotMinSpread: 0.14,
    /** Multiplicateur de dégâts unitaires par niveau de Salve Parallèle (sans unité ; 0.88^n). */
    multishotDamagePerStack: 0.88,
    /** Probabilité de coup critique par niveau d'Optique Critique (ratio [0..1] ; 0.2 = +20% / niv.). */
    critChancePerStack: 0.2,
    /** Multiplicateur de dégâts d'un coup critique (sans unité ; 2.0 = ×2). */
    critDamageMul: 2.0,
    /** Couleur d'un projectile critique (hex RGB 0xRRGGBB). */
    critColor: 0xffd166,
    /** Multiplicateur de dégâts appliqué à chaque rebond de Ricochet (sans unité ; 0.75 = -25% / rebond). */
    ricochetDamageMul: 0.75,
    /** Portée de détection de la cible suivante pour Ricochet Guidé (u). */
    ricochetTargetRange: 520,
    /** Durée de base du ralentissement Munitions Cryo (s). */
    cryoBaseDuration: 2.0,
    /** Durée supplémentaire par niveau de Munitions Cryo (s / niv.). */
    cryoDurationPerStack: 0.6,
  },

  /** Paramètres des dégâts de zone (Mortier & implosion de Singularité) */
  splash: {
    /** Perte maximale de dégâts en bord de zone (ratio [0..1] ; 0.55 => 45% des dégâts au bord). */
    edgeFalloff: 0.55,
    /** Perte maximale de dégâts en bord de zone pour l'implosion de Singularité (0.8 => 20% au bord, 100% au centre). */
    singularityEdgeFalloff: 0.8,
    /** Multiplicateur des dégâts de zone appliqués aux astéroïdes (sans unité). */
    asteroidDamageMul: 0.85,
    /** Multiplicateur de dégâts de l'implosion finale de Singularité (sans unité). */
    singularityImplosionDamageMul: 1.15,
    /** Intensité de secousse caméra lors d'une implosion de Singularité (amplitude interne). */
    singularityCameraShake: 8,
  },

  /** Paramètres du guidage des micro-missiles (Essaim Traqueur) */
  homing: {
    /** Portée d'acquisition initiale d'une cible (u). */
    acquireRange: 580,
    /** Portée de maintien d'une cible déjà verrouillée (u). */
    retainRange: 720,
    /** Ratio de distance² pour basculer vers une nouvelle cible plus proche (sans unité, [0..1]). */
    switchTargetDistSqRatio: 0.35,
    /** Vitesse de référence par défaut si `homingSpeed` n'est pas défini (u/s). */
    fallbackBaseSpeed: 390,
    /** Multiplicateur de vitesse de croisière relative à la cible (sans unité). */
    speedBoost: 1.15,
    /** Plafond de vitesse d'approche frontale conservée, en multiple de la vitesse de croisière (sans unité). */
    maxRelSpeedMul: 1.75,
    /** Multiplicateur appliqué à l'accélération maximale de guidage en u/s² (sans unité). */
    accelMul: 1.15,
    /** Constante de temps de convergence du guidage (s). */
    responseTau: 0.12,
    /** Temps d'interception maximal pris en compte dans le calcul de trajectoire (s). */
    maxTimeToGo: 2.2,
    /** Temps d'interception minimal pour éviter les divisions par zéro (s). */
    minTimeToGo: 0.04,
    /** Horizon temporel maximal pour la compensation différentielle de gravité (s). */
    maxGravLeadTime: 1.0,
    /** Plafond du terme de vitesse de compensation gravitationnelle, en ratio de la vitesse de croisière (sans unité). */
    maxGravLeadSpeedRatio: 0.75,
  },

  /** Paramètres du champ d'attraction gravitationnelle (Orbe de Singularité) */
  vortex: {
    /** Distance minimale au carré en dessous de laquelle l'accélération radiale est ignorée (u²). */
    minPullDistSq: 16,
    /** Accélération d'attraction maximale au centre exercée sur les ennemis (u/s²). */
    enemyPullForce: 1350,
    /** Fraction de la force d'attraction conservée en bordure externe du vortex (ratio [0..1]). */
    enemyPullEdgeRatio: 0.3,
    /** Amortissement de vitesse relative vers la vitesse de l'orbe pour capturer les ennemis au centre (s⁻¹). */
    enemyVelocityDamping: 3.4,
    /** Multiplicateur de DPS continu au centre du vortex (par rapport aux dégâts de base, s⁻¹). */
    centerDamageRateMul: 1.85,
    /** Multiplicateur de DPS continu en bordure externe du vortex (par rapport aux dégâts de base, s⁻¹). */
    edgeDamageRateMul: 0.12,
    /** Exposant de concentration des dégâts vers le centre (2.0 = montée quadratique vers le cœur). */
    damageFalloffExponent: 2.0,
    /** Multiplicateur des dégâts continus du vortex appliqués aux astéroïdes (sans unité). */
    asteroidDamageMul: 0.7,
    /** Accélération d'attraction maximale au centre exercée sur les astéroïdes (u/s²). */
    asteroidPullForce: 1050,
    /** Accélération d'attraction exercée sur les débris (u/s²). */
    debrisPullForce: 680,
    /** Accélération d'attraction exercée sur les projectiles ennemis (u/s²). */
    enemyProjectilePullForce: 720,
    /** Rayon au cœur du vortex dans lequel les projectiles ennemis sont absorbés (u). */
    consumeEnemyProjectileRadius: 24,
  },
} as const;
