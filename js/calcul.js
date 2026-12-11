/* Moteur de calcul du PTS : points d'étape, rapprochement avec les licenciés, classements.
   Aucune dépendance au DOM : utilisé tel quel par l'application et par tests/verif.js (Node). */
(function (racine) {
  'use strict';

  const ABANDONS = ['DNF', 'DSQ', 'AB', 'ABD', 'ABANDON', 'DQ', 'DISQ'];
  const RE_LICENCE = /^[A-Z]\d{5}[A-Z]\d{7,8}[A-Z]{6}$/;

  function sansAccents(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  function normTexte(s) {
    return sansAccents(s).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  }
  function normLicence(s) {
    return String(s == null ? '' : s).toUpperCase().replace(/\s+/g, '');
  }
  function licenceValide(s) {
    return RE_LICENCE.test(normLicence(s));
  }
  /** Le 7e caractère de la licence FFTri indique le type : C = compétition, L = loisir. */
  function licenceCompetition(s) {
    return licenceValide(s) && normLicence(s)[6] === 'C';
  }
  function normSexe(s) {
    const v = normTexte(s);
    if (v.startsWith('F')) return 'F';
    if (v.startsWith('M') || v.startsWith('G') || v.startsWith('H')) return 'M';
    return '';
  }
  function estAbandon(place) {
    return ABANDONS.includes(normTexte(place));
  }
  function cleNom(nom, prenom) {
    return normTexte(nom) + '|' + normTexte(prenom);
  }

  /** Points pour le n-ième (1, 2, ...) d'un sexe : barème des premiers puis dégressif jusqu'au minimum. */
  function pointsPourRang(rang, regles) {
    const top = regles.baremeTop;
    if (rang <= top.length) return top[rang - 1];
    const dernier = top.length ? top[top.length - 1] : regles.pointsMin;
    return Math.max(regles.pointsMin, dernier - (rang - top.length) * regles.decrement);
  }

  function indexer(saison) {
    const parLicence = new Map();
    const parNom = new Map();
    for (const l of saison.licencies || []) {
      const lic = normLicence(l.licence);
      if (lic) parLicence.set(lic, l);
      const k = cleNom(l.nom, l.prenom);
      if (!parNom.has(k)) parNom.set(k, []);
      parNom.get(k).push(l);
    }
    const clubs = new Map();
    for (const c of saison.clubs || []) clubs.set(normTexte(c.nom), c);
    return { parLicence, parNom, clubs };
  }

  /**
   * Statut d'un résultat :
   *  ok          licence présente dans la liste des licenciés
   *  lie         rattaché à la main à un licencié (champ `lien`)
   *  hors-liste  licence compétition absente de la liste (compte au classement général)
   *  loisir      licence loisir absente de la liste : points d'étape seulement
   *  non-licencie pas de licence exploitable : points d'étape seulement
   * `suggestions` : licenciés de même nom/prénom quand le rattachement n'est pas sûr.
   */
  function rapprocher(r, index, regles) {
    const lic = normLicence(r.licence);
    // Licencié de la liste mais licence loisir : le classement général est réservé aux licences compétition.
    const trouve = (statut, l) => licenceValide(l.licence) && !licenceCompetition(l.licence)
      ? { statut: 'loisir', licencie: l, cle: null, suggestions: [] }
      : { statut, licencie: l, cle: normLicence(l.licence), suggestions: [] };
    if (r.lien) {
      const l = index.parLicence.get(normLicence(r.lien));
      if (l) return trouve('lie', l);
    }
    if (lic && index.parLicence.has(lic)) return trouve('ok', index.parLicence.get(lic));
    const homonymes = (index.parNom.get(cleNom(r.nom, r.prenom)) || [])
      .filter(l => normLicence(l.licence) !== lic);
    if (licenceCompetition(lic)) return { statut: 'hors-liste', licencie: null, cle: lic, suggestions: homonymes };
    if (licenceValide(lic)) return { statut: 'loisir', licencie: null, cle: null, suggestions: homonymes };
    // Option : les non-licenciés entrent au classement général, identifiés par nom + prénom + sexe.
    const cle = regles && regles.nonLicenciesAuGeneral && normTexte(r.nom)
      ? 'NL:' + cleNom(r.nom, r.prenom) + '|' + normSexe(r.sexe) : null;
    return { statut: 'non-licencie', licencie: null, cle, suggestions: homonymes };
  }

  function ordreArrivee(resultats) {
    return resultats
      .map((r, i) => {
        const p = Number(r.place);
        const k = estAbandon(r.place) ? 2e9 + i : (r.place !== '' && r.place != null && !isNaN(p) ? p : 1e9 + i);
        return { r, i, k };
      })
      .sort((a, b) => a.k - b.k || a.i - b.i);
  }

  /** Résultats d'une étape enrichis : rang dans le sexe, points, statut, identité retenue. */
  function calculerEtape(etape, saison, index) {
    index = index || indexer(saison);
    const regles = saison.regles;
    const compteurs = { M: 0, F: 0, '': 0 };
    return ordreArrivee(etape.resultats || []).map(({ r, i }) => {
      const rap = rapprocher(r, index, regles);
      const sexe = normSexe(rap.licencie ? rap.licencie.sexe : r.sexe) || normSexe(r.sexe);
      const abandon = estAbandon(r.place);
      let rang = null;
      let points = 0;
      if (abandon) {
        points = regles.pointsAbandon;
      } else if (regles.nonLicenciesPrennentPlace || rap.cle) {
        rang = ++compteurs[sexe];
        points = pointsPourRang(rang, regles);
      }
      const l = rap.licencie;
      return {
        index: i, resultat: r, abandon, rang, points, sexe,
        statut: rap.statut, cle: rap.cle, suggestions: rap.suggestions, licencie: l,
        nomDifferent: !!(l && r.nom && !r.lien && cleNom(r.nom, r.prenom) !== cleNom(l.nom, l.prenom)),
        nom: l ? l.nom : r.nom, prenom: l ? l.prenom : r.prenom, club: (l && l.club) || r.club || '',
      };
    });
  }

  function infoClub(nom, index) {
    return index.clubs.get(normTexte(nom)) || null;
  }

  /** Compare deux listes de scores triées (décroissant) : meilleur en premier. */
  function comparerScores(a, b) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const d = (b[i] || 0) - (a[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  function classementIndividuel(saison) {
    const index = indexer(saison);
    const regles = saison.regles;
    const athletes = new Map();
    const etapes = saison.etapes || [];
    const detailEtapes = {};
    for (const e of etapes) {
      const lignes = calculerEtape(e, saison, index);
      detailEtapes[e.id] = lignes;
      for (const ln of lignes) {
        if (!ln.cle) continue;
        let a = athletes.get(ln.cle);
        if (!a) {
          a = { cle: ln.cle, nom: ln.nom, prenom: ln.prenom, sexe: ln.sexe, club: ln.club,
            licencie: !!ln.licencie, sansLicence: ln.statut === 'non-licencie', points: {} };
          athletes.set(ln.cle, a);
        }
        if (!a.licencie && ln.licencie) Object.assign(a, { nom: ln.nom, prenom: ln.prenom, club: ln.club, licencie: true });
        if (!a.sexe) a.sexe = ln.sexe;
        a.points[e.id] = Math.max(a.points[e.id] || 0, ln.points);
      }
    }
    const liste = [];
    for (const a of athletes.values()) {
      const parEtape = etapes.filter(e => e.id in a.points).map(e => ({ id: e.id, pts: a.points[e.id] }));
      const tries = parEtape.slice().sort((x, y) => y.pts - x.pts);
      a.nbCourses = parEtape.length;
      a.scores = tries.map(x => x.pts);
      a.retenues = new Set(tries.slice(0, regles.nbRetenues).map(x => x.id));
      a.total = a.scores.slice(0, regles.nbRetenues).reduce((s, x) => s + x, 0);
      a.classe = a.nbCourses >= regles.minCourses;
      const club = infoClub(a.club, index);
      a.ligue = club ? club.ligue : '';
      a.eligible = a.ligue === 'PDL' && !a.sansLicence;
      liste.push(a);
    }
    const parSexe = {};
    for (const sexe of ['F', 'M']) {
      const groupe = liste.filter(a => a.sexe === sexe);
      const classes = groupe.filter(a => a.classe)
        .sort((x, y) => y.total - x.total || comparerScores(x.scores, y.scores) || x.nom.localeCompare(y.nom));
      classes.forEach((a, i) => {
        const prec = classes[i - 1];
        a.rang = prec && prec.total === a.total && comparerScores(prec.scores, a.scores) === 0 ? prec.rang : i + 1;
      });
      const enCours = groupe.filter(a => !a.classe)
        .sort((x, y) => y.nbCourses - x.nbCourses || y.total - x.total || x.nom.localeCompare(y.nom));
      parSexe[sexe] = { classes, enCours };
    }
    return { athletes: liste, parSexe, detailEtapes, index };
  }

  const GROUPES = [
    { id: '23', titre: 'Écoles de triathlon ** et ***' },
    { id: '01', titre: 'Écoles de triathlon * et sans étoile' },
  ];

  /**
   * Classement des clubs.
   *  clubMode "classement" : somme des totaux des athlètes classés au général (comme l'Excel).
   *  clubMode "etapes"     : somme de tous les points d'étape marqués par les jeunes du club.
   */
  function classementClubs(saison, indiv) {
    indiv = indiv || classementIndividuel(saison);
    const regles = saison.regles;
    const index = indiv.index;
    const stats = new Map();
    const stat = nom => {
      const k = normTexte(nom);
      if (!stats.has(k)) stats.set(k, { nom, points: 0, athletes: new Map() });
      return stats.get(k);
    };
    for (const c of saison.clubs || []) stat(c.nom).nom = c.nom;
    for (const e of saison.etapes || []) {
      for (const ln of indiv.detailEtapes[e.id]) {
        if (!ln.club || ln.statut === 'non-licencie') continue;
        const s = stat(ln.club);
        const k = ln.cle || cleNom(ln.nom, ln.prenom);
        if (!s.athletes.has(k)) s.athletes.set(k, { nom: ln.nom, prenom: ln.prenom, points: 0, total: null });
        s.athletes.get(k).points += ln.points;
        if (regles.clubMode === 'etapes') s.points += ln.points;
      }
    }
    for (const a of indiv.athletes) {
      if (!a.classe || !a.club) continue;
      const s = stat(a.club);
      const at = s.athletes.get(a.cle);
      if (at) at.total = a.total;
      if (regles.clubMode !== 'etapes') s.points += a.total;
    }
    const groupes = GROUPES.map(g => ({ ...g, clubs: [] }));
    const exclus = [];
    for (const s of stats.values()) {
      const info = infoClub(s.nom, index);
      s.nbAthletes = s.athletes.size;
      s.detail = [...s.athletes.values()].sort((x, y) => (y.total || 0) - (x.total || 0) || y.points - x.points);
      if (!info) { exclus.push({ ...s, raison: 'Club absent du référentiel' }); continue; }
      if (info.ligue !== 'PDL') { exclus.push({ ...s, raison: 'Hors ligue Pays de la Loire' }); continue; }
      const g = groupes.find(x => x.id === info.label);
      if (!g) { exclus.push({ ...s, raison: 'Label école de triathlon non renseigné' }); continue; }
      if (s.nbAthletes < (regles.clubMinAthletes || 0)) {
        exclus.push({ ...s, raison: `Moins de ${regles.clubMinAthletes} athlètes engagés` });
        continue;
      }
      g.clubs.push(s);
    }
    for (const g of groupes) {
      g.clubs.sort((x, y) => y.points - x.points || x.nom.localeCompare(y.nom));
      g.clubs.forEach((c, i) => { c.rang = i && g.clubs[i - 1].points === c.points ? g.clubs[i - 1].rang : i + 1; });
    }
    exclus.sort((x, y) => y.points - x.points || x.nom.localeCompare(y.nom));
    return { groupes, exclus };
  }

  const api = {
    normTexte, normLicence, normSexe, licenceValide, licenceCompetition, estAbandon, cleNom, sansAccents,
    pointsPourRang, indexer, rapprocher, calculerEtape, classementIndividuel, classementClubs, GROUPES,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else racine.PtsCalcul = api;
})(this);
