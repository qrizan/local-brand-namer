import express from "express";
import rateLimit from "express-rate-limit";
import { createOpenAI, handleNames, handleVariations } from "./lib/handlers.js";

function checkEnvironment() {
  const requiredEnv = ["AI_URL", "AI_MODEL", "AI_KEY", "CF_AIG_TOKEN"];
  const missingEnv = requiredEnv.filter(key => !process.env[key]);

  if (missingEnv.length) {
    throw new Error(`Missing environment variables: ${missingEnv.join(", ")}`);
  }

  console.log("AI provider URL:", process.env.AI_URL);
  console.log("AI model:", process.env.AI_MODEL);
}

checkEnvironment();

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

const openai = createOpenAI(process.env);

app.post("/api/names", async (req, res) => {
  const { prompt } = req.body;
  try {
    const result = await handleNames(openai, process.env.AI_MODEL, prompt, 2);
    res.status(result.status).json(result.body);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Gagal membuat nama usaha. Silakan coba lagi sebentar lagi." });
  }
});

app.post("/api/variations", async (req, res) => {
  const { baseName, prompt } = req.body;
  try {
    const result = await handleVariations(openai, process.env.AI_MODEL, baseName, prompt, 2);
    res.status(result.status).json(result.body);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Gagal membuat variasi nama. Silakan coba lagi sebentar lagi." });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
