import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  validatePromptInput,
  validateVariationInput,
  validateNameResponse,
  validateVariationResponse,
  generateJsonWithRetry,
} from "../utils.js";

describe("validatePromptInput", () => {
  it("rejects an empty or blank prompt", () => {
    assert.equal(validatePromptInput(""), "Deskripsi usaha diperlukan.");
    assert.equal(validatePromptInput("   "), "Deskripsi usaha diperlukan.");
    assert.equal(validatePromptInput(123), "Deskripsi usaha diperlukan.");
  });

  it("rejects a prompt longer than 2000 characters", () => {
    assert.equal(
      validatePromptInput("a".repeat(2001)),
      "Deskripsi terlalu panjang (maksimal 2000 karakter)."
    );
  });

  it("accepts a valid prompt", () => {
    assert.equal(validatePromptInput("warung kopi"), null);
  });
});

describe("validateVariationInput", () => {
  it("rejects a missing name or prompt", () => {
    assert.equal(
      validateVariationInput("", "warung kopi"),
      "Nama dan konteks usaha diperlukan untuk membuat variasi."
    );
    assert.equal(
      validateVariationInput("Kopi Kampus", ""),
      "Nama dan konteks usaha diperlukan untuk membuat variasi."
    );
  });

  it("rejects a blank name and a name longer than 100 characters", () => {
    assert.equal(validateVariationInput("   ", "warung kopi"), "Nama tidak valid.");
    assert.equal(
      validateVariationInput("a".repeat(101), "warung kopi"),
      "Nama terlalu panjang (maksimal 100 karakter)."
    );
  });

  it("rejects a prompt longer than 2000 characters", () => {
    assert.equal(
      validateVariationInput("Kopi Kampus", "a".repeat(2001)),
      "Konteks usaha terlalu panjang (maksimal 2000 karakter)."
    );
  });

  it("accepts valid input", () => {
    assert.equal(validateVariationInput("Kopi Kampus", "warung kopi"), null);
  });
});

describe("validateNameResponse", () => {
  it("throws on invalid JSON", () => {
    assert.throws(() => validateNameResponse("not json"), {
      message: "AI mengembalikan JSON yang tidak valid.",
    });
  });

  it("throws when names is missing or empty", () => {
    assert.throws(() => validateNameResponse("{}"), {
      message: "AI tidak mengembalikan daftar nama.",
    });
    assert.throws(() => validateNameResponse('{"names":[]}'), {
      message: "AI tidak mengembalikan daftar nama.",
    });
  });

  it("throws when a name is blank", () => {
    assert.throws(() => validateNameResponse('{"names":[{"name":" "}]}'), {
      message: "Nama ke-1 kosong.",
    });
  });

  it("keeps at most 5 names", () => {
    const names = Array.from({ length: 7 }, (_, index) => ({ name: `Nama ${index}` }));
    const result = validateNameResponse(JSON.stringify({ names }));
    assert.equal(result.names.length, 5);
  });

  it("clamps, rounds, and defaults scores", () => {
    const content = JSON.stringify({
      names: [
        {
          name: "Kopi Kampus",
          scores: { memorable: 0, pronounceable: 15, business_relevance: 7.6, target_fit: "abc" },
        },
      ],
    });
    const { scores } = validateNameResponse(content).names[0];
    assert.deepEqual(scores, {
      memorable: 1,
      pronounceable: 10,
      business_relevance: 8,
      target_fit: 5,
      positioning_fit: 5,
      uniqueness: 5,
    });
  });

  it("fills in a missing description and note", () => {
    const { description, note } = validateNameResponse('{"names":[{"name":"Kopi Kampus"}]}').names[0];
    assert.ok(description.length > 0);
    assert.ok(note.length > 0);
  });
});

describe("validateVariationResponse", () => {
  it("throws on invalid JSON or a missing list", () => {
    assert.throws(() => validateVariationResponse("not json"), {
      message: "AI mengembalikan JSON variasi yang tidak valid.",
    });
    assert.throws(() => validateVariationResponse("{}"), {
      message: "AI tidak mengembalikan variasi nama.",
    });
  });

  it("throws when every variation name is blank", () => {
    assert.throws(() => validateVariationResponse('{"variations":[{"name":" "}]}'), {
      message: "Variasi nama kosong.",
    });
  });

  it("drops blank names and keeps at most 5 variations", () => {
    const variations = [
      { name: " " },
      ...Array.from({ length: 6 }, (_, index) => ({ name: `Variasi ${index}`, reason: "alasan" })),
    ];
    const result = validateVariationResponse(JSON.stringify({ variations }));
    assert.equal(result.variations.length, 5);
    assert.equal(result.variations[0].name, "Variasi 0");
  });
});

describe("generateJsonWithRetry", () => {
  it("returns the result after one failed attempt", async () => {
    let calls = 0;
    const generateJson = async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error("temporary");
      }
      return "{}";
    };

    const result = await generateJsonWithRetry(generateJson, "system", "user", {});
    assert.equal(result, "{}");
    assert.equal(calls, 2);
  });

  it("gives up after 3 attempts with the default retries", async () => {
    let calls = 0;
    const generateJson = async () => {
      calls += 1;
      throw new Error("down");
    };

    await assert.rejects(generateJsonWithRetry(generateJson, "system", "user", {}), {
      message: "down",
    });
    assert.equal(calls, 3);
  });

  it("passes system, user, and schema through", async () => {
    const schema = { type: "OBJECT" };
    let received;
    const generateJson = async (...args) => {
      received = args;
      return "{}";
    };

    await generateJsonWithRetry(generateJson, "system", "user", schema, 0);
    assert.deepEqual(received, ["system", "user", schema]);
  });
});
