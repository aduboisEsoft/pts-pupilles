#!/usr/bin/env node
/* Fabrique le jeu de démonstration js/demo.js à partir d'une vraie sauvegarde, en remplaçant toutes les données
   personnelles par des valeurs fictives :
   - noms et prénoms : tirés de listes génériques, un même nom réel donne toujours le même nom fictif
     (les homonymies et les incohérences nom/licence de la saison restent donc visibles dans la démo) ;
   - licences : numéros fictifs au même format (préfixe X, type C/L et sexe conservés) ;
   - dates de naissance : seule l'année est gardée ;
   - ville saisie à la place du club pour les non-licenciés : effacée.
   Les clubs, les étapes et les classements (places, points) sont conservés.

   Usage : node outils/anonymiser.js donnees/pts-sauvegarde.json js/demo.js */
'use strict';
const fs = require('fs');
const C = require('../js/calcul.js');

const [, , source, cible] = process.argv;
if (!source || !cible) { console.error('Usage : node outils/anonymiser.js <sauvegarde.json> <demo.js>'); process.exit(1); }

const NOMS = `MARTIN BERNARD THOMAS PETIT ROBERT RICHARD DURAND DUBOIS MOREAU LAURENT SIMON MICHEL LEFEBVRE LEROY ROUX
DAVID BERTRAND MOREL FOURNIER GIRARD BONNET DUPONT LAMBERT FONTAINE ROUSSEAU VINCENT MULLER LEFEVRE FAURE ANDRE MERCIER
BLANC GUERIN BOYER GARNIER CHEVALIER FRANCOIS LEGRAND GAUTHIER GARCIA PERRIN ROBIN CLEMENT MORIN NICOLAS HENRY ROUSSEL
MATHIEU GAUTIER MASSON MARCHAND DUVAL DENIS DUMONT MARIE LEMAIRE NOEL MEYER DUFOUR MEUNIER BRUN BLANCHARD GIRAUD JOLY
RIVIERE LUCAS BRUNET GAILLARD BARBIER ARNAUD MARTINEZ GERARD ROCHE RENARD SCHMITT ROY LEROUX COLIN VIDAL CARON PICARD
ROGER FABRE AUBERT LEMOINE RENAUD DUMAS LACROIX OLIVIER PHILIPPE BOURGEOIS PIERRE BENOIT REY LECLERC PAYET ROLLAND
LECLERCQ GUILLAUME LECOMTE LOPEZ JEAN DUPUY GUILLOT HUBERT BERGER CARPENTIER SANCHEZ DUPUIS MOULIN LOUIS DESCHAMPS HUET
VASSEUR PEREZ BOUCHER FLEURY ROYER KLEIN JACQUET ADAM PARIS POIRIER MARTY AUBRY GUYOT CARRE CHARLES RENAULT CHARPENTIER
MENARD MAILLARD BARON BERTIN BAILLY HERVE SCHNEIDER FERNANDEZ LE GALL COLLET LEGER BOUVIER JULIEN PREVOST MILLET PERROT
DANIEL LE ROUX COUSIN GERMAIN BRETON BESSON LANGLOIS REMY LE GOFF PELLETIER LEVEQUE PERRIER LEBLANC BARRE LEBRUN
MARCHAL WEBER MALLET HAMON BOULANGER JACOB MONNIER MICHAUD RODRIGUEZ GUICHARD GILLET ETIENNE GRONDIN POULAIN TESSIER
CHEVALLIER COLLIN CHAUVIN DA SILVA BOUCHET GAY LEMAITRE BENARD MARECHAL HUMBERT REYNAUD ANTOINE HOARAU PERRET BARTHELEMY
CORDIER PICHON LEJEUNE GILBERT LAMY DELAUNAY PASQUIER CARLIER LAPORTE`.split(/\s+/).filter(Boolean)
  // les noms composés de la liste (LE GALL, DA SILVA…) sont recollés
  .reduce((acc, m, i, t) => { if (t[i - 1] === 'LE' || t[i - 1] === 'DA') acc[acc.length - 1] += ' ' + m; else acc.push(m); return acc; }, []);
const PRENOMS = {
  F: `Emma Jade Louise Alice Chloe Lina Rose Lea Anna Mila Ambre Julia Mia Ines Agathe Iris Juliette Lou Zoe Romane Jeanne
Nina Eva Manon Camille Sarah Lucie Lena Margaux Charlotte Clemence Elise Victoire Adele Capucine Apolline Salome Celeste
Leonie Gabrielle Mathilde Pauline Oceane Clara Maelys Noemie Eloise Lisa Margot Elena Anaelle Maya Louna Nour Lola Alix
Faustine Heloise Marie Constance Garance Thais Ninon Olivia Valentine Victoria Elsa`.split(/\s+/),
  M: `Gabriel Leo Raphael Louis Arthur Jules Adam Mael Lucas Hugo Noah Liam Sacha Paul Nathan Gabin Aaron Mohamed Ethan Tom
Eden Leon Theo Noe Martin Timeo Nolan Victor Mathis Axel Robin Marius Isaac Antoine Clement Valentin Baptiste Maxence Simon
Augustin Tiago Lenny Malo Oscar Samuel Thomas Elio Esteban Camille Achille Eliott Basile Nino Ruben Alexandre Evan Milo
Lyam Enzo Kylian Romain Pierre Quentin Matteo Amaury Gaspard Titouan Corentin Erwan Yanis Joseph`.split(/\s+/),
};

// Générateur pseudo-aléatoire déterministe (mulberry32) : la démo est identique d'une génération à l'autre.
let graine = 2026;
function hasard() {
  graine = (graine + 0x6D2B79F5) | 0;
  let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const tirer = t => t[Math.floor(hasard() * t.length)];

const d = JSON.parse(fs.readFileSync(source, 'utf8'));
// Copie des valeurs réelles, prise avant anonymisation (les objets sont modifiés sur place ensuite).
const tous = JSON.parse(JSON.stringify(d.saisons.flatMap(s => [...s.licencies, ...s.etapes.flatMap(e => e.resultats)])));
const reels = new Set(tous.map(p => C.cleNom(p.nom, p.prenom)));
// Aucun nom de famille fictif ne reprend un nom réel de la saison.
const nomsReels = new Set(tous.map(p => C.normTexte(p.nom)));
const NOMS_LIBRES = NOMS.filter(n => !nomsReels.has(C.normTexte(n)));

// ---- Noms ----
const fauxNoms = new Map();
const pris = new Set();
function fauxNom(p) {
  const cle = C.cleNom(p.nom, p.prenom);
  if (!fauxNoms.has(cle)) {
    const liste = PRENOMS[p.sexe] || PRENOMS[hasard() < 0.5 ? 'F' : 'M'];
    let n, k;
    do { n = { nom: tirer(NOMS_LIBRES), prenom: tirer(liste) }; k = C.cleNom(n.nom, n.prenom); } while (pris.has(k) || reels.has(k));
    pris.add(k);
    fauxNoms.set(cle, n);
  }
  return fauxNoms.get(cle);
}

// ---- Licences ----
const fauxClubs = new Map();   // code club de la licence (5 chiffres) -> code fictif
const fauxNumeros = new Map(); // licence réelle -> licence fictive
let numero = 1;
function fausseLicence(l) {
  if (!l) return l;
  if (!fauxNumeros.has(l)) {
    const m = /^[A-Z](\d{5})([A-Z]?)(\d*)([A-Z]*)$/.exec(l);
    if (!m) throw new Error('Licence au format inattendu : ' + l);
    if (!fauxClubs.has(m[1])) fauxClubs.set(m[1], String(10000 + fauxClubs.size * 37).padStart(5, '0'));
    const chiffres = m[3] ? String(numero++).padStart(m[3].length, '0') : '';
    fauxNumeros.set(l, 'X' + fauxClubs.get(m[1]) + m[2] + chiffres + m[4]);
  }
  return fauxNumeros.get(l);
}

function anonymiser(p) {
  Object.assign(p, fauxNom(p));
  if (p.licence) p.licence = fausseLicence(p.licence);
  if (p.lien) p.lien = fausseLicence(p.lien);
  if (p.naissance) { const a = /(\d{4})/.exec(p.naissance); p.naissance = a ? '01/01/' + a[1] : ''; }
  if (!p.licence && /\d/.test(p.club || '')) p.club = ''; // ville + code postal saisis à la place du club
}
for (const s of d.saisons) {
  s.licencies.forEach(anonymiser);
  s.etapes.forEach(e => e.resultats.forEach(anonymiser));
}

// Contrôle : plus aucune donnée réelle dans la sortie.
const sortie = JSON.stringify(d);
for (const p of tous) for (const v of [p.licence, p.naissance, p.prenom && p.nom + '","prenom":"' + p.prenom]) if (v && sortie.includes(v)) throw new Error('Donnée réelle restante : ' + v);

d.demo = true;
delete d.modifieLe; delete d.exporteLe;
fs.writeFileSync(cible, '/* Jeu de démonstration : résultats de la saison 2026 avec des noms, licences et dates de naissance FICTIFS.\n'
  + '   Généré par outils/anonymiser.js — ne pas modifier à la main. */\nthis.PtsDemo = ' + JSON.stringify(d) + ';\n');
console.log(`${cible} : ${fauxNoms.size} personnes, ${fauxNumeros.size} licences anonymisées.`);
