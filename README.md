# PCR → LIS Form Filler

A Chrome extension (Manifest V3) that automatically fills LIS LIS test result forms using XML exports from PCR analyzers.

---

## Overview

Medical laboratories using PCR analyzers (e.g. running Фемофлор 16 panels) export results as XML files. Manually transcribing those values into the LIS LIS web interface is tedious and error-prone. This extension reads the XML, matches test names to the LIS form fields, and fills everything in automatically — including setting React Select dropdowns to "Обнаружено" / "Не обнаружено" based on the numeric value.

**Key features:**

- Parse windows-1251 encoded XML from PCR analyzers
- Multi-patient support — one XML file, multiple patients
- Intelligent test name matching (exact, normalized, contains, alias-based)
- Configurable alias table for tests whose names differ between the XML and LIS
- Service tests (ОБМ, ВК, КВМ, Маркер) shown separately and skipped by default
- Sequential React-compatible form filling with proper event dispatching

---

## Installation

### Step 1 — Get the extension files

Download or clone the extension folder to your computer. You should have a folder containing `manifest.json` and subfolders (`popup/`, `content/`, `background/`, `lib/`, `mapping/`, `icons/`).

### Step 2 — Generate icons

The extension requires three PNG icon files. They are not included in the repository and must be generated once:

1. Open the file `icons/generate-icons.html` in Google Chrome (File → Open File, or drag it into a Chrome tab).
2. Three icons will be drawn automatically (16×16, 48×48, 128×128).
3. Click **"Download icon16.png"**, **"Download icon48.png"**, and **"Download icon128.png"**.
4. Move all three downloaded PNG files into the `icons/` folder of the extension (the same folder as `generate-icons.html`).

After this step the `icons/` folder should contain:
```
icons/
  generate-icons.html
  icon16.png
  icon48.png
  icon128.png
```

### Step 3 — Load the extension in Chrome

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** using the toggle in the top-right corner.
3. Click **"Load unpacked"**.
4. In the file picker, select the root folder of the extension (the folder containing `manifest.json`).
5. The extension "PCR → LIS Form Filler" will appear in the list with a blue DNA icon.

### Step 4 — Pin the extension

Click the puzzle-piece icon (Extensions) in the Chrome toolbar and click the pin icon next to "PCR → LIS Form Filler" so it stays visible in the toolbar.

---

## First-time Setup

Before using the extension for the first time, scan a live LIS form to verify that test names match:

1. Open a patient result form in LIS LIS (the page where you normally type in results).
2. Click the PCR → LIS extension icon in the toolbar.
3. Load any PCR XML file to see the patient list (you need a patient selected to get match results).
4. Select a patient, then click **"🔍 Scan"**.
5. The extension will list each test and whether it was matched to a LIS field:
   - Green dot = matched
   - Red dot = not matched → click **"+ add alias"** next to it
6. In the alias editor that opens, enter the exact test name as it appears in the LIS form for that test.
7. Click **✓** to save. Aliases are stored persistently in the browser.

You can also open the alias editor directly via the **"⚙ Mapping"** button, and use **"Export JSON"** / **"Import JSON"** to back up or share your alias configuration.

---

## Daily Usage

1. **Export XML** from your PCR analyzer software as usual (the file should be windows-1251 encoded XML).

2. **Open LIS LIS** in Chrome and navigate to the patient's result entry form (the page with the test result table).

3. **Click the extension icon** in the Chrome toolbar.

4. **Load the XML file**: drag and drop it onto the drop zone, or click "Choose XML File" and select it.

5. **Select the patient** from the list (the XML may contain multiple patients).

6. Review the test list. Optionally check **"Include service tests"** if you want to fill ОБМ, ВК, КВМ, Маркер fields too.

7. Click **"▶ Fill Form"**.

8. The extension will fill in all matched fields. A status message will show how many tests were filled, and which ones (if any) were not found on the page.

9. Review the filled form in LIS, make any manual corrections, then save/submit as usual.

---

## Troubleshooting

### The extension says "No test rows found on page"

- Make sure you are on the correct LIS page — the one with the result entry table (`tbody.border-0`), not the patient list or a read-only view.
- Try refreshing the LIS page and clicking Fill Form again.

### Tests are not being matched (red dots in scan)

- Use the **"🔍 Scan"** button to see which tests are found on the page.
- Click **"+ add alias"** next to unmatched tests to configure the correct LIS name.
- Make sure there are no extra spaces in the alias names — copy-paste directly from the LIS page if possible.

### CSS classes changed (dropdowns not filling)

LIS may update their frontend and change the React Select class names. The extension targets:
- `.css-2b097c-container` — Select container
- `.css-1rmz1pa-control` — Select control
- `.css-16zr0of-singleValue` — Selected value display
- `input[id^="edit_report_multi_"]` — Hidden input

If these classes change after a LIS update, open DevTools on the LIS page, use **"⚙ Mapping → dumpHtml"** (via the browser console: `chrome.tabs.sendMessage(tabId, {action:"dumpHtml"})`) and inspect the first row HTML to find the new class names, then update `content/content.js`.

### "Failed to parse file" error

- Confirm the file is a valid XML export from your PCR analyzer software.
- The file should be encoded in Windows-1251 (CP1251). Files encoded as UTF-8 may parse incorrectly if they contain Cyrillic characters outside the ASCII range.

### Values are filled but dropdowns show wrong choice

- The extension maps numeric value `0` or `NaN` → "Не обнаружено" and any other number → "Обнаружено".
- If your LIS instance uses different option labels, update the `targetLabel` logic in `content/content.js` inside the `fillReactSelect` function.

### Extension works once then stops

- The service worker (background script) may have been suspended by Chrome. Simply click the extension icon again to re-activate it.
- If the popup shows a blank screen, right-click the extension icon → "Inspect popup" to check for JavaScript errors.

---

## File Structure

```
chrome-lis-ext/
├── manifest.json              Chrome extension manifest (MV3)
├── background/
│   └── background.js          Service worker — opens mapping tab
├── content/
│   └── content.js             Injected into LIS — scans & fills form
├── lib/
│   ├── xml-parser.js          PCR XML parser (windows-1251)
│   └── test-matcher.js        Fuzzy test name matcher
├── popup/
│   ├── popup.html             Extension popup
│   ├── popup.js               Popup logic
│   └── popup.css              Popup styles
├── mapping/
│   ├── mapping.html           Alias editor page
│   ├── mapping.js             Alias editor logic
│   └── mapping.css            Alias editor styles
├── icons/
│   ├── generate-icons.html    Icon generator (open in Chrome)
│   ├── icon16.png             (generate & save here)
│   ├── icon48.png             (generate & save here)
│   └── icon128.png            (generate & save here)
└── README.md                  This file
```

---

## License

MIT — free to use and modify for your laboratory's internal use.
