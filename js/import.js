/* Lecture d'un tableau collé depuis Excel (tabulations) ou d'un fichier CSV, avec repérage des colonnes. */
(function (racine) {
  'use strict';
  const C = racine.PtsCalcul || (typeof require !== 'undefined' ? require('./calcul.js') : null);

  const SYNONYMES = {
    place: ['pl', 'place', 'clt', 'class', 'classement', 'rang', 'pos', 'position', 'scratch', 'cl'],
    nom: ['nom', 'name', 'nom de famille', 'last name'],
    prenom: ['prenom', 'first name', 'firstname'],
    nomPrenom: ['nom prenom', 'participant', 'concurrent', 'athlete', 'identite'],
    sexe: ['sexe', 'sx', 'genre', 's', 'gender'],
    licence: ['licence', 'license', 'n licence', 'num licence', 'numero de licence', 'no licence', 'licence ffTri'],
    club: ['club', 'equipe', 'team', 'structure'],
    naissance: ['date de naissance', 'naissance', 'ddn', 'ne le', 'date naissance'],
    categorie: ['categorie d age', 'categorie', 'cat'],
  };

  function decouperLigne(ligne, sep) {
    if (sep === '\t') return ligne.split('\t');
    const cellules = [];
    let cour = '';
    let guillemets = false;
    for (let i = 0; i < ligne.length; i++) {
      const ch = ligne[i];
      if (guillemets) {
        if (ch === '"' && ligne[i + 1] === '"') { cour += '"'; i++; }
        else if (ch === '"') guillemets = false;
        else cour += ch;
      } else if (ch === '"') guillemets = true;
      else if (ch === sep) { cellules.push(cour); cour = ''; }
      else cour += ch;
    }
    cellules.push(cour);
    return cellules;
  }

  function lireTableau(texte) {
    const lignes = String(texte || '').replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim() !== '');
    if (!lignes.length) return [];
    const premiere = lignes[0];
    const compte = c => premiere.split(c).length - 1;
    const sep = compte('\t') ? '\t' : compte(';') >= compte(',') ? ';' : ',';
    return lignes.map(l => decouperLigne(l, sep).map(c => c.trim()));
  }

  function champPourEntete(entete) {
    const e = C.normTexte(entete).toLowerCase();
    if (!e) return null;
    for (const [champ, mots] of Object.entries(SYNONYMES)) {
      if (mots.some(m => C.normTexte(m).toLowerCase() === e)) return champ;
    }
    for (const [champ, mots] of Object.entries(SYNONYMES)) {
      if (mots.some(m => m.length > 3 && e.includes(C.normTexte(m).toLowerCase()))) return champ;
    }
    return null;
  }

  /** Coupe « DUPONT Jean » en nom (mots en majuscules) et prénom (le reste). */
  function couperNomPrenom(texte) {
    const mots = String(texte).trim().split(/\s+/);
    const nom = [];
    let i = 0;
    while (i < mots.length - 1 && mots[i] === mots[i].toUpperCase() && /[A-Z]/.test(C.sansAccents(mots[i]))) nom.push(mots[i++]);
    if (!nom.length) return { nom: mots[0] || '', prenom: mots.slice(1).join(' ') };
    return { nom: nom.join(' '), prenom: mots.slice(i).join(' ') };
  }

  /**
   * Convertit un texte en objets. `ordreParDefaut` sert quand il n'y a pas de ligne d'en-tête.
   * Renvoie { lignes, colonnes, avecEntete }.
   */
  function analyser(texte, ordreParDefaut) {
    const tableau = lireTableau(texte);
    if (!tableau.length) return { lignes: [], colonnes: [], avecEntete: false };
    const champs = tableau[0].map(champPourEntete);
    const reconnus = champs.filter(Boolean).length;
    const avecEntete = reconnus >= 2;
    const colonnes = avecEntete ? champs : ordreParDefaut.slice(0, tableau[0].length);
    const donnees = avecEntete ? tableau.slice(1) : tableau;
    const lignes = donnees.map(cells => {
      const o = {};
      colonnes.forEach((champ, i) => { if (champ && o[champ] === undefined) o[champ] = cells[i] || ''; });
      if (o.nomPrenom && !o.nom) Object.assign(o, couperNomPrenom(o.nomPrenom));
      delete o.nomPrenom;
      return o;
    }).filter(o => Object.values(o).some(v => v !== ''));
    return { lignes, colonnes, avecEntete };
  }

  const ORDRE_RESULTATS = ['place', 'nom', 'prenom', 'sexe', 'licence', 'club'];
  const ORDRE_LICENCIES = ['nom', 'prenom', 'sexe', 'licence', 'club', 'naissance', 'categorie'];

  function versResultats(texte) {
    const a = analyser(texte, ORDRE_RESULTATS);
    a.lignes = a.lignes.map((o, i) => {
      const p = String(o.place == null ? '' : o.place).replace(/(er|e|eme|ème)$/i, '').trim();
      const lic = String(o.licence || '').trim();
      return {
        place: p === '' ? i + 1 : (isNaN(Number(p)) ? p.toUpperCase() : Number(p)),
        nom: o.nom || '', prenom: o.prenom || '', sexe: C.normSexe(o.sexe) || String(o.sexe || '').toUpperCase(),
        licence: /^non/i.test(C.sansAccents(lic)) ? '' : lic, club: o.club || '',
      };
    });
    return a;
  }

  function versLicencies(texte) {
    const a = analyser(texte, ORDRE_LICENCIES);
    a.lignes = a.lignes.map(o => ({
      nom: o.nom || '', prenom: o.prenom || '', sexe: C.normSexe(o.sexe), licence: C.normLicence(o.licence),
      club: o.club || '', naissance: o.naissance || '', categorie: o.categorie || '',
    })).filter(l => l.nom || l.licence);
    return a;
  }

  function versCsv(lignes) {
    const cell = v => {
      const s = String(v == null ? '' : v);
      return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return '﻿' + lignes.map(l => l.map(cell).join(';')).join('\r\n');
  }

  const api = { lireTableau, analyser, versResultats, versLicencies, versCsv, couperNomPrenom };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else racine.PtsImport = api;
})(this);
