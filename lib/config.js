const PROVIDERS = ["mock", "vertex"];
const THINKING_LEVELS = ["LOW", "MEDIUM", "HIGH"];
const VERTEX_REQUIRED = ["GOOGLE_CLOUD_PROJECT", "GOOGLE_CLOUD_LOCATION", "LLM_MODEL"];

// Validate environment variables once at startup so a bad config fails fast.
export function loadConfig(env) {
  const errors = [];

  const provider = env.LLM_PROVIDER;
  if (!PROVIDERS.includes(provider)) {
    errors.push(`LLM_PROVIDER must be one of: ${PROVIDERS.join(", ")}`);
  }

  if (provider === "vertex") {
    const missing = VERTEX_REQUIRED.filter(key => !env[key]);
    if (missing.length) {
      errors.push(`Missing environment variables for vertex: ${missing.join(", ")}`);
    }
  }

  const thinkingLevel = env.LLM_THINKING_LEVEL || "LOW";
  if (!THINKING_LEVELS.includes(thinkingLevel)) {
    errors.push(`LLM_THINKING_LEVEL must be one of: ${THINKING_LEVELS.join(", ")}`);
  }

  const portValue = env.PORT || "3001";
  const port = Number(portValue);
  if (!/^\d+$/.test(portValue) || port < 1 || port > 65535) {
    errors.push("PORT must be an integer between 1 and 65535");
  }

  // Number of reverse proxies between the client and the app; Express reads
  // the client IP from X-Forwarded-For only that many hops back.
  const trustProxyHopsValue = env.TRUST_PROXY_HOPS || "0";
  const trustProxyHops = Number(trustProxyHopsValue);
  if (!/^\d+$/.test(trustProxyHopsValue)) {
    errors.push("TRUST_PROXY_HOPS must be an integer of 0 or more");
  }

  if (errors.length) {
    throw new Error(`Invalid configuration:\n- ${errors.join("\n- ")}`);
  }

  return {
    provider,
    project: env.GOOGLE_CLOUD_PROJECT,
    location: env.GOOGLE_CLOUD_LOCATION,
    model: env.LLM_MODEL,
    thinkingLevel,
    port,
    trustProxyHops,
  };
}
