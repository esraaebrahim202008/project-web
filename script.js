/*
 * CodeLearn JavaScript
 * - Filters the question bank using the language, topic and difficulty selected on Home.
 * - Saves completed questions, quiz results and personal settings in localStorage.
 * - Loads the shared learning resources from data.json.
 *
 * localStorage is used as a fast copy in the browser; api.js saves the same values
 * to the ASP.NET Core API (SQL Server), so a student's data follows their account.
 */

"use strict";

const STORAGE_KEYS = {
    settings: "codelearnSettings",
    completed: "codelearnCompletedQuestions",
    quizResults: "codelearnQuizResults",
    points: "codelearnPoints",
    challenges: "codelearnCompletedChallenges",
    posts: "codelearnPosts",
    customResources: "codelearnCustomResources"
};

function readStorage(key, fallback) {
    try {
        const value = localStorage.getItem(key);
        return value === null ? fallback : JSON.parse(value);
    } catch (error) {
        console.warn("Could not read saved data:", error);
        return fallback;
    }
}

function saveStorage(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
    // Keep the signed-in student's data synchronized with the ASP.NET Core API.
    if (window.CodeLearnAPI) window.CodeLearnAPI.save(key, value);
}

async function loadProjectData() {
    try {
        const response = await fetch("data.json");
        if (!response.ok) throw new Error("Could not load data.json");
        return await response.json();
    } catch (error) {
        console.warn("JSON data was not loaded:", error);
        return { resources: [] };
    }
}

function getQuestionId(card) {
    // A stable ID ensures the same question remains marked after a refresh.
    return [
        card.dataset.language || "unknown",
        card.dataset.topic || "general",
        card.dataset.difficulty || "any",
        card.querySelector("h3")?.textContent.trim() || "question"
    ].join("::").toLowerCase();
}

function getCompletedQuestions() {
    return readStorage(STORAGE_KEYS.completed, []);
}

function updateLearningDashboard() {
    const completed = getCompletedQuestions();
    const results = readStorage(STORAGE_KEYS.quizResults, []);
    const points = readStorage(STORAGE_KEYS.points, 0);

    const solvedCount = document.getElementById("solved-count");
    const pointsDisplay = document.getElementById("total-points");
    const averageDisplay = document.getElementById("avg-score");

    if (solvedCount) solvedCount.textContent = completed.length;
    if (pointsDisplay) pointsDisplay.textContent = points;
    if (averageDisplay) {
        const average = results.length
            ? Math.round(results.reduce((sum, item) => sum + item.percentage, 0) / results.length)
            : 0;
        averageDisplay.textContent = average;
    }

    // Count completed questions by topic and display the percentage.
    const topicNames = ["loops", "arrays", "functions"];
    const questionTotals = readStorage("codelearnQuestionTotals", {});
    const completedByTopic = { basics: 0, loops: 0, arrays: 0, functions: 0 };

    // The topic is the second part of each saved question ID.
    completed.forEach(questionId => {
        const topic = String(questionId).split("::")[1];
        if (topic === "loops") completedByTopic.loops++;
        else if (topic === "arrays") completedByTopic.arrays++;
        else if (topic === "functions") completedByTopic.functions++;
        else completedByTopic.basics++;
    });

    topicNames.forEach(topic => {
        const total = Number(questionTotals[topic] || 0);
        const done = completedByTopic[topic] || 0;
        const percent = total ? Math.min(100, Math.round(done / total * 100)) : 0;
        const bar = document.getElementById("prog-" + topic);
        const label = document.getElementById("text-" + topic);
        if (bar) bar.value = percent;
        if (label) label.textContent = percent + "%";
    });

    const totalQuestionCount = document.getElementById("total-question-count");
    if (totalQuestionCount) {
        const total = Object.values(questionTotals).reduce((sum, value) => sum + Number(value || 0), 0);
        totalQuestionCount.textContent = total;
    }

    // Show saved quiz history in the existing results table.
    const tableBody = document.getElementById("results-table-body");
    if (tableBody) {
        tableBody.replaceChildren();
        const history = results.slice().reverse();
        if (history.length === 0) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");
            cell.colSpan = 4;
            cell.textContent = "No quizzes completed yet. Go to Exam Preparation to start!";
            row.appendChild(cell);
            tableBody.appendChild(row);
        } else {
            history.forEach(result => {
                const row = document.createElement("tr");
                // The HTML table columns are Date, Quiz Name, Score and Status.
                [
                    result.date,
                    result.title,
                    result.score + " / " + result.total,
                    result.percentage >= 50 ? "Passed" : "Keep practicing"
                ].forEach(value => {
                    const cell = document.createElement("td");
                    cell.textContent = value;
                    row.appendChild(cell);
                });
                tableBody.appendChild(row);
            });
        }
    }
}

function setupHomeFilters() {
    const form = document.getElementById("filter-form");
    if (!form) return;

    const savedSettings = readStorage(STORAGE_KEYS.settings, {});

    // Greet the signed-in student by name.
    const nameSpan = document.getElementById("home-student-name");
    if (nameSpan && savedSettings.studentName) nameSpan.textContent = ", " + savedSettings.studentName;
    const savedLanguage = savedSettings.prefLanguage;
    const savedDifficulty = savedSettings.prefDifficulty;

    // Use the student's saved preferences as the default choices on Home.
    if (savedLanguage) {
        const languageInput = form.querySelector(`input[name="language"][value="${savedLanguage}"]`);
        if (languageInput) languageInput.checked = true;
    }
    const difficultySelect = document.getElementById("difficulty-select");
    const topicSelect = document.getElementById("topic-select");
    if (difficultySelect && savedDifficulty) difficultySelect.value = savedDifficulty;
    if (topicSelect && savedSettings.prefTopic) topicSelect.value = savedSettings.prefTopic;

    form.addEventListener("submit", function (event) {
        const selectedLanguage = form.querySelector('input[name="language"]:checked');
        if (!selectedLanguage) {
            event.preventDefault();
            alert("Please select a programming language.");
            return;
        }

        // Save the Home page choices, so the site remembers the learner's last selection.
        const settings = readStorage(STORAGE_KEYS.settings, {});
        settings.prefLanguage = selectedLanguage.value;
        settings.prefDifficulty = difficultySelect?.value || "all";
        settings.prefTopic = topicSelect?.value || "all";
        saveStorage(STORAGE_KEYS.settings, settings);
    });
}

function setupQuestionBank() {
    const cards = Array.from(document.querySelectorAll(".question-card"));
    if (!cards.length) return;

    const params = new URLSearchParams(window.location.search);
    const settings = readStorage(STORAGE_KEYS.settings, {});

    // URL selections take priority; otherwise use the saved preferences.
    const selectedLanguage = params.get("language") || settings.prefLanguage || "all";
    const selectedTopic = params.get("topic") || settings.prefTopic || "all";
    const selectedDifficulty = params.get("difficulty") || settings.prefDifficulty || "all";

    const heading = document.createElement("p");
    heading.className = "feedback-msg";
    heading.textContent = "Showing: " +
        (selectedLanguage === "all" ? "All languages" : selectedLanguage.toUpperCase()) +
        " | " + (selectedTopic === "all" ? "All topics" : selectedTopic) +
        " | " + (selectedDifficulty === "all" ? "All levels" : selectedDifficulty);
    document.getElementById("questions-list")?.prepend(heading);

    // Save the number of available questions in each topic for the My Learning page.
    const totals = { basics: 0, loops: 0, arrays: 0, functions: 0 };
    cards.forEach(card => {
        const topic = (card.dataset.topic || "").toLowerCase();
        if (topic === "loops") totals.loops++;
        else if (topic === "arrays") totals.arrays++;
        else if (topic === "functions") totals.functions++;
        else totals.basics++;
    });
    saveStorage("codelearnQuestionTotals", totals);

    const completed = getCompletedQuestions();
    let visibleCount = 0;

    cards.forEach(card => {
        const languageMatches = selectedLanguage === "all" ||
            card.dataset.language === selectedLanguage;
        const topicMatches = selectedTopic === "all" ||
            card.dataset.topic === selectedTopic;
        const difficultyMatches = selectedDifficulty === "all" ||
            card.dataset.difficulty === selectedDifficulty;

        const visible = languageMatches && topicMatches && difficultyMatches;
        card.hidden = !visible;
        if (!visible) return;

        visibleCount++;
        const questionId = getQuestionId(card);
        const isCompleted = completed.includes(questionId);

        // Add a completion button to each question without changing its original content.
        let completeButton = card.querySelector(".mark-question-complete");
        if (!completeButton) {
            completeButton = document.createElement("button");
            completeButton.type = "button";
            completeButton.className = "btn-primary mark-question-complete";
            card.appendChild(completeButton);
        }

        completeButton.textContent = isCompleted ? "Completed ✓" : "Mark as Completed";
        completeButton.disabled = isCompleted;

        completeButton.addEventListener("click", function () {
            const saved = getCompletedQuestions();
            if (saved.includes(questionId)) return;

            saved.push(questionId);
            saveStorage(STORAGE_KEYS.completed, saved);
            completeButton.textContent = "Completed ✓";
            completeButton.disabled = true;
            updateLearningDashboard();
        });

        // Respect the student's saved hint preference.
        if (settings.showHintsAuto) {
            card.querySelectorAll(".hint-box").forEach(hint => hint.open = true);
        }
    });

    if (visibleCount === 0) {
        const message = document.createElement("p");
        message.className = "feedback-msg";
        message.textContent = "No questions match your selection yet. Try another language, topic or difficulty.";
        document.getElementById("questions-list")?.appendChild(message);
    }
}

function setupSettings() {
    const form = document.getElementById("settings-form");
    if (!form) return;

    const nameInput = document.getElementById("student-name");
    const emailInput = document.getElementById("student-email");
    const languageInput = document.getElementById("pref-language");
    const difficultyInput = document.getElementById("pref-difficulty");
    const hintsInput = document.getElementById("show-hints-auto");
    const saved = readStorage(STORAGE_KEYS.settings, {});

    // Fill the form with the last saved personal details and preferences.
    if (nameInput) nameInput.value = saved.studentName || "";
    if (emailInput) emailInput.value = saved.studentEmail || "";
    if (languageInput && saved.prefLanguage) languageInput.value = saved.prefLanguage;
    if (difficultyInput && saved.prefDifficulty) difficultyInput.value = saved.prefDifficulty;
    if (hintsInput) hintsInput.checked = Boolean(saved.showHintsAuto);

    form.addEventListener("submit", function (event) {
        event.preventDefault();

        const cleanName = nameInput.value.trim();
        const cleanEmail = emailInput.value.trim();
        if (cleanName.length < 2 || cleanName.length > 80) {
            nameInput.setCustomValidity("Name must contain between 2 and 80 characters.");
            nameInput.reportValidity();
            nameInput.setCustomValidity("");
            return;
        }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
            emailInput.setCustomValidity("Please enter a valid email address.");
            emailInput.reportValidity();
            emailInput.setCustomValidity("");
            return;
        }

        const updatedSettings = {
            ...readStorage(STORAGE_KEYS.settings, {}),
            studentName: cleanName,
            studentEmail: cleanEmail,
            prefLanguage: languageInput.value,
            prefDifficulty: difficultyInput.value,
            showHintsAuto: hintsInput.checked
        };

        // Saving replaces the old values with the latest values.
        saveStorage(STORAGE_KEYS.settings, updatedSettings);

        const feedback = document.getElementById("settings-feedback");
        if (feedback) {
            feedback.textContent = "Your personal information and preferences have been saved.";
            feedback.hidden = false;
        }
        if (window.CodeLearnAPI && window.CodeLearnAPI.token()) {
            window.CodeLearnAPI.updateProfile(updatedSettings.studentName, updatedSettings.studentEmail)
                .then(() => { if (feedback) feedback.textContent = "Your profile and preferences were saved to your account."; })
                .catch(error => { if (feedback) feedback.textContent = "Saved in this browser, but the server update failed: " + error.message; });
        }
    });

    document.getElementById("reset-progress-btn")?.addEventListener("click", async function () {
        if (!confirm("Are you sure you want to reset all learning progress? Your personal details will not be deleted.")) {
            return;
        }

        const feedback = document.getElementById("settings-feedback");
        try {
            // Delete the progress in SQL Server first, so it does not come back on the next page load.
            if (window.CodeLearnAPI) await window.CodeLearnAPI.resetProgress();
        } catch (error) {
            if (feedback) {
                feedback.textContent = "Progress could not be reset: " + error.message;
                feedback.hidden = false;
            }
            return;
        }

        localStorage.removeItem(STORAGE_KEYS.completed);
        localStorage.removeItem(STORAGE_KEYS.quizResults);
        localStorage.removeItem(STORAGE_KEYS.points);
        localStorage.removeItem(STORAGE_KEYS.challenges);
        updateLearningDashboard();
        if (feedback) {
            feedback.textContent = "Learning progress has been reset. Your personal details are still saved.";
            feedback.hidden = false;
        }
    });
}

function setupQuiz() {
    const form = document.getElementById("cpp-quiz-form");
    if (!form) return;

    form.addEventListener("submit", function (event) {
        event.preventDefault();

        const questions = Array.from(form.querySelectorAll(".quiz-question-box"));
        let score = 0;
        let answered = 0;

        questions.forEach(question => {
            const chosen = question.querySelector('input[type="radio"]:checked');
            const isCorrect = Boolean(chosen) && chosen.value === question.dataset.answer;
            if (chosen) answered++;
            if (isCorrect) score++;

            // Colour each question so the student can see what they got right or wrong.
            question.classList.toggle("correct", isCorrect);
            question.classList.toggle("incorrect", !isCorrect);
        });

        const percentage = questions.length
            ? Math.round(score / questions.length * 100)
            : 0;

        document.getElementById("quiz-score").textContent = score + " / " + questions.length;
        document.getElementById("quiz-percentage").textContent = percentage + "%";
        document.getElementById("quiz-status").textContent =
            percentage >= 50 ? "Passed" : "Keep practicing";
        const resultsBox = document.getElementById("quiz-results");
        resultsBox.hidden = false;
        resultsBox.scrollIntoView({ behavior: "smooth" });

        const results = readStorage(STORAGE_KEYS.quizResults, []);
        results.push({
            title: "C++ Fundamentals Quick Quiz",
            score,
            total: questions.length,
            percentage,
            date: new Date().toLocaleDateString()
        });
        saveStorage(STORAGE_KEYS.quizResults, results);
        updateLearningDashboard();

        if (answered < questions.length) {
            document.getElementById("quiz-status").textContent +=
                " (" + answered + " of " + questions.length + " answered)";
        }
    });

    form.addEventListener("reset", function () {
        document.getElementById("quiz-results").hidden = true;
        form.querySelectorAll(".quiz-question-box").forEach(question => question.classList.remove("correct", "incorrect"));
    });
}

async function setupResources(projectData) {
    const list = document.getElementById("student-resources-list");
    const form = document.getElementById("add-resource-form");

    function render() {
        if (!list) return;
        list.replaceChildren();
        const resources = [
            ...(projectData.resources || []),
            ...readStorage(STORAGE_KEYS.customResources, [])
        ];

        resources.forEach(resource => {
            const item = document.createElement("li");
            const link = document.createElement("a");
            link.href = resource.url;
            link.textContent = resource.title;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            item.appendChild(link);
            if (resource.type) item.append(" (" + resource.type + ")");
            list.appendChild(item);
        });
    }

    if (list) render();

    if (form) {
        form.addEventListener("submit", function (event) {
            event.preventDefault();
            const title = document.getElementById("res-title").value.trim();
            const url = document.getElementById("res-url").value.trim();

            try {
                const parsed = new URL(url);
                if (!title || !["http:", "https:"].includes(parsed.protocol)) throw new Error();
            } catch {
                alert("Please enter a title and a valid http:// or https:// link.");
                return;
            }

            const custom = readStorage(STORAGE_KEYS.customResources, []);
            custom.push({ title, url, type: "Student shared" });
            saveStorage(STORAGE_KEYS.customResources, custom);
            form.reset();
            render();
        });
    }
}

function setupCommunity() {
    const postForm = document.getElementById("new-post-form");
    const postsContainer = document.getElementById("posts-container");

    function renderPosts() {
        if (!postsContainer) return;
        const posts = readStorage(STORAGE_KEYS.posts, []);
        postsContainer.replaceChildren();

        if (!posts.length) {
            const empty = document.createElement("p");
            empty.textContent = "No posts yet. Be the first to ask a question or share a tip!";
            postsContainer.appendChild(empty);
        }

        // Newest posts first.
        posts.slice().reverse().forEach(post => {
            const article = document.createElement("article");
            article.className = "community-post";
            const title = document.createElement("h4");
            title.textContent = post.title;
            const author = document.createElement("p");
            author.className = "post-meta";
            author.textContent = "By " + post.author + (post.date ? " · " + post.date : "");
            const content = document.createElement("p");
            content.textContent = post.content;
            article.append(title, author, content);
            postsContainer.appendChild(article);
        });
    }

    renderPosts();

    // Fill in the author with the signed-in student's name.
    const authorInput = document.getElementById("post-author");
    const studentName = readStorage(STORAGE_KEYS.settings, {}).studentName;
    if (authorInput && studentName) authorInput.value = studentName;

    if (postForm) {
        postForm.addEventListener("submit", function (event) {
            event.preventDefault();
            const post = {
                author: document.getElementById("post-author").value.trim(),
                title: document.getElementById("post-title").value.trim(),
                content: document.getElementById("post-content").value.trim(),
                date: new Date().toLocaleDateString()
            };
            if (!post.author || !post.title || !post.content) return;

            const posts = readStorage(STORAGE_KEYS.posts, []);
            posts.push(post);
            saveStorage(STORAGE_KEYS.posts, posts);
            postForm.reset();
            if (authorInput && studentName) authorInput.value = studentName;
            renderPosts();
        });
    }

    const pointsDisplay = document.getElementById("community-user-points");
    if (pointsDisplay) pointsDisplay.textContent = readStorage(STORAGE_KEYS.points, 0);

    document.querySelectorAll(".complete-challenge-btn").forEach((button, index) => {
        const completedChallenges = readStorage(STORAGE_KEYS.challenges, []);
        const id = String(index);
        if (completedChallenges.includes(id)) {
            button.disabled = true;
            button.textContent = "Completed";
        }

        button.addEventListener("click", function () {
            const done = readStorage(STORAGE_KEYS.challenges, []);
            if (done.includes(id)) return;
            done.push(id);
            saveStorage(STORAGE_KEYS.challenges, done);
            const card = button.closest(".challenge-card");
            const points = Number(card?.dataset.points || 0);
            saveStorage(STORAGE_KEYS.points, readStorage(STORAGE_KEYS.points, 0) + points);
            button.disabled = true;
            button.textContent = "Completed";
            if (pointsDisplay) pointsDisplay.textContent = readStorage(STORAGE_KEYS.points, 0);
            updateLearningDashboard();
        });
    });
}

document.addEventListener("DOMContentLoaded", async function () {
    // Restore SQL Server data before rendering the dashboard when a student is signed in.
    if (window.CodeLearnAPI && window.CodeLearnAPI.token()) {
        try { await window.CodeLearnAPI.restore(); } catch (error) { console.warn("Backend unavailable; using local cache.", error); }
    }
    const projectData = await loadProjectData();

    setupHomeFilters();
    setupQuestionBank();
    setupSettings();
    setupQuiz();
    setupResources(projectData);
    setupCommunity();
    updateLearningDashboard();
});
