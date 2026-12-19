// Migration ponctuelle EEMCI. Ce script n'est ni servi au navigateur ni lancé au démarrage.
// Lancer hors ligne après sauvegarde. Il n'écrit jamais dans students, users ou sessions.
const { MongoClient, ObjectId, BSON } = require("mongodb");
const { seed, calculerStats } = require("./scolarite");
const { isDeepStrictEqual } = require("node:util");

const code = "EEMCI-2026-2027";
const noms = [
    "Hamza Battas", "Mehdi Mahtat", "Zakaria Lahrech",
    "Amin Khalkhal", "Hadil Sadiki", "Hiba Abdlaoui"
];
// Données de démonstration uniquement. Une ligne par étudiant, une colonne par matière.
const notes = [
    [16, 15.5, 18, 14, 13.5, 15, 17, 14.5, 16.5, 18.5],
    [13, 14, 12.5, 15, 12, 11.5, 13.5, 16, 14.5, 17],
    [11.5, 10, 12, 13.5, 14, 10.5, 9.5, 12.5, 11, 15],
    [9, 8.5, 10, 8, 11, 10.5, 7.5, 12, 8, 11.5],
    [17.5, 18, 19.5, 16, 14, 17, 15.5, 18.5, 17, 16.5],
    [7.5, 6, 8, 8.5, 9, 7, 6.5, 10, 7, 9.5]
];
// Numéros d'étudiant et de matière à partir de 1, date, justificatif.
const absences = [
    [2, 3, "2026-09-24", true],  [4, 1, "2026-09-29", false],
    [1, 5, "2026-10-02", true],  [6, 2, "2026-10-07", false],
    [3, 8, "2026-10-12", true],  [5, 4, "2026-10-16", true],
    [4, 7, "2026-10-21", true],  [2, 6, "2026-10-26", false],
    [6, 9, "2026-11-03", true],  [3, 10, "2026-11-09", false],
    [1, 2, "2026-11-13", true],  [4, 9, "2026-11-20", false],
    [3, 1, "2026-11-26", true],  [6, 5, "2026-12-04", false],
    [6, 3, "2026-12-11", true]
];
const tailles = { subjects: 8, grades: 48, absences: 7 };
const tables = Object.keys(tailles);
const archive = nom => "archive_" + nom + "_2025_2026";
const lire = (db, nom) => db.collection(nom).find().sort({ _id: 1 }).toArray();
function verifier(ok, message) {
    if (!ok) throw new Error(message);
}

function verifierIdentite(documents, originaux, nom) {
    const comparer = liste => liste.map(d => BSON.serialize(d).toString("hex")).sort();
    verifier(isDeepStrictEqual(comparer(documents), comparer(originaux)), "Contenu différent pour " + nom);
}

function verifierLiens(lignes, etudiants, matieres) {
    for (const ligne of lignes) {
        verifier(ligne.student instanceof ObjectId && etudiants.some(e => e._id.equals(ligne.student)),
            "Référence étudiant invalide");
        verifier(ligne.subject instanceof ObjectId && matieres.some(m => m._id.equals(ligne.subject)),
            "Référence matière invalide");
    }
}

function construire(etudiants, ids) {
    const subjects = seed().subjects.map(({ nom, coefficient }, i) => ({ _id: ids.subjects[i], nom, coefficient }));
    const grades = [];
    for (const [i, etudiant] of etudiants.entries()) {
        subjects.forEach((matiere, j) => {
            const valeur = notes[i][j];
            verifier(valeur >= 6 && valeur <= 19.5, "Note hors limites");
            grades.push({ _id: ids.grades[grades.length], student: etudiant._id, subject: matiere._id, valeur });
        });
    }
    const jour = new Date().toLocaleDateString("sv-SE", { timeZone: "Africa/Casablanca" });
    const historique = absences.map(([i, j, date, justifiee], k) => {
        const e = etudiants[i - 1];
        verifier(date >= String(e.dateInscription).slice(0, 10) && date <= jour &&
            new Date(date + "T12:00:00Z").getUTCDay() !== 0, "Date d’absence invalide");
        return { _id: ids.absences[k], student: e._id, subject: subjects[j - 1]._id, date, justifiee };
    });
    const donnees = { students: etudiants, subjects, grades, absences: historique };
    const stats = calculerStats(donnees);
    verifier(stats.nombreMatieres === 10 && stats.totalCoefficients === 27 && stats.nombreNotes === 60 &&
        stats.nombreAbsences === 15 && stats.absencesJustifiees === 9 && stats.absencesNonJustifiees === 6 &&
        stats.repartition.Admis === 4 && stats.repartition.Rattrapage === 1 && stats.repartition["Ajourné"] === 1,
        "Jeu de démonstration incohérent");
    return donnees;
}

// Une copie interrompue peut reprendre sans remplacer les documents déjà écrits.
async function copier(db, nom, documents) {
    const existants = new Set((await lire(db, nom)).map(d => String(d._id)));
    const aInserer = documents.filter(d => !existants.has(String(d._id)));
    if (aInserer.length) await db.collection(nom).insertMany(aInserer);
}

async function migrer(db) {
    verifier(db.databaseName === "edugest_v2" || /^edugest_test_[a-f0-9]{24}$/.test(db.databaseName),
        "Base non autorisée");
    const suivi = db.collection("migrations");
    let etat = await suivi.findOne({ _id: code });
    if (etat?.phase === "terminee") return "Déjà effectuée, aucune écriture.";

    const originaux = await lire(db, "students");
    const etudiants = noms.map(n => originaux.find(e => e.prenom + " " + e.nom === n));
    verifier(originaux.length === 6 && etudiants.every(e => e && e._id instanceof ObjectId &&
        e.filiere === "Développement Informatique"), "Les six étudiants ne correspondent pas. Arrêt.");
    const admins = await lire(db, "users");
    verifier(admins.length === 1, "Compte administrateur inattendu");
    const ids = etat?.ids || {
        subjects: Array.from({ length: 10 }, () => new ObjectId()),
        grades: Array.from({ length: 60 }, () => new ObjectId()),
        absences: Array.from({ length: 15 }, () => new ObjectId())
    };
    const nouveau = construire(etudiants, ids);
    const anciens = {};
    for (const nom of tables) {
        anciens[nom] = await lire(db, etat?.phase === "archivee" ? archive(nom) : nom);
        verifier(anciens[nom].length === tailles[nom], "Effectif historique inattendu pour " + nom);
        if (!etat) verifier(!await db.collection(archive(nom)).findOne({}), "Archive préexistante, arrêt.");
    }
    verifierLiens([...anciens.grades, ...anciens.absences], etudiants, anciens.subjects);
    verifier(anciens.subjects.every(m => !nouveau.subjects.some(n => n.nom === m.nom)), "Années déjà mélangées");
    if (!etat) {
        etat = { _id: code, phase: "copie", ids };
        await suivi.insertOne(etat);
    }

    if (etat.phase === "copie") {
        for (const nom of tables) {
            await copier(db, archive(nom), anciens[nom]);
            verifierIdentite(await lire(db, archive(nom)), anciens[nom], archive(nom));
        }
        await suivi.updateOne({ _id: code }, { $set: { phase: "archivee" } });
    }

    // MongoDB autonome. Vérifier toutes les copies avant de retirer les seuls originaux archivés.
    for (const nom of tables) {
        const actifs = await lire(db, nom);
        const anciensActifs = actifs.filter(d => !ids[nom].some(id => id.equals(d._id)));
        const attendus = anciens[nom].filter(d => anciensActifs.some(a => a._id.equals(d._id)));
        verifierIdentite(anciensActifs, attendus, nom);
        await copier(db, nom, nouveau[nom]);
        verifierIdentite(await lire(db, nom), [...attendus, ...nouveau[nom]], nom);
        verifierIdentite(await lire(db, archive(nom)), anciens[nom], archive(nom));
    }
    for (const nom of ["grades", "absences", "subjects"]) {
        for (const doc of anciens[nom]) {
            // Ne pas retirer une ligne qui aurait changé depuis la copie.
            await db.collection(nom).deleteOne(doc);
        }
        verifierIdentite(await lire(db, nom), nouveau[nom], nom);
    }
    verifierIdentite(await lire(db, "students"), originaux, "étudiants");
    verifierIdentite(await lire(db, "users"), admins, "administrateur");
    await suivi.updateOne({ _id: code }, {
        $set: { phase: "terminee", date: new Date() }, $unset: { ids: "" }
    });
    return "Archives et données actives contrôlées. Migration terminée.";
}

if (require.main === module) {
    const client = new MongoClient("mongodb://127.0.0.1:27017", { serverSelectionTimeoutMS: 5000 });
    migrer(client.db("edugest_v2")).then(console.log).catch(e => {
        console.error(e.code ? "Erreur MongoDB " + e.code : e.message);
        process.exitCode = 1;
    }).finally(() => client.close());
}
module.exports = { migrer };
