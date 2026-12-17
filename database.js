// Accès aux collections MongoDB d'EduGest.
const { ObjectId } = require("mongodb");
const bcrypt = require("bcryptjs");
const { seed, validate } = require("./scolarite");

const champs = {
    students: ["nom", "prenom", "email", "cne", "filiere", "dateInscription"],
    subjects: ["nom", "coefficient"],
    grades: ["student", "subject", "valeur"],
    absences: ["student", "subject", "date", "justifiee"]
};
const collections = Object.keys(champs);

function erreur(status, message) {
    return Object.assign(new Error(message), { status });
}

function identifiant(id) {
    if (typeof id !== "string" || !/^[0-9a-f]{24}$/i.test(id)) {
        throw erreur(400, "Identifiant incorrect.");
    }
    return new ObjectId(id);
}

// Initialisation réservée à une base vide. Ne jamais remplacer les données existantes.
async function initialiser(db, config) {
    await db.collection("users").createIndex({ email: 1 }, { unique: true });
    await db.collection("sessions").createIndex({ expiration: 1 }, { expireAfterSeconds: 0 });
    await db.collection("students").createIndex({ cne: 1 }, { unique: true });
    await db.collection("students").createIndex({ email: 1 }, { unique: true });
    await db.collection("subjects").createIndex(
        { nom: 1 }, { unique: true, collation: { locale: "fr", strength: 2 } }
    );
    await db.collection("grades").createIndex({ student: 1, subject: 1 }, { unique: true });
    await db.collection("absences").createIndex(
        { student: 1, subject: 1, date: 1 }, { unique: true }
    );

    if (await db.collection("users").findOne({}, { projection: { _id: 1 } })) return;

    const email = config.ADMIN_EMAIL?.trim().toLowerCase();
    const password = config.ADMIN_PASSWORD;
    if (!email || !password || password.length < 8 || Buffer.byteLength(password) > 72) {
        throw new Error("Définissez ADMIN_EMAIL et ADMIN_PASSWORD (8 caractères minimum, 72 octets maximum).");
    }
    let vide = true;
    for (const nom of collections) {
        if (await db.collection(nom).findOne({}, { projection: { _id: 1 } })) vide = false;
    }

    if (vide && config.SEED_DEMO === "true") {
        const donnees = seed();
        // Remplacer les identifiants du jeu de démonstration par des ObjectId.
        const ids = new Map();
        for (const nom of collections) {
            const documents = donnees[nom].map(ligne => {
                const _id = new ObjectId();
                ids.set(ligne._id, _id);
                const document = { ...ligne, _id };
                if (ligne.student) document.student = ids.get(ligne.student);
                if (ligne.subject) document.subject = ids.get(ligne.subject);
                return document;
            });
            await db.collection(nom).insertMany(documents);
        }
    }
    await db.collection("users").insertOne({ email, password: await bcrypt.hash(password, 12) });
}

// Ne transmettre à MongoDB que les champs du modèle, après contrôle de leur type.
function valider(nom, body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw erreur(400, "Un objet JSON est attendu.");
    }
    const data = {};
    for (const cle of champs[nom]) {
        const valeur = body[cle];
        if (cle === "justifiee") {
            if (typeof valeur !== "boolean") throw erreur(400, "Justification invalide.");
        } else if (cle === "coefficient" || cle === "valeur") {
            if (typeof valeur !== "number" || !Number.isFinite(valeur)) {
                throw erreur(400, "Une valeur numérique est requise.");
            }
        } else if (typeof valeur !== "string" || !valeur.trim() || valeur.length > 254) {
            throw erreur(400, "Champ manquant ou invalide (" + cle + ").");
        }
        data[cle] = valeur;
    }
    try {
        return validate(nom, data);
    } catch (e) {
        throw erreur(400, e.message);
    }
}

async function enregistrer(db, nom, data, id = null) {
    const collection = db.collection(nom);
    const ligne = valider(nom, data);
    if (nom === "grades" || nom === "absences") {
        ligne.student = identifiant(ligne.student);
        ligne.subject = identifiant(ligne.subject);
        const etudiant = await db.collection("students").findOne({ _id: ligne.student });
        const matiere = await db.collection("subjects").findOne({ _id: ligne.subject });
        if (!etudiant || !matiere) throw erreur(400, "Étudiant ou matière introuvable.");
        if (nom === "absences" && ligne.date < etudiant.dateInscription) {
            throw erreur(400, "L’absence précède l’inscription.");
        }
    }
    if (nom === "students" && id) {
        const anterieure = await db.collection("absences").findOne({
            student: id, date: { $lt: ligne.dateInscription }
        });
        if (anterieure) throw erreur(409, "Une absence existe avant cette date d’inscription.");
    }

    try {
        if (!id) {
            const resultat = await collection.insertOne(ligne);
            return { ...ligne, _id: resultat.insertedId };
        }
        const resultat = await collection.replaceOne({ _id: id }, ligne);
        if (!resultat.matchedCount) throw erreur(404, "Enregistrement introuvable.");
        return { ...ligne, _id: id };
    } catch (e) {
        if (e.code !== 11000) throw e;
        const conflits = {
            students: "CNE ou e-mail déjà utilisé.",
            subjects: "Matière déjà enregistrée.",
            grades: "Une note existe déjà. Modifiez-la.",
            absences: "Absence déjà enregistrée."
        };
        throw erreur(409, conflits[nom]);
    }
}

async function supprimer(db, nom, id) {
    const collection = db.collection(nom);
    if (!await collection.findOne({ _id: id })) throw erreur(404, "Enregistrement introuvable.");
    // MongoDB local autonome ne possède pas de suppression en cascade automatique.
    if (nom === "students" || nom === "subjects") {
        const lien = nom === "students" ? { student: id } : { subject: id };
        await db.collection("grades").deleteMany(lien);
        await db.collection("absences").deleteMany(lien);
    }
    await collection.deleteOne({ _id: id });
}

async function lireDonnees(db) {
    const donnees = {};
    await Promise.all(collections.map(async nom => {
        donnees[nom] = await db.collection(nom).find().toArray();
    }));
    return donnees;
}

module.exports = { initialiser, collections, identifiant, enregistrer, supprimer, lireDonnees, erreur };
