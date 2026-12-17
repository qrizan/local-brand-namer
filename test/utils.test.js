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
  // An error shaped like the ApiError of @google/genai: a message and an HTTP status.
  function apiError(status) {
    return Object.assign(new Error(`status ${status}`), { status });
  }

  function failingThenOk(error, failures) {
    let calls = 0;
    const generateJson = async () => {
      calls += 1;
      if (calls <= failures) {
        throw error;
      }
      return "{}";
    };
    return { generateJson, calls: () => calls };
  }

  const fast = { delayMs: 0, log: () => {} };

  it("retries once on a retryable status and returns the result", async () => {
    const { generateJson, calls } = failingThenOk(apiError(503), 1);
    const result = await generateJsonWithRetry(generateJson, "system", "user", {}, fast);
    assert.equal(result, "{}");
    assert.equal(calls(), 2);
  });

  it("gives up after 2 attempts on a retryable status", async () => {
    const { generateJson, calls } = failingThenOk(apiError(429), 5);
    await assert.rejects(generateJsonWithRetry(generateJson, "system", "user", {}, fast), { status: 429 });
    assert.equal(calls(), 2);
  });

  for (const status of [400, 403, 404]) {
    it(`does not retry status ${status}`, async () => {
      const { generateJson, calls } = failingThenOk(apiError(status), 5);
      await assert.rejects(generateJsonWithRetry(generateJson, "system", "user", {}, fast), { status });
      assert.equal(calls(), 1);
    });
  }

  it("does not retry an error without a status", async () => {
    const { generateJson, calls } = failingThenOk(new Error("Vertex AI returned no text."), 5);
    await assert.rejects(generateJsonWithRetry(generateJson, "system", "user", {}, fast), {
      message: "Vertex AI returned no text.",
    });
    assert.equal(calls(), 1);
  });

  it("logs one line per failed attempt", async () => {
    const lines = [];
    const { generateJson } = failingThenOk(apiError(503), 5);
    await assert.rejects(
      generateJsonWithRetry(generateJson, "system", "user", {}, { delayMs: 0, log: line => lines.push(line) }),
    );
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^llm attempt 1\/2 failed status 503 after \d+ ms: status 503$/);
    assert.match(lines[1], /^llm attempt 2\/2 failed status 503 /);
  });

  it("stops at the deadline", async () => {
    let calls = 0;
    // Like the SDK: the call only ends when the signal aborts.
    const generateJson = (system, user, schema, signal) => {
      calls += 1;
      return new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason));
      });
    };

    await assert.rejects(
      generateJsonWithRetry(generateJson, "system", "user", {}, { ...fast, deadlineMs: 50 }),
      { name: "TimeoutError" },
    );
    assert.equal(calls, 1);
  });

  it("passes system, user, schema, and the deadline signal through", async () => {
    const schema = { type: "OBJECT" };
    let received;
    const generateJson = async (...args) => {
      received = args;
      return "{}";
    };

    await generateJsonWithRetry(generateJson, "system", "user", schema, fast);
    assert.deepEqual(received.slice(0, 3), ["system", "user", schema]);
    assert.ok(received[3] instanceof AbortSignal);
  });
});
