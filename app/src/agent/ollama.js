// Compatibility shim: the model layer moved to models.js (Ollama is one of
// several providers now). Kept so older imports and scripts keep working.
export { PREFERRED_OLLAMA_MODEL, pickOllamaModel, normalizeArgs, TOOL } from './models.js';
import { providerHealth, modelChat, presetById } from './models.js';

export async function ollamaHealth(baseUrl) {
  return providerHealth({ ...presetById('ollama'), baseUrl });
}

export async function ollamaChat(baseUrl, model, project, message) {
  const { buildGrounding } = await import('./models.js');
  return modelChat({ ...presetById('ollama'), baseUrl, model }, buildGrounding({ project, message }), message);
}
