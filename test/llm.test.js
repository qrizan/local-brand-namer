import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createGenerateJson } from "../lib/llm.js";
import { nameSchema, variationSchema } from "../lib/schemas.js";
import { validateNameResponse, validateVariationResponse } from "../utils.js";

describe("mock provider", () => {
  const generateJson = createGenerateJson({ provider: "mock" });

  it("returns 5 names that pass validation", async () => {
    const content = await generateJson("system", "user", nameSchema);
    assert.equal(validateNameResponse(content).names.length, 5);
  });

  it("returns 5 variations that pass validation", async () => {
    const content = await generateJson("system", "user", variationSchema);
    assert.equal(validateVariationResponse(content).variations.length, 5);
  });

  it("rejects an unknown schema", async () => {
    await assert.rejects(generateJson("system", "user", { properties: {} }), {
      message: "Mock provider does not support this schema.",
    });
  });
});
