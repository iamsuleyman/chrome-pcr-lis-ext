/**
 * mapping/mapping.js
 * Manage XML→LIS test name aliases.
 * Storage key: "aliases" in chrome.storage.local
 * Format: { "Lactobacillus_spp.": "Лактобактерии (Lactobacillus spp.)" }
 */

(function () {
  "use strict";

  // ---- State ----
  let aliases = {}; // { xmlName: LISName }
  let editingRow = null; // currently editing row element or null
  let saveTimer = null;

  // ---- Helpers ----

  function escapeHtml(str) {
    if (!str) return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getPrefillFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get("prefill") || "";
    } catch (e) {
      return "";
    }
  }

  // ---- Storage ----

  function saveAliases() {
    chrome.storage.local.set({ aliases }, () => {
      console.log("[PCR Filler] Aliases saved:", Object.keys(aliases).length);
      showSaveIndicator();
    });
  }

  function showSaveIndicator() {
    const el = document.getElementById("save-indicator");
    if (!el) return;

    // Reset animation
    el.style.display = "";
    el.style.animation = "none";
    el.offsetHeight; // reflow
    el.style.animation = "";

    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      el.style.display = "none";
    }, 2500);
  }

  // ---- Rendering ----

  function updateAliasCount() {
    const countEl = document.getElementById("alias-count");
    if (countEl) {
      const n = Object.keys(aliases).length;
      countEl.textContent = n + " alias" + (n !== 1 ? "es" : "");
    }
  }

  function renderTable() {
    const tbody = document.getElementById("alias-tbody");
    const emptyState = document.getElementById("empty-state");
    const table = document.getElementById("alias-table");

    if (!tbody) return;
    tbody.innerHTML = "";

    const entries = Object.entries(aliases);

    if (entries.length === 0) {
      if (emptyState) emptyState.style.display = "";
      if (table) table.style.display = "none";
    } else {
      if (emptyState) emptyState.style.display = "none";
      if (table) table.style.display = "";

      entries.forEach(([xmlName, LISName]) => {
        const tr = createViewRow(xmlName, LISName);
        tbody.appendChild(tr);
      });
    }

    updateAliasCount();
  }

  function createViewRow(xmlName, LISName) {
    const tr = document.createElement("tr");
    tr.dataset.xmlName = xmlName;
    tr.innerHTML = `
      <td><span class="cell-text">${escapeHtml(xmlName)}</span></td>
      <td><span class="cell-text">${escapeHtml(LISName)}</span></td>
      <td>
        <div class="row-actions">
          <button class="btn btn-ghost btn-sm btn-edit" title="Edit">✏</button>
          <button class="btn btn-danger btn-sm btn-delete" title="Delete">✕</button>
        </div>
      </td>
    `;

    tr.querySelector(".btn-edit").addEventListener("click", () =>
      startEditRow(tr, xmlName, LISName),
    );
    tr.querySelector(".btn-delete").addEventListener("click", () =>
      deleteAlias(xmlName),
    );

    return tr;
  }

  function createEditRow(xmlName, LISName, isNew) {
    const tr = document.createElement("tr");
    tr.classList.add("editing");
    tr.dataset.originalXmlName = xmlName;
    tr.innerHTML = `
      <td><input class="cell-input input-xml" type="text" value="${escapeHtml(xmlName)}" placeholder="XML test name"></td>
      <td><input class="cell-input input-LIS" type="text" value="${escapeHtml(LISName)}" placeholder="LIS test name"></td>
      <td>
        <div class="row-actions">
          <button class="btn btn-primary btn-sm btn-save-row" title="Save">✓</button>
          <button class="btn btn-ghost btn-sm btn-cancel-row" title="Cancel">✕</button>
        </div>
      </td>
    `;

    tr.querySelector(".btn-save-row").addEventListener("click", () =>
      saveEditRow(tr, isNew),
    );
    tr.querySelector(".btn-cancel-row").addEventListener("click", () =>
      cancelEditRow(tr, isNew, xmlName, LISName),
    );

    // Save on Enter
    tr.querySelectorAll(".cell-input").forEach((inp) => {
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") saveEditRow(tr, isNew);
        if (e.key === "Escape") cancelEditRow(tr, isNew, xmlName, LISName);
      });
    });

    return tr;
  }

  function startEditRow(viewTr, xmlName, LISName) {
    // Cancel any other edit in progress
    if (editingRow && editingRow !== viewTr) {
      // find original data for that row
      const origXml = editingRow.dataset.originalXmlName || "";
      const origLIS = aliases[origXml] || "";
      cancelEditRow(editingRow, false, origXml, origLIS);
    }

    const editTr = createEditRow(xmlName, LISName, false);
    editingRow = editTr;
    viewTr.replaceWith(editTr);

    // Focus first input
    const firstInput = editTr.querySelector(".input-xml");
    if (firstInput) firstInput.focus();
  }

  function saveEditRow(editTr, isNew) {
    const xmlInput = editTr.querySelector(".input-xml");
    const LISInput = editTr.querySelector(".input-LIS");
    const origXmlName = editTr.dataset.originalXmlName || "";

    const newXmlName = xmlInput ? xmlInput.value.trim() : "";
    const newLISName = LISInput ? LISInput.value.trim() : "";

    if (!newXmlName || !newLISName) {
      if (xmlInput && !newXmlName) xmlInput.style.borderColor = "#dc2626";
      if (LISInput && !newLISName) LISInput.style.borderColor = "#dc2626";
      return;
    }

    // Remove old entry if name changed
    if (origXmlName && origXmlName !== newXmlName) {
      delete aliases[origXmlName];
    }

    aliases[newXmlName] = newLISName;
    editingRow = null;
    saveAliases();
    renderTable();
  }

  function cancelEditRow(editTr, isNew, origXmlName, origLISName) {
    editingRow = null;
    if (isNew) {
      // Just remove the row
      editTr.remove();
    } else {
      // Restore view row
      const viewTr = createViewRow(origXmlName, origLISName);
      editTr.replaceWith(viewTr);
    }
    updateAliasCount();
  }

  function deleteAlias(xmlName) {
    if (!confirm(`Delete alias for "${xmlName}"?`)) return;
    delete aliases[xmlName];
    saveAliases();
    renderTable();
  }

  // ---- Add new alias ----

  function addNewAlias(prefillXmlName) {
    const tbody = document.getElementById("alias-tbody");
    const table = document.getElementById("alias-table");
    const emptyState = document.getElementById("empty-state");

    if (!tbody) return;

    // Cancel any ongoing edit
    if (editingRow) {
      const origXml = editingRow.dataset.originalXmlName || "";
      const origLIS = aliases[origXml] || "";
      cancelEditRow(editingRow, true, origXml, origLIS);
    }

    if (emptyState) emptyState.style.display = "none";
    if (table) table.style.display = "";

    const newTr = createEditRow(prefillXmlName || "", "", true);
    editingRow = newTr;
    tbody.insertBefore(newTr, tbody.firstChild);

    const firstInput = newTr.querySelector(".input-xml");
    if (firstInput) {
      firstInput.focus();
      // If prefill, move cursor to end of LIS input
      if (prefillXmlName) {
        const LISInput = newTr.querySelector(".input-LIS");
        if (LISInput) LISInput.focus();
      }
    }
  }

  // ---- Export / Import ----

  function exportJson() {
    const json = JSON.stringify(aliases, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pcr-LIS-aliases.json";
    a.click();
    URL.revokeObjectURL(url);
    console.log("[PCR Filler] Exported aliases JSON");
  }

  function importJson(file) {
    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const data = JSON.parse(e.target.result);
        if (typeof data !== "object" || Array.isArray(data)) {
          alert("Invalid JSON format. Expected an object { xmlName: LISName }");
          return;
        }
        // Merge: imported aliases override existing ones
        aliases = Object.assign({}, aliases, data);
        saveAliases();
        renderTable();
        console.log(
          "[PCR Filler] Imported aliases:",
          Object.keys(data).length,
          "entries",
        );
      } catch (err) {
        alert("Failed to parse JSON: " + err.message);
      }
    };
    reader.readAsText(file, "utf-8");
  }

  // ---- Init ----

  document.addEventListener("DOMContentLoaded", () => {
    console.log("[PCR Filler] Mapping page loaded");

    const prefill = getPrefillFromUrl();

    // Load aliases from storage
    chrome.storage.local.get(["aliases"], (stored) => {
      aliases = stored.aliases || {};
      renderTable();

      // If prefill param present, open new alias row
      if (prefill) {
        addNewAlias(decodeURIComponent(prefill));
      }
    });

    // Add alias button
    const btnAdd = document.getElementById("btn-add");
    if (btnAdd) {
      btnAdd.addEventListener("click", () => addNewAlias(""));
    }

    // Export button
    const btnExport = document.getElementById("btn-export");
    if (btnExport) {
      btnExport.addEventListener("click", exportJson);
    }

    // Import file input
    const importFile = document.getElementById("import-file");
    if (importFile) {
      importFile.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) {
          importJson(e.target.files[0]);
          e.target.value = ""; // reset so same file can be re-imported
        }
      });
    }
  });
})();
