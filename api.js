// ==========================================
// EDUGEST - GESTION DES DONNÉES
// ==========================================

// true  : utilisation de localStorage
// false : utilisation du backend Express
const USE_MOCK = false;
const API_URL = "/api";
const fichierLocal = !USE_MOCK && location.protocol === "file:";
const pageConnexion = fichierLocal ? "http://127.0.0.1:3001/login.html" : "login.html";

// Le serveur Express fournit les pages et l'API sur la même origine.
if (fichierLocal) location.replace(pageConnexion);
const api = (() => {

    // Clés utilisées dans localStorage
    const DB = "ecole.2026-2027";
    const TOKEN = USE_MOCK
        ? "ecole.demo.token"
        : "ecole.jwt";
    const { filieres, seed, check, validate } = scolarite;

    // Lecture locale en mode simulation uniquement.
    function readDB() {

        // Initialiser uniquement au premier accès
        if (localStorage.getItem(DB) === null) {
            localStorage.setItem(
                DB,
                JSON.stringify(seed())
            );
        }
        return JSON.parse(localStorage.getItem(DB));
    }

    // ==========================================
    // 1. AUTHENTIFICATION
    // ==========================================
    function isLoggedIn() {
        if (fichierLocal) return false;
        const token = localStorage.getItem(TOKEN);
        if (USE_MOCK) {
            return token === "demo-admin";
        }
        return Boolean(token);
    }

    // Déconnexion
    async function logout() {
        const token = localStorage.getItem(TOKEN);
        localStorage.removeItem(TOKEN);
        if (!USE_MOCK && token && !fichierLocal) {
            try {
                await fetch(API_URL + "/auth/logout", {
                    method: "POST",
                    headers: { Authorization: "Bearer " + token },
                    signal: AbortSignal.timeout(4000)
                });
            } catch {
                // Même sans serveur joignable, le jeton local a été supprimé.
            }
        }
        location.replace(pageConnexion);
    }

    // Protection des pages
    function requireAuth() {
        if (!isLoggedIn()) {
            location.replace(pageConnexion);
            return false;
        }
        return true;
    }

    // ==========================================
    // 2. REQUÊTES HTTP VERS LE BACKEND
    // ==========================================
    async function request(
        path,
        method = "GET",
        data
    ) {
        const headers = {
            Accept: "application/json"
        };
        if (data) {
            headers["Content-Type"] = "application/json";
        }

        // Ajouter le JWT aux routes protégées
        if (path !== "/auth/login") {
            if (!requireAuth()) {
                throw new Error("Connexion requise.");
            }
            headers.Authorization =
                "Bearer " + localStorage.getItem(TOKEN);
        }
        let response;
        try {
            response = await fetch(API_URL + path, {
                method: method,
                headers: headers,
                body: JSON.stringify(data)
            });
        } catch {
            throw new Error(
                "Impossible de joindre le serveur."
            );
        }

        // Jeton expiré ou invalide
        if (
            response.status === 401 &&
            path !== "/auth/login"
        ) {
            localStorage.removeItem(TOKEN);
            location.replace(pageConnexion);
        }
        const result = await response.json()
            .catch(() => null);
        if (!response.ok) {
            throw new Error(
                result?.message ||
                "Erreur HTTP " + response.status
            );
        }
        if (result === null && method !== "DELETE") {
            throw new Error(
                "Réponse du serveur invalide."
            );
        }
        return result;
    }

    // ==========================================
    // 3. CONNEXION ADMINISTRATEUR
    // ==========================================
    async function login(email, password) {
        email = email.trim().toLowerCase();
        let token;
        if (USE_MOCK) {

            // Identifiants de démonstration
            if (
                email !== "admin@ecole.ma" ||
                password !== "admin123"
            ) {
                throw new Error(
                    "Adresse e-mail ou mot de passe incorrect."
                );
            }
            token = "demo-admin";
        } else {

            // Connexion au backend Express
            const result = await request(
                "/auth/login",
                "POST",
                {
                    email,
                    password
                }
            );
            token = result.token;
        }
        if (!token || typeof token !== "string") {
            throw new Error("Jeton manquant.");
        }
        localStorage.setItem(TOKEN, token);
        return { token };
    }

    // ==========================================
    // 4. CONTRÔLE DES DOUBLONS ET RELATIONS
    // ==========================================
    function checkLinks(db, type, row, id) {
        const others = db[type].filter(
            item => item._id !== id
        );

        // CNE et e-mail uniques
        if (type === "students") {
            const existe = others.some(
                s => s.cne === row.cne ||
                     s.email === row.email
            );
            check(
                !existe,
                "CNE ou e-mail déjà utilisé."
            );
        }

        // Nom de matière unique
        else if (type === "subjects") {
            const existe = others.some(
                m => m.nom.toLowerCase()
                    === row.nom.toLowerCase()
            );
            check(
                !existe,
                "Matière déjà enregistrée."
            );
        }
        else {
            const student = db.students.find(
                s => s._id === row.student
            );
            const subjectExists = db.subjects.some(
                m => m._id === row.subject
            );
            check(
                student && subjectExists,
                "Étudiant ou matière introuvable."
            );
            const same = others.filter(
                item => item.student === row.student
                    && item.subject === row.subject
            );

            // Une seule note par étudiant et matière
            if (type === "grades") {
                check(
                    !same.length,
                    "Une note existe déjà. Modifiez-la."
                );
            }

            // Une seule absence par matière et par date
            else {
                check(
                    row.date >= student.dateInscription,
                    "L’absence précède l’inscription."
                );
                check(
                    !same.some(a => a.date === row.date),
                    "Absence déjà enregistrée."
                );
            }
        }
    }

    // ==========================================
    // 5. OPÉRATIONS CRUD
    // ==========================================

    // Cette fonction évite de répéter le même code
    // pour les étudiants, matières, notes et absences.
    function collection(type) {
        const path = "/" + type;

        // READ - Récupérer les données
        async function list() {
            if (!requireAuth()) {
                throw new Error("Connexion requise.");
            }
            if (USE_MOCK) {
                return readDB()[type];
            }
            return request(path);
        }

        // CREATE et UPDATE
        async function save(data, id = null) {
            if (!requireAuth()) {
                throw new Error("Connexion requise.");
            }
            const row = validate(type, data);

            // Version backend
            if (!USE_MOCK) {
                if (id === null) {
                    return request(
                        path,
                        "POST",
                        row
                    );
                }
                return request(
                    path + "/" + encodeURIComponent(id),
                    "PUT",
                    row
                );
            }

            // Version simulation
            const db = readDB();
            checkLinks(db, type, row, id);
            if (id === null) {

                // Ajouter un nouvel élément
                row._id = crypto.randomUUID();
                db[type].push(row);
            } else {

                // Modifier un élément existant
                const index = db[type].findIndex(
                    item => item._id === id
                );
                check(
                    index >= 0,
                    "Enregistrement introuvable."
                );
                row._id = id;
                db[type][index] = row;
            }
            localStorage.setItem(
                DB,
                JSON.stringify(db)
            );
            return row;
        }

        // DELETE - Supprimer un élément
        async function remove(id) {
            if (!requireAuth()) {
                throw new Error("Connexion requise.");
            }

            // Version backend
            if (!USE_MOCK) {
                await request(
                    path + "/" + encodeURIComponent(id),
                    "DELETE"
                );
                return;
            }

            // Version simulation
            const db = readDB();
            check(
                db[type].some(item => item._id === id),
                "Enregistrement introuvable."
            );
            db[type] = db[type].filter(
                item => item._id !== id
            );

            // Supprimer les notes et absences associées
            if (
                type === "students" ||
                type === "subjects"
            ) {
                const key = type === "students"
                    ? "student"
                    : "subject";
                db.grades = db.grades.filter(
                    grade => grade[key] !== id
                );
                db.absences = db.absences.filter(
                    absence => absence[key] !== id
                );
            }
            localStorage.setItem(
                DB,
                JSON.stringify(db)
            );
        }
        return {
            list,
            add: data => save(data),
            update: (id, data) => save(data, id),
            remove
        };
    }

    // Création des quatre collections
    const students = collection("students");
    const subjects = collection("subjects");
    const grades = collection("grades");
    const absences = collection("absences");

    // ==========================================
    // 6. CALCUL DES RÉSULTATS
    // ==========================================
    async function getResults(avecDetail = false) {
        if (!requireAuth()) throw new Error("Connexion requise.");
        if (!USE_MOCK) return request("/results?detail=" + Boolean(avecDetail));
        return scolarite.calculerResultats(readDB(), avecDetail);
    }
    async function getStats() {
        if (!requireAuth()) throw new Error("Connexion requise.");
        if (!USE_MOCK) return request("/stats");
        return scolarite.calculerStats(readDB());
    }

    // ==========================================
    // 7. FONCTIONS ACCESSIBLES AUX PAGES HTML
    // ==========================================
    return {

        // Filières
        filieres,

        // Authentification
        login,
        logout,
        isLoggedIn,
        requireAuth,

        // Étudiants
        getStudents: students.list,
        addStudent: students.add,
        updateStudent: students.update,
        deleteStudent: students.remove,

        // Matières
        getSubjects: subjects.list,
        addSubject: subjects.add,
        updateSubject: subjects.update,
        deleteSubject: subjects.remove,

        // Notes
        getGrades: grades.list,
        addGrade: grades.add,
        updateGrade: grades.update,
        deleteGrade: grades.remove,

        // Absences
        getAbsences: absences.list,
        addAbsence: absences.add,
        updateAbsence: absences.update,
        deleteAbsence: absences.remove,

        // Résultats et statistiques
        getResults,
        getStats
    };
})();
