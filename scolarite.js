// Règles identiques pour le mode simulation et le serveur Express.
const scolarite = (() => {
    // Liste des filières
    const filieres = [
        "Développement Informatique",
        "Administration des Réseaux Informatiques"
    ];

    // Les identifiants, dates, notes et absences sont des données de démonstration.
    function seed() {
        const noms = [
            "Hamza Battas",
            "Mehdi Mahtat",
            "Zakaria Lahrech",
            "Amin Khalkhal",
            "Hadil Sadiki",
            "Hiba Abdlaoui",
            "Aya Chraibi",
            "Omar El Fassi",
            "Ghita Lahlou",
            "Mehdi Ziani",
            "Kenza Belhaj",
            "Ilyas Ait Ali",
            "Nour Mansouri",
            "Adam Ouazzani",
            "Zineb El Harrak",
            "Anas Saidi",
            "Rania Cherkaoui",
            "Ayoub Bennis",
            "Sara Amrani",
            "Bilal Tahiri"
        ];

        // Création des étudiants
        const students = noms.map((name, i) => {
            const [prenom, ...suite] = name.split(" ");
            return {
                _id: "e" + i,
                prenom: prenom,
                nom: suite.join(" "),
                email: name.toLowerCase()
                    .replaceAll(" ", ".") + "@etu.ecole.ma",
                cne: "G" + (140230001 + i),
                filiere: i < 10 ? filieres[0] : filieres[1],
                dateInscription: "2026-09-" + [10, 11, 14, 15, 16, 17, 18, 21, 22, 23][i % 10]
            };
        });

        // Création des matières
        const subjects = [
            ["Programmation structurée", 4],
            ["Programmation orientée objet", 4],
            ["Système de gestion de base de données", 3],
            ["Conception et modélisation d'un système d'information", 3],
            ["Mathématiques appliquées à l'informatique", 2],
            ["Introduction aux réseaux informatiques", 2],
            ["Communication en anglais", 2],
            ["Communication interpersonnelle", 1]
        ].map(([nom, coefficient], i) => ({
            _id: "m" + i,
            nom: nom,
            coefficient: coefficient
        }));
        const grades = [];
        const absences = [];

        // Une ligne par étudiant, dans l'ordre des huit matières ci-dessus.
        const notes = [
            [16, 15.5, 14, 15, 13, 12.5, 16, 14],
            [13, 14, 12.5, 11, 10, 13, 14.5, 15],
            [14, 12, 15, 11.5, 13, 14, 10, 12],
            [12, 11.5, 10, 13, 9, 12, 11, 14],
            [15, 16, 17, 14, 15.5, 12, 16, 17],
            [13.5, 14, 12, 15, 11, 10.5, 15, 16],
            [11, 12, 14, 10, 8.5, 11, 12, 13],
            [8, 7.5, 9, 10, 6, 10, 12, 11],
            [12, 13, 11, 10.5, 14, 12, 13, 15],
            [6, 5, 7, 8, 4.5, 9, 10, 8],
            [14, 11, 15, 12.5, 13, 17, 14, 15],
            [7, 8, 9.5, 8, 9, 12, 10, 11],
            [10, 9.5, 11, 10, 12, 14, 13, 11],
            [11.5, 12, 13, 14, 10, 16, 11, 14],
            [8.5, 9, 7, 9, 8, 11, 10, 12],
            [7, 5.5, 6, 7, 5, 9, 8, 10],
            [12, 11.5, 14, 13, 12, 15, 14, 16],
            [5.5, 7, 6.5, 8, 6, 10, 9, 8],
            [9, 8, 10, 8.5, 7, 12, 11, 10],
            [7, 9.5, 8, 9, 8, 10.5, 12, 11]
        ];

        // Génération des notes et des absences
        students.forEach((student, i) => {
            subjects.forEach((subject, j) => {
                const valeur = notes[i][j];
                grades.push({
                    _id: "g" + grades.length,
                    student: student._id,
                    subject: subject._id,
                    valeur: valeur
                });
                if ((i + j * 3) % 7 === 0) {
                    absences.push({
                        _id: "a" + absences.length,
                        student: student._id,
                        subject: subject._id,
                        date: "2026-11-" +
                            [10, 11, 12, 13, 16, 17, 19, 20][j],
                        justifiee: i % 2 === 0
                    });
                }
            });
        });
        return {
            students,
            subjects,
            grades,
            absences
        };
    }

    // Vérification des champs communs aux deux modes.
    function check(condition, message) {
        if (!condition) {
            throw new Error(message);
        }
    }
    function validDate(value) {
        const date = new Date(value);
        return /^\d{4}-\d{2}-\d{2}$/.test(value)
            && !isNaN(date)
            && date.toISOString().startsWith(value);
    }
    function validate(type, data) {
        const row = { ...data };

        // L'identifiant est géré séparément
        delete row._id;

        // Supprimer les espaces inutiles
        for (const key in row) {
            if (typeof row[key] === "string") {
                row[key] = row[key].trim();
            }
        }

        // Validation d'un étudiant
        if (type === "students") {
            check(
                row.nom && row.prenom && row.cne,
                "Nom, prénom et CNE obligatoires."
            );
            check(
                /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email),
                "Adresse e-mail invalide."
            );
            check(
                filieres.includes(row.filiere),
                "Choisissez une filière."
            );
            check(
                validDate(row.dateInscription),
                "Date d’inscription invalide."
            );
            row.cne = row.cne.toUpperCase();
            row.email = row.email.toLowerCase();
        }

        // Validation d'une matière
        else if (type === "subjects") {
            row.coefficient = Number(row.coefficient);
            check(
                row.nom,
                "Indiquez le nom de la matière."
            );
            check(
                Number.isFinite(row.coefficient)
                    && row.coefficient > 0,

                "Le coefficient doit être positif."
            );
        }

        // Validation des notes et des absences
        else {
            check(
                row.student && row.subject,
                "Sélectionnez un étudiant et une matière."
            );
            if (type === "grades") {
                check(
                    row.valeur !== "" && row.valeur != null,
                    "Saisissez une note."
                );
                row.valeur = Number(row.valeur);
                check(
                    row.valeur >= 0 && row.valeur <= 20,
                    "La note doit être comprise entre 0 et 20."
                );
            } else {
                check(
                    validDate(row.date),
                    "Date d’absence invalide."
                );
                check(
                    typeof row.justifiee === "boolean",
                    "Précisez si l’absence est justifiée."
                );
            }
        }
        return row;
    }

    function calculerResultats(db, avecDetail = false) {
        const { students: eleves, subjects: matieres, grades: notes } = db;
        // Une seule note par étudiant et par matière dans le modèle.
        const notesParPaire = new Map();
        for (const note of notes) {
            notesParPaire.set(note.student + ":" + note.subject, note);
        }
        return eleves.map(student => {
            let points = 0;
            let total = 0;
            const detail = [];
            for (const matiere of matieres) {
                const note = notesParPaire.get(student._id + ":" + matiere._id);

                // Une matière sans note apparaît sur le relevé, sans peser sur la moyenne.
                if (avecDetail) {
                    detail.push({
                        matiere: matiere.nom,
                        coefficient: matiere.coefficient,
                        valeur: note?.valeur ?? null
                    });
                }
                if (!note) continue;

                // Note multipliée par son coefficient
                points += note.valeur
                    * matiere.coefficient;
                total += matiere.coefficient;
            }

            // Calcul de la moyenne pondérée
            const moyenne = total
                ? points / total
                : null;
            let resultat;
            if (moyenne === null) {
                resultat = "Non évalué";
            } else if (moyenne >= 10) {
                resultat = "Admis";
            } else if (moyenne >= 8) {
                resultat = "Rattrapage";
            } else {
                resultat = "Ajourné";
            }
            const ligne = { student, moyenne, resultat };
            if (avecDetail) {
                ligne.detail = detail;
                ligne.points = points;
                ligne.totalCoefficients = total;
            }
            return ligne;
        });
    }

    function calculerStats(db) {
        const rows = calculerResultats(db);
        const repartition = {
            "Admis": 0,
            "Rattrapage": 0,
            "Ajourné": 0,
            "Non évalué": 0
        };

        // Compter les résultats
        for (const row of rows) {
            repartition[row.resultat]++;
        }

        // Étudiants qui possèdent au moins une note
        const evalues = rows.filter(
            row => row.moyenne !== null
        );
        const somme = evalues.reduce(
            (sum, row) => sum + row.moyenne,
            0
        );

        // Hypothèse de simulation :
        // au moins 6 séances par matière.
        // Une date distincte représente une séance.
        let seances = 0;
        for (const matiere of db.subjects) {
            const dates = db.absences
                .filter(
                    a => String(a.subject) === String(matiere._id)
                )
                .map(a => a.date);
            seances += rows.length
                * Math.max(6, new Set(dates).size);
        }
        return {
            nombreEtudiants: rows.length,
            moyenneGenerale: evalues.length
                ? somme / evalues.length
                : null,
            tauxAbsence: seances
                ? 100 * db.absences.length / seances
                : 0,
            repartition
        };
    }

    return { filieres, seed, validate, check, calculerResultats, calculerStats };
})();

// Node.js importe ces fonctions avec require(). Dans le navigateur, le script expose scolarite.
if (typeof module !== "undefined") module.exports = scolarite;
