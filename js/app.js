/* Interface de l'application PTS. Données stockées dans le navigateur (localStorage) + export/import JSON. */
(function () {
  'use strict';
  const C = window.PtsCalcul;
  const I = window.PtsImport;
  const CLE_STOCKAGE = 'pts-pupilles:v1';
  const REGLES_DEFAUT = {
    nbRetenues: 3, minCourses: 3, baremeTop: [100, 95, 90, 85, 80, 75, 70, 65, 60, 55], decrement: 1,
    pointsMin: 1, pointsAbandon: 1, nonLicenciesPrennentPlace: true, nonLicenciesAuGeneral: false,
    clubMode: 'classement', clubMinAthletes: 2,
  };
  const LABELS = { '23': 'Label ** ou ***', '01': 'Label * ou sans étoile', '': 'À renseigner' };
  const STATUTS = {
    ok: ['ok', 'Licencié'],
    lie: ['ok', 'Rattaché'],
    'hors-liste': ['info', 'Hors liste'],
    loisir: ['alerte', 'Licence loisir'],
    'non-licencie': ['gris', 'Non licencié'],
  };

  let donnees = charger();
  const etat = {
    vue: 'individuel', sexe: 'F', recherche: '', voirEnCours: false, etapeId: null, filtreEtape: 'tous',
    apercu: null, apercuLicencies: null, clubsOuverts: new Set(), rechercheLic: '',
  };

  // ---------- Données ----------
  function cloner(o) { return JSON.parse(JSON.stringify(o)); }
  function uid() { return Math.random().toString(36).slice(2, 9); }

  function normaliser(d) {
    if (!d || !Array.isArray(d.saisons) || !d.saisons.length) throw new Error('Fichier de sauvegarde invalide');
    for (const s of d.saisons) {
      s.regles = Object.assign({}, REGLES_DEFAUT, s.regles);
      s.etapes = s.etapes || [];
      s.licencies = s.licencies || [];
      s.clubs = s.clubs || [];
      for (const e of s.etapes) { e.id = e.id || uid(); e.resultats = e.resultats || []; e.court = e.court || e.nom || 'Étape'; }
    }
    if (!d.saisons.some(s => s.id === d.saisonActive)) d.saisonActive = d.saisons[d.saisons.length - 1].id;
    return d;
  }

  function charger() {
    try {
      const t = localStorage.getItem(CLE_STOCKAGE);
      if (t) return normaliser(JSON.parse(t));
    } catch (e) { console.warn(e); }
    return normaliser(cloner(window.PtsDefaut));
  }

  function sauver() {
    donnees.modifieLe = new Date().toISOString();
    try { localStorage.setItem(CLE_STOCKAGE, JSON.stringify(donnees)); }
    catch (e) { alert('Enregistrement impossible dans ce navigateur : ' + e.message); }
  }

  function saison() { return donnees.saisons.find(s => s.id === donnees.saisonActive); }
  function etapeCourante() { return saison().etapes.find(e => e.id === etat.etapeId); }

  // ---------- Outils d'affichage ----------
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function dateCourte(iso) {
    if (!iso) return '';
    const d = new Date(iso + 'T12:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  }
  function badge(classe, texte, titre) {
    return `<span class="badge ${classe}"${titre ? ` title="${esc(titre)}"` : ''}>${esc(texte)}</span>`;
  }
  function telecharger(nom, contenu, type) {
    const url = URL.createObjectURL(new Blob([contenu], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = nom;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function aujourdhui() { return new Date().toISOString().slice(0, 10); }
  function correspond(texte, recherche) {
    return !recherche || C.normTexte(texte).includes(C.normTexte(recherche));
  }
  const NOMS_COLONNES = { place: 'place', nom: 'nom', prenom: 'prénom', nomPrenom: 'nom + prénom', sexe: 'sexe',
    licence: 'licence', club: 'club', naissance: 'naissance', categorie: 'catégorie' };
  function nomColonne(c) { return c ? esc(NOMS_COLONNES[c] || c) : '<span class="discret">ignorée</span>'; }
  function etapesAvecResultats(s) { return s.etapes.filter(e => e.resultats.length); }

  // ---------- Rendu ----------
  let rendreEnAttente = false;
  function planifierRendu() {
    if (rendreEnAttente) return;
    rendreEnAttente = true;
    setTimeout(() => { rendreEnAttente = false; rendre(); }, 0);
  }

  function rendre() {
    const actif = document.activeElement;
    const focus = actif && actif.dataset ? actif.dataset.focus : null;
    const selection = focus && 'selectionStart' in actif ? [actif.selectionStart, actif.selectionEnd] : null;
    const defilement = window.scrollY;

    rendreEntete();
    const vues = { individuel: vueIndividuel, clubs: vueClubs, etapes: vueEtapes, licencies: vueLicencies,
      referentiel: vueReferentiel, saison: vueSaison, sauvegarde: vueSauvegarde };
    document.getElementById('vue').innerHTML = vues[etat.vue]();

    if (focus) {
      const el = document.querySelector(`[data-focus="${CSS.escape(focus)}"]`);
      if (el) {
        el.focus();
        if (selection && el.setSelectionRange) { try { el.setSelectionRange(selection[0], selection[1]); } catch (e) { /* type sans sélection */ } }
      }
    }
    window.scrollTo(0, defilement);
  }

  function rendreEntete() {
    const sel = document.getElementById('saison');
    sel.innerHTML = donnees.saisons.map(s => `<option value="${esc(s.id)}"${s.id === donnees.saisonActive ? ' selected' : ''}>${esc(s.nom)}</option>`).join('');
    document.querySelectorAll('nav [data-vue]').forEach(b => b.classList.toggle('actif', b.dataset.vue === etat.vue));
    const ind = document.getElementById('etat-sauvegarde');
    const aExporter = donnees.modifieLe && (!donnees.exporteLe || donnees.exporteLe < donnees.modifieLe);
    ind.innerHTML = (donnees.demo ? '<span class="badge demo" title="Noms, licences et dates de naissance fictifs">Démonstration</span> ' : '') + (aExporter
      ? '<button class="lien alerte" data-action="aller" data-vue="sauvegarde">● Modifications non exportées</button>'
      : '<span class="discret">Enregistré dans ce navigateur</span>');
  }

  // ---------- Classement individuel ----------
  function vueIndividuel() {
    const s = saison();
    const r = s.regles;
    const ind = C.classementIndividuel(s);
    const etapes = etapesAvecResultats(s);
    const groupe = ind.parSexe[etat.sexe];
    const filtre = a => correspond(`${a.nom} ${a.prenom} ${a.club}`, etat.recherche);
    let podium = 0;
    for (const a of groupe.classes) a.podium = a.eligible && podium < 3 ? ++podium : 0;

    const ligne = (a, classe) => `<tr class="${a.eligible ? '' : 'non-eligible'}">
      <td class="num">${classe ? `${a.rang}${a.podium ? ` <span class="medaille m${a.podium}" title="Récompensé(e)">●</span>` : ''}` : '–'}</td>
      <td class="athlete"><strong>${esc(a.nom)}</strong> ${esc(a.prenom)}</td>
      <td>${esc(a.club)} ${a.sansLicence ? badge('gris', 'non licencié') : !a.licencie ? badge('info', 'hors liste', 'Licence absente de la liste des licenciés') : ''}
        ${!a.sansLicence && a.ligue !== 'PDL' ? badge('alerte', 'hors ligue', 'Club hors Pays de la Loire ou absent du référentiel : pas de récompense') : ''}</td>
      <td class="num">${a.nbCourses}${classe ? '' : `/${r.minCourses}`}</td>
      <td class="num total">${a.total}</td>
      ${etapes.map(e => {
        const p = a.points[e.id];
        return `<td class="num pts ${p == null ? '' : a.retenues.has(e.id) ? 'retenu' : 'ecarte'}">${p == null ? '' : p}</td>`;
      }).join('')}
    </tr>`;

    const entete = `<thead><tr><th>Rang</th><th>Athlète</th><th>Club</th><th title="Nombre de courses">Courses</th><th>Total</th>
      ${etapes.map(e => `<th class="etape" title="${esc(e.nom)} – ${esc(dateCourte(e.date))}">${esc(e.court)}</th>`).join('')}</tr></thead>`;
    const classes = groupe.classes.filter(filtre);
    const enCours = groupe.enCours.filter(filtre);
    const nbF = ind.parSexe.F.classes.length;
    const nbM = ind.parSexe.M.classes.length;

    return `<section>
      <div class="barre">
        <div class="segments">
          <button data-action="sexe" data-sexe="F" class="${etat.sexe === 'F' ? 'actif' : ''}">Filles (${nbF})</button>
          <button data-action="sexe" data-sexe="M" class="${etat.sexe === 'M' ? 'actif' : ''}">Garçons (${nbM})</button>
        </div>
        <input type="search" placeholder="Rechercher un nom, un club…" value="${esc(etat.recherche)}" data-live="recherche" data-focus="recherche">
        <label class="case"><input type="checkbox" data-action="voir-en-cours" ${etat.voirEnCours ? 'checked' : ''}> Afficher les non classés (${groupe.enCours.length})</label>
        <span class="espace"></span>
        <button data-action="csv-individuel">Export CSV</button>
        <button data-action="imprimer">Imprimer</button>
      </div>
      <p class="aide">Total des <strong>${r.nbRetenues} meilleures</strong> courses, classement à partir de <strong>${r.minCourses} courses</strong>.
        Points <span class="pts retenu">retenus</span> et <span class="pts ecarte">non retenus</span>.
        <span class="medaille m1">●</span> = podium récompensé (licencié d'un club des Pays de la Loire).</p>
      ${etapes.length ? '' : '<p class="vide">Aucun résultat saisi pour cette saison. Commencez par l\'onglet <a href="#" data-action="aller" data-vue="etapes">Étapes</a>, ou <a href="#" data-action="charger-demo">chargez la démonstration</a> (saison 2026, noms fictifs).</p>'}
      <h2 class="imprime-seul">${esc(s.nom)} – classement ${etat.sexe === 'F' ? 'filles' : 'garçons'}</h2>
      <div class="tableau"><table class="classement">${entete}<tbody>
        ${classes.map(a => ligne(a, true)).join('') || `<tr><td colspan="${5 + etapes.length}" class="vide">Personne n'est encore classé.</td></tr>`}
      </tbody>
      ${etat.voirEnCours && enCours.length ? `<tbody class="en-cours"><tr><th colspan="${5 + etapes.length}">Non classés (moins de ${r.minCourses} courses)</th></tr>
        ${enCours.map(a => ligne(a, false)).join('')}</tbody>` : ''}
      </table></div>
    </section>`;
  }

  function csvIndividuel() {
    const s = saison();
    const ind = C.classementIndividuel(s);
    const etapes = etapesAvecResultats(s);
    const lignes = [['Sexe', 'Rang', 'Nom', 'Prénom', 'Club', 'Licence', 'Courses', 'Total', ...etapes.map(e => e.court)]];
    for (const sexe of ['F', 'M']) {
      for (const a of [...ind.parSexe[sexe].classes, ...ind.parSexe[sexe].enCours]) {
        lignes.push([sexe, a.classe ? a.rang : '', a.nom, a.prenom, a.club, a.cle.startsWith('NL:') ? '' : a.cle, a.nbCourses,
          a.classe ? a.total : '', ...etapes.map(e => a.points[e.id] == null ? '' : a.points[e.id])]);
      }
    }
    telecharger(`classement-individuel-${s.id}.csv`, I.versCsv(lignes), 'text/csv;charset=utf-8');
  }

  // ---------- Classement clubs ----------
  function vueClubs() {
    const s = saison();
    const cl = C.classementClubs(s);
    const mode = s.regles.clubMode === 'etapes'
      ? 'somme de <strong>tous les points d\'étape</strong> marqués par les jeunes du club'
      : 'somme des <strong>totaux des athlètes classés</strong> au classement individuel';
    const detail = c => `<tr class="detail"><td></td><td colspan="3"><ul class="athletes">
      ${c.detail.map(a => `<li><strong>${esc(a.nom)}</strong> ${esc(a.prenom)} — ${a.points} pts d'étape${a.total != null ? `, total retenu ${a.total}` : ''}</li>`).join('')}
    </ul></td></tr>`;
    const ligne = (c, rang) => {
      const ouvert = etat.clubsOuverts.has(c.nom);
      return `<tr class="cliquable" data-action="club" data-club="${esc(c.nom)}">
        <td class="num">${rang}</td><td>${ouvert ? '▾' : '▸'} ${esc(c.nom)}</td><td class="num">${c.nbAthletes}</td><td class="num total">${c.points}</td>
      </tr>${ouvert ? detail(c) : ''}`;
    };
    return `<section>
      <div class="barre"><p class="aide">Points du club : ${mode}${s.regles.clubMinAthletes ? `, au moins ${s.regles.clubMinAthletes} athlètes engagés` : ''}. Réglable dans <a href="#" data-action="aller" data-vue="saison">Saison & règles</a>.</p>
        <span class="espace"></span><button data-action="csv-clubs">Export CSV</button><button data-action="imprimer">Imprimer</button></div>
      <div class="colonnes">
      ${cl.groupes.map(g => `<div><h2>${esc(g.titre)}</h2>
        <div class="tableau"><table><thead><tr><th>Rang</th><th>Club</th><th>Athlètes</th><th>Points</th></tr></thead><tbody>
        ${g.clubs.map(c => ligne(c, c.rang)).join('') || '<tr><td colspan="4" class="vide">Aucun club.</td></tr>'}
        </tbody></table></div></div>`).join('')}
      </div>
      ${cl.exclus.length ? `<h2>Clubs non classés</h2>
        <div class="tableau"><table><thead><tr><th></th><th>Club</th><th>Athlètes</th><th>Points</th><th>Raison</th></tr></thead><tbody>
        ${cl.exclus.map(c => `<tr><td></td><td>${esc(c.nom)}</td><td class="num">${c.nbAthletes}</td><td class="num">${c.points}</td><td>${esc(c.raison)}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="aide">Labels et ligue des clubs : onglet <a href="#" data-action="aller" data-vue="referentiel">Clubs</a>.</p>` : ''}
    </section>`;
  }

  function csvClubs() {
    const s = saison();
    const cl = C.classementClubs(s);
    const lignes = [['Classement', 'Rang', 'Club', 'Athlètes', 'Points']];
    for (const g of cl.groupes) for (const c of g.clubs) lignes.push([g.titre, c.rang, c.nom, c.nbAthletes, c.points]);
    for (const c of cl.exclus) lignes.push(['Non classé : ' + c.raison, '', c.nom, c.nbAthletes, c.points]);
    telecharger(`classement-clubs-${s.id}.csv`, I.versCsv(lignes), 'text/csv;charset=utf-8');
  }

  // ---------- Étapes ----------
  function aVerifier(ln) {
    return ln.statut === 'loisir' || ln.nomDifferent || !ln.sexe
      || (ln.statut !== 'ok' && ln.statut !== 'lie' && ln.suggestions.length > 0);
  }

  function vueEtapes() {
    if (etat.etapeId && etapeCourante()) return vueEtape();
    const s = saison();
    const lignes = s.etapes.map(e => {
      const l = C.calculerEtape(e, s);
      return `<tr class="cliquable" data-action="ouvrir-etape" data-id="${esc(e.id)}">
        <td>${esc(dateCourte(e.date))}</td><td><strong>${esc(e.court)}</strong><div class="discret">${esc(e.nom)}</div></td>
        <td class="num">${l.length || ''}</td><td class="num">${l.filter(x => x.sexe === 'F').length || ''}</td><td class="num">${l.filter(x => x.sexe === 'M').length || ''}</td>
        <td class="num">${l.filter(x => x.statut === 'non-licencie' || x.statut === 'loisir').length || ''}</td>
        <td>${l.filter(aVerifier).length ? badge('alerte', l.filter(aVerifier).length + ' à vérifier') : l.length ? badge('ok', 'OK') : badge('gris', 'à saisir')}</td>
      </tr>`;
    }).join('');
    return `<section>
      <p class="aide">Cliquez sur une étape pour coller ses résultats et contrôler les licences. Le calendrier se modifie dans <a href="#" data-action="aller" data-vue="saison">Saison & règles</a>.</p>
      <div class="tableau"><table><thead><tr><th>Date</th><th>Étape</th><th>Arrivants</th><th>F</th><th>G</th><th>Sans licence</th><th>Contrôle</th></tr></thead>
      <tbody>${lignes || '<tr><td colspan="7" class="vide">Aucune étape : ajoutez-en dans Saison & règles.</td></tr>'}</tbody></table></div>
    </section>`;
  }

  function vueEtape() {
    const s = saison();
    const e = etapeCourante();
    const lignes = C.calculerEtape(e, s);
    const filtres = { tous: () => true, verifier: aVerifier, sans: x => x.statut === 'non-licencie' || x.statut === 'loisir' };
    const visibles = lignes.filter(filtres[etat.filtreEtape] || filtres.tous);
    const nbVerif = lignes.filter(aVerifier).length;
    const ap = etat.apercu;

    const statut = ln => {
      const [classe, texte] = STATUTS[ln.statut];
      let html = badge(classe, texte);
      if (ln.statut === 'lie') html += ` <button class="lien" data-action="detacher" data-i="${ln.index}">détacher</button>`;
      if (ln.statut !== 'ok' && ln.statut !== 'lie') {
        html += ln.suggestions.map(l => `<button class="suggestion" data-action="lier" data-i="${ln.index}" data-licence="${esc(l.licence)}"
          title="Rattacher ce résultat à ce licencié">↳ ${esc(l.nom)} ${esc(l.prenom)} · ${esc(l.club)}</button>`).join('');
      }
      if (ln.nomDifferent) {
        html += ' ' + badge('alerte', 'nom différent', 'Le nom saisi ne correspond pas au titulaire de la licence')
          + `<div class="discret">licence de ${esc(ln.licencie.nom)} ${esc(ln.licencie.prenom)}</div>`;
      }
      if (!ln.sexe) html += ' ' + badge('alerte', 'sexe ?');
      return html;
    };
    const champ = (ln, f, largeur) => `<input class="${largeur || ''}" value="${esc(ln.resultat[f])}" data-edit="resultat" data-i="${ln.index}" data-f="${f}" data-focus="r-${ln.index}-${f}">`;

    return `<section>
      <div class="barre"><button data-action="retour-etapes">← Toutes les étapes</button>
        <h2>${esc(e.court)} <span class="discret">${esc(e.nom)} · ${esc(dateCourte(e.date))}</span></h2></div>

      <details class="panneau" ${e.resultats.length ? '' : 'open'}>
        <summary>Importer des résultats</summary>
        <p class="aide">Copiez les lignes depuis Excel (avec la ligne d'en-tête si possible) et collez-les ci-dessous, ou choisissez un fichier CSV.
          Colonnes reconnues : place, nom, prénom (ou « Nom Prénom »), sexe, licence, club. Sans en-tête, l'ordre attendu est
          <em>Pl. · Nom · Prénom · Sexe · Licence · Club</em>. Les résultats doivent être dans l'ordre d'arrivée ; DNF / DSQ en place = abandon.</p>
        <textarea rows="6" data-k="texte-import" data-focus="texte-import" placeholder="Collez ici…">${esc(etat.texteImport || '')}</textarea>
        <div class="barre"><button class="primaire" data-action="analyser-import">Analyser</button>
          <label class="bouton">Fichier CSV… <input type="file" accept=".csv,.txt,.tsv" data-fichier="resultats" hidden></label></div>
        ${ap ? `<div class="apercu">
          <p><strong>${ap.lignes.length} ligne(s)</strong> lue(s) ${ap.avecEntete ? 'avec en-tête' : 'sans en-tête (ordre par défaut)'} ·
            colonnes : ${ap.colonnes.map(nomColonne).join(', ')}</p>
          <div class="tableau petit"><table><thead><tr><th>Pl.</th><th>Nom</th><th>Prénom</th><th>Sexe</th><th>Licence</th><th>Club</th></tr></thead><tbody>
          ${ap.lignes.slice(0, 8).map(r => `<tr><td>${esc(r.place)}</td><td>${esc(r.nom)}</td><td>${esc(r.prenom)}</td><td>${esc(r.sexe)}</td><td>${esc(r.licence)}</td><td>${esc(r.club)}</td></tr>`).join('')}
          ${ap.lignes.length > 8 ? `<tr><td colspan="6" class="discret">… et ${ap.lignes.length - 8} autres</td></tr>` : ''}
          </tbody></table></div>
          <div class="barre"><button class="primaire" data-action="valider-import" data-mode="remplacer">Remplacer les résultats de l'étape</button>
            <button data-action="valider-import" data-mode="ajouter">Ajouter à la suite</button>
            <button data-action="annuler-import">Annuler</button></div>
        </div>` : ''}
      </details>

      <div class="barre">
        <div class="segments">
          <button data-action="filtre-etape" data-filtre="tous" class="${etat.filtreEtape === 'tous' ? 'actif' : ''}">Tous (${lignes.length})</button>
          <button data-action="filtre-etape" data-filtre="verifier" class="${etat.filtreEtape === 'verifier' ? 'actif' : ''}">À vérifier (${nbVerif})</button>
          <button data-action="filtre-etape" data-filtre="sans" class="${etat.filtreEtape === 'sans' ? 'actif' : ''}">Sans licence (${lignes.filter(filtres.sans).length})</button>
        </div>
        <span class="espace"></span>
        <button data-action="ajouter-resultat">+ Ajouter une ligne</button>
        <button class="danger" data-action="vider-etape">Vider l'étape</button>
      </div>
      <p class="aide">« Hors liste » : licence compétition valide mais absente de la liste des licenciés (compte au général).
        « Non licencié » et « Licence loisir » : points d'étape seulement${s.regles.nonLicenciesPrennentPlace ? ', mais ils prennent une place au classement de l\'étape' : ''}.
        Un bouton ↳ propose un licencié de même nom : cliquez pour rattacher le résultat.</p>
      <div class="tableau"><table class="saisie"><thead><tr><th>Pl.</th><th>Nom</th><th>Prénom</th><th>Sexe</th><th title="Rang dans le sexe">Rang</th><th>Points</th><th>Statut</th><th>Licence</th><th>Club</th><th></th></tr></thead>
      <tbody>${visibles.map(ln => `<tr class="${aVerifier(ln) ? 'a-verifier' : ''}">
        <td>${champ(ln, 'place', 'xs')}</td><td>${champ(ln, 'nom')}</td><td>${champ(ln, 'prenom')}</td>
        <td><select data-edit="resultat" data-i="${ln.index}" data-f="sexe" data-focus="r-${ln.index}-sexe">
          ${['', 'F', 'M'].map(v => `<option value="${v}"${C.normSexe(ln.resultat.sexe) === v ? ' selected' : ''}>${v || '?'}</option>`).join('')}</select></td>
        <td class="num">${ln.abandon ? esc(String(ln.resultat.place).toUpperCase()) : ln.rang == null ? '–' : ln.sexe + ln.rang}</td>
        <td class="num total">${ln.points}</td>
        <td class="statut">${statut(ln)}</td>
        <td>${champ(ln, 'licence', 'l')}</td><td>${champ(ln, 'club', 'l')}</td>
        <td><button class="icone" data-action="supprimer-resultat" data-i="${ln.index}" title="Supprimer la ligne">✕</button></td>
      </tr>`).join('') || '<tr><td colspan="10" class="vide">Aucun résultat.</td></tr>'}</tbody></table></div>
    </section>`;
  }

  // ---------- Licenciés ----------
  function vueLicencies() {
    const s = saison();
    const ap = etat.apercuLicencies;
    const liste = s.licencies.map((l, i) => ({ l, i })).filter(({ l }) => correspond(`${l.nom} ${l.prenom} ${l.club} ${l.licence}`, etat.rechercheLic));
    const champ = (i, l, f, cl) => `<input class="${cl || ''}" value="${esc(l[f])}" data-edit="licencie" data-i="${i}" data-f="${f}" data-focus="l-${i}-${f}">`;
    return `<section>
      <details class="panneau" ${s.licencies.length ? '' : 'open'}>
        <summary>Importer la liste des licenciés</summary>
        <p class="aide">Collez la liste depuis Excel avec sa ligne d'en-tête (Nom, Prénom, Sexe, Numéro de licence, Club, Date de naissance, Catégorie d'âge).</p>
        <textarea rows="5" data-k="texte-licencies" data-focus="texte-licencies" placeholder="Collez ici…">${esc(etat.texteLicencies || '')}</textarea>
        <div class="barre"><button class="primaire" data-action="analyser-licencies">Analyser</button>
          <label class="bouton">Fichier CSV… <input type="file" accept=".csv,.txt,.tsv" data-fichier="licencies" hidden></label></div>
        ${ap ? `<div class="apercu"><p><strong>${ap.lignes.length} licencié(s)</strong> lu(s) · colonnes : ${ap.colonnes.map(nomColonne).join(', ')}</p>
          <div class="barre"><button class="primaire" data-action="valider-licencies" data-mode="fusionner">Ajouter / mettre à jour (par licence)</button>
          <button data-action="valider-licencies" data-mode="remplacer">Remplacer toute la liste</button>
          <button data-action="annuler-licencies">Annuler</button></div></div>` : ''}
      </details>
      <div class="barre">
        <input type="search" placeholder="Rechercher…" value="${esc(etat.rechercheLic)}" data-live="rechercheLic" data-focus="rechercheLic">
        <span class="discret">${s.licencies.length} licencié(s) : ${s.licencies.filter(l => C.normSexe(l.sexe) === 'F').length} F, ${s.licencies.filter(l => C.normSexe(l.sexe) === 'M').length} G</span>
        <span class="espace"></span><button data-action="ajouter-licencie">+ Ajouter</button>
      </div>
      <div class="tableau"><table class="saisie"><thead><tr><th>Nom</th><th>Prénom</th><th>Sexe</th><th>Licence</th><th>Club</th><th>Naissance</th><th>Catégorie</th><th></th></tr></thead>
      <tbody>${liste.map(({ l, i }) => `<tr>
        <td>${champ(i, l, 'nom')}</td><td>${champ(i, l, 'prenom')}</td><td>${champ(i, l, 'sexe', 'xs')}</td><td>${champ(i, l, 'licence', 'l')}</td>
        <td>${champ(i, l, 'club', 'l')}</td><td>${champ(i, l, 'naissance', 's')}</td><td>${champ(i, l, 'categorie', 's')}</td>
        <td><button class="icone" data-action="supprimer-licencie" data-i="${i}" title="Supprimer">✕</button></td></tr>`).join('')
        || '<tr><td colspan="8" class="vide">Aucun licencié.</td></tr>'}</tbody></table></div>
    </section>`;
  }

  // ---------- Référentiel clubs ----------
  function vueReferentiel() {
    const s = saison();
    const connus = new Set(s.clubs.map(c => C.normTexte(c.nom)));
    const vus = new Map();
    const ind = C.classementIndividuel(s);
    for (const e of s.etapes) for (const ln of ind.detailEtapes[e.id]) {
      if (!ln.club || ln.statut === 'non-licencie') continue; // le « club » d'un non-licencié est souvent sa ville
      const k = C.normTexte(ln.club);
      if (!vus.has(k)) vus.set(k, { nom: ln.club, n: 0 });
      vus.get(k).n++;
    }
    const inconnus = [...vus.entries()].filter(([k]) => !connus.has(k)).map(([, v]) => v).sort((a, b) => b.n - a.n);
    const clubs = s.clubs.map((c, i) => ({ c, i })).sort((a, b) => (a.c.ligue === b.c.ligue ? 0 : a.c.ligue === 'PDL' ? -1 : 1) || a.c.nom.localeCompare(b.c.nom));
    return `<section>
      <p class="aide">Le label de l'école de triathlon détermine le classement club. Seuls les clubs de la ligue des Pays de la Loire sont classés et récompensés.
        Pensez à mettre à jour les labels à chaque saison.</p>
      ${inconnus.length ? `<div class="panneau alerte"><strong>${inconnus.length} club(s) présent(s) dans les résultats mais absent(s) de la liste :</strong>
        <ul class="inconnus">${inconnus.map(c => `<li>${esc(c.nom)} <span class="discret">(${c.n} résultat${c.n > 1 ? 's' : ''})</span>
          <button data-action="ajouter-club" data-nom="${esc(c.nom)}" data-ligue="PDL">+ Pays de la Loire</button>
          <button data-action="ajouter-club" data-nom="${esc(c.nom)}" data-ligue="AUTRE">+ Hors ligue</button></li>`).join('')}</ul></div>` : ''}
      <div class="barre"><span class="discret">${s.clubs.filter(c => c.ligue === 'PDL').length} clubs des Pays de la Loire, ${s.clubs.filter(c => c.ligue !== 'PDL').length} hors ligue</span>
        <span class="espace"></span><button data-action="ajouter-club" data-nom="" data-ligue="PDL">+ Ajouter un club</button></div>
      <div class="tableau"><table class="saisie"><thead><tr><th>Club</th><th>Ligue</th><th>Label école de triathlon</th><th>Résultats</th><th></th></tr></thead><tbody>
      ${clubs.map(({ c, i }) => `<tr>
        <td><input class="xl" value="${esc(c.nom)}" data-edit="club" data-i="${i}" data-f="nom" data-focus="c-${i}-nom"></td>
        <td><select data-edit="club" data-i="${i}" data-f="ligue" data-focus="c-${i}-ligue">
          <option value="PDL"${c.ligue === 'PDL' ? ' selected' : ''}>Pays de la Loire</option><option value="AUTRE"${c.ligue !== 'PDL' ? ' selected' : ''}>Hors ligue</option></select></td>
        <td>${c.ligue === 'PDL' ? `<select data-edit="club" data-i="${i}" data-f="label" data-focus="c-${i}-label">
          ${Object.entries(LABELS).map(([v, t]) => `<option value="${v}"${(c.label || '') === v ? ' selected' : ''}>${t}</option>`).join('')}</select>` : '<span class="discret">–</span>'}</td>
        <td class="num">${(vus.get(C.normTexte(c.nom)) || { n: '' }).n}</td>
        <td><button class="icone" data-action="supprimer-club" data-i="${i}" title="Supprimer">✕</button></td></tr>`).join('')}
      </tbody></table></div>
    </section>`;
  }

  // ---------- Saison & règles ----------
  function vueSaison() {
    const s = saison();
    const r = s.regles;
    const num = (f, min) => `<input type="number" min="${min}" class="s" value="${esc(r[f])}" data-regle="${f}" data-focus="regle-${f}">`;
    const coche = f => `<input type="checkbox" data-regle="${f}" ${r[f] ? 'checked' : ''}>`;
    return `<section class="formulaire">
      <h2>Saison</h2>
      <div class="grille">
        <label>Nom <input value="${esc(s.nom)}" data-saison="nom" data-focus="saison-nom"></label>
      </div>

      <h2>Classement individuel</h2>
      <div class="grille">
        <label>Nombre de meilleures courses retenues ${num('nbRetenues', 1)}</label>
        <label>Nombre minimum de courses pour être classé ${num('minCourses', 1)}</label>
        <label class="large">Points des premiers (dans l'ordre, séparés par des virgules)
          <input value="${esc(r.baremeTop.join(', '))}" data-regle="baremeTop" data-focus="regle-baremeTop"></label>
        <label>Ensuite, on retire à chaque place ${num('decrement', 0)}</label>
        <label>Minimum de points à l'arrivée ${num('pointsMin', 0)}</label>
        <label>Points pour un abandon (DNF, DSQ) ${num('pointsAbandon', 0)}</label>
        <label class="case large">${coche('nonLicenciesPrennentPlace')} Les non-licenciés prennent une place au classement de l'étape (ils décalent les points des suivants)</label>
        <label class="case large">${coche('nonLicenciesAuGeneral')} Inclure les non-licenciés au classement général (identifiés par nom et prénom ; jamais récompensés)</label>
      </div>
      <p class="aide">Exemple avec ce barème : 1er ${C.pointsPourRang(1, r)} pts, 2e ${C.pointsPourRang(2, r)}, 10e ${C.pointsPourRang(10, r)}, 11e ${C.pointsPourRang(11, r)}, 20e ${C.pointsPourRang(20, r)}, 60e ${C.pointsPourRang(60, r)}. Le barème s'applique séparément aux filles et aux garçons.</p>

      <h2>Classement club</h2>
      <div class="grille">
        <label class="large">Points d'un club
          <select data-regle="clubMode" data-focus="regle-clubMode">
            <option value="classement"${r.clubMode !== 'etapes' ? ' selected' : ''}>Somme des totaux des athlètes classés au général (méthode de l'Excel 2026)</option>
            <option value="etapes"${r.clubMode === 'etapes' ? ' selected' : ''}>Somme de tous les points d'étape des jeunes du club (lecture littérale du règlement 2027)</option>
          </select></label>
        <label>Nombre minimum d'athlètes engagés ${num('clubMinAthletes', 0)}</label>
      </div>

      <h2>Calendrier</h2>
      <div class="tableau"><table class="saisie"><thead><tr><th>Date</th><th>Nom court (colonnes)</th><th>Nom complet</th><th>Résultats</th><th></th></tr></thead><tbody>
      ${s.etapes.map((e, i) => `<tr>
        <td><input type="date" value="${esc(e.date)}" data-edit="etape" data-i="${i}" data-f="date" data-focus="e-${i}-date"></td>
        <td><input value="${esc(e.court)}" data-edit="etape" data-i="${i}" data-f="court" data-focus="e-${i}-court"></td>
        <td><input class="xl" value="${esc(e.nom)}" data-edit="etape" data-i="${i}" data-f="nom" data-focus="e-${i}-nom"></td>
        <td class="num">${e.resultats.length || ''}</td>
        <td class="actions"><button class="icone" data-action="monter-etape" data-i="${i}" title="Monter">↑</button>
          <button class="icone" data-action="supprimer-etape" data-i="${i}" title="Supprimer">✕</button></td></tr>`).join('')}
      </tbody></table></div>
      <div class="barre"><button data-action="ajouter-etape">+ Ajouter une étape</button><button data-action="trier-etapes">Trier par date</button></div>

      <h2>Autres saisons</h2>
      <div class="barre">
        <label>Nouvelle saison <input class="s" placeholder="${Number(s.id) + 1 || 'Année'}" data-k="nouvelle-saison" data-focus="nouvelle-saison" value="${esc(etat.nouvelleSaison || '')}"></label>
        <button class="primaire" data-action="creer-saison">Créer à partir de ${esc(s.nom)}</button>
        <span class="espace"></span>
        <button class="danger" data-action="supprimer-saison" ${donnees.saisons.length < 2 ? 'disabled' : ''}>Supprimer ${esc(s.nom)}</button>
      </div>
      <p class="aide">La nouvelle saison reprend les règles, les clubs et le calendrier (dates décalées d'un an, sans résultats). La liste des licenciés est à réimporter.</p>
    </section>`;
  }

  // ---------- Sauvegarde ----------
  function vueSauvegarde() {
    const fmt = d => d ? new Date(d).toLocaleString('fr-FR') : 'jamais';
    return `<section class="formulaire">
      <h2>Où sont mes données ?</h2>
      <p>Les données sont enregistrées <strong>dans ce navigateur, sur ce poste</strong>. Rien n'est envoyé sur internet.
        Pour les garder en sécurité, les transmettre ou travailler sur un autre poste, exportez une sauvegarde (fichier JSON) et rouvrez-la ailleurs.</p>
      <p class="discret">Dernière modification : ${fmt(donnees.modifieLe)} · dernier export : ${fmt(donnees.exporteLe)}</p>
      <div class="barre">
        <button class="primaire" data-action="exporter">Exporter une sauvegarde</button>
        <label class="bouton">Ouvrir une sauvegarde… <input type="file" accept=".json,application/json" data-fichier="sauvegarde" hidden></label>
        <span class="espace"></span>
        <button class="danger" data-action="reinitialiser">Tout effacer</button>
      </div>
      <p class="aide">Ouvrir une sauvegarde remplace toutes les données de ce navigateur (toutes saisons).</p>
    </section>
    <section class="formulaire">
      <h2>Démonstration</h2>
      <p>Charge les résultats réels de la saison 2026 (15 étapes) avec des <strong>noms, licences et dates de naissance fictifs</strong>,
        pour essayer l'application ou la présenter. Les données actuelles de ce navigateur sont remplacées.</p>
      <div class="barre"><button data-action="charger-demo">Charger la démonstration</button></div>
    </section>`;
  }

  // ---------- Actions ----------
  function modifier(fn) { fn(); sauver(); planifierRendu(); }

  function lireFichier(input, suite) {
    const f = input.files && input.files[0];
    if (!f) return;
    const lecteur = new FileReader();
    lecteur.onload = () => { suite(String(lecteur.result)); input.value = ''; };
    lecteur.readAsText(f, 'utf-8');
  }

  const actions = {
    aller: b => { etat.vue = b.dataset.vue; etat.etapeId = null; rendre(); window.scrollTo(0, 0); },
    sexe: b => { etat.sexe = b.dataset.sexe; rendre(); },
    'voir-en-cours': b => { etat.voirEnCours = b.checked; rendre(); },
    imprimer: () => window.print(),
    'csv-individuel': csvIndividuel,
    'csv-clubs': csvClubs,
    club: b => { const n = b.dataset.club; etat.clubsOuverts.has(n) ? etat.clubsOuverts.delete(n) : etat.clubsOuverts.add(n); rendre(); },

    'ouvrir-etape': b => { etat.etapeId = b.dataset.id; etat.apercu = null; etat.texteImport = ''; etat.filtreEtape = 'tous'; rendre(); window.scrollTo(0, 0); },
    'retour-etapes': () => { etat.etapeId = null; rendre(); },
    'filtre-etape': b => { etat.filtreEtape = b.dataset.filtre; rendre(); },
    'analyser-import': () => {
      etat.apercu = I.versResultats(etat.texteImport || '');
      if (!etat.apercu.lignes.length) { etat.apercu = null; alert('Aucune ligne reconnue.'); }
      rendre();
    },
    'annuler-import': () => { etat.apercu = null; rendre(); },
    'valider-import': b => {
      const e = etapeCourante();
      if (b.dataset.mode === 'remplacer' && e.resultats.length && !confirm(`Remplacer les ${e.resultats.length} résultats existants ?`)) return;
      modifier(() => {
        e.resultats = b.dataset.mode === 'remplacer' ? etat.apercu.lignes : e.resultats.concat(etat.apercu.lignes);
        etat.apercu = null; etat.texteImport = '';
      });
    },
    'ajouter-resultat': () => modifier(() => {
      const e = etapeCourante();
      const places = e.resultats.map(r => Number(r.place)).filter(n => !isNaN(n));
      e.resultats.push({ place: places.length ? Math.max(...places) + 1 : 1, nom: '', prenom: '', sexe: '', licence: '', club: '' });
      etat.filtreEtape = 'tous';
    }),
    'supprimer-resultat': b => {
      const e = etapeCourante();
      const r = e.resultats[+b.dataset.i];
      if (confirm(`Supprimer ${r.nom} ${r.prenom} de l'étape ?`)) modifier(() => e.resultats.splice(+b.dataset.i, 1));
    },
    'vider-etape': () => {
      const e = etapeCourante();
      if (e.resultats.length && confirm(`Effacer les ${e.resultats.length} résultats de ${e.court} ?`)) modifier(() => { e.resultats = []; });
    },
    lier: b => modifier(() => { etapeCourante().resultats[+b.dataset.i].lien = b.dataset.licence; }),
    detacher: b => modifier(() => { delete etapeCourante().resultats[+b.dataset.i].lien; }),

    'analyser-licencies': () => {
      etat.apercuLicencies = I.versLicencies(etat.texteLicencies || '');
      if (!etat.apercuLicencies.lignes.length) { etat.apercuLicencies = null; alert('Aucune ligne reconnue.'); }
      rendre();
    },
    'annuler-licencies': () => { etat.apercuLicencies = null; rendre(); },
    'valider-licencies': b => {
      const s = saison();
      const nouveaux = etat.apercuLicencies.lignes;
      if (b.dataset.mode === 'remplacer' && s.licencies.length && !confirm(`Remplacer les ${s.licencies.length} licenciés existants ?`)) return;
      modifier(() => {
        if (b.dataset.mode === 'remplacer') s.licencies = nouveaux;
        else {
          const index = new Map(s.licencies.map(l => [C.normLicence(l.licence), l]));
          for (const l of nouveaux) {
            const ex = l.licence && index.get(C.normLicence(l.licence));
            if (ex) Object.assign(ex, l); else s.licencies.push(l);
          }
        }
        etat.apercuLicencies = null; etat.texteLicencies = '';
      });
    },
    'ajouter-licencie': () => modifier(() => { saison().licencies.unshift({ nom: '', prenom: '', sexe: '', licence: '', club: '', naissance: '', categorie: '' }); etat.rechercheLic = ''; }),
    'supprimer-licencie': b => {
      const l = saison().licencies[+b.dataset.i];
      if (confirm(`Supprimer ${l.nom} ${l.prenom} de la liste ?`)) modifier(() => saison().licencies.splice(+b.dataset.i, 1));
    },

    'ajouter-club': b => modifier(() => { saison().clubs.push({ nom: b.dataset.nom || 'NOUVEAU CLUB', ligue: b.dataset.ligue, label: '' }); }),
    'supprimer-club': b => {
      const c = saison().clubs[+b.dataset.i];
      if (confirm(`Retirer ${c.nom} de la liste des clubs ?`)) modifier(() => saison().clubs.splice(+b.dataset.i, 1));
    },

    'ajouter-etape': () => modifier(() => { saison().etapes.push({ id: uid(), court: 'Nouvelle étape', nom: '', date: '', resultats: [] }); }),
    'monter-etape': b => modifier(() => {
      const t = saison().etapes; const i = +b.dataset.i;
      if (i > 0) [t[i - 1], t[i]] = [t[i], t[i - 1]];
    }),
    'trier-etapes': () => modifier(() => { saison().etapes.sort((a, b) => (a.date || '9').localeCompare(b.date || '9')); }),
    'supprimer-etape': b => {
      const e = saison().etapes[+b.dataset.i];
      if (confirm(`Supprimer l'étape ${e.court}${e.resultats.length ? ` et ses ${e.resultats.length} résultats` : ''} ?`)) modifier(() => saison().etapes.splice(+b.dataset.i, 1));
    },
    'creer-saison': () => {
      const s = saison();
      const id = (etat.nouvelleSaison || String(Number(s.id) + 1)).trim();
      if (!id || id === 'NaN') return alert('Indiquez l\'année de la nouvelle saison.');
      if (donnees.saisons.some(x => x.id === id)) return alert(`La saison ${id} existe déjà.`);
      const decaler = d => { if (!d) return ''; const x = new Date(d + 'T12:00:00'); x.setFullYear(x.getFullYear() + 1); return x.toISOString().slice(0, 10); };
      modifier(() => {
        donnees.saisons.push({
          id, nom: 'PTS ' + id, regles: cloner(s.regles), clubs: cloner(s.clubs), licencies: [],
          etapes: s.etapes.map(e => ({ id: uid(), court: e.court, nom: e.nom, date: decaler(e.date), resultats: [] })),
        });
        donnees.saisonActive = id;
        etat.nouvelleSaison = '';
      });
    },
    'supprimer-saison': () => {
      const s = saison();
      if (donnees.saisons.length < 2) return;
      if (!confirm(`Supprimer définitivement ${s.nom} et toutes ses données ? Pensez à exporter une sauvegarde avant.`)) return;
      modifier(() => { donnees.saisons = donnees.saisons.filter(x => x !== s); donnees.saisonActive = donnees.saisons[donnees.saisons.length - 1].id; });
    },

    exporter: () => {
      donnees.exporteLe = new Date().toISOString();
      sauver();
      donnees.exporteLe = donnees.modifieLe;
      localStorage.setItem(CLE_STOCKAGE, JSON.stringify(donnees));
      telecharger(`pts-sauvegarde-${aujourdhui()}.json`, JSON.stringify(donnees, null, 1), 'application/json');
      rendre();
    },
    'charger-demo': () => {
      const vide = donnees.saisons.every(s => !s.licencies.length && s.etapes.every(e => !e.resultats.length));
      if (!vide && !donnees.demo && !confirm('Remplacer les données de ce navigateur par la démonstration ? Exportez d\'abord une sauvegarde si besoin.')) return;
      const appliquer = () => {
        donnees = normaliser(cloner(window.PtsDemo));
        localStorage.setItem(CLE_STOCKAGE, JSON.stringify(donnees));
        etat.etapeId = null; etat.vue = 'individuel';
        rendre();
      };
      if (window.PtsDemo) return appliquer();
      // Chargé à la demande : le jeu de démonstration n'alourdit pas l'ouverture de l'application.
      const script = document.createElement('script');
      script.src = 'js/demo.js?v=2';
      script.onload = appliquer;
      script.onerror = () => alert('Impossible de charger le jeu de démonstration (js/demo.js).');
      document.head.appendChild(script);
    },
    reinitialiser: () => {
      if (!confirm('Effacer toutes les données de ce navigateur et repartir de la saison vierge ? Exportez d\'abord une sauvegarde si besoin.')) return;
      localStorage.removeItem(CLE_STOCKAGE);
      donnees = charger();
      etat.etapeId = null;
      rendre();
    },
  };

  const editions = {
    resultat: (t, v) => {
      const r = etapeCourante().resultats[+t.dataset.i];
      const f = t.dataset.f;
      if (f === 'place') r.place = v === '' || isNaN(Number(v)) ? v.toUpperCase() : Number(v);
      else if (f === 'licence') r.licence = C.normLicence(v);
      else r[f] = v;
    },
    licencie: (t, v) => {
      const l = saison().licencies[+t.dataset.i];
      l[t.dataset.f] = t.dataset.f === 'licence' ? C.normLicence(v) : t.dataset.f === 'sexe' ? (C.normSexe(v) || v) : v;
    },
    club: (t, v) => { saison().clubs[+t.dataset.i][t.dataset.f] = v; },
    etape: (t, v) => { saison().etapes[+t.dataset.i][t.dataset.f] = v; },
  };

  // ---------- Événements ----------
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-action]');
    if (!b || b.disabled) return;
    if (b.tagName === 'A' || b.tagName === 'BUTTON') ev.preventDefault();
    if (b.type === 'checkbox') return; // traité sur « change »
    (actions[b.dataset.action] || (() => {}))(b, ev);
  });

  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.type === 'checkbox' && t.dataset.action) return actions[t.dataset.action](t);
    if (t.dataset.edit) return modifier(() => editions[t.dataset.edit](t, t.value.trim()));
    if (t.dataset.regle) {
      const f = t.dataset.regle;
      return modifier(() => {
        const r = saison().regles;
        if (t.type === 'checkbox') r[f] = t.checked;
        else if (f === 'baremeTop') r[f] = t.value.split(/[;,\s]+/).map(Number).filter(n => !isNaN(n) && n > 0);
        else if (t.type === 'number') r[f] = Math.max(0, Number(t.value) || 0);
        else r[f] = t.value;
      });
    }
    if (t.dataset.saison) return modifier(() => { saison()[t.dataset.saison] = t.value.trim() || saison().id; });
    if (t.id === 'saison') { donnees.saisonActive = t.value; etat.etapeId = null; sauver(); return rendre(); }
    if (t.dataset.fichier === 'resultats') return lireFichier(t, texte => { etat.texteImport = texte; actions['analyser-import'](); });
    if (t.dataset.fichier === 'licencies') return lireFichier(t, texte => { etat.texteLicencies = texte; actions['analyser-licencies'](); });
    if (t.dataset.fichier === 'sauvegarde') {
      return lireFichier(t, texte => {
        try {
          const d = normaliser(JSON.parse(texte));
          if (!confirm(`Remplacer les données de ce navigateur par cette sauvegarde (${d.saisons.map(s => s.nom).join(', ')}) ?`)) return;
          donnees = d;
          donnees.exporteLe = donnees.modifieLe = new Date().toISOString();
          localStorage.setItem(CLE_STOCKAGE, JSON.stringify(donnees));
          etat.etapeId = null; etat.vue = 'individuel';
          rendre();
        } catch (e) { alert('Impossible de lire ce fichier : ' + e.message); }
      });
    }
  });

  document.addEventListener('input', ev => {
    const t = ev.target;
    if (t.dataset.live) { etat[t.dataset.live] = t.value; rendre(); }
    else if (t.dataset.k === 'texte-import') etat.texteImport = t.value;
    else if (t.dataset.k === 'texte-licencies') etat.texteLicencies = t.value;
    else if (t.dataset.k === 'nouvelle-saison') etat.nouvelleSaison = t.value;
  });

  document.querySelectorAll('nav [data-vue]').forEach(b => b.addEventListener('click', () => {
    etat.vue = b.dataset.vue; etat.etapeId = null; rendre(); window.scrollTo(0, 0);
  }));

  rendre();
})();
