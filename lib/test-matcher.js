/**
 * lib/test-matcher.js
 * Match XML test names to LIS LIS test names.
 * Exposes: normalizeTestName, matchTests
 */

(function () {
  "use strict";

  /**
   * Normalize a test name for fuzzy matching.
   * Removes underscores (→ space), removes dots, collapses whitespace, lowercases.
   * @param {string} name
   * @returns {string}
   */
  function normalizeTestName(name) {
    return name
      .replace(/_/g, " ")
      .replace(/\./g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  /**
   * Match a list of XML test objects to LIS test name strings.
   *
   * Matching strategies (priority order):
   *  1. Alias lookup (user-defined)
   *  2. Exact match
   *  3. Normalized match
   *  4. Contains match (either normalized name contains the other)
   *
   * @param {Array<{shortName: string}>} xmlTests   - Array of XML test objects (must have .shortName)
   * @param {string[]} LISTestNames              - Array of test name strings from LIS page
   * @param {Object} [aliases={}]                   - Map: xmlTestName → LISTestName
   * @returns {Array<{xmlTest, LISName, matchType, confidence}>}
   */
  function matchTests(xmlTests, LISTestNames, aliases) {
    aliases = aliases || {};

    const results = [];

    xmlTests.forEach(function (xmlTest) {
      const xmlName = xmlTest.shortName;
      const xmlNorm = normalizeTestName(xmlName);

      let LISName = null;
      let matchType = null;
      let confidence = 0;

      // Strategy 1: Alias lookup
      if (aliases[xmlName]) {
        const aliasTarget = aliases[xmlName];
        // Verify the alias target actually exists in LIS list
        if (LISTestNames.indexOf(aliasTarget) !== -1) {
          LISName = aliasTarget;
          matchType = "alias";
          confidence = 1.0;
        } else {
          // Alias set but target not found on page — still use it
          LISName = aliasTarget;
          matchType = "alias";
          confidence = 0.8;
        }
      }

      // Strategy 2: Exact match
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

      // Strategy 3: Normalized match
      if (!LISName) {
        for (let i = 0; i < LISTestNames.length; i++) {
          const LISNorm = normalizeTestName(LISTestNames[i]);
          if (LISNorm === xmlNorm) {
            LISName = LISTestNames[i];
            matchType = "normalized";
            confidence = 0.9;
            break;
          }
        }
      }

      // Strategy 4: Contains match
      if (!LISName) {
        let bestMatch = null;
        let bestLength = -1;

        for (let i = 0; i < LISTestNames.length; i++) {
          const LISNorm = normalizeTestName(LISTestNames[i]);
          const contained =
            LISNorm.indexOf(xmlNorm) !== -1 || xmlNorm.indexOf(LISNorm) !== -1;

          if (contained) {
            // Prefer the match where lengths are closest (most specific)
            const lengthDiff = Math.abs(LISNorm.length - xmlNorm.length);
            if (bestMatch === null || lengthDiff < bestLength) {
              bestMatch = LISTestNames[i];
              bestLength = lengthDiff;
            }
          }
        }

        if (bestMatch) {
          LISName = bestMatch;
          matchType = "contains";
          confidence = 0.7;
        }
      }

      if (!LISName) {
        matchType = null;
        confidence = 0;
      }

      results.push({
        xmlTest: xmlTest,
        LISName: LISName,
        matchType: matchType,
        confidence: confidence,
      });
    });

    return results;
  }

  // Expose on window
  window.normalizeTestName = normalizeTestName;
  window.matchTests = matchTests;
})();
