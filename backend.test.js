// Tests d'intégration avec une base temporaire distincte, sur le MongoDB local.
const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomBytes } = require("node:crypto");
const { MongoClient, ObjectId } = require("mongodb");
const { initialiser } = require("./database");
const { creerApplication } = require("./server");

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
        ADMIN_EMAIL: "test@example.org", ADMIN_PASSWORD: "mot-de-passe-test", SEED_DEMO: "true"
    };
    await initialiser(db, config);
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
        for (const chemin of ["/.env", "/server.js", "/database.js", "/package.json"]) {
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
        for (const [nom, taille] of Object.entries({ students: 20, subjects: 8, grades: 160, absences: 23 })) {
            assert.equal((await appel(nom)).length, taille);
        }
        const stats = await appel("stats");
        assert.equal(stats.moyenneGenerale.toFixed(2), "11.00");
        assert.equal(stats.tauxAbsence.toFixed(2), "2.40");
        assert.deepEqual(stats.repartition, { Admis: 12, Rattrapage: 5, "Ajourné": 3, "Non évalué": 0 });
        assert.equal((await appel("results?detail=true"))[0].detail.length, 8);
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
        await appel("grades", "POST", { ...lien, valeur: 12 }, 409);
        for (const [valeur, statut] of [[7.99, "Ajourné"], [8, "Rattrapage"], [10, "Admis"]]) {
            await appel("grades/" + note._id, "PUT", { ...lien, valeur });
            assert.equal((await resultat()).resultat, statut);
        }
        const autre = (await appel("subjects")).find(m => m.coefficient === 3);
        const note2 = await appel("grades", "POST", { ...lien, subject: autre._id, valeur: 16 }, 201);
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
        assert.equal((await appel("absences")).length, 23);
        await appel("students/" + inscrit._id, "DELETE", undefined, 204);
        await appel("students/" + inscrit._id, "GET", null, 404);
        const premier = (await appel("students"))[0];
        await appel("students/" + premier._id, "DELETE", undefined, 204);
        await initialiser(db, config);
        assert.equal((await appel("students")).length, 19);
        assert.ok(!(await appel("grades")).some(n => n.student === premier._id));
        assert.ok(!(await appel("absences")).some(a => a.student === premier._id));
        await appel("auth/logout", "POST", undefined, 204);
        await appel("results", "GET", null, 401);
    });
});
