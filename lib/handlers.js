import OpenAI from "openai";
import {
  validateNameResponse,
  validateVariationResponse,
  validatePromptInput,
  validateVariationInput,
} from "../utils.js";
import { nameGeneratorPrompt, nameVariationPrompt } from "../prompts/index.js";

function createOpenAI(config) {
  return new OpenAI({
    apiKey: config.AI_KEY,
    baseURL: config.AI_URL,
    defaultHeaders: {
      "cf-aig-authorization": `Bearer ${config.CF_AIG_TOKEN}`,
    },
  });
}

export async function handleNames(openai, model, prompt) {
  const inputError = validatePromptInput(prompt);
  if (inputError) {
    return { status: 400, body: { error: inputError } };
  }

  const messages = [
    { role: "system", content: nameGeneratorPrompt },
    { role: "user", content: prompt },
  ];

  const completion = await openai.chat.completions.create({
    model,
    messages,
    response_format: { type: "json_object" },
  });

  const content = completion.choices[0].message.content;
  const validatedContent = validateNameResponse(content);

  return { status: 200, body: { content: JSON.stringify(validatedContent) } };
}

export async function handleVariations(openai, model, baseName, prompt) {
  const inputError = validateVariationInput(baseName, prompt);
  if (inputError) {
    return { status: 400, body: { error: inputError } };
  }

  // nama awal dan brief digabung dalam delimiter agar model memahami relasi keduanya
  const messages = [
    { role: "system", content: nameVariationPrompt },
    {
      role: "user",
      content: `Nama awal: ${baseName}

<brief>
${prompt}
</brief>`,
    },
  ];

  const completion = await openai.chat.completions.create({
    model,
    messages,
    response_format: { type: "json_object" },
  });

  const content = completion.choices[0].message.content;
  const validatedContent = validateVariationResponse(content);

  return { status: 200, body: { content: JSON.stringify(validatedContent) } };
}

export { createOpenAI };
