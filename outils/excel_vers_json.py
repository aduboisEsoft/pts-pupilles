"""Convertit le classeur PTS_V3.xlsx (saison 2026) en sauvegarde JSON pour l'application.

Usage : python -I outils/excel_vers_json.py <PTS_V3.xlsx> <dossier_sortie>

Produit dans le dossier de sortie :
  - pts-sauvegarde.json : sauvegarde à ouvrir dans l'application (saisons 2026 et 2027)
  - attendu-2026.json   : valeurs calculées par Excel, pour tests/verif.js
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

import openpyxl

# Feuille Excel -> (nom complet, date) d'après le règlement 2026
ETAPES_2026 = {
    "Vertou": ("Triathlon de Vertou (44)", "2026-05-03"),
    "Olonne": ("Triathlon Nature et famille d'Olonne (85)", "2026-05-17"),
    "Mesquer": ("Triathlon de Mesquer (44)", "2026-06-14"),
    "Laval": ("Triathlon de Laval (53)", "2026-06-14"),
    "Sablé": ("Triathlon de Sablé (72)", "2026-06-27"),
    "St Jean de Monts": ("Triathlon de Saint-Jean-de-Monts (85)", "2026-06-27"),
    "Le Mans": ("Triathlon du Mans (72)", "2026-07-11"),
    "Chesnaie": ("Triathlon de la base de loisirs de la Chesnaie (53)", "2026-07-14"),
    "Château Gontier": ("Triathlon V&B de Château-Gontier (53)", "2026-07-25"),
    "La Ferté Bernard": ("Triathlon de la Ferté-Bernard (72)", "2026-08-22"),
    "Sables dOlonne": ("Triathlon des Sables d'Olonne (85)", "2026-09-05"),
    "St Gilles Croix de Vie": ("Triathlon de Saint-Gilles-Croix-de-Vie (85)", "2026-09-06"),
    "La Flèche": ("Cross triathlon de La Flèche (72)", "2026-09-13"),
    "La Baule": ("Triathlon de La Baule (44)", "2026-09-20"),
    "Laiguillon": ("Triathlon Sud Vendée (85)", "2026-09-27"),
}

ETAPES_2027 = [
    ("Vertou", "Cross triathlon de Vertou (44)", "2027-04-25"),
    ("Le Mans", "Triathlon du Mans (72)", "2027-05-29"),
    ("Xanton", "Triathlon du lac de Xanton-Chassenon (85)", "2027-05-29"),
    ("Montreuil-Juigné", "Triathlon de Montreuil-Juigné (49)", "2027-06-06"),
    ("Sables d'Olonne", "Triathlon nature & famille des Sables d'Olonne (85)", "2027-06-06"),
    ("Mesquer", "Triathlon de Mesquer-Quimiac (44)", "2027-06-13"),
    ("Laval", "Triathlon de Laval (53)", "2027-06-19"),
    ("St Jean de Monts", "Triathlon de Saint-Jean-de-Monts (85)", "2027-06-19"),
    ("St Calais", "Triathlon de Saint-Calais (72)", "2027-06-19"),
    ("La Rincerie", "Triathlon La Rincerie – Pays de Craon (53)", "2027-07-03"),
    ("Chesnaie", "Triathlon de la base de loisirs de la Chesnaie (53)", "2027-07-14"),
    ("Château-Gontier", "Triathlon V&B de Château-Gontier (53)", "2027-07-24"),
    ("La Ferté-Bernard", "Triathlon de la Ferté-Bernard (72)", "2027-08-21"),
    ("St Gilles", "Triathlon de Saint-Gilles-Croix-de-Vie (85)", "2027-08-29"),
    ("La Flèche", "Cross triathlon de La Flèche (72)", "2027-09-12"),
    ("La Baule", "Triathlon Audencia La Baule (44)", "2027-09-26"),
    ("Sud Vendée", "Triathlon Sud Vendée (85)", "2027-09-26"),
    ("Sablé", "Triathlon de Sablé (72)", "2027-10-02"),
]

BAREME_TOP = [100, 95, 90, 85, 80, 75, 70, 65, 60, 55]


def regles(nb, club_mode, club_min, non_licencies_general):
    return {
        "nbRetenues": nb,
        "minCourses": nb,
        "baremeTop": BAREME_TOP,
        "decrement": 1,
        "pointsMin": 1,
        "pointsAbandon": 1,
        "nonLicenciesPrennentPlace": True,
        "nonLicenciesAuGeneral": non_licencies_general,
        "clubMode": club_mode,
        "clubMinAthletes": club_min,
    }


def slug(texte):
    t = unicodedata.normalize("NFD", texte).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")


def txt(v):
    return "" if v is None else str(v).strip()


def licence(v):
    t = txt(v)
    return "" if slug(t).startswith("non-licenci") else t


def main(chemin, sortie):
    wb = openpyxl.load_workbook(chemin, data_only=True)
    sortie = Path(sortie)
    sortie.mkdir(parents=True, exist_ok=True)

    etapes = []
    for titre, (nom, date) in ETAPES_2026.items():
        ws = wb[titre]
        resultats = []
        for ligne in ws.iter_rows(min_row=2, max_col=6, values_only=True):
            place, n, p, s, lic, club = ligne
            if not txt(n) and not txt(lic):
                continue
            resultats.append({
                "place": place if isinstance(place, (int, float)) else txt(place),
                "nom": txt(n), "prenom": txt(p), "sexe": txt(s).upper(),
                "licence": licence(lic), "club": txt(club),
            })
        etapes.append({"id": slug(titre), "court": titre, "nom": nom, "date": date, "resultats": resultats})

    lp = wb["Liste pupilles"]
    licencies = []
    for ligne in lp.iter_rows(min_row=2, max_col=8, values_only=True):
        n, p, s, lic, club, naissance, _cat, cat_age = ligne
        if not txt(n):
            continue
        licencies.append({
            "nom": txt(n), "prenom": txt(p), "sexe": txt(s).upper(), "licence": txt(lic),
            "club": txt(club), "naissance": txt(naissance), "categorie": txt(cat_age),
        })

    clubs = []
    vus = set()
    for ligne in wb["Classement final CLUB"].iter_rows(min_row=2, max_col=2, values_only=True):
        nom, label = ligne
        if not txt(nom):
            continue
        clubs.append({"nom": txt(nom), "label": "23" if txt(label).startswith("2") else "01", "ligue": "PDL"})
        vus.add(txt(nom))
    ind = wb["Classement final INDIV"]
    autres = sorted({txt(r[4]) for r in ind.iter_rows(min_row=2, max_col=5, values_only=True) if txt(r[4])} - vus)
    clubs += [{"nom": c, "label": "", "ligue": "AUTRE"} for c in autres]

    # Réparation : dans l'Excel, certains points de la feuille INDIV ont été saisis à la main parce que
    # la licence manquait sur la feuille de l'étape. On reporte la licence sur le résultat de l'étape.
    reparations = 0
    entetes_ind = [c.value for c in ind[1]]
    formules = openpyxl.load_workbook(chemin)["Classement final INDIV"]
    par_id = {e["id"]: e for e in etapes}
    for r, ligne in enumerate(ind.iter_rows(min_row=2, values_only=True), start=2):
        lic = txt(ligne[3])
        if not lic:
            continue
        for col in range(10, 25):
            v = formules.cell(r, col).value
            if v is None or (isinstance(v, str) and v.startswith("=")):
                continue
            for res in par_id[slug(entetes_ind[col - 1])]["resultats"]:
                if slug(res["nom"]) == slug(txt(ligne[0])) and slug(res["prenom"]) == slug(txt(ligne[1])) \
                        and res["licence"] != lic:
                    res["licence"] = lic
                    reparations += 1

    s2026 = {
        "id": "2026", "nom": "PTS 2026", "regles": regles(3, "classement", 0, True),
        "etapes": etapes, "licencies": licencies, "clubs": clubs,
    }
    s2027 = {
        "id": "2027", "nom": "PTS 2027", "regles": regles(3, "classement", 2, False),
        "etapes": [{"id": slug(c), "court": c, "nom": n, "date": d, "resultats": []} for c, n, d in ETAPES_2027],
        "licencies": [], "clubs": [dict(c) for c in clubs],
    }
    sauvegarde = {"version": 1, "saisonActive": "2026", "saisons": [s2026, s2027]}
    (sortie / "pts-sauvegarde.json").write_text(json.dumps(sauvegarde, ensure_ascii=False, indent=1), encoding="utf-8")

    # Valeurs calculées par Excel (feuille INDIV : colonnes J..X = étapes, G = total, I = rang)
    entetes = [c.value for c in ind[1]]
    attendu_ind = []
    for ligne in ind.iter_rows(min_row=2, values_only=True):
        if not txt(ligne[0]):
            continue
        points = {slug(entetes[i]): ligne[i] for i in range(9, 24) if isinstance(ligne[i], (int, float))}
        attendu_ind.append({
            "nom": txt(ligne[0]), "prenom": txt(ligne[1]), "sexe": txt(ligne[2]), "licence": txt(ligne[3]),
            "club": txt(ligne[4]), "total": ligne[6] if isinstance(ligne[6], (int, float)) else None,
            "rang": ligne[8] if isinstance(ligne[8], (int, float)) else None, "points": points,
        })
    attendu_club = [
        {"club": txt(r[0]), "points": r[2], "rang": r[3]}
        for r in wb["Classement final CLUB"].iter_rows(min_row=2, max_col=4, values_only=True) if txt(r[0])
    ]
    attendu_etapes = {}
    for titre in ETAPES_2026:
        attendu_etapes[slug(titre)] = [
            ligne[7] for ligne in wb[titre].iter_rows(min_row=2, max_col=8, values_only=True)
            if txt(ligne[1]) or txt(ligne[4])
        ]
    (sortie / "attendu-2026.json").write_text(
        json.dumps({"etapes": attendu_etapes, "individuel": attendu_ind, "clubs": attendu_club}, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"{len(etapes)} étapes, {sum(len(e['resultats']) for e in etapes)} résultats, "
          f"{len(licencies)} licenciés, {len(clubs)} clubs, {reparations} licence(s) reportée(s) -> {sortie}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
