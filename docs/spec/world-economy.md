# Vibeorbital — Environnement Galactique, Économie, Contrats & Hyperdrive

> Retour à l'index : [`SPEC.md`](../../SPEC.md)

## 8. Environnement galactique : départ en bordure, astéroïdes, trous de ver & power-ups

- **Point de départ en bordure galactique** (`Avant-poste Bordure`) : la station initiale et le vaisseau du joueur apparaissent en périphérie de la galaxie, placés en orbite circulaire stable autour d'un des systèmes solaires les plus externes (au-delà des orbites planétaires du système, à environ `1 250 – 1 650 u` de son étoile) afin de rester liés à la galaxie dans la durée.
- **Astéroïdes minables** (`Asteroid`) : corps polygonaux rotatifs soumis à la gravité, existant en variantes standards et riches (`rich`), libérant des débris lors de leur destruction (par les armes du joueur ou les drones orbitaux).
- **Trous de ver appariés** (`Wormhole`) : paires de portails spatiaux (`pairId`) téléportant instantanément le vaisseau d'un secteur à l'autre avec délai de re-traversée (`wormholeCooldown`).
- **Bonus largués (Power-ups)** (`PowerUpPickup`) :
  - `repair` — répare la coque ;
  - `overdrive` — surcharge temporaire de combat (`overdriveTimer`) ;
  - `shield_boost` — sur-bouclier temporaire (`.vital-fill.overshield`) ;
  - `relic` — relique stellaire de grande valeur.

---

## 9. Économie, spécialités de stations, contrats & Hyperdrive ([trade.ts](../../src/game/trade.ts), [contracts.ts](../../src/game/contracts.ts), [hyperdrive.ts](../../src/game/hyperdrive.ts))

### 9.1 Spécialités des stations (`STATION_SPECIALTIES`)
Chaque station orbitale possède une spécialité influençant son marché, ses tarifs et le **sous-ensemble cohérent d'armes et d'améliorations** proposé dans l'onglet *Arsenal & Vaisseau* (les armes déjà possédées restent toujours équipables depuis n'importe quelle station) :

| Spécialité | Libellé | Avantage principal | Arsenal en stock (Armes / Améliorations) |
| --- | --- | --- | --- |
| `mining` | **Colonie Minière** | Iridium bon marché ; demande en Cœurs Quantiques et Hélium-3 | *Canon à Impulsions, Mitraille, Mortier* / *Propulseurs, Stabilisateur, Aimant, Boucliers, Réacteur* |
| `refinery` | **Raffinerie Orbitale** | Hélium-3 bon marché ; demande en Iridium et Reliques | *Canon à Impulsions, Mitraille, Essaim Traqueur* / *Propulseurs, Stabilisateur, Réacteur, Cadence, Saut Warp* |
| `tech` | **Pôle Technologique** | **`-15%` Améliorations** ; Cœurs Quantiques bon marché | *Canon à Impulsions, Railgun, Essaim Traqueur, Singularité* / *Réacteur, Saut Warp, Nova IEM, Calc. Trajectoire, Drones, Aimant* |
| `military` | **Bastion Militaire** | **`-15%` Armes** ; Iridium bon marché ; demande en Hélium-3 et Cœurs Quantiques | *Canon à Impulsions, Mitraille, Mortier, Railgun, Essaim Traqueur* / *Cadence, Surcharge Balistique, Boucliers, Drones, Nova IEM* |
| `observatory` | **Observatoire Astral** | **Reliques très demandées** ; Cœurs Quantiques bon marché | *Canon à Impulsions, Railgun, Singularité* / *Propulseurs, Boucliers, Calc. Trajectoire, Saut Warp, Nova IEM, Surcharge Balistique* |

### 9.2 Marché Galactique (`COMMODITY_ORDER`)
4 marchandises négociables (soute de base `12`, extensible via *Stabilisateur d'Arrimage*) :
- **Minerai d'Iridium** (`18 ◆` de base)
- **Hélium-3 Raffiné** (`32 ◆` de base)
- **Cœurs Quantiques** (`58 ◆` de base)
- **Relique Stellaire** (`95 ◆` de base)

Chaque ligne du marché affiche stock, quantité en soute, prix d'achat/vente, étiquette de cours (`Bon marché` si ratio `<= 0.78`, `Forte demande` si `>= 1.25`, sinon `Standard`) et les actions `+1`, `Max`, `Vendre 1`, `Tout vendre`.

### 9.3 Contrats dynamiques
Chaque station propose jusqu'à 3 contrats renouvelés ciblant **un autre système solaire** (un seul contrat actif à la fois, suivi dans le HUD via `.contract-hud-card`) et répartis en **3 paliers de distance** (`near` *Proche*, `relay` *Relais voisin* avec station relais suggérée dans un système voisin, et `deep` *Espace profond* éloigné de tout relais Hyperdrive) :
- **Prime** (`bounty`) : détruire un dreadnought/boss nommé près d'une planète ou d'un soleil — annulé sans récompense si la cible est détruite hors combat (collision avec un astre) ;
- **Courrier** (`delivery`) : livrer des données en s'arrimant à une autre station ;
- **Analyse stellaire** (`stellar_scan`) : maintenir le vaisseau près d'un soleil (`3.5 s`) ou d'un trou noir (`4.5 s`) pour compléter le scan.
La récompense dépend du type de contrat, de la distance directe, de la distance de trajet restante depuis le relais le plus proche et du multiplicateur de palier (`×1.00`, `×1.15`, `×1.35`). Compléter un contrat rapporte la prime en `◆`, `+450` points de score, `+90 XP` et contribue aux objectifs de fin de run (`✦`).

### 9.4 Saut Hyperdrive, Carte Galactique de station & découverte de systèmes
Depuis l'onglet **Contrats & Hyperdrive**, le joueur peut déclencher un saut instantané vers des stations d'autres systèmes (stations découvertes, **Relais proche mission** voisin affiché dès la proposition des contrats et pendant la mission active, ou **Relais longue portée** inconnu choisi à distance significative `>= 5 000 u` plutôt qu'un système adjacent), pour un coût de `15 ◆` (ou **Gratuit** dès le niveau 3 du *Réacteur Solaire*). Le saut direct vers le **système exact de la mission active** est bloqué (`blockedReason`), incitant à passer par un système voisin. Une **Carte Galactique interactive** centrale (`.shop-galaxy-canvas`) indique la position actuelle du joueur (`VOUS`), la mission active et met dynamiquement en évidence le système survolé : pour un contrat de type *Relais voisin*, elle trace séparément le saut Hyperdrive vers le relais (tiretés cyan) puis le vol final vers la cible (pointillés dorés). Découvrir un système par survol, arrimage ou saut Hyperdrive révèle toutes ses stations sœurs et octroie le bonus unique (`+20 ◆`, `+200` score, `+45 XP`).

---
