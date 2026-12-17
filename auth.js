const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");
const { erreur } = require("./database");

function configurerAuth(app, db, secret) {
    const sessions = db.collection("sessions");

    app.post("/api/auth/login", async (req, res) => {
        const { email, password } = req.body || {};
        if (typeof email !== "string" || !email.trim() || typeof password !== "string" ||
            !password || Buffer.byteLength(password) > 72) {
            throw erreur(400, "Adresse e-mail et mot de passe requis.");
        }

        const user = await db.collection("users").findOne({ email: email.trim().toLowerCase() });
        if (!user || !await bcrypt.compare(password, user.password)) {
            throw erreur(401, "Adresse e-mail ou mot de passe incorrect.");
        }

        // Une session par connexion pour pouvoir invalider un seul JWT à la déconnexion.
        const id = randomUUID();
        const token = jwt.sign({}, secret, {
            algorithm: "HS256", issuer: "edugest", subject: user._id.toString(),
            jwtid: id, expiresIn: "8h"
        });
        await sessions.insertOne({
            _id: id, user: user._id.toString(), expiration: new Date(Date.now() + 8 * 3600000)
        });
        res.json({ token });
    });

    // Toutes les routes /api déclarées après ce middleware sont privées.
    app.use("/api", async (req, res, next) => {
        const entete = req.get("Authorization") || "";
        const token = entete.match(/^Bearer (\S+)$/i)?.[1];
        if (!token) throw erreur(401, "Connexion requise.");
        let contenu;
        try {
            contenu = jwt.verify(token, secret, { algorithms: ["HS256"], issuer: "edugest" });
        } catch {
            throw erreur(401, "Session invalide ou expirée.");
        }
        const session = await sessions.findOne({
            _id: contenu.jti, user: contenu.sub, expiration: { $gt: new Date() }
        });
        if (!session) throw erreur(401, "Session terminée.");
        req.sessionId = session._id;
        next();
    });

    app.post("/api/auth/logout", async (req, res) => {
        await sessions.deleteOne({ _id: req.sessionId });
        res.status(204).end();
    });
}

module.exports = configurerAuth;
