// Writes the Model tab sample files (src/projects/modelSample.js holds the building, the recipes and the BoQ) to
// public/uploads/demo-files/model/. Usage (from app/): node scripts/gen-model-sample.mjs   test:demo-files checks the committed files equal this.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { modelIfc, recipesCsv, boqCsv, elements } from '../src/projects/modelSample.js';
import { MODEL_SAMPLES as MODEL_FILES } from '../src/projects/demoFiles.js';

export const DIR = fileURLToPath(new URL('../public/uploads/demo-files/model/', import.meta.url));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(DIR + MODEL_FILES.ifc, modelIfc().text); writeFileSync(DIR + MODEL_FILES.recipes, recipesCsv()); writeFileSync(DIR + MODEL_FILES.boq, boqCsv());
  console.log('wrote ' + Object.values(MODEL_FILES).join(', ') + ' (' + elements().length + ' IFC elements)');
}
