import { Type } from "@google/genai";
import { SCORE_KEYS } from "../utils.js";

// Response schemas for Vertex AI structured output. They mirror the JSON
// format described in prompts/index.js; the validators in utils.js still run.

const scoreProperties = Object.fromEntries(
  SCORE_KEYS.map(key => [key, { type: Type.INTEGER, minimum: 1, maximum: 10 }])
);

export const nameSchema = {
  type: Type.OBJECT,
  properties: {
    names: {
      type: Type.ARRAY,
      minItems: "5",
      maxItems: "5",
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          description: { type: Type.STRING },
          note: { type: Type.STRING },
          scores: {
            type: Type.OBJECT,
            properties: scoreProperties,
            required: SCORE_KEYS,
          },
        },
        required: ["name", "description", "note", "scores"],
      },
    },
  },
  required: ["names"],
};

export const variationSchema = {
  type: Type.OBJECT,
  properties: {
    variations: {
      type: Type.ARRAY,
      minItems: "5",
      maxItems: "5",
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ["name", "reason"],
      },
    },
  },
  required: ["variations"],
};
