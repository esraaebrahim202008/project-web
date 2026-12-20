/*
 * CodeLearn API client.
 * Start CodeLearn.Api (http://localhost:5000) before creating an account or logging in.
 */
"use strict";

// Use the same host name as the page (localhost or 127.0.0.1) so the browser treats it consistently.
const API_HOST = location.hostname === "127.0.0.1" ? "127.0.0.1" : "localhost";
const API_BASE_URL = `http://${API_HOST}:5000`;
const TOKEN_KEY = "codelearnAccessToken";

// Regular expressions shared by the sign-up and log-in forms (the server checks the same rules again).
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

const CodeLearnAPI = {
    token() { return localStorage.getItem(TOKEN_KEY); },

    async request(path, options = {}) {
        const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
        if (this.token()) headers.Authorization = `Bearer ${this.token()}`;

        let response;
        try {
            response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
        } catch (networkError) {
            // fetch() only throws here when no response arrived at all ("Failed to fetch").
            throw new Error(`Cannot reach the CodeLearn server at ${API_BASE_URL}. ` +
                "Make sure the API is running (dotnet run inside CodeLearn.Api) and that " +
                `${API_BASE_URL}/api/health opens in your browser.`);
        }

        if (response.status === 204) return null;
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
            // An expired or unknown login token: sign the student out and send them to the log-in page.
            if (response.status === 401 && !path.startsWith("/api/auth")) {
                this.logout();
                if (!isPublicPage) location.replace("login.html");
            }
            throw new Error(body.message || `Server error (${response.status}).`);
        }
        return body;
    },

    async authenticate(mode, payload) {
        const result = await this.request(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(payload) });
        // Remove anything left in this browser by a previous student before loading this student's data.
        clearLocalData();
        localStorage.setItem(TOKEN_KEY, result.token);
        await this.restore();
        return result.student;
    },

    async updateProfile(name, email) {
        if (!this.token()) return;
        return this.request("/api/me", { method: "PUT", body: JSON.stringify({ name, email }) });
    },

    async save(key, value) {
        if (!this.token()) return;
        try {
            // keepalive lets the save finish even if the student moves to another page straight away.
            await this.request(`/api/data/${encodeURIComponent(key)}`, { method: "PUT", body: JSON.stringify(value), keepalive: true });
        } catch (error) {
            console.warn("Backend save failed; browser cache is retained.", error);
        }
    },

    async restore() {
        if (!this.token()) return;
        const data = await this.request("/api/data");
        Object.entries(data).forEach(([key, value]) => localStorage.setItem(key, JSON.stringify(value)));
        const me = await this.request("/api/me");
        const settings = JSON.parse(localStorage.getItem("codelearnSettings") || "{}");
        settings.studentName = me.name;
        settings.studentEmail = me.email;
        localStorage.setItem("codelearnSettings", JSON.stringify(settings));
    },

    async resetProgress() {
        if (!this.token()) return;
        return this.request("/api/data/progress", { method: "DELETE" });
    },

    logout() { clearLocalData(); }
};

// Removes the login token and every saved CodeLearn value from this browser.
function clearLocalData() {
    Object.keys(localStorage)
        .filter(key => key.startsWith("codelearn"))
        .forEach(key => localStorage.removeItem(key));
}

/* ---------- Page access ---------- */
// Pages anyone can open. Every other page needs a logged-in student.
const PUBLIC_PAGES = ["", "index.html", "login.html", "signin.html"];
const currentPage = location.pathname.split("/").pop();
const isPublicPage = PUBLIC_PAGES.includes(currentPage);

if (!isPublicPage && !CodeLearnAPI.token()) {
    location.replace("login.html");
} else if (isPublicPage && CodeLearnAPI.token()) {
    location.replace("home.html");
}

// A top-level const is not a property of window, so expose it for script.js (which checks window.CodeLearnAPI).
window.CodeLearnAPI = CodeLearnAPI;

/* ---------- Form validation helpers ---------- */

function validateAccountForm(values, isSignup) {
    const errors = [];
    if (isSignup) {
        const name = values.name.trim();
        if (name.length < 2 || name.length > 80) errors.push("Name must contain between 2 and 80 characters.");
    }
    if (!EMAIL_PATTERN.test(values.email.trim())) errors.push("Please enter a valid email address, for example student@example.com.");
    if (isSignup && !PASSWORD_PATTERN.test(values.password)) {
        errors.push("Password must be 8–128 characters and include at least one letter and one number.");
    }
    if (!isSignup && values.password.length === 0) errors.push("Please enter your password.");
    return errors;
}

function showFormMessage(form, text, isError) {
    let box = form.querySelector(".form-message");
    if (!box) {
        box = document.createElement("p");
        box.className = "form-message";
        box.setAttribute("role", "alert");
        form.appendChild(box);
    }
    box.textContent = text;
    box.classList.toggle("error", Boolean(isError));
    box.hidden = !text;
}

function attachAccountForm(form, mode) {
    const isSignup = mode === "register";
    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const data = new FormData(form);
        const values = {
            name: String(data.get("name") || ""),
            email: String(data.get("email") || ""),
            password: String(data.get("password") || "")
        };

        const errors = validateAccountForm(values, isSignup);
        if (errors.length > 0) {
            showFormMessage(form, errors.join(" "), true);
            return;
        }

        const button = form.querySelector("button[type='submit']");
        if (button) button.disabled = true;
        showFormMessage(form, isSignup ? "Creating your account…" : "Logging in…", false);

        try {
            const payload = isSignup
                ? { name: values.name.trim(), email: values.email.trim(), password: values.password }
                : { email: values.email.trim(), password: values.password };
            await CodeLearnAPI.authenticate(mode, payload);
            location.href = "home.html";
        } catch (error) {
            showFormMessage(form, error.message, true);
        } finally {
            if (button) button.disabled = false;
        }
    });
}

function setupAccountForms() {
    const signup = document.querySelector("#signin-account-form");
    const login = document.querySelector("#login-account-form");
    if (signup) attachAccountForm(signup, "register");
    if (login) attachAccountForm(login, "login");
}

function setupLogout() {
    const link = document.getElementById("logout-link");
    if (!link) return;
    link.addEventListener("click", function (event) {
        event.preventDefault();
        CodeLearnAPI.logout();
        location.href = "index.html";
    });
}

// script.js restores the signed-in student's data on page load, so only the forms and log-out are set up here.
document.addEventListener("DOMContentLoaded", function () {
    setupAccountForms();
    setupLogout();
});
