const DEFAULT_STATE = {
    entries: {},
    settings: {
        displayMode: "tooltip" // "tooltip" | "pill"
    }
};

chrome.runtime.onInstalled.addListener(async () => {
    const current = await chrome.storage.local.get(["entries", "settings"]);
    const next = {
        entries: current.entries ?? DEFAULT_STATE.entries,
        settings: { ...DEFAULT_STATE.settings, ...(current.settings ?? {}) }
    };
    await chrome.storage.local.set(next);
});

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
