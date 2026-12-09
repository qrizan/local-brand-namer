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
app.use(express.json());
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

app.listen(config.port, () => {
  console.log(`Server running at http://localhost:${config.port}`);
});
