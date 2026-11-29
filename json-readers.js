/*
 * pdf.js readers for a folder repacked by repack.mjs.
 *
 * repack.mjs stores pdf.js's packed CMaps and standard fonts as .json files
 * holding the bytes as one base64 string. pdf.js cannot read those by itself,
 * so it gets these two classes through its own getDocument() options:
 *
 *   import { JsonCMapReaderFactory, JsonStandardFontDataFactory } from './json-readers.js';
 *
 *   pdfjs.getDocument({
 *     data,
 *     cMapUrl: chrome.runtime.getURL('pdfjs/cmaps/'),
 *     cMapPacked: true,
 *     standardFontDataUrl: chrome.runtime.getURL('pdfjs/standard_fonts/'),
 *     CMapReaderFactory: JsonCMapReaderFactory,
 *     StandardFontDataFactory: JsonStandardFontDataFactory,
 *   });
 *
 * With them set, the pdf.js worker no longer fetches the data files itself.
 * It asks the page, and these classes fetch the .json file and decode it.
 */

async function fetchJsonBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const bin = atob(await res.json());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export class JsonCMapReaderFactory {
  constructor({ baseUrl = null, isCompressed = true } = {}) {
    this.baseUrl = baseUrl;
    this.isCompressed = isCompressed;
  }

  async fetch({ name }) {
    if (!this.baseUrl) throw new Error('Set cMapUrl in getDocument() to the folder of the repacked CMaps.');
    if (!this.isCompressed) throw new Error('Set cMapPacked: true in getDocument(), repack.mjs converts the packed CMaps.');
    const cMapData = await fetchJsonBytes(`${this.baseUrl}${name}.json`);
    // pdf.js 4 reads isCompressed. Older releases called the same flag
    // compressionType, where 1 means binary.
    return { cMapData, isCompressed: true, compressionType: 1 };
  }
}

export class JsonStandardFontDataFactory {
  constructor({ baseUrl = null } = {}) {
    this.baseUrl = baseUrl;
  }

  async fetch({ filename }) {
    if (!this.baseUrl) throw new Error('Set standardFontDataUrl in getDocument() to the folder of the repacked fonts.');
    // pdf.js asks for FoxitDingbats.pfb, LiberationSans-Regular.ttf and so on.
    return fetchJsonBytes(`${this.baseUrl}${filename.replace(/\.[^.]+$/, '')}.json`);
  }
}
