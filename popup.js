// ========================================
// Labelit Popup — Simple Add-Only UI
// ========================================

async function getState() {
    return await chrome.runtime.sendMessage({ type: "GET_STATE" });
}

async function setEntries(entries) {
    await chrome.runtime.sendMessage({ type: "SET_ENTRIES", entries });
}

async function setSettings(settings) {
    await chrome.runtime.sendMessage({ type: "SET_SETTINGS", settings });
}

// Draft management - saves form state so it persists when popup closes
async function saveDraft(match, label, link) {
    await chrome.storage.local.set({
        draft: { match, label, link }
    });
}

async function loadDraft() {
    const result = await chrome.storage.local.get(["draft"]);
    return result.draft || { match: "", label: "", link: "" };
}

async function clearDraft() {
    await chrome.storage.local.remove(["draft"]);
    // Clear badge if it was set from context menu
    chrome.action.setBadgeText({ text: "" });
}

function getEntryData(entry) {
    if (typeof entry === "string") {
        return { value: entry, link: "" };
    }
    if (entry && typeof entry === "object") {
        return { value: entry.value || "", link: entry.link || "" };
    }
    return { value: "", link: "" };
}

function showToast(message, type = "success") {
    const existing = document.querySelector(".toast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add("show"));
    setTimeout(() => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 200);
    }, 1800);
}

function updateModeUI(mode) {
    const tooltipBtn = document.getElementById("modeTooltip");
    const pillBtn = document.getElementById("modePill");

    if (mode === "pill") {
        tooltipBtn.classList.remove("active");
        pillBtn.classList.add("active");
    } else {
        tooltipBtn.classList.add("active");
        pillBtn.classList.remove("active");
    }
}

async function updateEntryCount() {
    const state = await getState();
    const count = Object.keys(state.entries || {}).length;
    document.getElementById("entryCount").textContent =
        `${count} ${count === 1 ? "entry" : "entries"}`;
}

document.addEventListener("DOMContentLoaded", async () => {
    const matchInput = document.getElementById("matchInput");
    const labelInput = document.getElementById("labelInput");
    const linkInput = document.getElementById("linkInput");
    const saveBtn = document.getElementById("saveBtn");
    const settingsBtn = document.getElementById("settingsBtn");

    // Load initial state
    const state = await getState();
    const settings = state.settings || { displayMode: "tooltip" };
    updateModeUI(settings.displayMode);
    await updateEntryCount();

    // Restore draft if exists (preserves form when popup closes)
    const draft = await loadDraft();
    if (draft.match || draft.label || draft.link) {
        matchInput.value = draft.match || "";
        labelInput.value = draft.label || "";
        linkInput.value = draft.link || "";
        // Focus on the label input if match exists (e.g., from right-click)
        // Otherwise focus on the first empty field
        if (draft.match && !draft.label) {
            labelInput.focus();
        } else if (!draft.match) {
            matchInput.focus();
        } else if (!draft.label) {
            labelInput.focus();
        } else {
            linkInput.focus();
        }
    } else {
        // No draft, focus match input
        matchInput.focus();
    }

    // Auto-save draft on any input change
    const saveCurrentDraft = () => {
        saveDraft(
            matchInput.value.trim(),
            labelInput.value.trim(),
            linkInput.value.trim()
        );
    };
    matchInput.addEventListener("input", saveCurrentDraft);
    labelInput.addEventListener("input", saveCurrentDraft);
    linkInput.addEventListener("input", saveCurrentDraft);

    // Mode toggle
    document.getElementById("modeTooltip").addEventListener("click", async () => {
        await setSettings({ displayMode: "tooltip" });
        updateModeUI("tooltip");
        showToast("Hover mode", "info");
    });

    document.getElementById("modePill").addEventListener("click", async () => {
        await setSettings({ displayMode: "pill" });
        updateModeUI("pill");
        showToast("Inline mode", "info");
    });

    // Save entry
    saveBtn.addEventListener("click", async () => {
        const match = (matchInput.value || "").trim();
        const label = (labelInput.value || "").trim();
        const link = (linkInput.value || "").trim();

        if (!match) {
            showToast("Enter text to match", "error");
            matchInput.focus();
            return;
        }

        if (!label) {
            showToast("Enter a label", "error");
            labelInput.focus();
            return;
        }

        const currentState = await getState();
        const entries = { ...(currentState.entries || {}) };
        const isUpdate = !!entries[match];

        entries[match] = { value: label, link };
        await setEntries(entries);

        // Clear form and draft
        matchInput.value = "";
        labelInput.value = "";
        linkInput.value = "";
        await clearDraft();
        matchInput.focus();

        showToast(isUpdate ? "Updated" : "Saved", "success");
        await updateEntryCount();
    });

    // Keyboard shortcuts
    matchInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            labelInput.focus();
        }
    });

    labelInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            saveBtn.click();
        }
    });

    // Open settings page
    settingsBtn.addEventListener("click", () => {
        chrome.tabs.create({ url: chrome.runtime.getURL("settings.html") });
    });
});
