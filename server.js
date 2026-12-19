const express = require("express");
const { MongoClient } = require("mongodb");
const configurerAuth = require("./auth");
const { collections, identifiant, initialiser, enregistrer, supprimer, lireDonnees, erreur } = require("./database");
const { calculerStats, calculerResultats } = require("./scolarite");

function creerApplication(db, secret) {
    const app = express();
    app.disable("x-powered-by");

    // Servir uniquement les ressources du frontend, jamais .env ou le code du serveur.
    const fichiers = [
        "login.html", "dashboard.html", "students.html", "subjects.html",
        "grades.html", "absences.html", "results.html",
        "style.css", "scolarite.js", "api.js", "ui.js"
    ];
    app.get("/", (req, res) => res.redirect("/login.html"));
    for (const fichier of fichiers) {
        app.get("/" + fichier, (req, res) => res.sendFile(fichier, { root: __dirname }));
    }

    app.use("/api", (req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    });
    app.use(express.json({ limit: "32kb" }));
    configurerAuth(app, db, secret);

    // Sérialiser les écritures pour éviter un ajout pendant une suppression en cascade.
    let file = Promise.resolve();
    function ecrire(operation) {
        const resultat = file.then(operation);
        file = resultat.catch(() => {});
        return resultat;
    }

    // Les quatre ressources utilisent les mêmes verbes HTTP.
    for (const nom of collections) {
        const route = "/api/" + nom;
        app.get(route, async (req, res) => {
            res.json(await db.collection(nom).find().sort({ _id: 1 }).toArray());
        });
        app.get(route + "/:id", async (req, res) => {
            const document = await db.collection(nom).findOne({ _id: identifiant(req.params.id) });
            if (!document) throw erreur(404, "Enregistrement introuvable.");
            res.json(document);
        });
        app.post(route, async (req, res) => {
            const document = await ecrire(() => enregistrer(db, nom, req.body));
            res.status(201).json(document);
        });
        app.put(route + "/:id", async (req, res) => {
            const id = identifiant(req.params.id);
            res.json(await ecrire(() => enregistrer(db, nom, req.body, id)));
        });
        app.delete(route + "/:id", async (req, res) => {
            const id = identifiant(req.params.id);
            await ecrire(() => supprimer(db, nom, id));
            res.status(204).end();
        });
    }

    app.get("/api/stats", async (req, res) => {
        res.json(calculerStats(await lireDonnees(db)));
    });
    app.get("/api/results", async (req, res) => {
        res.json(calculerResultats(await lireDonnees(db), req.query.detail === "true"));
    });

    app.use((req, res) => res.status(404).json({ message: "Ressource introuvable." }));
    app.use((err, req, res, next) => {
        if (res.headersSent) return next(err);
        if (err.type === "entity.parse.failed") return res.status(400).json({ message: "JSON invalide." });
        if (err.status === 413) return res.status(413).json({ message: "Requête trop volumineuse." });
        if ([400, 401, 404, 409].includes(err.status)) {
            return res.status(err.status).json({ message: err.message });
        }
        console.error("Erreur de traitement", err.name, err.code);
        res.status(500).json({ message: "Impossible de traiter la demande. Vérifiez le serveur et MongoDB." });
    });
    return app;
}

async function demarrer() {
    const port = Number(process.env.PORT || 3001);
    const secret = process.env.JWT_SECRET;
    if (!secret || secret.length < 32) throw new Error("JWT_SECRET doit contenir au moins 32 caractères dans .env.");
    const client = new MongoClient(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/edugest_v2", {
        serverSelectionTimeoutMS: 5000
    });
    try {
        await client.connect();
        const db = client.db();
        await initialiser(db, process.env);
        const app = creerApplication(db, secret);
        const serveur = app.listen(port, "127.0.0.1", async err => {
            if (err) {
                console.error("Démarrage impossible sur le port", port, err.code);
                await client.close();
                process.exitCode = 1;
                return;
            }
            console.log("MongoDB connecté à", db.databaseName);
            console.log("EduGest disponible sur http://127.0.0.1:" + port);
        });
        const arreter = () => serveur.close(() => client.close());
        process.once("SIGINT", arreter);
        process.once("SIGTERM", arreter);
    } catch (err) {
        await client.close();
        throw err;
    }
}

if (require.main === module) {
    const config = require("node:path").join(__dirname, ".env");
    if (require("node:fs").existsSync(config)) process.loadEnvFile(config);
    demarrer().catch(err => {
        console.error("Erreur au démarrage", err.message);
        process.exitCode = 1;
    });
}

module.exports = { creerApplication };
