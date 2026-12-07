(() => {
  "use strict";

  const REPLACED_ATTR = "data-custom-ad-replaced";

  const DEFAULT_SETTINGS = {
    mode: "text",
    replacementText: "Ad blocked · Replaced with custom content",
    replacementImageUrl: "https://www.google.com/imgres?q=github%20png&imgurl=https%3A%2F%2Fbrand.github.com%2F_next%2Fstatic%2Fmedia%2Flogo-03.cc5e5332.png&imgrefurl=https%3A%2F%2Fbrand.github.com%2Ffoundations%2Flogo&docid=jedVOBCxSd2AsM&tbnid=4C6juNrAOnyiKM&vet=12ahUKEwjZwIuTrcKYAxU9C4AAHfLMLHMQnPAOegQIPRAA..i&w=1600&h=594&hcb=2&ved=2ahUKEwjZwIuTrcKYAxU9C4AAHfLMLHMQnPAOegQIPRAAmyGithub.png",
    replacementLinkUrl: "https://github.com/JacobRuiz3415/cis3830-final-twin/blob/main/package-lock.json"
  };

  const AD_SELECTORS = [
    "ins.adsbygoogle",
    '[id^="google_ads_iframe"]',
    '[id^="div-gpt-ad"]',
    "[data-ad-slot]",
    "[data-ad-client]",
    "[data-google-query-id]",
    "[data-adunit]",
    "[data-ad-region]",
    ".adsbygoogle",
    ".ad-slot",
    ".ad-banner",
    ".ad-container",
    ".ad-wrapper",
    ".ad-box",
    ".ad-unit",
    ".ad-leaderboard",
    ".ad-sidebar",
    ".sponsored-ad",
    '[aria-label="advertisement" i]',
    '[aria-label="sponsored" i]'
  ];

  const COMBINED_AD_SELECTOR = AD_SELECTORS.join(", ");

  const AD_HOST_KEYWORDS = [
    "doubleclick.net",
    "googlesyndication.com",
    "adservice.google.com",
    "googleadservices.com",
    "2mdn.net",
    "adnxs.com",
    "amazon-adsystem.com",
    "criteo.com",
    "taboola.com",
    "outbrain.com",
    "pubmatic.com",
    "rubiconproject.com",
    "openx.net",
    "casalemedia.com",
    "adsrvr.org",
    "moatads.com"
  ];

  const PROTECTED_TAGS = new Set([
    "HTML",
    "HEAD",
    "BODY",
    "MAIN",
    "HEADER",
    "FOOTER",
    "NAV",
    "ARTICLE",
    "SCRIPT",
    "STYLE",
    "LINK",
    "META",
    "NOSCRIPT",
    "TEMPLATE"
  ]);

  let currentSettings = { ...DEFAULT_SETTINGS };
  let scanScheduled = false;
  const pendingRoots = new Set();

  function sanitizeHttpUrl(rawUrl) {
    if (typeof rawUrl !== "string") return "";
    const trimmed = rawUrl.trim();
    if (!trimmed) return "";

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch {
      return "";
    }

    return "";
  }

  function resolveSafeImageUrl(rawUrl) {
    if (typeof rawUrl !== "string") return "";
    const trimmed = rawUrl.trim();
    if (!trimmed) return "";

    if (trimmed.startsWith("https://")) {
      try {
        const parsed = new URL(trimmed);
        return parsed.protocol === "https:" ? parsed.href : "";
      } catch {
        return "";
      }
    }

    const extensionOrigin = chrome.runtime.getURL("").replace(/\/$/, "");
    if (trimmed.startsWith("chrome-extension://")) {
      try {
        const parsed = new URL(trimmed);
        return parsed.origin === extensionOrigin ? parsed.href : "";
      } catch {
        return "";
      }
    }

    // Allow relative bundled asset paths (e.g., "assets/banner.png") without traversal or schemes.
    if (
      !trimmed.includes(":") &&
      !trimmed.startsWith("//") &&
      !trimmed.includes("..")
    ) {
      const normalized = trimmed.replace(/^\/+/, "");
      if (normalized.length > 0) {
        return chrome.runtime.getURL(normalized);
      }
    }

    return "";
  }

  function parseDimensionAttr(value) {
    if (!value) return 0;
    const match = String(value).trim().match(/^(\d+(?:\.\d+)?)(?:px)?$/i);
    if (!match) return 0;
    const num = Math.round(Number(match[1]));
    return Number.isFinite(num) && num > 0 ? num : 0;
  }

  function isAdIframe(element) {
    if (element.tagName !== "IFRAME") return false;

    const src = (
      element.getAttribute("src") ||
      element.getAttribute("data-src") ||
      ""
    ).toLowerCase();

    if (src && AD_HOST_KEYWORDS.some((host) => src.includes(host))) {
      return true;
    }

    const meta = [
      element.id || "",
      element.getAttribute("name") || "",
      element.getAttribute("title") || "",
      element.getAttribute("aria-label") || ""
    ].join(" ");

    return /google_ads_iframe|div-gpt-ad|\badvertisement\b|\bsponsored\b/i.test(meta);
  }

  function isAdCandidate(element) {
    if (!(element instanceof Element)) return false;
    if (PROTECTED_TAGS.has(element.tagName)) return false;
    if (element.hasAttribute(REPLACED_ATTR)) return false;
    if (element.closest(`[${REPLACED_ATTR}="1"]`)) return false;
    if (element.querySelector(`[${REPLACED_ATTR}="1"]`)) return false;

    return element.matches(COMBINED_AD_SELECTOR) || isAdIframe(element);
  }

  function measureDimensions(element) {
    const rect = element.getBoundingClientRect();
    const computed = window.getComputedStyle(element);

    if (computed.display === "none") {
      return null;
    }

    const attrWidth = parseDimensionAttr(element.getAttribute("width"));
    const attrHeight = parseDimensionAttr(element.getAttribute("height"));

    const width = rect.width >= 1 ? Math.round(rect.width) : attrWidth;
    const height = rect.height >= 1 ? Math.round(rect.height) : attrHeight;

    const isInline =
      computed.display === "inline" ||
      computed.display === "inline-block" ||
      computed.display === "inline-flex";

    return {
      width,
      height,
      display: isInline ? "inline-flex" : "flex",
      margin: computed.margin
    };
  }

  function buildTextCard(text) {
    const card = document.createElement("div");
    Object.assign(card.style, {
      width: "100%",
      height: "100%",
      minHeight: "inherit",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: "4px",
      padding: "12px 16px",
      boxSizing: "border-box",
      background: "linear-gradient(135deg, #f8fafc 0%, #eef2f7 100%)",
      border: "1px dashed #94a3b8",
      borderRadius: "8px",
      color: "#1e293b",
      fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      fontSize: "13px",
      fontWeight: "600",
      lineHeight: "1.4",
      textAlign: "center",
      wordBreak: "break-word"
    });

    const badge = document.createElement("span");
    badge.textContent = "CUSTOM SLOT";
    Object.assign(badge.style, {
      fontSize: "10px",
      fontWeight: "700",
      letterSpacing: "0.08em",
      textTransform: "uppercase",
      color: "#475569",
      backgroundColor: "#e2e8f0",
      padding: "2px 7px",
      borderRadius: "999px"
    });

    const message = document.createElement("span");
    message.textContent = text || DEFAULT_SETTINGS.replacementText;

    card.append(badge, message);
    return card;
  }

  function buildImageCard(imageUrl, altText) {
    const wrapper = document.createElement("div");
    Object.assign(wrapper.style, {
      width: "100%",
      height: "100%",
      minHeight: "inherit",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      boxSizing: "border-box",
      backgroundColor: "#f8fafc",
      border: "1px solid #cbd5e1",
      borderRadius: "8px",
      overflow: "hidden"
    });

    const img = document.createElement("img");
    img.src = imageUrl;
    img.alt = altText || "Custom replacement image";
    img.title = altText || "";
    img.loading = "lazy";
    Object.assign(img.style, {
      display: "block",
      width: "100%",
      height: "100%",
      maxWidth: "100%",
      maxHeight: "100%",
      objectFit: "contain"
    });

    img.addEventListener("error", () => {
      const fallback = buildTextCard(altText || DEFAULT_SETTINGS.replacementText);
      wrapper.replaceWith(fallback);
    });

    wrapper.appendChild(img);
    return wrapper;
  }

  function renderSlotContent(hostEl, settings) {
    const shadow = hostEl.shadowRoot || hostEl.attachShadow({ mode: "open" });

    const fallbackText =
      (settings.replacementText || "").trim() || DEFAULT_SETTINGS.replacementText;
    const safeImageUrl =
      settings.mode === "image"
        ? resolveSafeImageUrl(settings.replacementImageUrl)
        : "";
    const safeLinkUrl = sanitizeHttpUrl(settings.replacementLinkUrl);

    const contentNode = safeImageUrl
      ? buildImageCard(safeImageUrl, fallbackText)
      : buildTextCard(fallbackText);

    if (safeLinkUrl) {
      const anchor = document.createElement("a");
      anchor.href = safeLinkUrl;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      Object.assign(anchor.style, {
        display: "flex",
        width: "100%",
        height: "100%",
        minHeight: "inherit",
        textDecoration: "none",
        color: "inherit",
        cursor: "pointer"
      });
      anchor.appendChild(contentNode);
      shadow.replaceChildren(anchor);
    } else {
      shadow.replaceChildren(contentNode);
    }
  }

  function replaceAdElement(target) {
    if (!target.isConnected || !isAdCandidate(target)) return;

    const dims = measureDimensions(target);
    if (!dims) return;

    const host = document.createElement("div");
    host.setAttribute(REPLACED_ATTR, "1");

    const hasWidth = dims.width > 0;
    const hasHeight = dims.height > 0;

    Object.assign(host.style, {
      display: dims.display,
      alignItems: "stretch",
      justifyContent: "stretch",
      boxSizing: "border-box",
      width: hasWidth ? `${dims.width}px` : "100%",
      maxWidth: "100%",
      height: hasHeight ? `${dims.height}px` : "90px",
      minHeight: hasHeight ? `${dims.height}px` : "90px",
      aspectRatio: hasWidth && hasHeight ? `${dims.width} / ${dims.height}` : "auto",
      margin: dims.margin,
      overflow: "hidden"
    });

    renderSlotContent(host, currentSettings);
    target.replaceWith(host);
  }

  function collectCandidates(root) {
    const candidates = [];

    if (root instanceof Element && isAdCandidate(root)) {
      candidates.push(root);
      return candidates;
    }

    if (typeof root.querySelectorAll !== "function") {
      return candidates;
    }

    const matched = root.querySelectorAll(`${COMBINED_AD_SELECTOR}, iframe`);
    for (const el of matched) {
      if (isAdCandidate(el)) {
        candidates.push(el);
      }
    }

    return candidates;
  }

  function scanRoot(root) {
    const candidates = collectCandidates(root);
    for (const candidate of candidates) {
      replaceAdElement(candidate);
    }
  }

  function flushPendingScans() {
    scanScheduled = false;
    const roots = Array.from(pendingRoots);
    pendingRoots.clear();

    for (const root of roots) {
      if (root === document || root.isConnected) {
        scanRoot(root);
      }
    }
  }

  function queueScan(root) {
    if (!root) return;
    if (root instanceof Element && root.closest(`[${REPLACED_ATTR}="1"]`)) {
      return;
    }
    pendingRoots.add(root);

    if (!scanScheduled) {
      scanScheduled = true;
      window.requestAnimationFrame(flushPendingScans);
    }
  }

  function refreshAllReplacedSlots() {
    const replacedNodes = document.querySelectorAll(`[${REPLACED_ATTR}="1"]`);
    for (const node of replacedNodes) {
      renderSlotContent(node, currentSettings);
    }
  }

  function observeDomChanges() {
    const observerTarget = document.documentElement || document.body;
    if (!observerTarget) return;

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          for (const added of mutation.addedNodes) {
            if (added instanceof Element && !added.hasAttribute(REPLACED_ATTR)) {
              queueScan(added);
            }
          }
        } else if (
          mutation.type === "attributes" &&
          mutation.target instanceof Element &&
          !mutation.target.hasAttribute(REPLACED_ATTR)
        ) {
          queueScan(mutation.target);
        }
      }
    });

    observer.observe(observerTarget, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "id", "src", "data-src", "data-ad-slot"]
    });
  }

  function listenForStorageChanges() {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "sync") return;

      let updated = false;
      for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (Object.prototype.hasOwnProperty.call(changes, key)) {
          currentSettings[key] =
            changes[key].newValue !== undefined
              ? changes[key].newValue
              : DEFAULT_SETTINGS[key];
          updated = true;
        }
      }

      if (updated) {
        refreshAllReplacedSlots();
      }
    });
  }

  async function init() {
    try {
      const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
      currentSettings = { ...DEFAULT_SETTINGS, ...stored };
    } catch {
      currentSettings = { ...DEFAULT_SETTINGS };
    }

    scanRoot(document);
    observeDomChanges();
    listenForStorageChanges();
  }

  init();
})();