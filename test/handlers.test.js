import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { handleNames, handleVariations } from "../lib/handlers.js";
import { nameSchema, variationSchema } from "../lib/schemas.js";
import { nameGeneratorPrompt, nameVariationPrompt } from "../prompts/index.js";

const NAMES_JSON = JSON.stringify({
  names: [{ name: "Kopi Kampus", description: "d", note: "n", scores: {} }],
});
const VARIATIONS_JSON = JSON.stringify({
  variations: [{ name: "Kopi Kuliah", reason: "r" }],
});

function fakeGenerateJson(result) {
  const calls = [];
  const generateJson = async (...args) => {
    calls.push(args);
    return result;
  };
  return { generateJson, calls };
}

describe("handleNames", () => {
  it("returns 400 for invalid input without calling the LLM", async () => {
    const { generateJson, calls } = fakeGenerateJson(NAMES_JSON);
    const result = await handleNames(generateJson, "");
    assert.deepEqual(result, { status: 400, body: { error: "Deskripsi usaha diperlukan." } });
    assert.equal(calls.length, 0);
  });

  it("returns 200 with content as a JSON string", async () => {
    const { generateJson, calls } = fakeGenerateJson(NAMES_JSON);
    const result = await handleNames(generateJson, "warung kopi");

    assert.equal(result.status, 200);
    assert.equal(typeof result.body.content, "string");
    assert.equal(JSON.parse(result.body.content).names[0].name, "Kopi Kampus");
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].slice(0, 3), [nameGeneratorPrompt, "warung kopi", nameSchema]);
  });

  it("propagates an LLM error so the server can answer 500", async () => {
    const generateJson = async () => {
      throw new Error("vertex down");
    };
    await assert.rejects(handleNames(generateJson, "warung kopi", { log: () => {} }), { message: "vertex down" });
  });
});

describe("handleVariations", () => {
  it("returns 400 for invalid input without calling the LLM", async () => {
    const { generateJson, calls } = fakeGenerateJson(VARIATIONS_JSON);
    const result = await handleVariations(generateJson, "", "warung kopi");
    assert.equal(result.status, 400);
    assert.equal(calls.length, 0);
  });

  it("sends the base name and brief, and returns 200 with content as a JSON string", async () => {
    const { generateJson, calls } = fakeGenerateJson(VARIATIONS_JSON);
    const result = await handleVariations(generateJson, "Kopi Kampus", "warung kopi");

    assert.equal(result.status, 200);
    assert.equal(JSON.parse(result.body.content).variations[0].name, "Kopi Kuliah");
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].slice(0, 3), [
      nameVariationPrompt,
      "Nama awal: Kopi Kampus\n\n<brief>\nwarung kopi\n</brief>",
      variationSchema,
    ]);
  });
});
