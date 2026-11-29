# pdf.js for Opera add-ons

addons.opera.com refuses an extension package that holds a file type it does not know:

```
Invalid type on file: lib/pdfjs/standard_fonts/FoxitDingbats.pfb
```

That file comes with pdf.js, which also ships packed CMaps (`.bcmap`), TrueType fonts (`.ttf`), modules named `.mjs` and licence files without an extension. Opera publishes no list of the types it accepts, and other developers have met the same message with `.less`, `.opus`, `.riv` and `.bin` files. This tool repacks a pdf.js folder so it holds only `.js`, `.json` and `.txt` files. It also gives pdf.js two small readers for the converted data.

We built it for [FullPage Capture](https://fullpagecapture.net/), which renders PDF files with pdf.js to capture them whole.

## Use

**1. Repack the copy of pdf.js that goes into your package.** Run it on the build copy, not on `node_modules`, because the folder is changed in place:

```
node repack.mjs build/pdfjs
```

| pdf.js file | becomes |
|---|---|
| `cmaps/*.bcmap`, `standard_fonts/*.pfb`, `standard_fonts/*.ttf` | `.json` files holding the bytes as one base64 string |
| `pdf.min.mjs`, `pdf.worker.min.mjs` | `pdf.min.js`, `pdf.worker.min.js`, with the bytes unchanged |
| `*.map` | removed |
| `LICENSE` and other files without an extension | `LICENSE.txt` and so on |

`--dry-run` only reports what would change. The run fails if a file of any type other than `.js`, `.json`, `.txt`, `.html`, `.css`, `.png` or `.svg` is left.

**2. Load pdf.js from the new names and pass the readers to `getDocument()`:**

```js
import * as pdfjs from './pdfjs/pdf.min.js';
import { JsonCMapReaderFactory, JsonStandardFontDataFactory } from './json-readers.js';

const base = chrome.runtime.getURL('pdfjs/');
pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';

const doc = await pdfjs.getDocument({
  data,
  cMapUrl: base + 'cmaps/',
  cMapPacked: true,
  standardFontDataUrl: base + 'standard_fonts/',
  CMapReaderFactory: JsonCMapReaderFactory,
  StandardFontDataFactory: JsonStandardFontDataFactory,
}).promise;
```

`CMapReaderFactory` and `StandardFontDataFactory` are pdf.js's own options. With them set, the pdf.js worker stops fetching the data files itself and asks the page for them. The readers then fetch the `.json` file and decode it.

**3. Tell the moderators what they will see.** For example:

> lib/pdfjs is Mozilla's pdf.js 4.10.38 as released. Its CMaps and standard fonts are stored as base64 in .json files of the same names, because the store does not accept .bcmap, .pfb and .ttf files. The .mjs modules are renamed to .js.

## Check it

`test/run.mjs` copies your pdf.js folder (the original is never changed) and repacks the copy. It then decodes every converted file back and compares it with the original bytes.

Next, headless Chrome draws a test page three ways. The page holds Japanese text in a font the PDF does not embed, which pdf.js can only read with its CMaps. It also holds ZapfDingbats symbols, which pdf.js draws from `FoxitDingbats.pfb`.

```
node test/run.mjs path/to/pdfjs
```

Set `CHROME=/path/to/chrome` if Chrome is not in its usual place. With pdf.js 4.10.38 (legacy build) the output is:

```
182 data files converted, each decodes to its original bytes.
Files of other types left: none.
Folder size: 3.77 MB before, 4.42 MB after.

ok    original, pdf.js loading its own files   squares 0.91  japanese 0.33
ok    repacked, with json-readers.js           squares 0.91  japanese 0.33
ok    repacked, without the readers            squares 0.28  japanese 0.00
```

The repacked folder with the readers draws the page exactly as the original does. Without the readers, the Japanese line is gone and the symbols fall back to a smaller system face.

## Notes

- The FullPage Capture package, with pdf.js repacked this way, passed the addons.opera.com upload in November 2026. The store's review is a separate step.
- Tested with pdf.js 4.10.38. Newer releases may ship other file types. `repack.mjs` lists every file it leaves unconverted.
- base64 makes the data files about a third larger. The whole folder grows by about a sixth.
- The CMap reader also returns `compressionType`, the name older pdf.js releases used for the same flag.
- `repack.mjs` and the test run on Node (tested with Node 22). Nothing here has dependencies.

## FullPage Capture

[FullPage Capture](https://fullpagecapture.net/) takes a screenshot of a whole web page in one click, PDF files included:

- [Chrome Web Store](https://chromewebstore.google.com/detail/fullpage-capture-full-pag/ggacghlcchiiejclfdajbpkbjfgjhfol)
- [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/pgneccikmjafkbghomcjephkalaghfcj)
- [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/fullpagecapture-net/)
- Opera add-ons: coming soon

## License

MIT, see [LICENSE](LICENSE). pdf.js itself is not included here. It is Apache-2.0, from [mozilla/pdf.js](https://github.com/mozilla/pdf.js).
