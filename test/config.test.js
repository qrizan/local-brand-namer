import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../lib/config.js";

const VERTEX_ENV = {
  LLM_PROVIDER: "vertex",
  GOOGLE_CLOUD_PROJECT: "test-project",
  GOOGLE_CLOUD_LOCATION: "global",
  LLM_MODEL: "gemini-3.8-flash",
};

describe("loadConfig", () => {
  it("accepts mock with only LLM_PROVIDER and applies defaults", () => {
    const config = loadConfig({ LLM_PROVIDER: "mock" });
    assert.equal(config.provider, "mock");
    assert.equal(config.thinkingLevel, "LOW");
    assert.equal(config.port, 3001);
    assert.equal(config.trustProxyHops, 0);
  });

  it("accepts a complete vertex config", () => {
    const config = loadConfig({ ...VERTEX_ENV, LLM_THINKING_LEVEL: "MEDIUM", PORT: "8080", TRUST_PROXY_HOPS: "2" });
    assert.deepEqual(config, {
      provider: "vertex",
      project: "test-project",
      location: "global",
      model: "gemini-3.8-flash",
      thinkingLevel: "MEDIUM",
      port: 8080,
      trustProxyHops: 2,
    });
  });

  it("rejects a missing or unknown LLM_PROVIDER", () => {
    assert.throws(() => loadConfig({}), /LLM_PROVIDER must be one of: mock, vertex/);
    assert.throws(() => loadConfig({ LLM_PROVIDER: "openai" }), /LLM_PROVIDER must be one of/);
  });

  it("rejects vertex without its GCP variables", () => {
    assert.throws(
      () => loadConfig({ LLM_PROVIDER: "vertex" }),
      /Missing environment variables for vertex: GOOGLE_CLOUD_PROJECT, GOOGLE_CLOUD_LOCATION, LLM_MODEL/
    );
  });

  it("rejects a thinking level the model does not accept", () => {
    assert.throws(
      () => loadConfig({ ...VERTEX_ENV, LLM_THINKING_LEVEL: "MINIMAL" }),
      /LLM_THINKING_LEVEL must be one of: LOW, MEDIUM, HIGH/
    );
  });

  it("rejects a PORT that is not an integer in range", () => {
    for (const port of ["abc", "0", "65536", "30.5"]) {
      assert.throws(() => loadConfig({ LLM_PROVIDER: "mock", PORT: port }), /PORT must be an integer/);
    }
  });

  it("rejects a TRUST_PROXY_HOPS that is not a whole number", () => {
    for (const hops of ["-1", "abc", "1.5", "true"]) {
      assert.throws(
        () => loadConfig({ LLM_PROVIDER: "mock", TRUST_PROXY_HOPS: hops }),
        /TRUST_PROXY_HOPS must be an integer/
      );
    }
  });

  it("reports every error at once", () => {
    assert.throws(
      () => loadConfig({ LLM_PROVIDER: "vertex", LLM_THINKING_LEVEL: "MINIMAL", PORT: "abc" }),
      error => {
        assert.match(error.message, /Missing environment variables for vertex/);
        assert.match(error.message, /LLM_THINKING_LEVEL/);
        assert.match(error.message, /PORT/);
        return true;
      }
    );
  });
});
