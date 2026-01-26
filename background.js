const DEFAULT_STATE = {
    entries: {},
    settings: {
        displayMode: "tooltip" // "tooltip" | "pill"
    }
};

// Create context menu on install
chrome.runtime.onInstalled.addListener(async () => {
    const current = await chrome.storage.local.get(["entries", "settings"]);
    const next = {
        entries: current.entries ?? DEFAULT_STATE.entries,
        settings: { ...DEFAULT_STATE.settings, ...(current.settings ?? {}) }
    };
    await chrome.storage.local.set(next);

    // Create right-click context menu
    if (chrome.contextMenus) {
        chrome.contextMenus.create({
            id: "labelit-add-entry",
            title: "Add '%s' to Labelit",
            contexts: ["selection"]
        });
    }
});

// Handle context menu click
if (chrome.contextMenus && chrome.contextMenus.onClicked) {
    chrome.contextMenus.onClicked.addListener(async (info, tab) => {
        if (info.menuItemId === "labelit-add-entry" && info.selectionText) {
            const selectedText = info.selectionText.trim();
            if (selectedText) {
                // Store the selected text as a draft for the popup
                await chrome.storage.local.set({
                    draft: {
                        match: selectedText,
                        label: "",
                        link: ""
                    }
                });
                // Open popup.html in a small popup window
                chrome.windows.create({
                    url: chrome.runtime.getURL("popup.html"),
                    type: "popup",
                    width: 340,
                    height: 420
                });
            }
        }
    });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    (async () => {
        if (msg && msg.type === "GET_STATE") {
            const state = await chrome.storage.local.get(["entries", "settings"]);
            sendResponse({
                entries: state.entries ?? {},
                settings: { ...DEFAULT_STATE.settings, ...(state.settings ?? {}) }
            });
            return;
        }

        if (msg && msg.type === "SET_STATE") {
            const entries = msg.entries ?? {};
            const settings = { ...DEFAULT_STATE.settings, ...(msg.settings ?? {}) };
            await chrome.storage.local.set({ entries, settings });
            sendResponse({ ok: true });
            return;
        }

        if (msg && msg.type === "SET_ENTRIES") {
            const entries = msg.entries ?? {};
            await chrome.storage.local.set({ entries });
            sendResponse({ ok: true });
            return;
        }

        if (msg && msg.type === "SET_SETTINGS") {
            const current = await chrome.storage.local.get(["settings"]);
            const settings = { ...DEFAULT_STATE.settings, ...(current.settings ?? {}), ...(msg.settings ?? {}) };
            await chrome.storage.local.set({ settings });
            sendResponse({ ok: true });
            return;
        }

        if (msg && msg.type === "DELETE_ENTRY") {
            const key = msg.key;
            if (key) {
                const current = await chrome.storage.local.get(["entries"]);
                const entries = { ...(current.entries ?? {}) };
                delete entries[key];
                await chrome.storage.local.set({ entries });
            }
            sendResponse({ ok: true });
            return;
        }

        if (msg && msg.type === "OPEN_SETTINGS") {
            chrome.tabs.create({ url: chrome.runtime.getURL("settings.html") });
            sendResponse({ ok: true });
            return;
        }

        sendResponse({ ok: false, error: "Unknown message" });
    })();

    return true; // keep message channel open for async sendResponse
});
