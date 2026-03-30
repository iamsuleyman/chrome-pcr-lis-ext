/**
 * lib/xml-parser.js
 * Parse XML from PCR analyzers. Handles windows-1251 encoding.
 * Exposes: parsePcrXml, readFileAsWindows1251
 */

(function () {
  'use strict';

  const SERVICE_TESTS = ['ОБМ', 'ВК', 'КВМ', 'Маркер'];

  /**
   * Read a File object as a windows-1251 encoded string.
   * @param {File} file
   * @returns {Promise<string>}
   */
  function readFileAsWindows1251(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = function (e) {
        try {
          const buffer = e.target.result;
          const decoder = new TextDecoder('windows-1251');
          const text = decoder.decode(new Uint8Array(buffer));
          resolve(text);
        } catch (err) {
          reject(new Error('[PCR Filler] Failed to decode file as windows-1251: ' + err.message));
        }
      };
      reader.onerror = function () {
        reject(new Error('[PCR Filler] FileReader error while reading file'));
      };
      reader.readAsArrayBuffer(file);
    });
  }

  /**
   * Parse PCR analyzer XML string into structured data.
   * @param {string} xmlString
   * @returns {{ protocolPath: string, patients: Array }}
   */
  function parsePcrXml(xmlString) {
    console.log('[PCR Filler] Parsing PCR XML...');

    let doc;
    try {
      const parser = new DOMParser();
      doc = parser.parseFromString(xmlString, 'application/xml');
    } catch (err) {
      throw new Error('[PCR Filler] Failed to parse XML: ' + err.message);
    }

    // Check for parse errors
    const parseError = doc.querySelector('parsererror');
    if (parseError) {
      throw new Error('[PCR Filler] XML parse error: ' + parseError.textContent.trim());
    }

    // Extract protocol path
    const rtPcr = doc.querySelector('RealTime_PCR');
    const protocolPath = rtPcr ? (rtPcr.getAttribute('ProtocolPath') || '') : '';

    // Collect all cells grouped by patient name
    const cells = doc.querySelectorAll('plate > cell');
    const patientMap = new Map(); // name -> { name, protocol, testsMap }

    cells.forEach((cell) => {
      const state = cell.getAttribute('state');
      if (state !== 'complete') return;

      const rawName = cell.getAttribute('name') || '';
      const name = rawName.trim();
      if (!name) return;

      const displayName = name.replace(/_/g, ' ');

      if (!patientMap.has(name)) {
        patientMap.set(name, {
          name: name,
          displayName: displayName,
          protocol: null,
          testsMap: new Map() // shortName -> testObj (deduplicate by shortName)
        });
      }

      const patient = patientMap.get(name);

      const testElements = cell.querySelectorAll('test');
      testElements.forEach((testEl) => {
        const testId = testEl.getAttribute('id') || '';
        const rawValue = testEl.getAttribute('value') || '';
        const value = rawValue.trim();

        // Parse protocol and short name from id: "Protocol\TestName"
        const backslashIdx = testId.indexOf('\\');
        let protocol = '';
        let shortName = '';

        if (backslashIdx !== -1) {
          protocol = testId.substring(0, backslashIdx).trim();
          shortName = testId.substring(backslashIdx + 1).trim();
        } else {
          shortName = testId.trim();
        }

        // Set protocol from first test encountered (they should all be same protocol)
        if (protocol && !patient.protocol) {
          patient.protocol = protocol;
        }

        // Deduplicate by shortName — keep first occurrence
        if (patient.testsMap.has(shortName)) return;

        const isService = SERVICE_TESTS.includes(shortName);

        // Parse result sub-elements
        const results = {
          absolute: null,
          relative: null,
          percent: null,
          qualitative: null
        };

        const resultElements = testEl.querySelectorAll('result');
        resultElements.forEach((resultEl) => {
          const rName = (resultEl.getAttribute('name') || '').trim();
          const rValue = (resultEl.getAttribute('value') || '').trim();
          if (rName in results) {
            results[rName] = rValue;
          } else if (rName === 'qualitative') {
            results.qualitative = rValue;
          }
        });

        patient.testsMap.set(shortName, {
          id: testId,
          shortName: shortName,
          value: value,
          isService: isService,
          results: results
        });
      });
    });

    // Convert map to array
    const patients = [];
    patientMap.forEach((patient) => {
      const tests = [];
      patient.testsMap.forEach((test) => {
        tests.push(test);
      });

      patients.push({
        name: patient.name,
        displayName: patient.displayName,
        protocol: patient.protocol || '',
        tests: tests
      });
    });

    console.log('[PCR Filler] Parsed ' + patients.length + ' patient(s) from XML');
    return {
      protocolPath: protocolPath,
      patients: patients
    };
  }

  // Expose on window
  window.parsePcrXml = parsePcrXml;
  window.readFileAsWindows1251 = readFileAsWindows1251;

})();
