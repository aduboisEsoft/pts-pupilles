// Vérifie le moteur de calcul contre l'Excel d'origine (PTS_V3.xlsx, saison 2026).
// Usage : node tests/verif.js [donnees/pts-sauvegarde.json] [donnees/attendu-2026.json]
//
// 1. Strict : barème, et points de chaque étape comparés à la colonne « Points manche » de chaque feuille.
// 2. Informatif : comparaison avec la feuille « Classement final INDIV », dont une partie des points a été
//    saisie à la main (valeurs périmées) et dont le départage des égalités ne trie pas les scores.
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('../js/calcul.js');

const racine = path.join(__dirname, '..');
const lire = (arg, defaut) => JSON.parse(fs.readFileSync(arg || path.join(racine, defaut), 'utf8'));
const sauvegarde = lire(process.argv[2], 'donnees/pts-sauvegarde.json');
const attendu = lire(process.argv[3], 'donnees/attendu-2026.json');
const saison = sauvegarde.saisons.find(s => s.id === '2026');
const erreurs = [];

// --- 1. Strict
const bareme = [1, 2, 10, 11, 12, 60, 80].map(n => C.pointsPourRang(n, saison.regles));
if (bareme.join() !== '100,95,55,54,53,5,1') erreurs.push('barème : ' + bareme.join());
if (!C.licenceCompetition('A12345C00000001MPUFRA') || C.licenceCompetition('A12345L00000002FPUFRA')) erreurs.push('type de licence');

const indiv = C.classementIndividuel(saison);
let nbPoints = 0;
for (const e of saison.etapes) {
  const lignes = indiv.detailEtapes[e.id];
  const excel = attendu.etapes[e.id];
  for (const ln of lignes) {
    nbPoints++;
    if (excel[ln.index] !== ln.points) {
      erreurs.push(`${e.court} ligne ${ln.index + 2} ${ln.nom} : Excel ${excel[ln.index]} / app ${ln.points}`);
    }
  }
}

// --- 2. Informatif
const cleExcel = e => C.licenceValide(e.licence) ? C.normLicence(e.licence)
  : 'NL:' + C.cleNom(e.nom, e.prenom) + '|' + C.normSexe(e.sexe);
const parCle = new Map(indiv.athletes.map(a => [a.cle, a]));
const infos = { 'points INDIV différents de la feuille d\'étape': 0, 'total différent': 0, 'rang différent': 0 };
const exemplesRang = [];
for (const e of attendu.individuel) {
  const a = parCle.get(cleExcel(e));
  if (!a) continue;
  for (const id of new Set([...Object.keys(e.points), ...Object.keys(a.points)])) {
    if ((e.points[id] || 0) !== (a.points[id] || 0)) infos['points INDIV différents de la feuille d\'étape']++;
  }
  if ((e.total ?? null) !== (a.classe ? a.total : null)) infos['total différent']++;
  if ((e.rang ?? null) !== (a.classe ? a.rang : null)) {
    infos['rang différent']++;
    exemplesRang.push(`${e.nom} ${e.prenom} ${a.total} pts : Excel ${e.rang} / app ${a.rang}`);
  }
}
const clubs = C.classementClubs(saison, indiv);
const parClub = new Map(clubs.groupes.flatMap(g => g.clubs).map(c => [C.normTexte(c.nom), c]));
const ecartsClubs = attendu.clubs
  .map(e => ({ e, c: parClub.get(C.normTexte(e.club)) }))
  .filter(({ e, c }) => !c || c.points !== e.points || c.rang !== e.rang)
  .map(({ e, c }) => `${e.club} : Excel ${e.points} pts rang ${e.rang} / app ${c ? c.points + ' pts rang ' + c.rang : 'absent'}`);

console.log(`Strict : ${nbPoints} points d'étape comparés, ${erreurs.length} erreur(s).`);
erreurs.forEach(x => console.log('  ✗ ' + x));
console.log('Informatif (feuille INDIV de l\'Excel) :');
for (const [k, v] of Object.entries(infos)) console.log(`  ${k} : ${v}`);
exemplesRang.forEach(x => console.log('    ' + x));
console.log(`  clubs différents : ${ecartsClubs.length}`);
ecartsClubs.forEach(x => console.log('    ' + x));
process.exitCode = erreurs.length ? 1 : 0;
