import { build } from "esbuild";
import { constants } from "node:fs";
import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";

async function writeDefault(path, content) {
  try {
    await writeFile(path, content, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}

async function copyDefault(source, destination) {
  try {
    await copyFile(source, destination, constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}

const assets = "app/src/main/assets";
const example = "examples/question-bank";
async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

const [hasSeed, hasSources] = await Promise.all([
  exists(`${assets}/seed.json`),
  exists(`${assets}/sources.json`),
]);

if (!hasSeed && !hasSources) {
  await mkdir(`${assets}/sources`, { recursive: true });
  await copyDefault(`${example}/sources/example-exercises.pdf`, `${assets}/sources/example-exercises.pdf`);
  await copyDefault(`${example}/sources.json`, `${assets}/sources.json`);
  await copyDefault(`${example}/seed.json`, `${assets}/seed.json`);
} else {
  await writeDefault(`${assets}/sources.json`, "[]\n");
  await writeDefault(`${assets}/seed.json`, "[]\n");
}

for (const name of [
  "math-migrations", "review-migrations", "classification-migrations",
  "classification-confirmations", "original-image-migrations",
  "offline-topic-migrations", "solution-completions",
]) {
  await writeDefault(`${assets}/${name}.json`, "[]\n");
}
await writeDefault(`${assets}/builtin-diagrams.json`, "{}\n");
for (const name of ["methodQuestionOverrides", "scannedScores", "bundledPaperAliases"]) {
  await writeDefault(`frontend/${name}.json`, "{}\n");
}
await writeDefault("frontend/bundledScores.js", "export default {};\n");

// A stable URL lets the startup icon render before the JavaScript bundle loads.
await mkdir("app/src/main/assets/brand", { recursive: true });
await copyFile("app/src/main/res/drawable-nodpi/icon_blue_fold.png", "app/src/main/assets/brand/startup-icon.png");
await mkdir("app/src/main/assets/licenses", { recursive: true });
await copyFile("node_modules/pinyin-pro/LICENSE", "app/src/main/assets/licenses/pinyin-pro.txt");
await copyFile("node_modules/xlsx/LICENSE", "app/src/main/assets/licenses/sheetjs.txt");
for (const name of ['NOTICE.txt', 'ADOBE-SYMBOL-NOTICE.txt', 'LIBREOFFICE-LICENSE.txt'])
  await copyFile(`frontend/wordSymbols/${name}`, `app/src/main/assets/licenses/word-symbols-${name}`);
// Shared by the browser Core API and Node regression tests; bundled for offline use.
await build({
  entryPoints: ["frontend/search.cjs"],
  bundle: true,
  minify: true,
  outfile: "app/src/main/assets/search.js",
  format: "iife",
  globalName: "QuestionSearch",
  target: ["chrome80"],
  footer: { js: 'if (typeof module !== "undefined") module.exports = QuestionSearch;' },
  legalComments: "eof",
});
await build({
  entryPoints: ["frontend/main.jsx"],
  bundle: true,
  minify: true,
  outfile: "app/src/main/assets/ui.js",
  format: "iife",
  target: ["chrome80"],
  assetNames: "brand/[name]-[hash]",
  loader: {
    ".png": "file",
    ".woff": "dataurl",
    ".woff2": "dataurl",
    ".ttf": "dataurl",
    ".svg": "dataurl",
  },
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "eof",
});

// Used by legacy saved-filter aliases in the small shared Core module.
await build({
  entryPoints: ['frontend/methodTaxonomy.cjs'], bundle: true, minify: true,
  outfile: 'app/src/main/assets/method-taxonomy.js', format: 'iife',
  globalName: 'MethodTaxonomy', target: ['chrome80'],
  footer: { js: 'if (typeof module !== "undefined") module.exports = MethodTaxonomy;' },
});

// Shared validation for restored backups and the classroom statistics UI.
await build({
  entryPoints: ['frontend/handoutMistakes.cjs'], bundle: true, minify: true,
  outfile: 'app/src/main/assets/handout-mistakes.js', format: 'iife',
  globalName: 'HandoutMistakes', target: ['chrome80'],
  footer: { js: 'if (typeof module !== "undefined") module.exports = HandoutMistakes;' },
});
