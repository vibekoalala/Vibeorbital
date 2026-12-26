# Consignes du projet

À chaque intervention sur ce dépôt :

1. **Tests**
   - Créer ou mettre à jour les tests correspondants à chaque modification (quand applicable).
   - Lancer les tests ciblés pendant l'itération, puis la suite complète avant de conclure.

2. **Documentation ([`SPEC.md`](SPEC.md) & `docs/spec/`)**
   - [`SPEC.md`](SPEC.md) est un **index compact** pointant vers les fiches détaillées dans `docs/spec/`.
   - Lire et mettre à jour **uniquement** la fiche `docs/spec/*.md` concernée dès qu'une fonctionnalité, un comportement ou une décision d'architecture change.

3. **Git**
   - Créer un commit clair (sans `push`) après chaque modification importante, ou en fin de session.

## Carte rapide du dépôt

| Dossier | Rôle & fichiers clés |
| --- | --- |
| `src/main.ts` | Point d'entrée, boucle principale et orchestration des contrôleurs |
| `src/core/` | Utilitaires sans dépendance métier : `math.ts`, `effects.ts`, `audio.ts` (`AudioSink`), `context.ts` (`StepContext`, `Rng`), `rng.ts` (`SeededRng`) |
| `src/simulation/` | Physique N-corps Velocity-Verlet : `constants.ts`, `physics.ts`, `collisions.ts`, `prediction.ts`, `initialState.ts`, `body.ts` |
| `src/game/` | Logique métier & config (`types.ts`, `gameWorld.ts`, `catalog.ts`, `snapshot.ts`) : combat (`ship.ts`, `abilities.ts`, `weapons.ts`, `weaponConfig.ts`, `enemies.ts`, `enemyConfig.ts`, `enemyFactory.ts`, `enemySpawning.ts`, `enemyNavigation.ts`, `enemyRewards.ts`, `drones.ts`, `projectileUtils.ts`), économie (`stations.ts`, `trade.ts`, `contracts.ts`, `hyperdrive.ts`), monde (`asteroids.ts`, `debris.ts`, `wormholes.ts`, `powerups.ts`, `progression.ts`, `feedback.ts`), roguelite (`rogueliteConfig.ts`, `metaProfile.ts`, `perks.ts`), outils (`debugTools.ts`, `balanceStats.ts`) |
| `src/render/` | Rendu PixiJS v8 : `sceneRenderer.ts` (façade), `bodySpriteLayer.ts`, `trajectoryRenderer.ts`, `entityRenderer.ts`, `playerShipRenderer.ts`, `blackHoleVisual.ts`, `vfxRenderer.ts`, `tacticalOverlayRenderer.ts`, `floatingTextOverlay.ts`, `starfield.ts`, `camera.ts`, `cameraState.ts`, `arc.ts` |
| `src/ui/` | Contrôleurs DOM/Canvas : `hud.ts` (+ `hud/actionBars.ts`, `hud/overlays.ts`), `shopModal.ts` (+ `shop/arsenalTab.ts`, `shop/marketTab.ts`, `shop/contractsTab.ts`), `homeModal.ts`, `perkModal.ts`, `gameOverModal.ts`, `minimap.ts`, `perfOverlay.ts`, `debugModal.ts`, `balanceModal.ts`, `touchControls.ts`, `shipSkinPreview.ts`, `fullscreen.ts`, `dom.ts`, `format.ts` |
| `src/styles/` | Feuilles CSS modulaires importées par `src/style.css` (`tokens`, `base`, `hud`, `minimap`, `shop`, `home`, `modals`, `perf`, `touch`, `debug`, `balance`) |
| `src/audio/` | Web Audio procédural : `soundEngine.ts` (SFX), `musicEngine.ts` (musique adaptative) |
| `src/app/` | Entrées & persistance de run : `inputController.ts`, `runRecords.ts`, `runSave.ts` |
| `src/perf/` | Moniteur de performances `F3` (`perfMonitor.ts`) |
| `tests/` | Tests `node --test` (`tests/*.test.ts`, loader `tests/ts-loader.mjs`, helpers `tests/helpers/fixtures.ts` & `headlessRunner.ts`) |
| `docs/spec/` | Fiches de spécification détaillées indexées par [`SPEC.md`](SPEC.md) |

## Commandes

- Dev : `npm run dev`
- Build & typecheck : `npm run build` (`tsc --noEmit && vite build`)
- Tous les tests : `npm test`
- Un test ciblé : `node --import ./tests/ts-loader.mjs --test tests/<nom>.test.ts`

## Économie de contexte

- Éviter de charger tous les fichiers de `docs/spec/` ou `src/` d'un coup : partir de [`SPEC.md`](SPEC.md) et de cette carte pour lire uniquement les sections et fichiers utiles à la tâche.
- Privilégier les tests ciblés pendant les itérations pour limiter la taille des logs.
