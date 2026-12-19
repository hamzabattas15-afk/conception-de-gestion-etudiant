// Règles identiques pour le mode simulation et le serveur Express.
const scolarite = (() => {
    const filieres = ["Développement Informatique"];
    const anneeUniversitaire = "2026 – 2027";

    // EEMCI, deuxième année. Valeurs initiales provisoires, modifiables dans Matières.
    // Aucun dossier étudiant ou relevé individuel dans les scripts publics.
    function seed() {
        const subjects = [
            ["Applications Hypermédias", 3],
            ["SGBD II", 4],
            ["Programmation de Sites Web Dynamiques", 4],
            ["Initiation à la Gestion de Projets Informatiques", 2],
            ["Assistance Technique à la Clientèle", 2],
            ["Communication Professionnelle en Français", 2],
            ["Programmation Événementielle", 3],
            ["Communication Professionnelle en Anglais", 2],
            ["Programmation Client-Serveur", 4],
            ["Production de Documents", 1]
        ].map(([nom, coefficient], i) => ({ _id: "m" + i, nom, coefficient }));
        return { students: [], subjects, grades: [], absences: [] };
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

        // Estimation en l'absence de calendrier des cours.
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
            nombreMatieres: db.subjects.length,
            totalCoefficients: db.subjects.reduce((total, m) => total + m.coefficient, 0),
            nombreNotes: db.grades.length,
            nombreAbsences: db.absences.length,
            absencesJustifiees: db.absences.filter(a => a.justifiee).length,
            absencesNonJustifiees: db.absences.filter(a => !a.justifiee).length,
            tauxReussite: evalues.length ? 100 * repartition.Admis / evalues.length : null,
            moyenneGenerale: evalues.length
                ? somme / evalues.length
                : null,
            tauxAbsence: seances
                ? 100 * db.absences.length / seances
                : 0,
            repartition
        };
    }

    return { filieres, anneeUniversitaire, seed, validate, check, calculerResultats, calculerStats };
})();

// Node.js importe ces fonctions avec require(). Dans le navigateur, le script expose scolarite.
if (typeof module !== "undefined") module.exports = scolarite;
