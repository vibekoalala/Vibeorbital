# Décisions de game design

Ce document consigne les décisions prises pendant l'entretien de conception.

## Cadrage de départ

- Petit jeu roguelite centré sur la navigation orbitale.
- Mort permanente pendant une partie, avec une progression entre les parties.
- Durée visée d'une partie complète : environ 30 minutes, et moins lors des
  premières tentatives.
- Sensations recherchées : prise en main arcade pour les novices, comportement
  orbital reconnaissable et satisfaisant pour les joueurs familiers de jeux
  comme *Kerbal Space Program*.
- Les astres majeurs suivent des trajectoires déterministes sur rails.
- Les petits corps, dont le vaisseau du joueur, peuvent subir une gravité
  simulée.
- Une courbe affiche une prédiction à court terme de la trajectoire du joueur.

## Décisions prises pendant l'entretien

### Identité du jeu

- La maîtrise des trajectoires constitue le plaisir principal.
- Le déplacement, le combat et les améliorations servent la progression vers
  des destinations éloignées ; ils ne constituent pas une fin en eux-mêmes.
- Une partie possède une condition de victoire explicite : visiter des points
  éloignés du système afin d'y récupérer des données importantes.
- Des stations abandonnées servent de piste actuelle pour matérialiser ces
  destinations. Elles peuvent être défendues par des boss.
- Le monde est un système solaire compact, continu et librement parcourable.
- La physique doit être crédible dans ses comportements, mais peut être
  volontairement ajustée pour servir le rythme et la lisibilité.
- L'échelle et la durée des déplacements seront équilibrées empiriquement
  pendant les prototypes, plutôt que dictées par une échelle réaliste.
- La progression entre les parties débloque surtout de nouveaux choix et de
  nouvelles technologies. Des bonus permanents modestes, tels qu'un peu de
  vie ou de carburant initial supplémentaire, peuvent faciliter les débuts.
- Le jeu est conçu exclusivement pour un joueur.
- La simulation et la représentation du monde restent en 2D top-down.
- Le rythme visé alterne des phases de navigation calme et de courtes phases
  de danger. Ce rythme devra être confirmé par les premiers prototypes.

### Structure d'une partie

- Plusieurs sites objectifs sont accessibles sans ordre imposé. Le joueur
  choisit sa route et doit en visiter suffisamment pour progresser vers la
  victoire.
- Le joueur doit atteindre un quota de ruines parmi un ensemble plus large ;
  toutes les ruines disponibles ne sont donc pas obligatoires.
- Les données récupérées révèlent un dernier site protégé. Atteindre ce site
  et surmonter son gardien constitue la condition de victoire.
- Le système céleste est conçu à la main, mais la position initiale des astres
  sur leurs orbites varie entre les parties. Les ruines, menaces, récompenses
  et événements peuvent également changer.
- Le système solaire forme un espace global et continu. Il n'est pas découpé
  en régions, niveaux ou arènes.
- Une victoire complète vise une durée médiane d'environ 25 à 35 minutes, sans
  limite de temps stricte. Cette cible pourra évoluer selon les retours de jeu.
- La partie se termine lorsque le site final est sécurisé, puis le joueur
  retourne à la méta-progression.
- Le vaisseau commence toujours une partie avec son canon frontal. Les autres
  armes doivent être obtenues pendant la partie.
- Le pilotage repose sur la rotation et la poussée directes. Les aides passent
  par des informations lisibles plutôt que par un pilote automatique.
- Une erreur de navigation isolée coûte du temps ou du carburant. Le joueur
  peut aussi abandonner sa destination actuelle pour en choisir une plus
  accessible ; les erreurs répétées peuvent finir par provoquer la mort.
- Les combats sont principalement concentrés autour des destinations et des
  points d'intérêt. Les affrontements ordinaires sont souvent évitables, mais
  certains gardiens peuvent bloquer un objectif.
- La physique orbitale reste active pendant les combats. Certaines armes
  peuvent exploiter une balistique soumise elle aussi à cette physique.
- Les améliorations obtenues pendant une partie constituent un build
  temporaire perdu à la mort. La méta-progression débloque de nouvelles
  technologies dans ce pool et quelques avantages initiaux modestes.
- La menace générale augmente avec les données récupérées, plutôt qu'avec le
  temps réel écoulé.

### Navigation et information

- La visibilité des signaux dépend de leur distance.
- Le jeu vise environ deux signaux de ruines visibles simultanément, sans
  généralement dépasser ce nombre. Le radar local peut révéler d'autres
  activités.
- Au moins une ruine doit rester connue pour fournir une destination. Cette
  garantie devra être réévaluée pendant les tests.
- Une ruine découverte reste indiquée sur la carte jusqu'à sa résolution. Son
  marqueur peut disparaître de la vue locale lorsqu'elle est trop éloignée ou
  non sélectionnée, afin de ne pas surcharger l'écran.
- Un signal secondaire trop éloigné finit par disparaître, sauf si le joueur
  choisit de le suivre.
- La position des signaux connus est visible, tandis que leur contenu et leur
  danger restent partiellement inconnus.
- Une courbe locale montre en permanence la trajectoire à court terme.
- Le premier prototype affiche cette courbe brute, sans avertissement de
  collision ni indicateur d'interception supplémentaire.
- Une carte plus large montre l'orbite estimée sans poussée et le mouvement
  des astres.
- L'ouverture de la carte orbitale met le jeu en pause.

### Modèle orbital

- Le soleil, les planètes et les lunes suivent des orbites circulaires
  déterministes sur rails. Leur phase initiale peut varier entre les parties.
- Les orbites elliptiques ne seront ajoutées que si elles apportent un intérêt
  de jeu démontré.
- Les stations et les ruines suivent elles aussi des rails liés à un astre ou
  à un point de Lagrange.
- Les gros astéroïdes exploitables suivent une orbite simple sur rails. Les
  fragments libérés lors de leur destruction sont simulés.
- Le joueur, les ennemis et certains projectiles subissent la somme des forces
  gravitationnelles produites par les astres majeurs. Les petits corps ne
  s'attirent pas entre eux.
- La loi gravitationnelle réelle en `1/r²` reste la référence. Les tailles,
  distances et masses effectives peuvent être adaptées pour obtenir une
  échelle jouable.
- La prédiction utilise le même modèle gravitationnel que le joueur, en
  supposant qu'aucune poussée future n'est appliquée. Elle tient compte du
  mouvement des astres majeurs, ignore les petits objets et s'arrête à une
  collision prévue.
- La première version ne simule ni atmosphère, ni traînée, ni échauffement.
- Le joueur contrôle directement la rotation, avec des commandes facultatives
  pour orienter le vaisseau dans les directions prograde, rétrograde ou vers
  une cible.
- Les vaisseaux ennemis subissent la même gravité et la même inertie que le
  joueur. Leurs caractéristiques peuvent différer et leur gestion interne des
  ressources peut être simplifiée.

### Ressources et progression

- La propulsion utilise une seule réserve abstraite. La lumière la recharge
  lentement et la glace permet une recharge rapide.
- La recharge solaire augmente à proximité du soleil et diminue ou s'arrête
  dans l'ombre, sans supprimer le minimum de survie garanti.
- À zéro, le vaisseau conserve sa rotation et récupère toujours un minimum de
  réserve ; l'exposition à la lumière accélère fortement cette récupération.
- Le premier prototype utilise un seul métal récolté sur les astéroïdes pour
  acheter les améliorations temporaires de la partie.
- Les astéroïdes sont détruits avec les armes existantes, sans outil de minage
  dédié. Un aimant attire les fragments proches afin d'éviter une collecte
  manuelle fastidieuse.
- Les fragments de glace remplissent immédiatement la réserve propulsive,
  sans inventaire de glace séparé.
- Ces améliorations sont achetées dans les stations ou ateliers rencontrés.
- Chaque station possède une spécialité identifiable et propose quelques
  choix issus des technologies déjà débloquées.
- Une station recharge gratuitement la réserve propulsive. Les réparations
  consomment du métal, en concurrence avec l'achat d'améliorations.
- Le docking demande seulement de rejoindre la zone de la station à faible
  vitesse relative, sans alignement manuel avec un port.
- Les armes ordinaires sont limitées par leur cadence ou leur surchauffe.
  Certaines technologies avancées peuvent consommer de la réserve propulsive
  ou des munitions.
- Les débris ennemis fournissent une monnaie régulière de méta-progression.
- Les ressources de méta-progression sont conservées dès leur acquisition,
  même si la partie se termine par une mort. Le quota de ruines de la partie,
  lui, repart à zéro.
- Les ressources de méta-progression sont dépensées entre les parties.
- Les débris ennemis achètent de petits avantages initiaux plafonnés, comme
  davantage de vie ou de réserve propulsive.
- Les données des ruines donnent des points à dépenser dans un arbre de
  technologies majeures ; elles ne débloquent pas automatiquement une
  technologie prédéterminée.
- Le joueur choisit durablement les technologies de cet arbre et peut
  éventuellement toutes les obtenir. Elles enrichissent surtout le pool de
  mécaniques et d'améliorations disponibles pendant les parties.

### Combat et dangers

- La méthode de visée dépend de l'arme active.
- L'arme initiale est un canon fixe qui tire devant le vaisseau ; le joueur
  vise en orientant son appareil.
- Les technologies ultérieures peuvent proposer notamment un laser fixe, un
  laser sur tourelle ou des missiles guidés.
- Les projectiles cinétiques héritent de la vitesse du vaisseau et subissent
  la gravité. Les lasers sont instantanés et les missiles disposent de leur
  propre propulsion.
- Une collision avec le soleil ou une planète est mortelle. Les collisions
  avec les petits corps infligent des dégâts selon la vitesse relative, tandis
  qu'un contact lent permet le docking.
- L'augmentation de la menace introduit de nouvelles patrouilles, défenses et
  comportements plutôt qu'une simple inflation des points de vie et dégâts.
- Les améliorations temporaires privilégient les changements de comportement
  et les synergies, avec quelques bonus statistiques simples et sans
  inventaire d'équipement complexe.
- Le joueur peut fuir physiquement un combat dans le monde continu. Seuls
  certains gardiens doivent être vaincus pour accéder à leur objectif.
- Après la défaite d'un gardien, récupérer les données demande de rester ou
  docker à faible vitesse relative pendant un court scan.
- Un gardien conserve initialement les dégâts reçus lorsque le joueur fuit.
- Après une longue période hors combat, un gardien commence à récupérer
  lentement ses points de vie.
- Les premiers boss restent des affrontements directs et simples fondés sur
  les règles de combat existantes.
- Le vaisseau du joueur utilise une seule jauge de vie, sans dégâts localisés
  sur ses sous-systèmes.
- La première version ne porte qu'une arme active à la fois. Obtenir une
  nouvelle arme remplace la précédente.

### Génération des activités

- Les signaux secondaires, caches, petites patrouilles et petits gisements
  peuvent être générés procéduralement. Les ruines principales, stations
  majeures et grandes ceintures structurent durablement le système.
- Le jeu utilise un budget fini de rencontres à l'échelle du système, et non
  des zones qui se repeuplent indéfiniment.
- Le franchissement d'une étape liée à une ruine renouvelle ce budget pour
  permettre au joueur de se renforcer avant la prochaine étape. Les rencontres
  deviennent ensuite progressivement plus rares jusqu'à la ruine suivante.
- Les activités sont créées progressivement autour du joueur, mais doivent
  rester cohérentes avec le monde : points de Lagrange, orbites d'astres ou
  signaux plausibles dans l'espace proche.
- Les nouveaux contenus apparaissent hors de portée immédiate et sont signalés
  au radar avant une rencontre.
- Les activités générées restent facultatives. Une patrouille poursuit le
  joueur seulement s'il entre dans sa zone de détection ou l'attaque.
- La persistance d'un signal secondaire dépend de sa distance au joueur.
- La récupération effective des données d'une ruine renouvelle le budget de
  rencontres.
- Les récompenses sont prévisibles par type d'activité : astéroïdes pour le
  métal ou la recharge, patrouilles pour les débris et caches pour des bonus
  ponctuels.
- Une partie commence dans une orbite sûre près d'une planète, avec une
  station, des astéroïdes et des ennemis faibles à proximité.
- Pour la première version, une victoire ne débloque pas une nouvelle campagne
  ou un mode supplémentaire. La variation des parties et la progression
  existante suffisent ; des niveaux de menace pourront être ajoutés plus tard.

### Prise en main

- La première version cible le clavier et la souris, sans prise en charge
  obligatoire de la manette.
- Le schéma initial utilise `W` pour la poussée, `S` pour une rétropropulsion
  plus faible et `A/D` pour la rotation.
- La souris sert à tirer et sélectionner. Selon l'arme active, la barre
  d'espace peut également déclencher le tir.
- La caméra conserve une orientation fixe dans le monde et suit la position
  du vaisseau sans tourner avec lui.
- La zone de départ sûre enseigne le jeu par sa disposition et ses activités,
  sans fenêtre contextuelle imposée.
- Un écran d'aide reste accessible depuis le menu de pause.

### Stratégie de prototypage

- Valider d'abord le pilotage, la gravité, l'échelle du système et la
  prédiction de trajectoire.
- Tester ensuite les trajets et la génération d'activités, puis seulement le
  combat, l'économie et la méta-progression.
- Le premier prototype n'intègre ni accélération temporelle, ni détection
  fondée sur la stabilité de la trajectoire.
- L'accélération temporelle ne sera testée que si le réglage de l'échelle ne
  suffit pas à rendre les trajets intéressants.
- Une mécanique de détection ne sera envisagée qu'après observation des
  véritables phases de coasting.
- Le pilotage est considéré comme réussi lorsqu'un novice peut atteindre une
  destination grâce aux aides visuelles, tandis qu'un joueur expérimenté
  économise sensiblement sa réserve par de meilleures manœuvres.
- Une phase de coasting devient problématique lorsqu'elle ne propose plus de
  décision utile de trajectoire, de cible ou de risque. Aucun seuil arbitraire
  en secondes n'est fixé avant les essais.
- Une activité générée près du joueur doit être annoncée assez tôt pour
  permettre un choix réel et sembler appartenir au système, plutôt qu'avoir
  été placée artificiellement devant le vaisseau.
- Le second métal, le bouclier, les vaisseaux déblocables, les boss orbitaux,
  l'enrichissement de la courbe, les orbites elliptiques, les atmosphères et la
  prise en charge de la manette sont reportés après la première boucle jouable.

### Hypothèses à valider par prototype

- Comparer des trajets toujours en temps réel à une accélération temporelle
  modérée disponible uniquement hors danger.
- Vérifier si des points d'intérêt répartis sur les longs trajets peuvent les
  découper sans que leurs rencontres détournent ou ruinent injustement la
  trajectoire du joueur.
- Comparer plusieurs façons de limiter les objectifs visibles : portée du
  radar, nombre maximal de signaux simultanés ou combinaison des deux.
- Tester des caches et stations détectables à courte portée, parfois
  protégées.
- Évaluer une menace d'interception qui réagit à la prévisibilité de la
  trajectoire sans rendre le coasting orbital systématiquement pénalisant.
- N'ajouter un second métal rare dans une ceinture lointaine que si sa
  localisation produit un choix de route distinct et intéressant.
- Mesurer le coût et la lisibilité de la somme des gravités. Si nécessaire,
  utiliser une sphère d'influence ou l'astre dominant pour certains objets non
  joueurs, tout en conservant le modèle complet pour le joueur.

## Analyse complémentaire et pistes d'ajustement

Cette section consigne les réflexions, références et pistes d'équilibrage
issues de la relecture critique du cadrage initial.

### Positionnement et conditions du plaisir orbital

- Inspiration et contre-pied d'*Orbitous* : dans un espace multi-systèmes
  chaotique très compressé, le chevauchement imprévisible des puits de gravité
  et une poussée très permissive poussent le joueur à voler en ligne droite de
  façon purement arcade. Le choix d'un système solaire unique aux rails
  circulaires déterministes restaure la lisibilité à moyen terme nécessaire à
  l'anticipation balistique.
- La sensation de simulation repose moins sur des distances réalistes (qui
  imposeraient de fortes accélérations temporelles) que sur trois invariants
  physiques : absence de friction spatiale ou de plafond de vitesse artificiel
  bas, gravité en `1/r²` cohérente avec les vitesses orbitales, et rapport
  poussée / gravité limité.
- Calibration de la réserve et de la poussée : viser en ligne droite une cible
  lointaine devrait coûter trop cher en réserve, tandis qu'exploiter une
  ellipse tangente, une fronde gravitationnelle derrière un astre mobile ou une
  poussée au fond d'un puits (effet Oberth) procure une économie sensible.
- Les rayons de collision des planètes doivent rester suffisamment compacts par
  rapport à leur masse effective afin d'ouvrir un couloir d'orbite basse où la
  trajectoire se courbe franchement sans impact immédiat.
- Les améliorations temporaires et synergies gagneront à exploiter cette
  physique (bonus liés aux survols rasants et à l'accélération gravitationnelle
  subie, jeu avec les cônes d'ombre planétaires ou la vitesse relative) plutôt
  que de simples bonus statistiques génériques.

### Échelle des trajets et cohabitation avec un combat nerveux

- Tension centrale à équilibrer : concilier des trajets crédibles (par exemple
  de l'ordre de 30 à 60 secondes à titre indicatif) avec des combats roguelite
  dynamiques sans que les esquives d'une escarmouche ne détruisent l'orbite
  globale ni ne fassent rater le rendez-vous visé.
- Séparation des échelles de vitesse : maintenir une vitesse orbitale
  macroscopique nettement supérieure aux variations de vitesse produites en
  combat permet aux affrontements autour d'une station ou d'une planète de
  rester co-orbitaux (les belligérants tombent ensemble sur le même rail).
- Piste de contrôle à prototyper : distinguer le propulseur orbital principal
  (`W`, poussée soutenue consommant la réserve pour les transferts) de
  micro-propulseurs de manœuvre ou d'esquive de combat (impulsions brèves et
  nerveuses limitées par condensateur ou surchauffe), afin d'offrir de la
  réactivité locale sans injecter une dérive orbitale massive.
- Si l'échelle intermédiaire retenue laisse subsister des phases de croisière
  un peu longues au fil des parties, privilégier un « mode croisière » modeste
  (facteur `x3` ou `x4` environ) actif uniquement moteur coupé et hors danger
  radar, avec retour automatique en temps réel dès l'apparition d'un contact.

### Séquencement des trajets et typologie des rencontres

- Règle structurante (« freiner d'abord, combattre ensuite ») : un combat long
  déclenché en fin de transfert confisquerait la courte fenêtre de freinage à
  l'arrivée et ferait manquer la destination. Les affrontements soutenus
  (gardiens, patrouilles lourdes, boss) ont vocation à se déclencher une fois
  le vaisseau inséré à faible vitesse relative sur l'orbite du site visé.
- Découpage indicatif d'un transfert par phases pour préserver le rendez-vous :
  - *Début de transfert (loin de l'arrivée) :* créneau où une interception
    mobile facultative reste envisageable si l'interface affiche clairement le
    délai avant la fenêtre de freinage, laissant le choix entre combat bref,
    fuite dans l'axe ou déroutement assumé vers une autre destination.
  - *Milieu de transfert :* privilégier des activités de survol pur (*fly-by*
    de 2 à 5 secondes, comme briser au passage un amas de glace ou de métal
    collecté par l'aimant en gardant son élan) ou des menaces balistiques à
    distance (tir orbital, salve lente visant la courbe prédite) qui se
    contrent par une micro-correction de trajectoire.
  - *Approche finale :* zone dégagée d'embuscades aléatoires, dédiée à la
    lecture de la vitesse relative et à la poussée rétrograde d'insertion.
  - *Orbite locale stabilisée :* arène naturelle sans horloge punitive pour
    les combats complets, le docking et le scan des ruines.

### Aides à la navigation et ergonomie du combat initial

- Continuité entre vue locale et carte orbitale : si l'orbite globale n'est
  visible qu'en pause, le joueur risque d'ouvrir et fermer la carte à
  répétition pendant chaque poussée de transfert. Tester un niveau de dézoom
  tactique utilisable en temps réel pendant les manœuvres, en conservant la
  carte en pause pour la lecture globale des signaux.
- Aide minimale au rendez-vous : une courbe brute purement héliocentrique
  suffit rarement à un novice pour croiser une cible mobile à basse vitesse.
  Tester l'ajout sobre d'un marqueur fantôme indiquant la position future de la
  cible sélectionnée au point d'approche minimale, complété à courte portée par
  une indication de vitesse relative.
- Prévention du syndrome de la « joute » au canon fixe : lier tir frontal et
  poussée principale en inertie pure pousse souvent les novices à foncer sur
  leur cible et à la dépasser à grande vitesse. Tester pour la touche `S` un
  comportement de frein rétrograde assisté (opposé au vecteur vitesse global,
  ou relatif au point d'intérêt proche) en comparaison d'une simple marche
  arrière dans l'axe du nez, et assurer des projectiles nettement plus rapides
  que les vitesses orbitales locales.

### Points de vigilance sur les ressources et l'économie

- Éviter le temps mort de la panne sèche : sans limite de temps ni menace liée
  à l'horloge, une régénération minimale garantie à réserve vide risque de
  punir le joueur par une attente passive plutôt que par un danger. Pistes :
  plafonner la régénération d'urgence loin de l'étoile à un seuil bas, creuser
  fortement le gain de recharge à proximité risquée de la couronne solaire, ou
  associer une dérive prolongée en recharge d'urgence à un risque accru de
  détection locale.
- Sécurité anti-blocage de l'arme unique : comme toute nouvelle arme remplace
  la précédente et sert aussi à briser les astéroïdes de glace, vérifier qu'une
  arme consommant des munitions ou de la réserve propulsive conserve un moyen
  minimal gratuit de fracturer un astéroïde à bout portant en cas de pénurie.
- Équilibre réparations / améliorations : pour éviter que les chocs
  d'apprentissage au docking ou dans les astéroïdes ne privent systématiquement
  les novices d'achats d'améliorations en station, envisager un petit seuil bas
  de remise en état gratuite de la coque lors de l'amarrage.
- Cohérence de la méta-monnaie avec l'évitement : si l'évitement des combats
  ordinaires doit rester un style de jeu viable, éviter que les débris ennemis
  soient l'unique source d'avantages initiaux permanents (en glisser également
  dans des épaves inertes, des caches d'adresse orbitale ou des objectifs de
  navigation).