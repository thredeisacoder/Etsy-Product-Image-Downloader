const statusEl = document.getElementById("status");
const galleryEl = document.getElementById("gallery");
const downloadAllBtn = document.getElementById("downloadAllBtn");
const copyDescriptionBtn = document.getElementById("copyDescriptionBtn");
const descriptionTextEl = document.getElementById("descriptionText");

let imageUrls = [];
let productTitle = "etsy-product";
let productDescription = "";

function setStatus(message) {
  statusEl.textContent = message;
}

function sanitizeNamePart(value) {
  return value.replace(/[<>:"/\\|?*]+/g, "_").trim();
}

function getProductTitle(tab) {
  const rawTitle = typeof tab?.title === "string" ? tab.title : "";
  const cleaned = rawTitle
    .replace(/\s*[-|]\s*Etsy\s*$/i, "")
    .replace(/\s*:\s*Handmade products.*$/i, "")
    .trim();

  const safeTitle = sanitizeNamePart(cleaned);
  return safeTitle || "etsy-product";
}

function getExtensionFromUrl(url) {
  try {
    const pathname = new URL(url).pathname;
    const ext = pathname.split(".").pop()?.toLowerCase();
    if (ext && ext.length <= 5) {
      return ext;
    }
  } catch (_error) {
    // Ignore and fallback
  }

  return "jpg";
}

function renderImages(urls) {
  galleryEl.innerHTML = "";

  urls.forEach((url, index) => {
    const card = document.createElement("div");
    card.className = "image-card";

    const img = document.createElement("img");
    img.src = url;
    img.alt = `Image ${index + 1}`;
    img.loading = "lazy";

    const meta = document.createElement("div");
    meta.className = "image-meta";
    meta.textContent = `Image ${index + 1}`;

    card.appendChild(img);
    card.appendChild(meta);
    galleryEl.appendChild(card);
  });
}

function queryActiveTab() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      resolve(tabs[0]);
    });
  });
}

async function copyTextToClipboard(text) {
  if (!text) {
    throw new Error("No description available to copy");
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  descriptionTextEl.focus();
  descriptionTextEl.select();
  const copied = document.execCommand("copy");
  descriptionTextEl.setSelectionRange(0, 0);

  if (!copied) {
    throw new Error("Browser does not support copy");
  }
}

function buildCrc32Table() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC32_TABLE = buildCrc32Table();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeAndDate(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;

  return { dosTime, dosDate };
}

function writeUint16(array, value) {
  array.push(value & 0xff, (value >>> 8) & 0xff);
}

function writeUint32(array, value) {
  array.push(
    value & 0xff,
    (value >>> 8) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 24) & 0xff
  );
}

function concatUint8Arrays(arrays) {
  const totalLength = arrays.reduce((sum, current) => sum + current.length, 0);
  const merged = new Uint8Array(totalLength);
  let offset = 0;

  arrays.forEach((arr) => {
    merged.set(arr, offset);
    offset += arr.length;
  });

  return merged;
}

function buildZip(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  const { dosTime, dosDate } = toDosTimeAndDate();
  let localOffset = 0;

  entries.forEach((entry) => {
    const fileNameBytes = encoder.encode(entry.fileName);
    const fileData = entry.data;
    const fileCrc = crc32(fileData);
    const fileSize = fileData.length;

    const localHeader = [];
    writeUint32(localHeader, 0x04034b50);
    writeUint16(localHeader, 20);
    writeUint16(localHeader, 0);
    writeUint16(localHeader, 0);
    writeUint16(localHeader, dosTime);
    writeUint16(localHeader, dosDate);
    writeUint32(localHeader, fileCrc);
    writeUint32(localHeader, fileSize);
    writeUint32(localHeader, fileSize);
    writeUint16(localHeader, fileNameBytes.length);
    writeUint16(localHeader, 0);

    const localChunk = concatUint8Arrays([
      Uint8Array.from(localHeader),
      fileNameBytes,
      fileData
    ]);
    localParts.push(localChunk);

    const centralHeader = [];
    writeUint32(centralHeader, 0x02014b50);
    writeUint16(centralHeader, 20);
    writeUint16(centralHeader, 20);
    writeUint16(centralHeader, 0);
    writeUint16(centralHeader, 0);
    writeUint16(centralHeader, dosTime);
    writeUint16(centralHeader, dosDate);
    writeUint32(centralHeader, fileCrc);
    writeUint32(centralHeader, fileSize);
    writeUint32(centralHeader, fileSize);
    writeUint16(centralHeader, fileNameBytes.length);
    writeUint16(centralHeader, 0);
    writeUint16(centralHeader, 0);
    writeUint16(centralHeader, 0);
    writeUint16(centralHeader, 0);
    writeUint32(centralHeader, 0);
    writeUint32(centralHeader, localOffset);

    const centralChunk = concatUint8Arrays([
      Uint8Array.from(centralHeader),
      fileNameBytes
    ]);
    centralParts.push(centralChunk);

    localOffset += localChunk.length;
  });

  const centralDirectory = concatUint8Arrays(centralParts);
  const localData = concatUint8Arrays(localParts);

  const endOfCentralDirectory = [];
  writeUint32(endOfCentralDirectory, 0x06054b50);
  writeUint16(endOfCentralDirectory, 0);
  writeUint16(endOfCentralDirectory, 0);
  writeUint16(endOfCentralDirectory, entries.length);
  writeUint16(endOfCentralDirectory, entries.length);
  writeUint32(endOfCentralDirectory, centralDirectory.length);
  writeUint32(endOfCentralDirectory, localData.length);
  writeUint16(endOfCentralDirectory, 0);

  return new Blob(
    [localData, centralDirectory, Uint8Array.from(endOfCentralDirectory)],
    { type: "application/zip" }
  );
}

async function downloadZipFile(zipBlob, zipName) {
  const zipUrl = URL.createObjectURL(zipBlob);

  try {
    await new Promise((resolve, reject) => {
      chrome.downloads.download(
        {
          url: zipUrl,
          filename: `${zipName}.zip`,
          saveAs: false,
          conflictAction: "uniquify"
        },
        (downloadId) => {
          if (chrome.runtime.lastError || !downloadId) {
            reject(
              new Error(chrome.runtime.lastError?.message || "Could not download ZIP file")
            );
            return;
          }
          resolve();
        }
      );
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(zipUrl), 5000);
  }
}

function fetchListingDataFromContentScript(tabId) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, { type: "GET_LISTING_IMAGES" }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      if (!response?.ok) {
        reject(new Error(response?.error || "Could not fetch image list"));
        return;
      }

      resolve({
        images: response.images || [],
        description: typeof response.description === "string" ? response.description : ""
      });
    });
  });
}

async function downloadAsZip() {
  const entries = [];
  let failedCount = 0;

  for (let i = 0; i < imageUrls.length; i += 1) {
    const url = imageUrls[i];
    const ext = getExtensionFromUrl(url);
    const fileName = `${String(i + 1).padStart(2, "0")}.${ext}`;

    setStatus(`Downloading image ${i + 1}/${imageUrls.length}...`);
    try {
      const response = await fetch(url, { credentials: "omit" });
      if (!response.ok) {
        failedCount += 1;
        continue;
      }

      const data = new Uint8Array(await response.arrayBuffer());
      entries.push({ fileName, data });
    } catch (_error) {
      failedCount += 1;
    }
  }

  if (!entries.length) {
    throw new Error(
      "Failed to fetch any images. Reload the extension to refresh host permissions."
    );
  }

  setStatus("Creating ZIP file...");
  const zipBlob = buildZip(entries);
  await downloadZipFile(zipBlob, productTitle);
  return { successCount: entries.length, failedCount };
}

async function init() {
  try {
    const tab = await queryActiveTab();

    if (!tab?.url || !/https?:\/\/(www\.)?etsy\.com\/listing\//.test(tab.url)) {
      setStatus("Open an Etsy product page (URL containing /listing/) to collect images.");
      return;
    }

    setStatus("Scanning product page images...");
    const listingData = await fetchListingDataFromContentScript(tab.id);

    imageUrls = listingData.images;
    productDescription = listingData.description.trim();
    productTitle = getProductTitle(tab);
    descriptionTextEl.value = productDescription;
    copyDescriptionBtn.disabled = !productDescription;

    if (!imageUrls.length) {
      setStatus("No images found. Try reloading the product page.");
      return;
    }

    renderImages(imageUrls);
    downloadAllBtn.disabled = false;
    setStatus(`Found ${imageUrls.length} images.`);
  } catch (error) {
    setStatus(
      `Could not read data from the page. Refresh the page and reopen the popup. (${error.message})`
    );
  }
}

downloadAllBtn.addEventListener("click", async () => {
  if (!imageUrls.length) {
    return;
  }

  downloadAllBtn.disabled = true;
  try {
    const result = await downloadAsZip();
    if (result.failedCount > 0) {
      setStatus(
        `ZIP downloaded: ${productTitle}.zip (${result.successCount} succeeded, ${result.failedCount} failed)`
      );
    } else {
      setStatus(`ZIP download complete: ${productTitle}.zip`);
    }
  } catch (error) {
    setStatus(`Error creating ZIP: ${error.message}`);
  } finally {
    downloadAllBtn.disabled = false;
  }
});

copyDescriptionBtn.addEventListener("click", async () => {
  try {
    await copyTextToClipboard(productDescription);
    setStatus("Description copied.");
  } catch (error) {
    setStatus(`Error copying description: ${error.message}`);
  }
});

init();
