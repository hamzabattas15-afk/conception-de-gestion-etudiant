// Éléments communs aux pages de l'espace administrateur.
const parId = id => document.getElementById(id);
// Avertir les tableaux déjà ouverts après un enregistrement réussi dans un autre onglet.
const misesAJour = typeof BroadcastChannel === "function" ? new BroadcastChannel("edugest.scolarite") : null;

// Appliquer le thème avant le premier affichage, même sur la page de connexion.
const cleTheme = "edugest.theme";
const preferenceSysteme = window.matchMedia("(prefers-color-scheme: dark)");

function lireTheme() {
    try {
        const choix = localStorage.getItem(cleTheme);
        if (choix === "dark" || choix === "light") return choix;
    } catch {
        // Le choix reste utilisable sur cette page si le stockage est bloqué.
    }
    return preferenceSysteme.matches ? "dark" : "light";
}

function appliquerTheme(theme) {
    const racine = document.documentElement;
    const changement = racine.dataset.theme !== theme;
    racine.dataset.theme = theme;
    const bouton = parId("theme");
    if (bouton) {
        const action = theme === "dark" ? "Mode clair" : "Mode sombre";
        bouton.querySelector("span").textContent = action;
        bouton.title = action;
        bouton.setAttribute("aria-label", "Activer le " + action.toLowerCase());
    }
    if (changement) window.dispatchEvent(new Event("themechange"));
}

appliquerTheme(lireTheme());
preferenceSysteme.addEventListener("change", () => appliquerTheme(lireTheme()));
window.addEventListener("storage", event => {
    if (event.key === cleTheme || event.key === null) appliquerTheme(lireTheme());
});
window.addEventListener("pageshow", event => {
    if (event.persisted) appliquerTheme(lireTheme());
});

function installerBoutonTheme(zone) {
    const bouton = document.createElement("button");
    bouton.id = "theme";
    bouton.type = "button";
    bouton.className = "theme-button no-print";
    bouton.innerHTML = `
        <svg class="icon moon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 13a9 9 0 1 1-10-10 7.5 7.5 0 0 0 10 10Z"/>
        </svg>
        <svg class="icon sun" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4"/>
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>
        </svg>
        <span></span>`;
    zone.prepend(bouton);
    appliquerTheme(document.documentElement.dataset.theme);
    bouton.onclick = () => {
        const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        appliquerTheme(theme);
        try { localStorage.setItem(cleTheme, theme); } catch { /* Préférence temporaire. */ }
    };
}

let minuteur;

function notifier(message, erreur = false) {
    clearTimeout(minuteur);
    const toast = parId("toast");
    toast.textContent = message;
    toast.classList.toggle("error", erreur);
    toast.hidden = false;
    minuteur = setTimeout(() => toast.hidden = true, 3200);
}

function initialiserNavigation(page) {
    // Uniquement du HTML statique. Les données saisies sont affichées via textContent.
    document.body.insertAdjacentHTML("afterbegin", `
    <aside class="sidebar">
        <div class="brand">
          <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
            <path fill="#85e5c3" d="M1 8q10 0 17 6v23Q11 31 1 31z"/>
            <path fill="#fff" d="M39 8q-10 0-17 6v23q7-6 17-6z"/>
            <path fill="#ffcd82" d="m20 1 6 5-6 5-6-5z"/>
          </svg>
          EduGest
        </div>
        <button class="icon-button menu-toggle" id="menu" aria-controls="navigation" aria-expanded="false" aria-label="Menu principal">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
        </button>
        <nav aria-label="Navigation principale" id="navigation">
            <span class="nav-title">Menu principal</span>
            <a href="dashboard.html"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>Tableau de bord</a>
            <a href="students.html"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21v-2q0-5 7-5t7 5v2m0-17a4 4 0 0 1 0 8m2 3q4 1 4 5v1"/></svg>Étudiants</a>
            <a href="subjects.html"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15"/></svg>Matières</a>
            <a href="grades.html"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M8 11h8m-8 5h5"/></svg>Notes</a>
            <a href="absences.html"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-11 4 4 4m0-4-4 4"/></svg>Absences</a>
            <a href="results.html"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m1 9 11-6 11 6-11 6zM5 11v6q7 6 14 0v-6m3-1v7"/></svg>Résultats</a>
        </nav>
        <div class="school-year">
            <small>Année universitaire</small>
            <strong id="annee"></strong>
        </div>
    </aside>`);
    document.querySelector(".workspace").insertAdjacentHTML("afterbegin", `
        <header class="topbar">
            <div class="today"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></svg><span id="date"></span></div>
            <div class="account">
                <span class="avatar" aria-hidden="true">AD</span>
                <span>Administrateur</span>
                <button class="icon-button" id="quitter" aria-label="Se déconnecter" title="Se déconnecter"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4H4v16h6m-1-8h13m-5-5 5 5-5 5"/></svg></button>
            </div>
        </header>`);
    document.body.insertAdjacentHTML("beforeend", '<div class="toast" id="toast" role="status" hidden></div>');
    document.querySelector('#navigation a[href="' + page + '"]').setAttribute("aria-current", "page");
    const menu = parId("menu");
    menu.onclick = () => {
        const ouvert = menu.getAttribute("aria-expanded") === "true";
        menu.setAttribute("aria-expanded", String(!ouvert));
    };
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
            menu.click();
            menu.focus();
        }
    });

    const maintenant = new Date();
    parId("annee").textContent = scolarite.anneeUniversitaire;
    parId("date").textContent = maintenant.toLocaleDateString("fr-FR", { dateStyle: "full" });
    parId("quitter").onclick = api.logout;
    window.addEventListener("storage", () => api.requireAuth());
}

function initialiserInterface() {
    if (document.body.classList.contains("auth-page")) {
        installerBoutonTheme(document.querySelector(".auth-form"));
        return;
    }
    try {
        if (!api.requireAuth()) return;
        initialiserNavigation(document.body.dataset.page);
        installerBoutonTheme(document.querySelector(".account"));
    } catch (error) {
        if (error.name === "SecurityError") location.replace("login.html");
        else throw error;
    }
}

// Recherche sans distinction de casse ni d'accent.
function normaliser(texte) {
    return texte.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function creerElement(balise, classe, texte) {
    const element = document.createElement(balise);
    element.className = classe;
    element.textContent = texte;
    return element;
}

// Construire les boutons de chaque ligne avec un libellé accessible.
function actionsLigne(nom, modifier, supprimer) {
    const actions = creerElement("div", "row-actions", "");
    function bouton(action, dessin, fonction) {
        const btn = creerElement("button", "icon-button", "");
        btn.type = "button";
        btn.title = action + " · " + nom;
        btn.setAttribute("aria-label", action + " " + nom);
        btn.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' + dessin + '"/></svg>';
        btn.onclick = fonction;
        actions.append(btn);
    }
    bouton("Modifier", "M14 5l5 5M4 15 16 3a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-6 1 1-6Z", modifier);
    bouton("Supprimer", "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 4v7m4-7v7", supprimer);
    return actions;
}

// Les listes ont les mêmes étapes de lecture et de confirmation.
// Chaque page fournit ses propres fonctions de l'API et son rendu.
function preparerGestion(lire, afficher) {
    const edition = parId("edition");
    const form = edition.querySelector("form");
    const champs = form.querySelector("fieldset");
    document.body.insertAdjacentHTML("beforeend", `
        <dialog id="confirmation" aria-labelledby="titre-confirmation" aria-describedby="consequence">
            <form class="stack">
                <h2 id="titre-confirmation">Confirmer la suppression</h2>
                <p id="consequence"></p>
                <p class="error" role="alert" hidden></p>
                <div class="actions">
                    <button type="button" class="btn secondary" autofocus>Annuler</button>
                    <button type="submit" class="btn danger">Supprimer</button>
                </div>
            </form>
        </dialog>`);
    const confirmation = parId("confirmation");
    let operation;
    let enCours = false;

    async function charger() {
        parId("attente").hidden = false;
        parId("echec").hidden = true;
        parId("ajouter").disabled = true;
        try {
            const lignes = await lire();
            parId("ajouter").disabled = false;
            afficher(lignes);
            parId("registre").hidden = false;
        } catch (erreur) {
            parId("registre").hidden = true;
            parId("echec").hidden = false;
            parId("message-echec").textContent = erreur.message;
            notifier("La liste n’a pas pu être chargée.", true);
        } finally {
            parId("attente").hidden = true;
        }
    }

    function ouvrir(titre, valeurs, enregistrer) {
        form.reset();
        for (const champ of champs.querySelectorAll("[name]")) {
            champ.value = valeurs[champ.name] ?? "";
        }
        parId("titre-edition").textContent = titre;
        edition.querySelector(".error").hidden = true;
        operation = () => enregistrer(Object.fromEntries(new FormData(form)));
        edition.showModal();
    }

    function confirmer(nom, supprimer, avecRelations = true) {
        const suite = avecRelations ? " ainsi que toutes les notes et absences associées" : "";
        parId("consequence").textContent = "Supprimer « " + nom + " »" + suite +
            " ? Cette action est définitive.";
        confirmation.querySelector(".error").hidden = true;
        operation = supprimer;
        confirmation.showModal();
    }

    for (const fenetre of [edition, confirmation]) {
        const formulaire = fenetre.querySelector("form");
        const erreur = formulaire.querySelector(".error");
        const valider = formulaire.querySelector('[type="submit"]');
        const annuler = formulaire.querySelector('[type="button"]');
        annuler.onclick = () => fenetre.close();
        fenetre.oncancel = event => { if (enCours) event.preventDefault(); };
        formulaire.oninput = () => erreur.hidden = true;
        formulaire.onsubmit = async event => {
            event.preventDefault();
            if (enCours) return;
            enCours = true;
            erreur.hidden = true;
            valider.disabled = annuler.disabled = true;
            valider.setAttribute("aria-busy", "true");
            try {
                // Créer FormData avant de désactiver les champs.
                const resultat = operation();
                champs.disabled = true;
                await resultat;
                misesAJour?.postMessage("actualiser");
                fenetre.close();
                notifier(fenetre === edition ? "Enregistrement réussi." : "Suppression effectuée.");
                await charger();
            } catch (e) {
                erreur.textContent = e.message;
                erreur.hidden = false;
            } finally {
                champs.disabled = false;
                valider.disabled = annuler.disabled = enCours = false;
                valider.removeAttribute("aria-busy");
            }
        };
    }

    parId("reessayer").onclick = charger;
    window.addEventListener("pageshow", event => {
        if (event.persisted && api.requireAuth()) charger();
    });
    if (api.isLoggedIn()) charger();
    return { ouvrir, confirmer };
}

// Filtres, sélection et pagination communs aux notes et aux absences.
function preparerSuivi(afficher) {
    const recherche = parId("recherche");
    const filtre = parId("filtre-matiere");
    const autre = parId("filtre-complement");
    let page = 1;

    function remplir(select, liste, libelle) {
        const ancienneValeur = select.value;
        select.length = 1;
        for (const item of liste) select.add(new Option(libelle(item), item._id));
        if (liste.some(item => item._id === ancienneValeur)) select.value = ancienneValeur;
    }

    function initialiser(etudiants, matieres) {
        remplir(parId("student"), etudiants, e => e.prenom + " " + e.nom + " · " + e.cne);
        remplir(parId("subject"), matieres, m => m.nom);
        remplir(filtre, matieres, m => m.nom);
        parId("ajouter").disabled = !etudiants.length || !matieres.length;
    }

    function correspond(etudiant) {
        const texte = normaliser([etudiant.prenom, etudiant.nom, etudiant.cne, etudiant.email].join(" "));
        return normaliser(recherche.value).split(/\s+/).every(mot => texte.includes(mot));
    }

    function paginer(lignes, message) {
        const total = lignes.length;
        const taille = 8;
        const pages = Math.ceil(total / taille);
        page = Math.max(1, Math.min(pages, page));
        const debut = (page - 1) * taille;
        const fin = Math.min(total, debut + taille);
        parId("liste").replaceChildren();
        parId("pagination").hidden = !total;
        parId("vide").hidden = total > 0;
        parId("aucun").textContent = message;
        parId("reset").hidden = !recherche.value && !filtre.value && !autre.value;
        parId("intervalle").textContent = (debut + 1) + " – " + fin + " sur " + total;
        parId("numero").textContent = page + " / " + pages;
        parId("precedent").disabled = page === 1;
        parId("suivant").disabled = page >= pages;
        return lignes.slice(debut, fin);
    }

    function reinitialiser() {
        recherche.value = filtre.value = autre.value = "";
        page = 1;
    }

    recherche.oninput = filtre.onchange = autre.onchange = () => { page = 1; afficher(); };
    function changerPage(direction) {
        page += direction;
        afficher();
        const tableau = parId("registre").querySelector(".table-wrap");
        if (tableau.getBoundingClientRect().top < 0) tableau.scrollIntoView();
    }
    parId("precedent").onclick = () => changerPage(-1);
    parId("suivant").onclick = () => changerPage(1);
    parId("reset").onclick = () => { reinitialiser(); afficher(); };
    function premierePage() { page = 1; }
    return { initialiser, correspond, paginer, reinitialiser, premierePage, filtre, autre };
}

function identiteEtudiant(etudiant) {
    const nom = etudiant.prenom + " " + etudiant.nom;
    const identite = creerElement("span", "identity", nom);
    identite.append(creerElement("small", "muted", etudiant.cne));
    return identite;
}
