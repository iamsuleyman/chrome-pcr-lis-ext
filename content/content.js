/**
 * content/content.js
 * Injected programmatically into LIS LIS page.
 * Self-contained — no imports. Guards against duplicate injection.
 */

if (window.__pcrFillerLoaded) {
  console.log(
    "[PCR Filler] Content script already loaded, skipping re-injection",
  );
} else {
  window.__pcrFillerLoaded = true;
  console.log("[PCR Filler] Content script loaded");

  // ---------------------------------------------------------------------------
  // Inline helpers (mirror of lib/test-matcher.js logic)
  // ---------------------------------------------------------------------------

  const SERVICE_TESTS_CONTENT = ["ОБМ", "ВК", "КВМ", "Маркер"];

  function _normalizeTestName(name) {
    return name
      .replace(/_/g, " ")
      .replace(/\./g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function _matchTests(xmlTests, LISTestNames, aliases) {
    aliases = aliases || {};
    const results = [];

    xmlTests.forEach(function (xmlTest) {
      const xmlName = xmlTest.shortName;
      const xmlNorm = _normalizeTestName(xmlName);

      let LISName = null;
      let matchType = null;
      let confidence = 0;

      // Strategy 1: Alias
      if (aliases[xmlName]) {
        const aliasTarget = aliases[xmlName];
        LISName = aliasTarget;
        matchType = "alias";
        confidence = LISTestNames.indexOf(aliasTarget) !== -1 ? 1.0 : 0.8;
      }

      // Strategy 2: Exact
      if (!LISName) {
        for (let i = 0; i < LISTestNames.length; i++) {
          if (LISTestNames[i] === xmlName) {
            LISName = LISTestNames[i];
            matchType = "exact";
            confidence = 1.0;
            break;
          }
        }
      }

      // Strategy 3: Normalized
      if (!LISName) {
        for (let i = 0; i < LISTestNames.length; i++) {
          if (_normalizeTestName(LISTestNames[i]) === xmlNorm) {
            LISName = LISTestNames[i];
            matchType = "normalized";
            confidence = 0.9;
            break;
          }
        }
      }

      // Strategy 4: Contains
      if (!LISName) {
        let bestMatch = null;
        let bestLength = -1;
        for (let i = 0; i < LISTestNames.length; i++) {
          const cn = _normalizeTestName(LISTestNames[i]);
          if (cn.indexOf(xmlNorm) !== -1 || xmlNorm.indexOf(cn) !== -1) {
            const diff = Math.abs(cn.length - xmlNorm.length);
            if (bestMatch === null || diff < bestLength) {
              bestMatch = LISTestNames[i];
              bestLength = diff;
            }
          }
        }
        if (bestMatch) {
          LISName = bestMatch;
          matchType = "contains";
          confidence = 0.7;
        }
      }

      results.push({ xmlTest, LISName, matchType, confidence });
    });

    return results;
  }

  // ---------------------------------------------------------------------------
  // DOM helpers
  // ---------------------------------------------------------------------------

  /**
   * Get all test rows from LIS tbody.
   * @returns {Element[]}
   */
  function getTestRows() {
    return Array.from(document.querySelectorAll("tbody.border-0 > tr"));
  }

  /**
   * Extract test name text from a row element.
   * @param {Element} row
   * @returns {string}
   */
  function getTestNameFromRow(row) {
    const nameDiv = row.querySelector(".col-md-5 > div > div:first-child");
    if (!nameDiv) return "";
    return (nameDiv.textContent || "").trim();
  }

  /**
   * Scan page and return array of all test names found.
   * @returns {string[]}
   */
  function scanPage() {
    const rows = getTestRows();
    const names = [];
    rows.forEach((row) => {
      const name = getTestNameFromRow(row);
      if (name) names.push(name);
    });
    console.log(
      "[PCR Filler] Scanned page, found " + names.length + " test(s)",
    );
    return names;
  }

  /**
   * Set value on a React-controlled textarea using native property descriptor setter.
   * @param {HTMLTextAreaElement} textarea
   * @param {string} value
   */
  function fillTextarea(textarea, value) {
    try {
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        "value",
      ).set;
      nativeInputValueSetter.call(textarea, value);
      textarea.dispatchEvent(new Event("focus", { bubbles: true }));
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      textarea.dispatchEvent(new Event("change", { bubbles: true }));
      textarea.dispatchEvent(new Event("blur", { bubbles: true }));
    } catch (err) {
      console.warn("[PCR Filler] fillTextarea error:", err);
      // Fallback: direct assignment
      textarea.value = value;
      textarea.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  /**
   * Wait ms milliseconds.
   * @param {number} ms
   * @returns {Promise<void>}
   */
  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Fill a React Select dropdown in a given row.
   * @param {Element} row
   * @param {string} numericValue - The numeric string from XML
   * @returns {Promise<boolean>} true if filled successfully
   */
  async function fillReactSelect(row, numericValue) {
    // Determine label based on value
    const num = parseFloat(numericValue);
    const targetLabel =
      isNaN(num) || num === 0 ? "Не обнаружено" : "Обнаружено";

    const container = row.querySelector(".css-2b097c-container");
    if (!container) {
      console.warn("[PCR Filler] No React Select container found in row");
      return false;
    }

    // Check current value — skip if already correct
    const currentValueEl = container.querySelector(".css-16zr0of-singleValue");
    if (currentValueEl) {
      const currentText = (currentValueEl.textContent || "").trim();
      if (currentText === targetLabel) {
        console.log(
          "[PCR Filler] React Select already has correct value:",
          targetLabel,
        );
        return true;
      }
    }

    const hiddenInput = container.querySelector(
      'input[id^="edit_report_multi_"]',
    );
    const control = container.querySelector(".css-1rmz1pa-control");

    // Primary method: focus hidden input → dispatch input event → wait → click option
    if (hiddenInput) {
      try {
        hiddenInput.focus();
        await delay(50);

        // Dispatch input event to open the menu
        const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          "value",
        ).set;
        nativeInputValueSetter.call(hiddenInput, targetLabel);
        hiddenInput.dispatchEvent(new Event("focus", { bubbles: true }));
        hiddenInput.dispatchEvent(new Event("input", { bubbles: true }));
        hiddenInput.dispatchEvent(
          new KeyboardEvent("keydown", {
            bubbles: true,
            key: "ArrowDown",
            keyCode: 40,
          }),
        );

        await delay(150);

        // Look for the option in the dropdown menu
        const option = findMenuOption(targetLabel);
        if (option) {
          option.click();
          await delay(100);
          console.log(
            "[PCR Filler] Filled React Select (primary) with:",
            targetLabel,
          );
          return true;
        }
      } catch (err) {
        console.warn("[PCR Filler] Primary React Select method failed:", err);
      }
    }

    // Fallback method: mousedown on control → wait → find option → click
    if (control) {
      try {
        control.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        await delay(200);

        const option = findMenuOption(targetLabel);
        if (option) {
          option.click();
          await delay(100);
          console.log(
            "[PCR Filler] Filled React Select (fallback) with:",
            targetLabel,
          );
          return true;
        } else {
          // Try clicking all options to find match
          const allOptions = document.querySelectorAll(
            '[class*="-menu"] [class*="-option"]',
          );
          console.warn(
            "[PCR Filler] Menu options available:",
            Array.from(allOptions).map((o) => o.textContent.trim()),
          );
        }
      } catch (err) {
        console.warn("[PCR Filler] Fallback React Select method failed:", err);
      }
    }

    console.warn(
      "[PCR Filler] Could not fill React Select for value:",
      numericValue,
      "→",
      targetLabel,
    );
    return false;
  }

  /**
   * Find a React Select menu option by label text.
   * @param {string} label
   * @returns {Element|null}
   */
  function findMenuOption(label) {
    const options = document.querySelectorAll(
      '[class*="-menu"] [class*="-option"]',
    );
    for (let i = 0; i < options.length; i++) {
      if ((options[i].textContent || "").trim() === label) {
        return options[i];
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Main fill logic
  // ---------------------------------------------------------------------------

  /**
   * Fill the LIS form with test values.
   * @param {Array} tests - Array of test objects from XML parser
   * @param {Object} aliases - Map: xmlTestName → LISTestName
   * @param {boolean} includeService - Whether to fill service tests
   * @returns {Promise<{filled: number, notFound: string[], errors: string[]}>}
   */
  async function fillForm(tests, aliases, includeService) {
    const filled = [];
    const notFound = [];
    const errors = [];

    const rows = getTestRows();
    if (rows.length === 0) {
      console.warn("[PCR Filler] No test rows found on page");
      return {
        filled: 0,
        notFound: tests.map((t) => t.shortName),
        errors: ["No test rows found on page"],
      };
    }

    // Build map of LIS name → row
    const LISNameToRow = new Map();
    rows.forEach((row) => {
      const name = getTestNameFromRow(row);
      if (name) LISNameToRow.set(name, row);
    });

    const LISTestNames = Array.from(LISNameToRow.keys());

    // Filter tests based on includeService
    const testsToFill = tests.filter((t) => {
      if (t.isService && !includeService) return false;
      return true;
    });

    // Match XML tests to LIS names
    const matches = _matchTests(testsToFill, LISTestNames, aliases);

    // Fill sequentially (React needs time per change)
    for (const match of matches) {
      const { xmlTest, LISName, matchType } = match;

      if (!LISName) {
        console.warn(
          "[PCR Filler] No match found for test:",
          xmlTest.shortName,
        );
        notFound.push(xmlTest.shortName);
        continue;
      }

      const row = LISNameToRow.get(LISName);
      if (!row) {
        console.warn("[PCR Filler] Row not found for LIS test:", LISName);
        notFound.push(xmlTest.shortName);
        continue;
      }

      try {
        console.log(
          "[PCR Filler] Filling test:",
          xmlTest.shortName,
          "→",
          LISName,
          "(match:",
          matchType + ")",
          "value:",
          xmlTest.value,
        );

        // Check if row has a React Select (dropdown)
        const hasSelect = !!row.querySelector(".css-2b097c-container");
        // Check if row has a textarea
        const textarea = row.querySelector(
          'textarea[id^="edit-report-text-area-"]',
        );

        let success = false;

        if (hasSelect) {
          success = await fillReactSelect(row, xmlTest.value);
          await delay(150);
        }

        if (textarea) {
          // Determine best value to put in textarea
          // Use absolute result if available, otherwise main value
          const textValue =
            xmlTest.results && xmlTest.results.absolute
              ? xmlTest.results.absolute
              : xmlTest.value;
          fillTextarea(textarea, textValue);
          success = true;
          await delay(50);
        }

        if (!hasSelect && !textarea) {
          console.warn(
            "[PCR Filler] Row has no fillable control for:",
            LISName,
          );
          errors.push("No fillable control for: " + LISName);
          continue;
        }

        if (success) {
          filled.push(xmlTest.shortName);
        } else {
          errors.push("Failed to fill: " + LISName);
          notFound.push(xmlTest.shortName);
        }
      } catch (err) {
        console.error(
          "[PCR Filler] Error filling test",
          xmlTest.shortName,
          ":",
          err,
        );
        errors.push("Error filling " + xmlTest.shortName + ": " + err.message);
      }
    }

    console.log(
      "[PCR Filler] Fill complete. Filled:",
      filled.length,
      "Not found:",
      notFound.length,
      "Errors:",
      errors.length,
    );
    return { filled: filled.length, notFound, errors };
  }

  // ---------------------------------------------------------------------------
  // Message listener
  // ---------------------------------------------------------------------------

  chrome.runtime.onMessage.addListener(
    function (message, sender, sendResponse) {
      console.log("[PCR Filler] Received message:", message.action);

      if (message.action === "scanPage") {
        try {
          const names = scanPage();
          sendResponse({ names });
        } catch (err) {
          console.error("[PCR Filler] scanPage error:", err);
          sendResponse({ names: [], error: err.message });
        }
        return true;
      }

      if (message.action === "fillForm") {
        const { tests, aliases, includeService } = message;
        fillForm(tests, aliases, includeService)
          .then((result) => {
            sendResponse(result);
          })
          .catch((err) => {
            console.error("[PCR Filler] fillForm error:", err);
            sendResponse({ filled: 0, notFound: [], errors: [err.message] });
          });
        return true; // async
      }

      if (message.action === "dumpHtml") {
        try {
          const tbody = document.querySelector("tbody.border-0");
          if (tbody) {
            const firstTr = tbody.querySelector("tr");
            if (firstTr) {
              console.log("[PCR Filler] First row HTML:", firstTr.outerHTML);
            } else {
              console.log("[PCR Filler] No tr found in tbody.border-0");
            }
          } else {
            console.log("[PCR Filler] No tbody.border-0 found on page");
          }
          sendResponse("dumped");
        } catch (err) {
          console.error("[PCR Filler] dumpHtml error:", err);
          sendResponse("error: " + err.message);
        }
        return true;
      }

      // Unknown action
      sendResponse({ error: "Unknown action: " + message.action });
      return true;
    },
  );
}
