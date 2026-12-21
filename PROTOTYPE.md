# Spécification du prototype v0 — Navigation orbitale

Ce document consigne les décisions techniques et fonctionnelles validées pour le premier prototype jouable, en complément de [game-design-decisions.md](./game-design-decisions.md).

## Objectif du prototype v0

Valider empiriquement, manette clavier/souris en main :
1. Les sensations de pilotage orbital (`W/S/A/D`, rapport poussée / gravité, absence de friction).
2. La gravité `1/r²` sur rails déterministes (orbites basses, frondes gravitationnelles, effet Oberth).
3. L'échelle du système solaire et la durée/lisibilité des trajets.
4. La qualité de la prédiction de trajectoire et des aides au rendez-vous.
5. La boucle simple de réserve propulsive (recharge solaire dépendante de la distance et des cônes d'ombre) et de docking.

## Stack technique

- **Langage :** TypeScript
- **Bundler / dev server :** Vite
- **Rendu 2D :** PixiJS v8 (WebGL/WebGPU, HiDPI, zoom fluide)
- **Simulation :** TypeScript pur, **strictement découplé du rendu** (pas de dépendance PixiJS dans le cœur physique).
  - Pas de temps fixe (fixed timestep) pour une physique reproductible.
  - Intégration symplectique ou RK4 (à trancher à l'implémentation selon la stabilité sur les orbites basses et la prédiction).

## Architecture cible (proposition)

```text
orbital-proto/
├── PROTOTYPE.md
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── src/
    ├── sim/              # Cœur physique pur TS (sans PixiJS)
    │   ├── types.ts      # Types état du monde, astres, vaisseau, config, télémétrie
    │   ├── config.ts     # Constantes et presets par défaut (JSON-sérialisables)
    │   ├── rails.ts      # Positions déterministes des astres, lunes, stations, points de Lagrange
    │   ├── gravity.ts    # Somme gravitationnelle 1/r², détection de collision et cônes d'ombre
    │   ├── predict.ts    # Prédiction déterministe sans poussée + approche minimale cible
    │   └── world.ts      # Mise à jour à pas fixe, poussée, réserve, docking, télémétrie
    ├── input/
    │   └── controller.ts # Clavier/souris, modes de freinage S, orientations assistées
    ├── render/           # Couche PixiJS v8
    │   ├── camera.ts     # Caméra fixe non rotative, suivi du vaisseau, dézoom tactique fluide
    │   ├── scene.ts      # Étoile, planètes, lunes, orbites, cônes d'ombre, stations, vaisseau
    │   └── overlay.ts    # Courbe prédite, marqueur fantôme, vecteurs vitesse / vitesse relative
    ├── ui/               # HUD léger HTML/CSS par-dessus le canvas
    │   ├── hud.ts        # Réserve, recharge solaire, vitesse relative, pause, toggles A/B
    │   └── tuning.ts     # Panneau repliable de calibrage + import/export/copie JSON
    └── main.ts           # Point d'entrée, boucle d'animation, câblage sim ↔ render ↔ ui
```

## Périmètre fonctionnel v0

### Inclus
- Vaisseau joueur soumis à la somme des forces gravitationnelles en `1/r²` des astres majeurs.
- Astres majeurs sur orbites circulaires déterministes sur rails (phases initiales variables via seed).
- Réserve propulsive unique :
  - Consommée par la propulsion principale (`W` / `S`).
  - Recharge solaire continue, croissante près de l'étoile, réduite ou coupée dans les cônes d'ombre planétaires (avec un minimum de survie garanti à réserve vide).
  - Rotation du vaisseau toujours disponible même à réserve vide.
- Docking simple sur les stations :
  - Zone de docking autour de chaque station, validée si la vitesse relative est sous un seuil paramétrable.
  - Recharge gratuite complète de la réserve propulsive à l'amarrage.
- Collisions :
  - Collision mortelle avec l'étoile ou une planète (reset rapide / écran de fin minimal).
  - Les rayons de collision des planètes restent compacts par rapport à leur masse effective afin d'ouvrir un couloir d'orbite basse jouable.
- Prédiction de trajectoire continue :
  - Utilise exactement le même modèle gravitationnel que la simulation.
  - Suppose aucune poussée future.
  - Tient compte du mouvement des astres majeurs sur rails.
  - S'arrête à la première collision prévue.

### Exclus du v0
- Combat, ennemis, boss, armes et projectiles.
- Astéroïdes, minage, fragments de glace ou de métal.
- Économie, achats d'améliorations, réparations, méta-progression.
- Génération procédurale des activités secondaires.
- Atmosphère, traînée, échauffement, orbites elliptiques.
- Prise en charge manette.
- Accélération temporelle de gameplay (hors éventuel besoin de debug ultérieur).

## Système solaire de test

Système compact conçu à la main, avec phases initiales aléatoires ou fixées par seed :
- **1 étoile** centrale (puits de gravité principal, halo visuel).
- **4 planètes** sur orbites circulaires distinctes :
  - Planète intérieure (proche de l'étoile, vitesse orbitale élevée, fort flux solaire, idéale pour tester l'effet Oberth et le risque d'ombre/chaleur).
  - Planète médiane A (zone de départ sûre, avec 1 lune).
  - Planète médiane B (avec 1 lune, offre un bon point d'appui pour les frondes gravitationnelles).
  - Planète extérieure (éloignée, faible flux solaire, long transfert).
- **2 lunes** (chacune rattachée à une planète médiane).
- **4 à 5 stations / balises de test** sur rails :
  - Station de départ en orbite autour de la planète médiane A.
  - Station solaire / intérieure (proche de l'étoile ou de la planète intérieure).
  - Station lunaire (liée à une lune).
  - Station sur point de Lagrange (pour tester un rail non-planétaire).
  - Station / balise lointaine (orbite autour de la planète extérieure, cible de long transfert).

## Contrôles et toggles A/B

| Action | Touche / entrée | Notes |
| --- | --- | --- |
| Poussée principale | `W` | Dans l'axe du nez, consomme la réserve |
| Freinage / rétropropulsion | `S` | **Toggle A/B live** : (A) poussée arrière faible dans l'axe du nez / (B) frein rétrograde assisté (opposé au vecteur vitesse global ou relatif à la cible proche) |
| Rotation gauche / droite | `A` / `D` | Toujours disponible, même à réserve vide |
| Orientations assistées | Touches dédiées (ex. `Q` / `E` / `T` ou boutons HUD) | Aligner sur prograde, rétrograde ou cible sélectionnée |
| Sélectionner une cible | Clic gauche sur station / astre (ou cycle `Tab`) | Définit la cible de rendez-vous et de vitesse relative |
| Dézoom tactique fluide | Molette souris | De la vue locale à la vue complète du système, en temps réel |
| Carte orbitale en pause | `M` ou `Espace` (à confirmer) | Met la simulation en pause et cadre tout le système |
| Toggle aide au rendez-vous | Bouton HUD / raccourci | **Toggle A/B live** : courbe brute seule vs courbe + marqueur fantôme de la cible au point d'approche minimale + vitesse relative |
| Reset rapide | `R` | Repart instantanément avec la config active |

## Caméra et direction visuelle

- **Caméra :** orientation fixe dans le monde (ne tourne jamais avec le vaisseau), centrée sur le vaisseau en vue locale, dézoom fluide vers une vue tactique globale.
- **Style :** vectoriel spatial sobre et ultra lisible sous PixiJS v8 :
  - Fond sombre uni (discret champ d'étoiles fixe ou très subtil si utile à la perception de vitesse).
  - Lignes d'orbite fines et contrastées.
  - Cônes d'ombre planétaires nettement visibles (essentiels pour lire la recharge solaire).
  - Léger halo solaire pour ancrer la lecture de proximité de l'étoile.
  - Trajectoire prédite bien distincte des rails d'orbites.
  - HUD télémétrie compact, lisible sans masquer l'espace de vol.

## Outils de calibrage et télémétrie (complets dès le v0)

- **Panneau de tuning repliable :**
  - Constante gravitationnelle `G` / échelle globale des masses.
  - Poussée du vaisseau et ratio de la rétropropulsion.
  - Capacité de la réserve propulsive, consommation, courbe de recharge solaire et seuil de survie.
  - Vitesse angulaire des rails (échelle de temps orbitale).
  - Horizon et résolution de la prédiction de trajectoire.
  - Seuil de vitesse relative pour le docking.
  - Seed des phases initiales + bouton de régénération.
- **Presets JSON :**
  - Copier la config courante en JSON.
  - Importer / coller un JSON de preset.
  - Sauvegarder/charger des presets locaux (`localStorage`).
- **Télémétrie live :**
  - `Δv` total dépensé depuis le départ / dernier docking.
  - Temps de transfert écoulé vers la cible sélectionnée.
  - Accélération gravitationnelle subie (`g` courants et pic).
  - Vitesse orbitale absolue et vitesse relative à la cible sélectionnée.
  - État solaire (intensité de recharge, indicateur « en ombre »).
  - Réserve propulsive restante (%).

## Critères de validation du v0

Conformément à [game-design-decisions.md](./game-design-decisions.md) :
- Un novice parvient à rejoindre une station cible et à s'y amarrer grâce à la prédiction et aux indicateurs visuels.
- Un joueur expérimenté économise sensiblement sa réserve en exploitant orbites tangentes, frondes et effet Oberth par rapport à un vol direct.
- Les modes A/B (`S` marche arrière vs frein rétrograde assisté, courbe brute vs fantôme d'approche minimale) produisent une différence claire et permettent de trancher rapidement.
- Les transferts entre stations offrent des décisions utiles de trajectoire sans temps morts excessifs.
- Une configuration équilibrée peut être exportée en JSON pour figer la base de la v1.
