# Vibeorbital — Spécification du projet (Index)

> **État documenté** : jeu spatial roguelite d'exploration, de combat orbital, de commerce interstellaire et de survie bâti sur une simulation galactique N-corps temps réel.
>
> Pour limiter le contexte chargé à chaque session, les détails sont découpés par domaine dans `docs/spec/`. Consulter uniquement la fiche concernée.

---

## Index des spécifications détaillées

| Fiche | Contenu |
| --- | --- |
| [`docs/spec/roguelite.md`](docs/spec/roguelite.md) | Sections 3–4 : écran d'accueil, 4 classes de vaisseaux, 5 skins du Hangar, 3 secteurs de difficulté, Éclats Quantiques (`✦`), Atelier méta (8 améliorations), XP/niveaux et 16 modules tactiques (perks) |
| [`docs/spec/combat.md`](docs/spec/combat.md) | Sections 5–7 : modes Survie/Invincible, records, ennemis/élites/affixes/menace, résolution capteur, extraction volontaire, vol/prédiction/frondes/rebond solaire, capacités (Warp Dash, EMP Nova), 6 armes et 11 améliorations |
| [`docs/spec/world-economy.md`](docs/spec/world-economy.md) | Sections 8–9 : départ en bordure, astéroïdes, trous de ver, power-ups, 5 spécialités de stations, marché (4 marchandises), contrats dynamiques, Hyperdrive et carte galactique |
| [`docs/spec/ui-audio-tools.md`](docs/spec/ui-audio-tools.md) | Section 10 & outils : minimap, textes flottants, secousses, parallaxe stellaire, agencement HUD/modales, moniteur `F3`, contrôles tactiles mobiles, écran de debug (seed, snapshots JSON), laboratoire DPS/TTK (`#balance`) et musique générative adaptative |
| [`docs/spec/architecture.md`](docs/spec/architecture.md) | Section 11 : architecture interne, RNG déterministe (`SeededRng`), snapshots JSON, sauvegarde auto (`runSave.ts`), harnais headless & invariants, et découpage des modules (`src/core/`, `src/simulation/`, `src/game/`, `src/render/`, `src/ui/`, `src/audio/`, `src/app/`) |

---

## 1. Vue d'ensemble

**Vibeorbital** est une application web 2D écrite en **TypeScript**, propulsée par **PixiJS v8** (`^8.24.0`) et **Vite** (`^8.4.5`).

Le joueur pilote un vaisseau spatial au sein d'une galaxie vivante régie par la gravitation newtonienne N-corps (trou noir central, soleils, planètes, lunes). La trajectoire future du vaisseau et celle des projectiles sont soumises à cette gravité. L'édition **Roguelite Galactique** combine méta-progression persistante (`✦`, 4 classes de vaisseaux, 5 skins, 3 secteurs, Atelier à 8 améliorations), progression en run (XP, 16 perks, 6 armes, 11 améliorations, élites/affixes, événements galactiques, extraction volontaire), économie/exploration (5 spécialités de stations, 4 marchandises, contrats, Hyperdrive, astéroïdes, trous de ver, power-ups) et audio procédural Web Audio (SFX + musique adaptative).

---

## 2. Stack technique & commandes

- **Langage** : TypeScript (`strict`, `noUnusedLocals`, `noUnusedParameters`, cible `ES2022`)
- **Rendu** : PixiJS v8 (`^8.24.0`)
- **Audio** : Web Audio API procédurale (zéro asset audio externe)
- **Bundler / Dev server** : Vite (`^8.4.5`)
- **Scripts** ([package.json](package.json)) :
  - `npm run dev` — lance le serveur de développement Vite
  - `npm run build` — vérifie les types (`tsc --noEmit`) et génère le bundle dans `dist/`
  - `npm run preview` — prévisualise le build de production
  - `npm test` — exécute la suite de tests automatisés (`node --test`)
