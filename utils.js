const MAX_PROMPT_LENGTH = 2000;
const MAX_NAME_LENGTH = 100;

export function validatePromptInput(prompt) {
  if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
    return "Deskripsi usaha diperlukan.";
  }
  if (prompt.length > MAX_PROMPT_LENGTH) {
    return `Deskripsi terlalu panjang (maksimal ${MAX_PROMPT_LENGTH} karakter).`;
  }
  return null;
}

export function validateVariationInput(baseName, prompt) {
  if (!baseName || !prompt) {
    return "Nama dan konteks usaha diperlukan untuk membuat variasi.";
  }
  if (typeof baseName !== "string" || baseName.trim().length === 0) {
    return "Nama tidak valid.";
  }
  if (baseName.length > MAX_NAME_LENGTH) {
    return `Nama terlalu panjang (maksimal ${MAX_NAME_LENGTH} karakter).`;
  }
  if (prompt.length > MAX_PROMPT_LENGTH) {
    return `Konteks usaha terlalu panjang (maksimal ${MAX_PROMPT_LENGTH} karakter).`;
  }
  return null;
}

const SCORE_KEYS = [
  "memorable",
  "pronounceable",
  "business_relevance",
  "target_fit",
  "positioning_fit",
  "uniqueness",
];

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function createCompletionWithRetry(openai, model, messages, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await openai.chat.completions.create({
        model,
        messages,
        response_format: { type: "json_object" },
      });
    } catch (error) {
      const isLastAttempt = attempt === retries;

      if (isLastAttempt) {
        throw error;
      }

      await wait(700 * (attempt + 1));
    }
  }
}

function normalizeScore(value) {
  const score = Number(value);

  if (!Number.isFinite(score)) {
    return 5;
  }

  return Math.max(1, Math.min(10, Math.round(score)));
}

function parseJson(content, errorMessage) {
  try {
    return JSON.parse(content);
  } catch {
    throw new Error(errorMessage);
  }
}

export function validateNameResponse(content) {
  const parsed = parseJson(content, "AI mengembalikan JSON yang tidak valid.");

  if (!Array.isArray(parsed.names) || parsed.names.length === 0) {
    throw new Error("AI tidak mengembalikan daftar nama.");
  }

  const names = parsed.names.slice(0, 5).map((item, index) => {
    const name = String(item?.name || "").trim();

    if (!name) {
      throw new Error(`Nama ke-${index + 1} kosong.`);
    }

    const rawScores = item?.scores || {};
    const scores = SCORE_KEYS.reduce((result, key) => {
      result[key] = normalizeScore(rawScores[key]);
      return result;
    }, {});

    return {
      name,
      description: String(item?.description || "Nama ini disusun berdasarkan pilihan dan konteks usaha yang diberikan.").trim(),
      note: String(item?.note || "Pertimbangkan kembali kesesuaiannya dengan positioning usaha sebelum digunakan.").trim(),
      scores,
    };
  });

  return { names };
}

export function validateVariationResponse(content) {
  const parsed = parseJson(content, "AI mengembalikan JSON variasi yang tidak valid.");

  if (!Array.isArray(parsed.variations) || parsed.variations.length === 0) {
    throw new Error("AI tidak mengembalikan variasi nama.");
  }

  const variations = parsed.variations
    .map(item => ({
      name: String(item?.name || "").trim(),
      reason: String(item?.reason || "Masih mempertahankan arah nama awal dan konteks usaha.").trim(),
    }))
    .filter(item => item.name)
    .slice(0, 5);

  if (!variations.length) {
    throw new Error("Variasi nama kosong.");
  }

  return { variations };
}
