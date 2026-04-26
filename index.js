const namingForm = document.getElementById("naming-form");
const submitBtn = document.getElementById("submit-btn");
const spinner = document.getElementById("spinner");
const btnText = document.getElementById("btn-text");
const outputContainer = document.getElementById("output-container");
const outputContent = document.getElementById("output-content");

// disimpan agar bisa dikirim ulang saat user meminta variasi nama
let lastPrompt = "";

function start() {
  namingForm.addEventListener("submit", handleRequest);
  // event delegation - satu listener untuk semua tombol variasi yang dirender dinamis
  outputContent.addEventListener("click", handleVariationRequest);
}

// mencegah XSS saat konten dari AI dimasukkan ke innerHTML
function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getOverallScore(scores = {}) {
  const scoreKeys = [
    "memorable",
    "pronounceable",
    "business_relevance",
    "target_fit",
    "positioning_fit",
    "uniqueness",
  ];
  const values = scoreKeys
    .map(key => Number(scores[key]))
    .filter(value => Number.isFinite(value));

  if (!values.length) return null;

  const total = values.reduce((sum, value) => sum + value, 0);
  return (total / values.length).toFixed(1);
}

function formatScoreLabel(key) {
  return {
    memorable: "Mudah diingat",
    pronounceable: "Mudah diucapkan",
    business_relevance: "Relevansi",
    target_fit: "Cocok target",
    positioning_fit: "Kesesuaian",
    uniqueness: "Keunikan",
  }[key] || key;
}

function renderScores(scores = {}) {
  const scoreKeys = [
    "memorable",
    "pronounceable",
    "business_relevance",
    "target_fit",
    "positioning_fit",
    "uniqueness",
  ];

  return scoreKeys.map(key => {
    const score = Number(scores[key]);
    // clamp ke 1-10; jika tidak valid tampilkan 0 (bar kosong)
    const safeScore = Number.isFinite(score) ? Math.max(1, Math.min(10, score)) : 0;

    return `
      <div class="score-row">
        <span>${formatScoreLabel(key)}</span>
        <div class="score-meter" aria-hidden="true">
          <span style="width: ${safeScore * 10}%"></span>
        </div>
        <strong>${safeScore || "-"}</strong>
      </div>
    `;
  }).join("");
}

// membangun prompt teks dari nilai form untuk dikirim ke backend
function getUserPrompt() {
  const business = document.getElementById("business-input").value.trim();
  const targetMarket = document.getElementById("market-select").value;
  const price = document.querySelector('input[name="price"]:checked')?.value;
  const character = document.querySelector('input[name="character"]:checked')?.value;
  const nuance = document.querySelector('input[name="nuance"]:checked')?.value;
  const tone = document.querySelector('input[name="tone"]:checked')?.value;

  return `<brief>
Jenis usaha/produk: ${business}
Calon pembeli: ${targetMarket}
Segmen harga: ${price || "tidak ditentukan"}
Karakter usaha: ${character || "tidak ditentukan"}
Nuansa nama: ${nuance || "tidak ditentukan"}
Gaya bahasa: ${tone || "tidak ditentukan"}
</brief>`;
}

function renderVariations(variations = []) {
  return `
    <div class="variation-panel">
      <p>Variasi nama</p>
      <div class="variation-list">
        ${variations.map(variation => `
          <div class="variation-item">
            <strong>${escapeHtml(variation.name)}</strong>
            <span>${escapeHtml(variation.reason)}</span>
          </div>
        `).join("")}
      </div>
    </div>
  `;
}

async function handleVariationRequest(e) {
  // cari tombol terdekat dengan data-variation-name; abaikan klik di luar tombol
  const button = e.target.closest("[data-variation-name]");

  if (!button) return;

  const baseName = button.dataset.variationName;
  const resultItem = button.closest(".name-result");
  const variationContainer = resultItem.querySelector("[data-variation-output]");
  const originalText = button.textContent;

  if (!lastPrompt) {
    variationContainer.innerHTML = `<div class="variation-error">Mohon buat nama terlebih dahulu.</div>`;
    return;
  }

  button.disabled = true;
  button.textContent = "Membuat variasi...";
  variationContainer.innerHTML = "";

  try {
    const response = await fetch("/api/variations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseName, prompt: lastPrompt }),
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Gagal membuat variasi nama.");
    }

    const { variations } = JSON.parse(data.content);
    variationContainer.innerHTML = renderVariations(variations);
  } catch (error) {
    console.error(error);
    variationContainer.innerHTML = `
      <div class="variation-error">${escapeHtml(error.message || "Gagal membuat variasi nama.")}</div>
    `;
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

async function handleRequest(e) {
  e.preventDefault();

  const prompt = getUserPrompt();
  lastPrompt = prompt;

  submitBtn.disabled = true;
  spinner.classList.remove("hidden");
  btnText.textContent = "Sedang membuat nama...";
  outputContainer.classList.add("hidden");
  outputContainer.classList.remove("fade-in");

  try {
    const response = await fetch("/api/names", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Gagal membuat nama usaha.");
    }

    const { names } = JSON.parse(data.content);
    outputContent.innerHTML = names.map(item => `
      <div class="name-result">
        <div class="flex items-center justify-between gap-3 mb-1">
          <h2 class="text-xl font-bold">${escapeHtml(item.name)}</h2>
          <div class="overall-score shrink-0">
            <span>${getOverallScore(item.scores) || "-"}</span>
            <small>/10</small>
          </div>
        </div>
        <p class="text-base-content/70 text-sm">${escapeHtml(item.description)}</p>
        <div class="result-note">
          ${escapeHtml(item.note || "Nama ini perlu dicek kembali agar tidak terlalu mirip dengan usaha lain.")}
        </div>
        <div class="score-grid">
          ${renderScores(item.scores)}
        </div>
        <div class="result-actions">
          <button class="btn btn-xs btn-outline" type="button" data-variation-name="${escapeHtml(item.name)}">
            Buat Variasi
          </button>
        </div>
        <div data-variation-output></div>
      </div>
    `).join("");

    outputContainer.classList.remove("hidden");
    // void diperlukan untuk memaksa reflow sebelum fade-in ditambahkan,
    // agar animasi CSS berjalan ulang meski elemen sudah ada di DOM
    void outputContainer.offsetWidth;
    outputContainer.classList.add("fade-in");

  } catch (error) {
    console.error(error);
    outputContent.innerHTML = `<div class="variation-error">${escapeHtml(error.message || "Terjadi kesalahan. Silakan coba lagi.")}</div>`;
    outputContainer.classList.remove("hidden");
  } finally {
    submitBtn.disabled = false;
    spinner.classList.add("hidden");
    btnText.textContent = "Buat Ide Nama";
  }
}

start();
