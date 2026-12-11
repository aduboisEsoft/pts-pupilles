# PTS – Pupille Triathlon Series

Application de calcul des classements du circuit régional pupilles de la Ligue des Pays de la Loire de triathlon :
saisie des résultats d'étape, contrôle des licences, classements individuels (filles / garçons) et classements clubs
(écoles de triathlon ** / *** et * / sans étoile). Elle remplace le classeur `PTS_V3.xlsx`.

## Utilisation

- **En ligne** : https://aduboisesoft.github.io/pts-pupilles/ (GitHub Pages, mis à jour à chaque push sur `main`).
- **Sur un poste** : double-cliquer sur `index.html` (Chrome, Edge ou Firefox). Aucun serveur ni installation.
- **En ligne, gratuitement** : déposer le dossier tel quel sur n'importe quel hébergement statique
  (GitHub Pages, Netlify, Cloudflare Pages, l'espace web du club…). Il n'y a pas de build.

Les données restent **dans le navigateur** (localStorage) : rien n'est envoyé sur internet, même quand la page
est hébergée en ligne. L'onglet *Sauvegarde* exporte et réouvre un fichier JSON, pour garder une copie, changer de
poste ou transmettre le travail à quelqu'un d'autre.

### Déroulé d'une saison
1. *Licenciés* : coller la liste des pupilles licenciés (depuis Excel, avec la ligne d'en-tête).
2. *Clubs* : vérifier la ligue et le label école de triathlon de chaque club.
3. *Étapes & résultats* : pour chaque étape, coller le classement de l'organisateur dans l'ordre d'arrivée,
   puis traiter les lignes « à vérifier » (rattacher un résultat sans licence au bon licencié, etc.).
4. *Classement individuel* / *Classement clubs* : consultation, export CSV, impression.

## Règles de calcul

- Points d'étape, par sexe, dans l'ordre d'arrivée : 100, 95, 90 … 55 pour les 10 premiers, puis 54, 53 …
  jusqu'à 1 ; 1 point pour un abandon (DNF/DSQ). Ce barème vient du classeur (il n'est pas dans le règlement).
- Classement général : total des 3 meilleures étapes, à partir de 3 étapes courues. À égalité, on compare la
  meilleure étape, puis la suivante, etc.
- Seules les licences **compétition** comptent au général (le 7e caractère de la licence : `C` = compétition,
  `L` = loisir). Les récompenses sont réservées aux licenciés d'un club des Pays de la Loire.
- Clubs : somme des totaux des athlètes classés (méthode du classeur 2026) ou de tous les points d'étape
  (lecture littérale du règlement 2027), au choix dans *Saison & règles*.

Tout le barème et ces règles se règlent par saison dans *Saison & règles*.

## Structure

Les fichiers CSS/JS sont appelés avec un suffixe `?v=N` (dans `index.html`, et pour `demo.js` dans `js/app.js`) :
l'augmenter à chaque mise en ligne pour que les navigateurs ne gardent pas l'ancienne version en cache.

| Fichier | Rôle |
|---|---|
| `index.html`, `css/app.css` | page et styles |
| `js/calcul.js` | moteur de calcul, sans DOM (utilisé aussi par les tests) |
| `js/import.js` | lecture des tableaux collés depuis Excel ou des CSV |
| `js/app.js` | interface |
| `js/defaut.js` | données de départ : saison 2027 (calendrier du règlement, clubs) |
| `js/demo.js` | jeu de démonstration chargé à la demande : saison 2026 avec noms, licences et dates de naissance fictifs |
| `outils/excel_vers_json.py` | conversion de `PTS_V3.xlsx` en sauvegarde JSON (saisons 2026 et 2027) |
| `outils/anonymiser.js` | fabrique `js/demo.js` à partir d'une vraie sauvegarde |
| `tests/verif.js` | compare les calculs à l'Excel d'origine |

## Reprise de l'Excel 2026

```powershell
python -I outils/excel_vers_json.py chemin\vers\PTS_V3.xlsx donnees
node tests/verif.js
```

Puis, dans l'application : *Sauvegarde* → *Ouvrir une sauvegarde* → `donnees/pts-sauvegarde.json`.

Le dossier `donnees/` contient des données personnelles de mineurs : il est exclu de git et ne doit pas être publié.

## Démonstration

*Sauvegarde* → *Charger la démonstration* (ou le lien sur le classement vide) charge les résultats 2026 avec des
identités fictives : mêmes places, points, clubs et cas à vérifier que la vraie saison, mais noms, prénoms, licences et
dates de naissance remplacés, et villes saisies pour les non-licenciés effacées. Pour le régénérer :

```
node outils/anonymiser.js donnees/pts-sauvegarde.json js/demo.js
```

Le script refuse d'écrire s'il retrouve une licence, une date de naissance ou un couple nom/prénom réel dans la sortie.

`tests/verif.js` vérifie les 415 points d'étape (identiques à l'Excel). Les écarts restants avec la feuille
« Classement final INDIV » viennent de l'Excel : points saisis à la main et périmés (La Baule), départage des
égalités qui ne trie pas les scores (`SORT` sur une ligne), et un rang de club saisi en dur.
