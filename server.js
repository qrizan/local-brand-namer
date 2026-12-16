import express from "express";
import rateLimit from "express-rate-limit";
import { loadConfig } from "./lib/config.js";
import { createGenerateJson } from "./lib/llm.js";
import { handleNames, handleVariations } from "./lib/handlers.js";

const config = loadConfig(process.env);

console.log("LLM provider:", config.provider);
if (config.provider === "vertex") {
  console.log("LLM model:", config.model, "location:", config.location, "thinking level:", config.thinkingLevel);
}

const app = express();
// Behind a load balancer the TCP connection comes from the proxy, not the
// client. With the number of proxies set, req.ip is the client address taken
// from X-Forwarded-For. Left unset (false) when there is no proxy, so
// express-rate-limit still warns if an X-Forwarded-For header shows up.
if (config.trustProxyHops > 0) {
  app.set("trust proxy", config.trustProxyHops);
}
app.use(express.json());

// Health check for Kubernetes probes. It does not call the LLM provider: if
// the provider is down, every Pod would fail the check and leave the Service.
app.get("/healthz", (req, res) => {
  res.json({ status: "ok" });
});

app.use(express.static("dist"));

// batasi 30 request per 15 menit per IP untuk semua endpoint /api
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Terlalu banyak permintaan. Coba lagi beberapa menit lagi.",
  },
});

// One line per API request with the address the rate limiter counts.
app.use("/api", (req, res, next) => {
  console.log("api request", req.method, req.path, "ip", req.ip);
  next();
});
app.use("/api", apiLimiter);

const generateJson = createGenerateJson(config);

app.post("/api/names", async (req, res) => {
  const { prompt } = req.body;
  try {
    const result = await handleNames(generateJson, prompt, 2);
    res.status(result.status).json(result.body);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Gagal membuat nama usaha. Silakan coba lagi sebentar lagi." });
  }
});

app.post("/api/variations", async (req, res) => {
  const { baseName, prompt } = req.body;
  try {
    const result = await handleVariations(generateJson, baseName, prompt, 2);
    res.status(result.status).json(result.body);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Gagal membuat variasi nama. Silakan coba lagi sebentar lagi." });
  }
});

const server = app.listen(config.port, () => {
  console.log(`Server running at http://localhost:${config.port}`);
});

// Kubernetes (and docker stop) sends SIGTERM before stopping the container.
// Stop accepting new connections, let requests in progress finish, then exit.
// If they do not finish in time, the kubelet kills the process with SIGKILL.
process.on("SIGTERM", () => {
  console.log("SIGTERM received, closing server");
  server.close(() => {
    process.exit(0);
  });
});
