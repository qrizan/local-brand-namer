import {
  validateNameResponse,
  validateVariationResponse,
  validatePromptInput,
  validateVariationInput,
  generateJsonWithRetry,
} from "../utils.js";
import { nameGeneratorPrompt, nameVariationPrompt } from "../prompts/index.js";
import { nameSchema, variationSchema } from "./schemas.js";

export async function handleNames(generateJson, prompt, retryOptions = {}) {
  const inputError = validatePromptInput(prompt);
  if (inputError) {
    return { status: 400, body: { error: inputError } };
  }

  const content = await generateJsonWithRetry(generateJson, nameGeneratorPrompt, prompt, nameSchema, retryOptions);
  const validatedContent = validateNameResponse(content);

  return { status: 200, body: { content: JSON.stringify(validatedContent) } };
}

export async function handleVariations(generateJson, baseName, prompt, retryOptions = {}) {
  const inputError = validateVariationInput(baseName, prompt);
  if (inputError) {
    return { status: 400, body: { error: inputError } };
  }

  // nama awal dan brief digabung dalam delimiter agar model memahami relasi keduanya
  const userContent = `Nama awal: ${baseName}

<brief>
${prompt}
</brief>`;

  const content = await generateJsonWithRetry(generateJson, nameVariationPrompt, userContent, variationSchema, retryOptions);
  const validatedContent = validateVariationResponse(content);

  return { status: 200, body: { content: JSON.stringify(validatedContent) } };
}
