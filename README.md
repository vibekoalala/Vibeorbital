# Vibeorbital — Prototype v0

Prototype de navigation orbitale 2D top-down en **TypeScript + Vite + PixiJS v8**, avec une simulation physique pure TypeScript découplée du rendu.

## Documentation

- [game-design-decisions.md](./game-design-decisions.md) — décisions de game design et analyse complémentaire.
- [PROTOTYPE.md](./PROTOTYPE.md) — spécification technique et fonctionnelle du prototype v0.

## Lancer en local

```bash
npm install
npm run dev
```

Pour vérifier le build de production et les types TypeScript :

```bash
npm run build
```

## Contrôles

| Action | Touche |
| --- | --- |
| Poussée principale | `W` / `↑` |
| Frein / rétropropulsion | `S` / `↓` |
| Rotation | `A` / `D` ou `←` / `→` |
| Basculer mode de `S` (axe arrière / rétro assisté) | `B` |
| Basculer aide au rendez-vous (fantôme d'approche minimale) | `V` |
| Orientations assistées (prograde / rétrograde / cible) | `Q` / `E` / `T` |
| Sélectionner une station cible | Clic gauche ou `Tab` |
| Dézoom tactique fluide | Molette souris |
| Carte orbitale en pause | `M` ou `Espace` |
| Panneau de calibrage (tuning + JSON) | `P` |
| Reset rapide | `R` |
