let knttEntries = {};
let knttSettings = { displayMode: "tooltip" };
let knttRegex = null;
let knttLowerMap = new Map();

let tooltipEl = null;
let mutationObserver = null;
let rescanTimer = null;

// Helper to extract entry data (supports legacy string and new object format)
function getEntryData(entry) {
    if (typeof entry === "string") {
        return { value: entry, link: "" };
    }
    if (entry && typeof entry === "object") {
        return { value: entry.value || "", link: entry.link || "" };
    }
    return { value: "", link: "" };
}

function escapeRegexLiteral(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildRegexFromEntries(entries) {
    const keys = Object.keys(entries || {}).filter((k) => typeof k === "string" && k.length > 0);
    if (keys.length === 0) return null;

    // Prefer longer matches first
    keys.sort((a, b) => b.length - a.length);

    const pattern = keys.map(escapeRegexLiteral).join("|");
    try {
        // Case-insensitive, global
        return new RegExp(`(${pattern})`, "gi");
    } catch {
        return null;
    }
}

function isNodeInOurUI(node) {
    if (!(node instanceof Element)) return false;
    return !!node.closest(".kntt-mark, .kntt-tooltip");
}

function isSkippableElement(el) {
    const tag = el.tagName;
    if (!tag) return true;

    if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") return true;
    if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return true;
    if (el.isContentEditable) return true;
    if (tag === "CODE" || tag === "PRE") return false; // allow docs w/ IDs in code blocks
    return false;
}

function isVisibleElement(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;

    // Quick geometry check
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;

    return true;
}

function ensureTooltip() {
    if (tooltipEl) return tooltipEl;
    tooltipEl = document.createElement("div");
    tooltipEl.className = "kntt-tooltip";
    tooltipEl.style.display = "none";
    document.documentElement.appendChild(tooltipEl);
    return tooltipEl;
}

function showTooltip(text, x, y) {
    const el = ensureTooltip();
    el.textContent = text;

    // Position with basic viewport clamping
    const padding = 12;
    el.style.display = "block";

    const rect = el.getBoundingClientRect();
    let left = x + 14;
    let top = y + 14;

    if (left + rect.width + padding > window.innerWidth) left = Math.max(padding, window.innerWidth - rect.width - padding);
    if (top + rect.height + padding > window.innerHeight) top = Math.max(padding, window.innerHeight - rect.height - padding);

    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
}

function hideTooltip() {
    if (!tooltipEl) return;
    tooltipEl.style.display = "none";
}

function showContentToast(message) {
    // Remove existing toast if any
    const existing = document.querySelector(".kntt-toast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.className = "kntt-toast";
    toast.textContent = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add("kntt-toast-show"));
    setTimeout(() => {
        toast.classList.remove("kntt-toast-show");
        setTimeout(() => toast.remove(), 200);
    }, 1500);
}

function clearAllHighlights() {
    // Unwrap our inserted nodes by replacing them with their text (and removing pills)
    const marks = Array.from(document.querySelectorAll(".kntt-mark"));
    for (const mark of marks) {
        const parent = mark.parentNode;
        if (!parent) continue;

        const textNode = document.createTextNode(mark.textContent || "");
        parent.replaceChild(textNode, mark);

        // If next sibling is a pill we inserted, remove it
        const next = textNode.nextSibling;
        if (next && next.nodeType === Node.ELEMENT_NODE && next.classList.contains("kntt-pill")) {
            next.remove();
        }

        // Merge adjacent text nodes (nice-to-have)
        parent.normalize();
    }
}

function processTextNode(textNode) {
    if (!knttRegex) return;
    const parentEl = textNode.parentElement;
    if (!parentEl) return;

    if (isSkippableElement(parentEl)) return;
    if (!isVisibleElement(parentEl)) return;
    if (isNodeInOurUI(parentEl)) return;

    const text = textNode.nodeValue;
    if (!text || text.length < 2) return;

    // Avoid re-processing already split fragments by ensuring parent doesn't already contain our marks
    if (parentEl.querySelector && parentEl.querySelector(".kntt-mark")) {
        // Still allow other nodes elsewhere; skip this particular node
        return;
    }

    knttRegex.lastIndex = 0;
    let match = knttRegex.exec(text);
    if (!match) return;

    const frag = document.createDocumentFragment();
    let lastIndex = 0;

    while (match) {
        const matchedText = match[0];
        const start = match.index;
        const end = start + matchedText.length;

        if (start > lastIndex) {
            frag.appendChild(document.createTextNode(text.slice(lastIndex, start)));
        }

        // Lookup value (case-insensitive keys)
        const lower = matchedText.toLowerCase();
        let entryData = knttLowerMap.get(lower) ?? null;

        // Fallback to direct lookup if map miss
        if (entryData == null) {
            const rawEntry = knttEntries[matchedText] ?? knttEntries[matchedText.toUpperCase()] ?? knttEntries[matchedText.toLowerCase()] ?? null;
            if (rawEntry) {
                entryData = getEntryData(rawEntry);
            }
        }

        if (entryData == null || !entryData.value) {
            // If no value (shouldn't happen), keep as plain text
            frag.appendChild(document.createTextNode(matchedText));
        } else {
            const mark = document.createElement("span");
            mark.className = "kntt-mark";
            mark.textContent = matchedText;
            mark.dataset.knttKey = matchedText;
            mark.dataset.knttValue = entryData.value;
            if (entryData.link) {
                mark.dataset.knttLink = entryData.link;
            }

            frag.appendChild(mark);

            if (knttSettings.displayMode === "pill") {
                mark.classList.add("kntt-has-pill"); // Fallback for browsers without :has()
                const pill = document.createElement("span");
                pill.className = "kntt-pill";
                pill.title = entryData.value; // Show full value on hover for truncated pills

                // Wrap text in span for proper flex layout
                const pillText = document.createElement("span");
                pillText.className = "kntt-pill-text";
                pillText.textContent = entryData.value;
                pill.appendChild(pillText);

                // Add link icon if link exists
                if (entryData.link) {
                    const linkBtn = document.createElement("a");
                    linkBtn.className = "kntt-link-btn";
                    linkBtn.href = entryData.link;
                    linkBtn.target = "_blank";
                    linkBtn.rel = "noopener noreferrer";
                    linkBtn.title = "Open link";
                    linkBtn.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;
                    pill.appendChild(linkBtn);
                }

                frag.appendChild(pill);
            }
        }

        lastIndex = end;
        match = knttRegex.exec(text);
    }

    if (lastIndex < text.length) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex)));
    }

    textNode.parentNode.replaceChild(frag, textNode);
}

function walkAndProcess(root) {
    if (!root) return;
    const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_TEXT,
        {
            acceptNode: (node) => {
                if (!node || !node.nodeValue) return NodeFilter.FILTER_REJECT;
                const parent = node.parentElement;
                if (!parent) return NodeFilter.FILTER_REJECT;
                if (isSkippableElement(parent)) return NodeFilter.FILTER_REJECT;
                if (isNodeInOurUI(parent)) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        }
    );

    const nodes = [];
    let n = walker.nextNode();
    while (n) {
        nodes.push(n);
        n = walker.nextNode();
    }

    for (const node of nodes) {
        processTextNode(node);
    }
}

function debounceRescan() {
    if (rescanTimer) clearTimeout(rescanTimer);
    rescanTimer = setTimeout(() => {
        // Rebuild highlights safely
        clearAllHighlights();
        walkAndProcess(document.body);
    }, 200);
}

function setupObserver() {
    if (mutationObserver) return;

    mutationObserver = new MutationObserver((mutations) => {
        // Ignore mutations caused entirely by our UI (highlights, tooltip)
        const hasRealMutation = mutations.some((m) => {
            if (!m.target) return true;
            if (m.target.nodeType === Node.ELEMENT_NODE && isNodeInOurUI(m.target)) return false;
            if (m.target.nodeType === Node.TEXT_NODE && m.target.parentElement && isNodeInOurUI(m.target.parentElement)) return false;
            // Ignore mutations inside editable areas (user typing)
            if (m.target.nodeType === Node.ELEMENT_NODE && m.target.isContentEditable) return false;
            if (m.target.nodeType === Node.TEXT_NODE && m.target.parentElement && m.target.parentElement.isContentEditable) return false;
            return true;
        });
        if (!hasRealMutation) return;
        debounceRescan();
    });

    mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true
    });
}

function buildLowerMap(entries) {
    const map = new Map();
    for (const [k, v] of Object.entries(entries || {})) {
        if (typeof k !== "string") continue;
        const data = getEntryData(v);
        if (data.value) {
            map.set(k.toLowerCase(), data);
        }
    }
    return map;
}

async function loadState() {
    const response = await chrome.runtime.sendMessage({ type: "GET_STATE" });
    knttEntries = response.entries || {};
    knttSettings = response.settings || { displayMode: "tooltip" };

    // Build cached lower-map for fast case-insensitive lookup
    knttLowerMap = buildLowerMap(knttEntries);

    knttRegex = buildRegexFromEntries(knttEntries);
}

function setupTooltipHandlers() {
    let currentMark = null;
    let hideTimeout = null;

    function cancelHideTimeout() {
        if (hideTimeout) {
            clearTimeout(hideTimeout);
            hideTimeout = null;
        }
    }

    function scheduleHide() {
        cancelHideTimeout();
        hideTimeout = setTimeout(() => {
            currentMark = null;
            hideTooltip();
        }, 100);
    }

    function positionTooltipForMark(mark, showDefinition = true) {
        const el = ensureTooltip();
        const value = mark.dataset.knttValue || "";
        const link = mark.dataset.knttLink || "";
        const key = mark.dataset.knttKey || "";

        // Build tooltip content
        el.innerHTML = "";

        // Text content (only show in tooltip mode)
        if (value && showDefinition) {
            const textSpan = document.createElement("span");
            textSpan.className = "kntt-tooltip-text";
            textSpan.textContent = value;
            el.appendChild(textSpan);
        }

        // Action buttons container
        const actions = document.createElement("span");
        actions.className = "kntt-tooltip-actions";

        // Link button (if link exists)
        if (link) {
            const linkBtn = document.createElement("a");
            linkBtn.className = "kntt-tooltip-btn kntt-tooltip-link";
            linkBtn.href = link;
            linkBtn.target = "_blank";
            linkBtn.rel = "noopener noreferrer";
            linkBtn.title = "Open link";
            linkBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;
            actions.appendChild(linkBtn);
        }

        // Edit button - opens settings page
        const editBtn = document.createElement("button");
        editBtn.className = "kntt-tooltip-btn kntt-tooltip-edit";
        editBtn.title = "Edit";
        editBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
        editBtn.addEventListener("click", async (e) => {
            e.stopPropagation();
            // Store pending edit and open settings page
            await chrome.storage.local.set({ pendingEdit: { key, value, link } });
            hideTooltip();
            chrome.runtime.sendMessage({ type: "OPEN_SETTINGS" });
        });
        actions.appendChild(editBtn);

        // Delete button
        const delBtn = document.createElement("button");
        delBtn.className = "kntt-tooltip-btn kntt-tooltip-delete";
        delBtn.title = "Delete";
        delBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`;
        delBtn.addEventListener("click", async (e) => {
            e.stopPropagation();
            // Delete via background
            await chrome.runtime.sendMessage({ type: "DELETE_ENTRY", key });
            hideTooltip();
            // Reload and rescan
            await loadState();
            clearAllHighlights();
            walkAndProcess(document.body);
            showContentToast("Deleted");
        });
        actions.appendChild(delBtn);

        el.appendChild(actions);
        el.style.pointerEvents = "auto"; // Always allow clicking

        el.style.display = "block";

        const markRect = mark.getBoundingClientRect();
        const tooltipRect = el.getBoundingClientRect();
        const padding = 8;

        // Position below the mark, aligned to its left
        let left = markRect.left;
        let top = markRect.bottom + 6;

        // Clamp to viewport
        if (left + tooltipRect.width + padding > window.innerWidth) {
            left = Math.max(padding, window.innerWidth - tooltipRect.width - padding);
        }
        if (top + tooltipRect.height + padding > window.innerHeight) {
            // Show above instead
            top = markRect.top - tooltipRect.height - 6;
        }
        if (left < padding) left = padding;
        if (top < padding) top = padding;

        el.style.left = `${left}px`;
        el.style.top = `${top}px`;
    }

    document.addEventListener("mouseover", (e) => {
        const target = e.target;
        if (!(target instanceof Element)) return;

        // Cancel hide if hovering over tooltip itself
        const tooltip = target.closest(".kntt-tooltip");
        if (tooltip) {
            cancelHideTimeout();
            return;
        }

        const mark = target.closest(".kntt-mark");
        if (!mark) return;

        cancelHideTimeout();
        currentMark = mark;
        // In tooltip mode: show definition + actions; in pill mode: just actions
        const showDefinition = knttSettings.displayMode === "tooltip";
        positionTooltipForMark(mark, showDefinition);
    }, { passive: true });

    document.addEventListener("mouseout", (e) => {
        const target = e.target;
        if (!(target instanceof Element)) return;

        // Schedule hide when leaving mark or tooltip (delayed to allow moving between them)
        const mark = target.closest(".kntt-mark");
        const tooltip = target.closest(".kntt-tooltip");
        if (mark || tooltip) {
            scheduleHide();
        }
    }, { passive: true });

    document.addEventListener("scroll", () => {
        hideTooltip();
        currentMark = null;
    }, { passive: true });
}

chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;

    if (changes.entries || changes.settings) {
        // Reload state and rescan
        (async () => {
            await loadState();
            debounceRescan();
        })();
    }
});

(async () => {
    await loadState();
    setupTooltipHandlers();
    walkAndProcess(document.body);
    setupObserver();
})();
