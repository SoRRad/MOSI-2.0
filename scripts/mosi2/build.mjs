/** Copies an explicit list of public files into dist/ and records their hashes. */
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { APPROVED_MODELS } from "../../mosi2/models/approved-models.js";
import { EQUATIONS } from "../../mosi2/assets/js/domain/registry.js";
import { validateModel } from "../../mosi2/assets/js/domain/scoring.js";
import { ARCHITECTURE } from "../../mosi2/assets/js/domain/staging.js";
import { APP_VERSION, SCIENTIFIC_VERSION } from "../../mosi2/assets/js/reporting/report.js";

export const PUBLIC_FILES = [
  "index.html",
  "assets/css/app.css",
  "assets/fonts/OFL-PlusJakartaSans.txt",
  "assets/fonts/plus-jakarta-sans-latin-ext-wght-normal.woff2",
  "assets/fonts/plus-jakarta-sans-latin-wght-normal.woff2",
  "assets/images/favicon.svg",
  "assets/js/app/examples.js",
  "assets/js/app/main.js",
  "assets/js/app/schema.js",
  "assets/js/domain/evidence.js",
  "assets/js/domain/registry.js",
  "assets/js/domain/scoring.js",
  "assets/js/domain/staging.js",
  "assets/js/domain/units.js",
  "assets/js/domain/validation.js",
  "assets/js/reporting/report.js",
  "assets/js/ui/dom.js",
  "assets/js/ui/form.js",
  "assets/js/ui/info.js",
  "assets/js/ui/prediction.js",
  "assets/js/ui/results.js",
  "models/approved-models.js",
];

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const source = join(root, "mosi2");
const dist = join(root, "dist");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  rmSync(dist, { recursive: true, force: true });
  const files = {};
  for (const file of PUBLIC_FILES) {
    mkdirSync(dirname(join(dist, file)), { recursive: true });
    cpSync(join(source, file), join(dist, file));
    files[file] = createHash("sha256").update(readFileSync(join(source, file))).digest("hex");
  }
  const manifest = {
    softwareVersion: APP_VERSION,
    scientificVersion: SCIENTIFIC_VERSION,
    stagingArchitecture: ARCHITECTURE,
    commit: process.env.GITHUB_SHA ?? null,
    equations: Object.fromEntries(EQUATIONS.map((e) => {
      const model = APPROVED_MODELS[e.id];
      const enabled = validateModel(e, model).length === 0;
      return [e.id, { modelFileSupplied: Boolean(model), enabled }];
    })),
    files,
  };
  writeFileSync(join(dist, "release-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Built ${PUBLIC_FILES.length} files.`);
}
