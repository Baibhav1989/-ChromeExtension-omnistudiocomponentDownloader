const tabUrlEl = document.getElementById("tab-url");
const statusEl = document.getElementById("status");
const detectBtn = document.getElementById("detect-btn");
const downloadBtn = document.getElementById("download-btn");

const componentNameEl = document.getElementById("component-name");
const componentTypeEl = document.getElementById("component-type");
const componentNamespaceEl = document.getElementById("component-namespace");
const componentVersionEl = document.getElementById("component-version");
const componentJsonEl = document.getElementById("component-json");

let activeTab = null;
let lastExtraction = null;

initializePopup();

async function initializePopup() {
  detectBtn.addEventListener("click", onDetectComponent);
  downloadBtn.addEventListener("click", onDownloadIdx);
  await loadActiveTab();
}

async function loadActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tab || null;

    if (!activeTab) {
      tabUrlEl.textContent = "No active tab found";
      setStatus("Could not detect active tab.", "error");
      return;
    }

    const shownUrl = activeTab.url || "URL unavailable";
    tabUrlEl.textContent = shownUrl;
    tabUrlEl.title = shownUrl;

    if (isLikelyOmniStudioUrl(shownUrl)) {
      setStatus("Ready. Click Auto-detect on an OmniStudio page.", "info");
    } else {
      setStatus("Open an OmniStudio component page, then click Auto-detect.", "warn");
    }
  } catch (error) {
    setStatus(`Failed to inspect active tab: ${error.message}`, "error");
  }
}

async function onDetectComponent() {
  if (!activeTab || typeof activeTab.id !== "number") {
    setStatus("No active tab ID available for detection.", "error");
    return;
  }

  setStatus("Scanning current page for OmniStudio component JSON...", "info");

  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      func: extractComponentFromActivePage
    });

    const extraction = result && result.result;
    if (!extraction) {
      setStatus("Could not receive data from the current page.", "error");
      return;
    }

    applyExtractionToForm(extraction);
  } catch (error) {
    setStatus(
      `Auto-detect failed. Open a normal webpage tab and try again. ${error.message}`,
      "error"
    );
  }
}

function applyExtractionToForm(extraction) {
  lastExtraction = extraction;

  const component = extraction.component || {};
  if (component.name) {
    componentNameEl.value = component.name;
  }
  if (component.type) {
    componentTypeEl.value = component.type;
  }
  if (component.namespace) {
    componentNamespaceEl.value = component.namespace;
  }
  if (component.version) {
    componentVersionEl.value = String(component.version);
  }

  if (extraction.definition) {
    componentJsonEl.value = JSON.stringify(extraction.definition, null, 2);
  }

  if (!extraction.found) {
    setStatus(
      "No parseable JSON was found on the page. Paste component JSON manually and download.",
      "warn"
    );
    return;
  }

  setStatus(
    `Detected component from ${extraction.detectedFrom}. Review fields and download .idx.`,
    "info"
  );
}

async function onDownloadIdx() {
  const componentName = componentNameEl.value.trim();
  const componentType = componentTypeEl.value;
  const componentNamespace = componentNamespaceEl.value.trim();
  const componentVersion = componentVersionEl.value.trim();
  const definitionText = componentJsonEl.value.trim();

  if (!componentName) {
    setStatus("Component name is required.", "error");
    return;
  }

  if (!definitionText) {
    setStatus("Component JSON definition is required.", "error");
    return;
  }

  let definitionObject = null;
  try {
    definitionObject = JSON.parse(definitionText);
  } catch (error) {
    setStatus(`Invalid JSON definition: ${error.message}`, "error");
    return;
  }

  const idxDocument = createIdxDocument({
    component: {
      name: componentName,
      type: componentType,
      namespace: componentNamespace || null,
      version: componentVersion || null,
      id: lastExtraction && lastExtraction.component ? lastExtraction.component.id : null
    },
    definition: definitionObject,
    source: {
      url: activeTab && activeTab.url ? activeTab.url : null,
      title: activeTab && activeTab.title ? activeTab.title : null
    },
    metadata: {
      extractionMethod: lastExtraction ? lastExtraction.extractionMethod : "manual",
      detectedFrom: lastExtraction ? lastExtraction.detectedFrom : null
    }
  });

  const idxPayload = JSON.stringify(idxDocument, null, 2);
  const filename = `omnistudio/${buildFileName(componentType, componentName)}.idx`;

  try {
    await downloadJsonFile(idxPayload, filename);
    setStatus(`Downloaded ${filename}`, "info");
  } catch (error) {
    setStatus(`Download failed: ${error.message}`, "error");
  }
}

function setStatus(message, kind) {
  statusEl.textContent = message;
  statusEl.className = `status ${kind || "info"}`;
}

function isLikelyOmniStudioUrl(url) {
  const lowerUrl = String(url || "").toLowerCase();
  return (
    lowerUrl.includes("salesforce") ||
    lowerUrl.includes("force.com") ||
    lowerUrl.includes("omnistudio") ||
    lowerUrl.includes("vlocity")
  );
}

function createIdxDocument(input) {
  return {
    format: "omnistudio-idx",
    version: "1.0.0",
    generatedAt: new Date().toISOString(),
    source: {
      url: input.source.url,
      title: input.source.title
    },
    component: {
      id: input.component.id,
      name: input.component.name,
      type: input.component.type,
      namespace: input.component.namespace,
      version: input.component.version
    },
    definition: input.definition,
    metadata: {
      extractionMethod: input.metadata.extractionMethod,
      detectedFrom: input.metadata.detectedFrom,
      extensionVersion: chrome.runtime.getManifest().version
    }
  };
}

function buildFileName(componentType, componentName) {
  const safeType = sanitizeFileNameSegment(componentType || "component");
  const safeName = sanitizeFileNameSegment(componentName || "unnamed");
  return `${safeType}_${safeName}`.toLowerCase();
}

function sanitizeFileNameSegment(value) {
  return String(value)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function downloadJsonFile(jsonPayload, fileName) {
  return new Promise((resolve, reject) => {
    const blobUrl = URL.createObjectURL(
      new Blob([jsonPayload], {
        type: "application/json"
      })
    );

    chrome.downloads.download(
      {
        url: blobUrl,
        filename: fileName,
        saveAs: true
      },
      downloadId => {
        setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);

        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }

        if (typeof downloadId !== "number") {
          reject(new Error("No download ID returned by Chrome."));
          return;
        }

        resolve(downloadId);
      }
    );
  });
}

function extractComponentFromActivePage() {
  const MAX_CANDIDATE_SIZE = 3 * 1024 * 1024;
  const selectors = [
    "textarea",
    "pre",
    "code",
    "[contenteditable='true']",
    ".monaco-editor .view-lines",
    ".CodeMirror",
    "[data-testid*='json']",
    "[class*='json']"
  ];

  const url = new URL(window.location.href);
  const hashParams = new URLSearchParams(
    window.location.hash.includes("?")
      ? window.location.hash.split("?")[1]
      : window.location.hash.replace(/^#/, "")
  );

  const candidates = [];
  const signatures = new Set();

  const addCandidate = (source, rawValue) => {
    const value = String(rawValue || "").trim();
    if (!value || value.length < 20 || value.length > MAX_CANDIDATE_SIZE) {
      return;
    }

    const signature = `${value.length}-${value.slice(0, 140)}`;
    if (signatures.has(signature)) {
      return;
    }
    signatures.add(signature);
    candidates.push({ source, text: value });
  };

  addCandidate("selected-text", window.getSelection ? String(window.getSelection()) : "");

  for (const selector of selectors) {
    const nodes = document.querySelectorAll(selector);
    const limit = Math.min(nodes.length, 30);
    for (let i = 0; i < limit; i += 1) {
      const node = nodes[i];
      if ("value" in node && typeof node.value === "string") {
        addCandidate(selector, node.value);
      } else {
        addCandidate(selector, node.textContent || node.innerText || "");
      }
    }
  }

  const scriptNodes = document.querySelectorAll("script[type='application/json']");
  const scriptLimit = Math.min(scriptNodes.length, 20);
  for (let i = 0; i < scriptLimit; i += 1) {
    addCandidate("script[type=application/json]", scriptNodes[i].textContent || "");
  }

  const parseJson = text => {
    const trimmed = text.trim();
    if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
      return null;
    }

    try {
      return JSON.parse(trimmed);
    } catch (_error) {
      return null;
    }
  };

  const scoreCandidate = (text, parsed) => {
    let score = 0;
    const lower = text.toLowerCase();

    if (lower.includes("vlocity")) {
      score += 8;
    }
    if (lower.includes("omnistudio")) {
      score += 8;
    }
    if (lower.includes("omniscript")) {
      score += 12;
    }
    if (lower.includes("flexcard")) {
      score += 12;
    }
    if (lower.includes("integrationprocedure")) {
      score += 12;
    }
    if (lower.includes("dataraptor")) {
      score += 12;
    }
    if (lower.includes("vlocitydatapack")) {
      score += 14;
    }
    if (lower.includes("propertysetconfig")) {
      score += 7;
    }
    if (lower.includes("\"cards\"")) {
      score += 4;
    }

    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const keys = Object.keys(parsed);
      score += Math.min(15, keys.length);

      if ("Name" in parsed || "name" in parsed || "DeveloperName" in parsed) {
        score += 5;
      }
      if ("VlocityDataPackType" in parsed || "VlocityDataPackData" in parsed) {
        score += 12;
      }
    }

    score += Math.min(10, Math.floor(text.length / 10000));
    return score;
  };

  const scored = [];
  for (const candidate of candidates) {
    const parsed = parseJson(candidate.text);
    if (!parsed) {
      continue;
    }
    scored.push({
      source: candidate.source,
      text: candidate.text,
      parsed,
      score: scoreCandidate(candidate.text, parsed)
    });
  }

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0] || null;

  const pickParamValue = keys => {
    for (const key of keys) {
      const direct = url.searchParams.get(key);
      if (direct) {
        return direct;
      }
      const fromHash = hashParams.get(key);
      if (fromHash) {
        return fromHash;
      }
    }
    return "";
  };

  const pickStringInObject = (root, keys) => {
    if (!root || typeof root !== "object") {
      return "";
    }

    const queue = [root];
    let iterations = 0;
    while (queue.length && iterations < 200) {
      iterations += 1;
      const current = queue.shift();
      if (!current || typeof current !== "object") {
        continue;
      }

      for (const key of keys) {
        if (typeof current[key] === "string" && current[key].trim()) {
          return current[key].trim();
        }
      }

      for (const value of Object.values(current)) {
        if (value && typeof value === "object") {
          queue.push(value);
        }
      }
    }

    return "";
  };

  const inferComponentType = value => {
    const lower = String(value || "").toLowerCase();
    if (lower.includes("omniscript")) {
      return "OmniScript";
    }
    if (lower.includes("flexcard") || lower.includes("card")) {
      return "FlexCard";
    }
    if (lower.includes("integrationprocedure") || lower.includes("integration procedure")) {
      return "IntegrationProcedure";
    }
    if (lower.includes("dataraptor")) {
      return "DataRaptor";
    }
    return "Unknown";
  };

  const fromObject = best ? best.parsed : null;
  const sourceText = best ? best.text : "";

  const detectedTypeFromPage =
    pickParamValue(["componentType", "type", "artifactType"]) ||
    pickStringInObject(fromObject, ["Type", "type", "ComponentType", "VlocityDataPackType"]) ||
    sourceText;

  const componentType = inferComponentType(detectedTypeFromPage);

  const componentName =
    pickParamValue(["name", "componentName", "scriptName", "label"]) ||
    pickStringInObject(fromObject, ["Name", "name", "DeveloperName", "Label", "label"]) ||
    document.title.split("|")[0].trim() ||
    "UnnamedComponent";

  const componentId =
    pickParamValue(["id", "recordId", "componentId", "omniScriptId", "artifactId"]) ||
    pickStringInObject(fromObject, ["Id", "id"]) ||
    null;

  const componentNamespace =
    pickStringInObject(fromObject, ["Namespace", "namespace", "VlocityNamespace"]) || null;

  const componentVersion =
    pickStringInObject(fromObject, ["Version", "version", "VersionNumber"]) || null;

  return {
    found: Boolean(best),
    extractionMethod: best ? "dom-json-scan" : "manual-entry",
    detectedFrom: best ? best.source : "none",
    inspectedCandidates: candidates.length,
    component: {
      id: componentId,
      name: componentName,
      type: componentType,
      namespace: componentNamespace,
      version: componentVersion
    },
    definition: best ? best.parsed : null
  };
}
