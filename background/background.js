/**
 * background/background.js
 * Service worker for PCR → LIS Form Filler extension.
 */

console.log("[PCR Filler] Background service worker started");

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "openMapping") {
    const url = message.prefillXml
      ? `mapping/mapping.html?prefill=${encodeURIComponent(message.prefillXml)}`
      : "mapping/mapping.html";

    chrome.tabs.create({ url: chrome.runtime.getURL(url) }, (tab) => {
      console.log("[PCR Filler] Opened mapping tab:", tab.id);
      sendResponse({ tabId: tab.id });
    });

    return true; // async response
  }
});
