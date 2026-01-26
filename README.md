# Labelit

A lightweight Chrome extension that highlights known “keys” (GUIDs, IDs, acronyms, tokens) on any webpage and shows your saved definitions either as a **hover tooltip** or an **inline pill**.

## Features
- **Key → Value glossary**
  - Add / edit / delete entries from the popup
  - Stored locally via `chrome.storage.local`
- **Automatic matching on all sites**
  - Scans visible page text and highlights matches
  - **Case-insensitive** matching
  - **Substring** match (keys can appear anywhere in text)
- **Two display modes**
  - **Tooltip** (hover to see definition)
  - **Inline pill** (definition shown next to the key)
- **Import / Export**
  - Export your glossary + settings to JSON
  - Import JSON (merges into existing entries)

## Install (Developer Mode)
1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the extension folder (the one containing `manifest.json`)

## Usage
1. Click the extension icon
2. Add a **Key** and **Value**, then **Save**
3. Open any webpage containing the key — it will be highlighted
4. Switch **Display** mode (Tooltip / Inline pill) in the popup

## Import / Export JSON format
Export produces:
```json
{
  "entries": {
    "your-key": "your definition"
  },
  "settings": {
    "displayMode": "tooltip"
  }
}
