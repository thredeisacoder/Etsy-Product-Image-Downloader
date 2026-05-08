function normalizeImageUrl(url) {
  if (!url || typeof url !== "string") {
    return null;
  }

  return url.trim();
}

function pickBestUrlFromSrcset(srcset) {
  if (!srcset || typeof srcset !== "string") {
    return null;
  }

  const candidates = srcset
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const parts = item.split(/\s+/).filter(Boolean);
      const rawUrl = normalizeImageUrl(parts[0]);
      const descriptor = parts[1] || "1x";

      if (!rawUrl) {
        return null;
      }

      let score = 1;
      if (descriptor.endsWith("x")) {
        const parsed = Number.parseFloat(descriptor.replace("x", ""));
        if (Number.isFinite(parsed)) {
          score = parsed;
        }
      } else if (descriptor.endsWith("w")) {
        const parsed = Number.parseFloat(descriptor.replace("w", ""));
        if (Number.isFinite(parsed)) {
          score = parsed;
        }
      }

      return { url: rawUrl, score };
    })
    .filter(Boolean);

  if (!candidates.length) {
    return null;
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].url;
}

function addImageFromNode(imageSet, img) {
  if (!img) {
    return;
  }

  const full = normalizeImageUrl(img.getAttribute("data-src-zoom-image"));
  const srcsetBest = pickBestUrlFromSrcset(img.getAttribute("srcset"));
  const src = normalizeImageUrl(img.getAttribute("src"));

  // Priority: full-size > best srcset candidate > src fallback.
  if (full) {
    imageSet.add(full);
  } else if (srcsetBest) {
    imageSet.add(srcsetBest);
  } else if (src) {
    imageSet.add(src);
  }
}

function collectListingImages() {
  const imageSet = new Set();
  const carouselRoot =
    document.querySelector('[data-component="listing-page-image-carousel"]') ||
    document.querySelector(".listing-page-image-carousel-component");

  if (!carouselRoot) {
    return [];
  }

  const imageNodes = carouselRoot.querySelectorAll(
    "[data-palette-listing-image] img, [data-carousel-pane][data-palette-listing-image] img"
  );

  imageNodes.forEach((img) => {
    addImageFromNode(imageSet, img);
  });

  const firstImage = carouselRoot.querySelector("img[data-carousel-first-image]");
  addImageFromNode(imageSet, firstImage);

  return Array.from(imageSet);
}

function findDescriptionFromJsonLdObject(data) {
  if (!data || typeof data !== "object") {
    return null;
  }

  const typeValue = Array.isArray(data["@type"]) ? data["@type"].join(",") : data["@type"];
  const normalizedType = typeof typeValue === "string" ? typeValue.toLowerCase() : "";

  if (
    (normalizedType.includes("product") || normalizedType.includes("videoobject")) &&
    typeof data.description === "string" &&
    data.description.trim()
  ) {
    return data.description.trim();
  }

  return null;
}

function collectProductDescription() {
  const jsonLdScripts = document.querySelectorAll('script[type="application/ld+json"]');

  for (const script of jsonLdScripts) {
    const raw = script.textContent?.trim();
    if (!raw) {
      continue;
    }

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const desc = findDescriptionFromJsonLdObject(item);
          if (desc) {
            return desc;
          }
        }
      } else {
        const desc = findDescriptionFromJsonLdObject(parsed);
        if (desc) {
          return desc;
        }
      }
    } catch (_error) {
      // Ignore invalid JSON-LD blocks.
    }
  }

  return "";
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "GET_LISTING_IMAGES") {
    return;
  }

  try {
    const images = collectListingImages();
    const description = collectProductDescription();
    sendResponse({ ok: true, images, description });
  } catch (error) {
    sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : "Unknown error"
    });
  }
});
