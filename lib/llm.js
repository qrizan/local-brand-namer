import { GoogleGenAI } from "@google/genai";
import { SCORE_KEYS } from "../utils.js";

// Fixed responses for LLM_PROVIDER=mock: no network, no credentials.
const MOCK_NAMES = {
  names: Array.from({ length: 5 }, (_, index) => ({
    name: `Nama Contoh ${index + 1}`,
    description: "Data contoh dari provider mock. Tidak dibuat oleh LLM.",
    note: "Ganti LLM_PROVIDER ke vertex untuk hasil sebenarnya.",
    scores: Object.fromEntries(SCORE_KEYS.map(key => [key, 7])),
  })),
};

const MOCK_VARIATIONS = {
  variations: Array.from({ length: 5 }, (_, index) => ({
    name: `Variasi Contoh ${index + 1}`,
    reason: "Data contoh dari provider mock. Tidak dibuat oleh LLM.",
  })),
};

function createMockGenerateJson() {
  return async (system, user, schema) => {
    if (schema.properties?.names) {
      return JSON.stringify(MOCK_NAMES);
    }
    if (schema.properties?.variations) {
      return JSON.stringify(MOCK_VARIATIONS);
    }
    throw new Error("Mock provider does not support this schema.");
  };
}

function createVertexGenerateJson(config) {
  // Credentials come from Application Default Credentials: gcloud ADC on a
  // laptop, Workload Identity on GKE. No API key.
  const ai = new GoogleGenAI({
    enterprise: true,
    project: config.project,
    location: config.location,
  });

  // signal: the request deadline from generateJsonWithRetry. Aborting stops the
  // wait on our side only; Vertex still bills the request.
  return async (system, user, schema, signal) => {
    const response = await ai.models.generateContent({
      model: config.model,
      contents: user,
      config: {
        abortSignal: signal,
        systemInstruction: system,
        responseMimeType: "application/json",
        responseSchema: schema,
        thinkingConfig: { thinkingLevel: config.thinkingLevel },
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Vertex AI returned no text.");
    }
    return text;
  };
}

// generateJson(system, user, schema, signal) resolves to a JSON string.
export function createGenerateJson(config) {
  if (config.provider === "mock") {
    return createMockGenerateJson();
  }
  return createVertexGenerateJson(config);
}
