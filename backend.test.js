// Tests d'intégration avec une base temporaire distincte, sur le MongoDB local.
const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomBytes } = require("node:crypto");
const { MongoClient, ObjectId } = require("mongodb");
const { initialiser } = require("./database");
const { creerApplication } = require("./server");
const { migrer } = require("./migration-2026");
const { calculerStats, calculerResultats, seed } = require("./scolarite");

test("Catalogue seul, aucune réinjection et calcul sans note", () => {
    const d = seed();
    assert.equal(d.students.length + d.absences.length + d.grades.length, 0);
    d.students = Array.from({ length: 6 }, (_, i) => ({ _id: String(i) }));
    const stats = calculerStats(d);
    assert.equal(stats.totalCoefficients, 27);
    assert.equal(stats.nombreMatieres, 10);
    assert.equal(stats.tauxReussite, null);
    assert.equal(stats.moyenneGenerale, null);
    assert.equal(stats.tauxAbsence, 0);
    assert.equal(stats.repartition["Non évalué"], 6);
    assert.ok(calculerResultats(d).every(r => r.moyenne === null));
});

// Reproduire le schéma de l'année passée uniquement dans la base temporaire.
async function preparerAncienneAnnee(db) {
    const noms = ["Hamza Battas", "Mehdi Mahtat", "Zakaria Lahrech", "Amin Khalkhal", "Hadil Sadiki", "Hiba Abdlaoui"];
    const inscrits = noms.map((nom, i) => ({
        _id: new ObjectId(), prenom: nom.split(" ")[0], nom: nom.split(" ")[1],
        filiere: "Développement Informatique", email: "eleve" + i + "@example.org",
        dateInscription: "2026-09-10", cne: "TEST" + i
    }));
    const cours = Array.from({ length: 8 }, (_, i) => ({
        _id: new ObjectId(), nom: "Ancienne matière " + i, coefficient: 2
    }));
    const liens = inscrits.flatMap(e => cours.map(m => ({ student: e._id, subject: m._id })));
    await db.collection("students").insertMany(inscrits);
    await db.collection("subjects").insertMany(cours);
    await db.collection("grades").insertMany(liens.map(l => ({ ...l, valeur: 10 })));
    await db.collection("absences").insertMany(liens.slice(0, 7).map(l => ({
        ...l, date: "2026-09-22", justifiee: true
    })));
}

test("EduGest sur MongoDB local", async t => {
    const client = new MongoClient("mongodb://127.0.0.1:27017", { serverSelectionTimeoutMS: 4000 });
    await client.connect();
    const nomTest = "edugest_test_" + new ObjectId().toHexString();
    const db = client.db(nomTest);
    let serveur;
    t.after(async () => {
        if (serveur) await new Promise(resolve => serveur.close(resolve));
        try {
            if (db.databaseName === nomTest) await db.dropDatabase();
        } finally {
            await client.close();
        }
    });

    const config = {
        ADMIN_EMAIL: "test@example.org", ADMIN_PASSWORD: "mot-de-passe-test", SEED_DEMO: "false"
    };
    await initialiser(db, config);
    await t.test("Protection de la promotion et archivage fidèle", async () => {
        await assert.rejects(migrer(db), /six étudiants/);
        await preparerAncienneAnnee(db);
        const originaux = {};
        for (const nom of ["students", "subjects", "absences", "grades"]) {
            originaux[nom] = await db.collection(nom).find().sort({ _id: 1 }).toArray();
        }
        await migrer(db);
        await migrer(db);
        for (const [nom, docs] of Object.entries(originaux)) {
            const destination = nom === "students" ? nom : "archive_" + nom + "_2025_2026";
            assert.deepEqual(await db.collection(destination).find().sort({ _id: 1 }).toArray(), docs);
        }
    });
    await initialiser(db, config);
    const app = creerApplication(db, randomBytes(32).toString("hex"));
    serveur = app.listen(0, "127.0.0.1");
    await once(serveur, "listening");
    const adresse = "http://127.0.0.1:" + serveur.address().port;
    let token;

    async function appel(route, methode = "GET", data, statut = 200) {
        const headers = { "Content-Type": "application/json" };
        if (token) headers.Authorization = "Bearer " + token;
        const reponse = await fetch(adresse + "/api/" + route, {
            method: methode, headers, body: methode === "GET" ? undefined : JSON.stringify(data)
        });
        const corps = await reponse.json().catch(() => null);
        assert.equal(reponse.status, statut, methode + " " + route + " " + (corps?.message || ""));
        return corps;
    }

    await t.test("Accès protégé, compte initial unique et jeton", async () => {
        assert.equal(await db.collection("users").countDocuments(), 1);
        assert.notEqual((await db.collection("users").findOne()).password, config.ADMIN_PASSWORD);
        for (const chemin of ["/.env", "/server.js", "/database.js", "/package.json", "/backup_edugest.gz", "/migration-2026.js"]) {
            assert.equal((await fetch(adresse + chemin)).status, 404);
        }
        await appel("students", "GET", null, 401);
        await appel("auth/login", "POST", { email: config.ADMIN_EMAIL, password: "incorrect" }, 401);
        token = "invalide";
        await appel("stats", "GET", null, 401);
        token = (await appel("auth/login", "POST", {
            email: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD
        })).token;
        assert.ok(token);
    });

    await t.test("Données initiales et statistiques", async () => {
        for (const [nom, taille] of Object.entries({ students: 6, subjects: 10, grades: 60, absences: 15 })) {
            assert.equal((await appel(nom)).length, taille);
        }
        const stats = await appel("stats");
        assert.equal(stats.moyenneGenerale.toFixed(2), "12.54");
        assert.equal(stats.tauxAbsence.toFixed(2), "4.17");
        assert.deepEqual(stats.repartition, { Admis: 4, Rattrapage: 1, "Ajourné": 1, "Non évalué": 0 });
        assert.equal((await appel("results?detail=true"))[0].detail.length, 10);
        assert.equal(stats.totalCoefficients, 27);
        assert.equal(stats.absencesJustifiees, 9);
        assert.equal(stats.absencesNonJustifiees, 6);
        assert.equal(stats.tauxReussite.toFixed(2), "66.67");
    });

    const eleve = {
        nom: "Test", prenom: "Sara", email: "SARA@example.org", cne: "t1234",
        dateInscription: "2026-09-01", filiere: "Développement Informatique"
    };
    const cours = { nom: "Programmation", coefficient: 4 };
    const matiere = await appel("subjects", "POST", cours, 201);
    const inscrit = await appel("students", "POST", eleve, 201);
    const lien = { student: inscrit._id, subject: matiere._id };
    const resultat = async () => (await appel("results")).find(r => r.student._id === inscrit._id);

    await t.test("Inscriptions, matières, modifications et champs invalides", async () => {
        assert.equal(inscrit.cne, "T1234");
        assert.equal((await resultat()).moyenne, null);
        await appel("students", "POST", eleve, 409);
        await appel("subjects", "POST", { ...cours, nom: "programmation" }, 409);
        await appel("subjects", "POST", { ...cours, coefficient: 0 }, 400);
        await appel("students", "POST", { ...eleve, nom: { valeur: 1 } }, 400);
        await appel("students", "POST", { ...eleve, dateInscription: "2026-02-30" }, 400);
        await appel("students/abc", "GET", null, 400);
        await appel("students/" + inscrit._id, "PUT", { ...eleve, prenom: "Lina" });
        assert.equal((await appel("students/" + inscrit._id)).prenom, "Lina");
        await appel("subjects/" + matiere._id, "PUT", { ...cours, coefficient: 1.5 });
        assert.equal((await appel("subjects/" + matiere._id)).coefficient, 1.5);
    });

    await t.test("Notes, seuils et moyenne pondérée", async () => {
        await appel("grades", "POST", { ...lien, valeur: 21 }, 400);
        await appel("grades", "POST", { ...lien, valeur: 5, student: new ObjectId().toString() }, 400);
        const note = await appel("grades", "POST", { ...lien, valeur: 0 }, 201);
        assert.equal((await resultat()).moyenne, 0);
        assert.equal((await resultat()).resultat, "Ajourné");
        await appel("grades", "POST", { ...lien, valeur: -1 }, 400);
        await appel("grades/" + note._id, "PUT", { ...lien, valeur: 9.999 });
        assert.equal((await resultat()).resultat, "Rattrapage");
        await appel("grades", "POST", { ...lien, valeur: 12 }, 409);
        for (const [valeur, statut] of [[7.99, "Ajourné"], [8, "Rattrapage"], [10, "Admis"]]) {
            await appel("grades/" + note._id, "PUT", { ...lien, valeur });
            assert.equal((await resultat()).resultat, statut);
        }
        const autre = (await appel("subjects")).find(m => m.coefficient === 3);
        const note2 = await appel("grades", "POST", { ...lien, subject: autre._id, valeur: 16 }, 201);
        assert.equal((await resultat()).moyenne, 14);
        await appel("subjects/" + matiere._id, "PUT", { ...cours, coefficient: 3 });
        await migrer(db);
        assert.equal((await resultat()).moyenne, 13);
        await appel("subjects/" + matiere._id, "PUT", { ...cours, coefficient: 1.5 });
        assert.equal((await resultat()).moyenne, 14);
        await appel("grades/" + note2._id, "DELETE", undefined, 204);
    });

    await t.test("Historique, justification et date d’inscription", async () => {
        const data = { ...lien, date: "2026-10-01", justifiee: false };
        await appel("absences", "POST", { ...data, date: "2026-08-31" }, 400);
        await appel("absences", "POST", { ...data, justifiee: "false" }, 400);
        const a = await appel("absences", "POST", data, 201);
        await appel("absences", "POST", data, 409);
        await appel("students/" + inscrit._id, "PUT", { ...eleve, dateInscription: "2026-11-01" }, 409);
        await appel("absences/" + a._id, "PUT", { ...data, justifiee: true });
        assert.equal((await appel("absences/" + a._id)).justifiee, true);
        await appel("absences/" + a._id, "DELETE", undefined, 204);
        await appel("absences", "POST", data, 201);
    });

    await t.test("Suppression des relations, redémarrage et déconnexion", async () => {
        await appel("subjects/" + matiere._id, "DELETE", undefined, 204);
        assert.equal((await resultat()).resultat, "Non évalué");
        await migrer(db);
        assert.equal((await appel("subjects")).length, 10);
        assert.equal((await appel("grades")).length, 60);
        assert.equal((await appel("absences")).length, 15);
        await appel("students/" + inscrit._id, "DELETE", undefined, 204);
        await appel("students/" + inscrit._id, "GET", null, 404);
        const premier = (await appel("students"))[0];
        await appel("students/" + premier._id, "DELETE", undefined, 204);
        await initialiser(db, config);
        assert.equal((await appel("students")).length, 5);
        assert.ok(!(await appel("grades")).some(n => n.student === premier._id));
        assert.ok(!(await appel("absences")).some(a => a.student === premier._id));
        await appel("auth/logout", "POST", undefined, 204);
        await appel("results", "GET", null, 401);
    });
});
