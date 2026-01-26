// ========================================
// Labelit Settings Page
// ========================================

let allEntries = {};
let currentEditKey = null;

// ----------------------------------------
// Storage API
// ----------------------------------------
async function getState() {
    return await chrome.runtime.sendMessage({ type: "GET_STATE" });
}

async function setEntries(entries) {
    await chrome.runtime.sendMessage({ type: "SET_ENTRIES", entries });
}

async function setSettings(settings) {
    await chrome.runtime.sendMessage({ type: "SET_SETTINGS", settings });
}

// ----------------------------------------
// Entry Data Helper
// ----------------------------------------
function getEntryData(entry) {
    if (typeof entry === "string") {
        return { value: entry, link: "" };
    }
    if (entry && typeof entry === "object") {
        return { value: entry.value || "", link: entry.link || "" };
    }
    return { value: "", link: "" };
}

// ----------------------------------------
// Toast
// ----------------------------------------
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
    }, 2000);
}

// ----------------------------------------
// Modal
// ----------------------------------------
function openModal(editKey = null) {
    const modal = document.getElementById("modal");
    const title = document.getElementById("modalTitle");
    const matchInput = document.getElementById("matchInput");
    const labelInput = document.getElementById("labelInput");
    const linkInput = document.getElementById("linkInput");

    currentEditKey = editKey;

    if (editKey && allEntries[editKey]) {
        const data = getEntryData(allEntries[editKey]);
        title.textContent = "Edit Entry";
        matchInput.value = editKey;
        labelInput.value = data.value;
        linkInput.value = data.link;
        matchInput.disabled = true; // Can't change key when editing
    } else {
        title.textContent = "Add Entry";
        matchInput.value = "";
        labelInput.value = "";
        linkInput.value = "";
        matchInput.disabled = false;
    }

    modal.classList.remove("hidden");
    setTimeout(() => matchInput.focus(), 50);
}

function closeModal() {
    const modal = document.getElementById("modal");
    modal.classList.add("hidden");
    currentEditKey = null;
}

async function saveModal() {
    const matchInput = document.getElementById("matchInput");
    const labelInput = document.getElementById("labelInput");
    const linkInput = document.getElementById("linkInput");

    const match = (matchInput.value || "").trim();
    const label = (labelInput.value || "").trim();
    const link = (linkInput.value || "").trim();

    if (!match) {
        showToast("Please enter text to match", "error");
        matchInput.focus();
        return;
    }

    if (!label) {
        showToast("Please enter a label", "error");
        labelInput.focus();
        return;
    }

    // If editing and key changed, delete old entry
    if (currentEditKey && currentEditKey !== match) {
        delete allEntries[currentEditKey];
    }

    // Save entry with new format
    allEntries[match] = { value: label, link };
    await setEntries(allEntries);

    closeModal();
    showToast(currentEditKey ? "Entry updated" : "Entry added", "success");
    renderEntries();
}

// ----------------------------------------
// Render Entries
// ----------------------------------------
function renderEntries(filter = "") {
    const grid = document.getElementById("entriesGrid");
    const emptyState = document.getElementById("emptyState");
    const countText = document.getElementById("countText");

    const filterLower = filter.toLowerCase();
    const keys = Object.keys(allEntries).filter((k) => {
        if (!filterLower) return true;
        const data = getEntryData(allEntries[k]);
        return k.toLowerCase().includes(filterLower) ||
            data.value.toLowerCase().includes(filterLower);
    });

    // Sort alphabetically
    keys.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

    countText.textContent = `${keys.length} ${keys.length === 1 ? "entry" : "entries"}`;

    if (keys.length === 0) {
        grid.innerHTML = "";
        emptyState.classList.remove("hidden");
        return;
    }

    emptyState.classList.add("hidden");
    grid.innerHTML = "";

    for (const key of keys) {
        const data = getEntryData(allEntries[key]);
        const card = document.createElement("div");
        card.className = "entryCard";

        card.innerHTML = `
            <div class="entryMatch">
                <span class="entryMatchText">${escapeHtml(key)}</span>
                ${data.link ? `
                    <a href="${escapeHtml(data.link)}" target="_blank" rel="noopener" class="entryLinkIcon" title="Open link">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                            <polyline points="15 3 21 3 21 9"/>
                            <line x1="10" y1="14" x2="21" y2="3"/>
                        </svg>
                    </a>
                ` : ""}
            </div>
            <div class="entryLabel">${escapeHtml(data.value)}</div>
            <div class="entryActions">
                <button class="entryActionBtn edit" title="Edit">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                    </svg>
                </button>
                <button class="entryActionBtn delete" title="Delete">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                    </svg>
                </button>
            </div>
        `;

        // Event listeners
        card.querySelector(".edit").addEventListener("click", () => openModal(key));
        card.querySelector(".delete").addEventListener("click", async () => {
            delete allEntries[key];
            await setEntries(allEntries);
            showToast("Entry deleted", "success");
            renderEntries(document.getElementById("searchInput").value);
        });

        grid.appendChild(card);
    }
}

function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
}

// ----------------------------------------
// Mode Toggle
// ----------------------------------------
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

// ----------------------------------------
// Import / Export
// ----------------------------------------
async function exportData() {
    const state = await getState();
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Labelit-export.json";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Exported successfully", "success");
}

async function importData(file) {
    try {
        const text = await file.text();
        const data = JSON.parse(text);
        const entries = data.entries || {};

        // Merge with existing
        allEntries = { ...allEntries, ...entries };
        await setEntries(allEntries);

        const count = Object.keys(entries).length;
        showToast(`Imported ${count} ${count === 1 ? "entry" : "entries"}`, "success");
        renderEntries();
    } catch (err) {
        showToast("Invalid JSON file", "error");
    }
}

// ----------------------------------------
// Check for Pending Edit
// ----------------------------------------
async function checkPendingEdit() {
    const { pendingEdit } = await chrome.storage.local.get("pendingEdit");
    if (pendingEdit) {
        await chrome.storage.local.remove("pendingEdit");
        // Open modal with pre-filled data
        setTimeout(() => {
            const matchInput = document.getElementById("matchInput");
            const labelInput = document.getElementById("labelInput");
            const linkInput = document.getElementById("linkInput");
            const title = document.getElementById("modalTitle");
            const modal = document.getElementById("modal");

            currentEditKey = pendingEdit.key;
            title.textContent = "Edit Entry";
            matchInput.value = pendingEdit.key || "";
            matchInput.disabled = true;
            labelInput.value = pendingEdit.value || "";
            linkInput.value = pendingEdit.link || "";
            modal.classList.remove("hidden");
            labelInput.focus();
        }, 100);
    }
}

// ----------------------------------------
// Init
// ----------------------------------------
document.addEventListener("DOMContentLoaded", async () => {
    const state = await getState();
    allEntries = state.entries || {};
    const settings = state.settings || { displayMode: "tooltip" };

    // Render UI
    updateModeUI(settings.displayMode);
    renderEntries();

    // Check for pending edit from content script
    await checkPendingEdit();

    // Event listeners
    document.getElementById("modeTooltip").addEventListener("click", async () => {
        await setSettings({ displayMode: "tooltip" });
        updateModeUI("tooltip");
        showToast("Hover mode enabled", "info");
    });

    document.getElementById("modePill").addEventListener("click", async () => {
        await setSettings({ displayMode: "pill" });
        updateModeUI("pill");
        showToast("Inline mode enabled", "info");
    });

    document.getElementById("addBtn").addEventListener("click", () => openModal());
    document.getElementById("emptyAddBtn").addEventListener("click", () => openModal());

    document.getElementById("modalClose").addEventListener("click", closeModal);
    document.getElementById("modalCancel").addEventListener("click", closeModal);
    document.getElementById("modalSave").addEventListener("click", saveModal);
    document.getElementById("modal").querySelector(".modalBackdrop").addEventListener("click", closeModal);

    // Keyboard shortcuts in modal
    document.getElementById("matchInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            document.getElementById("labelInput").focus();
        }
    });

    document.getElementById("labelInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            saveModal();
        }
    });

    // Escape to close modal
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            closeModal();
        }
    });

    // Search
    let searchTimer = null;
    document.getElementById("searchInput").addEventListener("input", (e) => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            renderEntries(e.target.value);
        }, 150);
    });

    // Import/Export
    document.getElementById("exportBtn").addEventListener("click", exportData);
    document.getElementById("importBtn").addEventListener("click", () => {
        document.getElementById("importInput").click();
    });
    document.getElementById("importInput").addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (file) {
            importData(file);
            e.target.value = "";
        }
    });
});
