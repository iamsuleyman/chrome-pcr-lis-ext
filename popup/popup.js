/**
 * popup/popup.js
 * Main popup logic for PCR → LIS Form Filler.
 */

(function () {
  "use strict";

  // ---- State ----
  let parsedData = null; // { protocolPath, patients }
  let selectedPatient = null; // patient object
  let aliases = {}; // { xmlName: LISName }
  let currentFileName = "";

  // ---- Utility ----

  function escapeHtml(str) {
    if (!str) return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ---- View management ----

  function showView(viewId) {
    ["view-upload", "view-patients", "view-patient"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.style.display = id === viewId ? "" : "none";
    });
  }

  // ---- Status messages ----

  function showStatus(message, type) {
    const area = document.getElementById("status-area");
    if (!area) return;
    area.style.display = "";
    area.className = "status-area";
    if (type === "success") area.classList.add("status-success");
    else if (type === "warning") area.classList.add("status-warning");
    else if (type === "error") area.classList.add("status-error");
    area.innerHTML = message;
  }

  function hideStatus() {
    const area = document.getElementById("status-area");
    if (area) area.style.display = "none";
  }

  function showScanResult(html) {
    const el = document.getElementById("scan-result");
    if (!el) return;
    el.style.display = "";
    el.innerHTML = html;
  }

  function hideScanResult() {
    const el = document.getElementById("scan-result");
    if (el) el.style.display = "none";
  }

  // ---- Patient list view ----

  function showPatientList() {
    if (!parsedData || !parsedData.patients) {
      showView("upload");
      return;
    }

    const fileNameEl = document.getElementById("file-name");
    if (fileNameEl) fileNameEl.textContent = currentFileName || "loaded file";

    const list = document.getElementById("patient-list");
    if (!list) return;
    list.innerHTML = "";

    parsedData.patients.forEach((patient, idx) => {
      const total = patient.tests.length;
      const card = document.createElement("div");
      card.className = "patient-card";
      card.innerHTML = `
        <div class="patient-card-info">
          <div class="patient-card-name">${escapeHtml(patient.displayName)}</div>
          <div class="patient-card-meta">${escapeHtml(patient.protocol)} &middot; ${total} test${total !== 1 ? "s" : ""}</div>
        </div>
        <button class="btn btn-primary btn-sm" data-idx="${idx}">Select</button>
      `;
      list.appendChild(card);
    });

    showView("view-patients");
  }

  // ---- Patient detail view ----

  function selectPatient(idx) {
    if (!parsedData || !parsedData.patients[idx]) return;
    selectedPatient = parsedData.patients[idx];
    hideStatus();
    hideScanResult();

    document.getElementById("patient-name").textContent =
      selectedPatient.displayName;
    document.getElementById("patient-protocol").textContent =
      selectedPatient.protocol;

    renderTestList();
    showView("view-patient");
  }

  function renderTestList() {
    if (!selectedPatient) return;
    const list = document.getElementById("test-list");
    if (!list) return;
    list.innerHTML = "";

    const includeService = document.getElementById("include-service").checked;

    const tests = selectedPatient.tests;
    let shown = 0;

    tests.forEach((test) => {
      if (test.isService && !includeService) return;
      shown++;
      const row = document.createElement("div");
      row.className = "test-row" + (test.isService ? " is-service" : "");
      row.innerHTML = `
        <div class="test-row-left">
          ${test.isService ? '<span class="service-badge">⚙</span>' : ""}
          <span class="test-name" title="${escapeHtml(test.shortName)}">${escapeHtml(test.shortName)}</span>
        </div>
        <span class="test-value">${escapeHtml(test.value)}</span>
      `;
      list.appendChild(row);
    });

    const countEl = document.getElementById("test-count");
    if (countEl) countEl.textContent = shown;
  }

  // ---- Fill form ----

  async function fillForm() {
    if (!selectedPatient) return;

    const btnFill = document.getElementById("btn-fill");
    if (btnFill) {
      btnFill.disabled = true;
      btnFill.textContent = "Filling…";
    }

    hideStatus();
    hideScanResult();

    try {
      const tabs = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tabs || tabs.length === 0) {
        showStatus("No active tab found.", "error");
        return;
      }
      const tab = tabs[0];

      // Inject content script
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content/content.js"],
      });

      await delay(100);

      const includeService = document.getElementById("include-service").checked;

      const result = await chrome.tabs.sendMessage(tab.id, {
        action: "fillForm",
        tests: selectedPatient.tests,
        aliases: aliases,
        includeService: includeService,
      });

      console.log("[PCR Filler] Fill result:", result);

      if (!result) {
        showStatus(
          "No response from content script. Make sure you are on the LIS LIS page.",
          "error",
        );
        return;
      }

      const { filled, notFound, errors } = result;
      let statusHtml = "";
      let statusType = "success";

      if (filled > 0) {
        statusHtml += `<div><strong>✓ Filled ${filled} test${filled !== 1 ? "s" : ""}</strong></div>`;
      }
      if (notFound && notFound.length > 0) {
        statusType = filled > 0 ? "warning" : "error";
        statusHtml += `<div style="margin-top:4px">⚠ Not found (${notFound.length}):</div><ul style="margin:2px 0 0 0;padding-left:18px;line-height:1.7;font-size:12px">${notFound.map((n) => `<li>${escapeHtml(n)}</li>`).join("")}</ul>`;
      }
      if (errors && errors.length > 0) {
        statusType = "error";
        statusHtml += `<div style="margin-top:4px">✗ Errors: ${errors.map(escapeHtml).join("; ")}</div>`;
      }
      if (!statusHtml) {
        statusHtml = "Nothing was filled. Check that the LIS form is open.";
        statusType = "warning";
      }

      showStatus(statusHtml, statusType);
    } catch (err) {
      console.error("[PCR Filler] fillForm error:", err);
      showStatus("Error: " + escapeHtml(err.message), "error");
    } finally {
      if (btnFill) {
        btnFill.disabled = false;
        btnFill.textContent = "▶ Fill Form";
      }
    }
  }

  // ---- Scan page ----

  async function scanPage() {
    const btnScan = document.getElementById("btn-scan");
    if (btnScan) {
      btnScan.disabled = true;
      btnScan.textContent = "Scanning…";
    }

    hideScanResult();
    hideStatus();

    try {
      const tabs = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tabs || tabs.length === 0) {
        showStatus("No active tab found.", "error");
        return;
      }
      const tab = tabs[0];

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content/content.js"],
      });

      await delay(100);

      const response = await chrome.tabs.sendMessage(tab.id, {
        action: "scanPage",
      });

      if (!response || !response.names) {
        showStatus(
          "No response from page. Make sure the LIS form is open.",
          "error",
        );
        return;
      }

      const LISNames = response.names;

      if (!selectedPatient) {
        // Just show all found names
        let html = `<div class="scan-result-title">Found ${LISNames.length} tests on page</div>`;
        if (LISNames.length === 0) {
          html +=
            '<div style="color:#94a3b8">No tests found on this page.</div>';
        } else {
          LISNames.forEach((name) => {
            html += `<div class="scan-match-row"><span class="match-dot green"></span>${escapeHtml(name)}</div>`;
          });
        }
        showScanResult(html);
        return;
      }

      // Match patient tests against found names
      const testsToMatch = selectedPatient.tests;
      const matches = window.matchTests(testsToMatch, LISNames, aliases);

      const matchedCount = matches.filter((m) => m.LISName).length;
      const unmatchedCount = matches.filter((m) => !m.LISName).length;

      let html = `<div class="scan-result-title">Match Results: ${matchedCount} matched, ${unmatchedCount} unmatched</div>`;

      matches.forEach((m) => {
        if (m.LISName) {
          const typeLabel = m.matchType
            ? ` <span style="color:#94a3b8;font-size:10px">(${m.matchType})</span>`
            : "";
          html += `<div class="scan-match-row matched"><span class="match-dot green"></span>${escapeHtml(m.xmlTest.shortName)} → ${escapeHtml(m.LISName)}${typeLabel}</div>`;
        } else {
          html += `<div class="scan-match-row unmatched">
            <span class="match-dot red"></span>
            ${escapeHtml(m.xmlTest.shortName)}
            <span class="add-alias-link" data-xmlname="${escapeHtml(m.xmlTest.shortName)}">+ add alias</span>
          </div>`;
        }
      });

      showScanResult(html);

      // Attach alias link click handlers
      const scanResultEl = document.getElementById("scan-result");
      if (scanResultEl) {
        scanResultEl.querySelectorAll(".add-alias-link").forEach((link) => {
          link.addEventListener("click", function () {
            const xmlName = this.getAttribute("data-xmlname");
            openMapping(xmlName);
          });
        });
      }
    } catch (err) {
      console.error("[PCR Filler] scanPage error:", err);
      showStatus("Scan error: " + escapeHtml(err.message), "error");
    } finally {
      if (btnScan) {
        btnScan.disabled = false;
        btnScan.textContent = "🔍 Scan";
      }
    }
  }

  // ---- Scan from patients view ----

  async function scanPageFromPatients() {
    const btn = document.getElementById("btn-scan-patients");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Scanning…";
    }

    const resultEl = document.getElementById("scan-result-patients");
    if (resultEl) {
      resultEl.style.display = "none";
      resultEl.innerHTML = "";
    }

    try {
      const tabs = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tabs || tabs.length === 0) return;
      const tab = tabs[0];

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content/content.js"],
      });
      await delay(100);

      const response = await chrome.tabs.sendMessage(tab.id, {
        action: "scanPage",
      });
      if (!response || !response.names) return;

      const names = response.names;
      let html = `<div class="scan-result-title">Found ${names.length} tests on page</div>`;
      names.slice(0, 20).forEach((name) => {
        html += `<div class="scan-match-row"><span class="match-dot green"></span>${escapeHtml(name)}</div>`;
      });
      if (names.length > 20) {
        html += `<div style="color:#94a3b8;font-size:11px">...and ${names.length - 20} more</div>`;
      }

      if (resultEl) {
        resultEl.innerHTML = html;
        resultEl.style.display = "";
      }
    } catch (err) {
      console.error("[PCR Filler] scanPageFromPatients error:", err);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "🔍 Scan Page";
      }
    }
  }

  // ---- Open mapping page ----

  function openMapping(prefillXml) {
    chrome.runtime.sendMessage({
      action: "openMapping",
      prefillXml: prefillXml || "",
    });
  }

  // ---- Reset ----

  function resetAll() {
    parsedData = null;
    selectedPatient = null;
    currentFileName = "";

    chrome.storage.local.remove("parsedData", () => {
      console.log("[PCR Filler] Cleared stored parsedData");
    });

    hideStatus();
    hideScanResult();
    showView("view-upload");
  }

  // ---- File handling ----

  async function handleFile(file) {
    if (!file) return;

    const uploadError = document.getElementById("upload-error");
    if (uploadError) uploadError.style.display = "none";

    try {
      const xmlString = await window.readFileAsWindows1251(file);
      const data = window.parsePcrXml(xmlString);

      parsedData = data;
      currentFileName = file.name;

      // Persist
      chrome.storage.local.set(
        {
          parsedData: data,
          fileName: file.name,
        },
        () => {
          console.log("[PCR Filler] Stored parsedData");
        },
      );

      showPatientList();
    } catch (err) {
      console.error("[PCR Filler] handleFile error:", err);
      if (uploadError) {
        uploadError.textContent = "Failed to parse file: " + err.message;
        uploadError.style.display = "";
      }
    }
  }

  // ---- Event Listeners ----

  function setupEventListeners() {
    // File input
    const fileInput = document.getElementById("file-input");
    if (fileInput) {
      fileInput.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) {
          handleFile(e.target.files[0]);
        }
      });
    }

    // Drop zone
    const dropZone = document.getElementById("drop-zone");
    if (dropZone) {
      dropZone.addEventListener("click", (e) => {
        // Don't trigger if clicking the label/button directly
        if (e.target.tagName !== "LABEL" && e.target.tagName !== "INPUT") {
          fileInput && fileInput.click();
        }
      });

      dropZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropZone.classList.add("drag-over");
      });

      dropZone.addEventListener("dragleave", () => {
        dropZone.classList.remove("drag-over");
      });

      dropZone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropZone.classList.remove("drag-over");
        const file = e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) handleFile(file);
      });
    }

    // Patient list click (select button)
    const patientList = document.getElementById("patient-list");
    if (patientList) {
      patientList.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-idx]");
        if (btn) {
          const idx = parseInt(btn.getAttribute("data-idx"), 10);
          selectPatient(idx);
        }
      });
    }

    // Reset button
    const btnReset = document.getElementById("btn-reset");
    if (btnReset) btnReset.addEventListener("click", resetAll);

    // Back button
    const btnBack = document.getElementById("btn-back");
    if (btnBack) {
      btnBack.addEventListener("click", () => {
        selectedPatient = null;
        hideStatus();
        hideScanResult();
        showPatientList();
      });
    }

    // Include service checkbox
    const includeService = document.getElementById("include-service");
    if (includeService) {
      includeService.addEventListener("change", renderTestList);
    }

    // Fill form button
    const btnFill = document.getElementById("btn-fill");
    if (btnFill) btnFill.addEventListener("click", fillForm);

    // Scan button (patient detail view)
    const btnScan = document.getElementById("btn-scan");
    if (btnScan) btnScan.addEventListener("click", scanPage);

    // Scan button (patients list view)
    const btnScanPatients = document.getElementById("btn-scan-patients");
    if (btnScanPatients)
      btnScanPatients.addEventListener("click", scanPageFromPatients);

    // Mapping button
    const btnMapping = document.getElementById("btn-mapping");
    if (btnMapping) {
      btnMapping.addEventListener("click", () => openMapping(""));
    }
  }

  // ---- Init ----

  document.addEventListener("DOMContentLoaded", async () => {
    console.log("[PCR Filler] Popup loaded");

    // Load aliases
    try {
      const stored = await chrome.storage.local.get([
        "aliases",
        "parsedData",
        "fileName",
      ]);
      aliases = stored.aliases || {};

      if (stored.parsedData) {
        parsedData = stored.parsedData;
        currentFileName = stored.fileName || "loaded file";
        showPatientList();
      } else {
        showView("view-upload");
      }
    } catch (err) {
      console.error("[PCR Filler] Init error:", err);
      showView("view-upload");
    }

    setupEventListeners();
  });
})();
