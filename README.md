# Local Brand Namer

Aplikasi sederhana untuk membuat ide nama usaha lokal dengan bantuan AI. Fokus utama project ini adalah **prompting** dan integrasi antara **frontend vanilla JavaScript**, **backend Node.js/Cloudflare Pages**, dan **LLM dengan output JSON terstruktur**.

![Demo Local Brand Namer](screenshots/demo.png)

User mengisi konteks usaha seperti jenis produk, calon pembeli, segmen harga, karakter usaha, nuansa nama, dan gaya bahasa. Aplikasi kemudian menghasilkan ide nama, alasan singkat, skor praktis, dan variasi nama.

## Features

- Generate 5 ide nama usaha untuk pasar Indonesia
- Menampilkan alasan singkat dan skor praktis untuk setiap nama
- Membuat variasi dari nama yang dipilih
- Prompt disimpan sebagai ES module agar bisa dipakai di Node.js dan Cloudflare Workers
- Respons JSON dari LLM divalidasi di backend
- Retry otomatis saat request LLM gagal (Docker/Express, 2x retry)
- Rate limiting untuk endpoint API

## Limitations

- Nama yang dihasilkan adalah ide awal dan belum menjamin ketersediaan merek, domain, atau username media sosial.
- Aplikasi belum melakukan pengecekan legal seperti merek dagang atau HKI.
- Skor praktis bersifat heuristik dari LLM, bukan hasil riset pasar.
- Kualitas hasil bergantung pada konteks input user dan model AI yang digunakan.


## Tech Stack

- Vanilla JavaScript
- [Vite](https://vite.dev)
- [Tailwind CSS v4](https://tailwindcss.com)
- [DaisyUI](https://daisyui.com)
- [Express](https://expressjs.com)
- [OpenAI SDK](https://github.com/openai/openai-node)
- [Express Rate Limit](https://github.com/express-rate-limit/express-rate-limit)
- [Docker](https://www.docker.com)
- [Cloudflare Pages + Functions](https://developers.cloudflare.com/pages)
- [Cloudflare AI Gateway](https://developers.cloudflare.com/ai-gateway)

## Project Structure

```text
local-brand-namer/
├── index.html
├── index.js
├── style.css
├── server.js              # backend untuk Docker/local (Express)
├── utils.js               # shared: validasi input, normalisasi skor
├── lib/
│   └── handlers.js        # shared: handler logic API (prompt, LLM call, validasi)
├── prompts/
│   └── index.js           # prompt sebagai ES module (dipakai server + functions)
├── functions/
│   └── api/
│       ├── names.js       # Cloudflare Pages Function: POST /api/names
│       └── variations.js  # Cloudflare Pages Function: POST /api/variations
├── Dockerfile
├── docker-compose.yml
└── wrangler.toml          # config Cloudflare Pages
```

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Browser                                                    │
│                                                             │
│  index.html + style.css                                     │
│       │                                                     │
│  index.js                                                   │
│  ├── getUserPrompt()        - bangun prompt dari input form │
│  ├── handleRequest()        - POST /api/names               │
│  └── handleVariationRequest() - POST /api/variations        │
└─────────────┬───────────────────────────────────────────────┘
              │ HTTP (fetch /api/*)
              │
   ┌──────────┴──────────┐
   │                     │
   │ Docker/local        │ Cloudflare Pages (production)
   ▼                     ▼
┌──────────────┐   ┌─────────────────────┐
│  server.js   │   │  functions/api/     │
│  (Express)   │   │  (Pages Functions)  │
└──────┬───────┘   └────────┬────────────┘
       │                    │
       └─────────┬──────────┘
                 │ shared
   ┌─────────────▼─────────────────────────────────────────┐
   │  lib/handlers.js + utils.js + prompts/index.js        │
   │                                                       │
   │  POST /api/names                                      │
   │  ├── validatePromptInput()                            │
   │  ├── system: nameGeneratorPrompt                      │
   │  └── validateNameResponse()                           │
   │                                                       │
   │  POST /api/variations                                 │
   │  ├── validateVariationInput()                         │
   │  ├── system: nameVariationPrompt                      │
   │  └── validateVariationResponse()                      │
   └─────────────┬─────────────────────────────────────────┘
                 │ OpenAI-compatible API
   ┌─────────────▼─────────────────────────────────────────┐
   │  LLM Provider  (OpenAI / Groq / Ollama / dll.)        │
   │                                                       │
   │  response_format: json_object                         │
   │  → { names: [...] }  atau  { variations: [...] }      │
   └───────────────────────────────────────────────────────┘
```

Frontend ditulis dengan vanilla JavaScript di `index.js`. Frontend mengambil input dari form, mengirim request ke backend, lalu merender hasil nama dan variasinya.

Backend menggunakan Express di `server.js` dengan dua endpoint utama:

- `POST /api/names`
- `POST /api/variations`

Handler logic (validasi input, membangun messages, memanggil LLM, memvalidasi respons) berada di `lib/handlers.js` dan dipakai oleh kedua entry point. Prompt berada di `prompts/index.js`, helper validasi dan normalisasi skor di `utils.js`.

LLM diminta mengembalikan JSON valid. Backend kemudian memvalidasi dan menormalisasi respons tersebut sebelum dikirim ke frontend.

## Environment

Salin `.env.example` ke `.env` lalu isi dengan nilai yang sesuai:

```bash
cp .env.example .env
```

```env
AI_URL=https://gateway.ai.cloudflare.com/v1/{account_id}/{gateway_name}/openai
AI_KEY=your-openai-api-key-here
AI_MODEL=gpt-4o-mini
CF_AIG_TOKEN=your-cloudflare-ai-gateway-token-here
```

`AI_URL` menggunakan Cloudflare AI Gateway agar konsisten antara local dan production. Ganti ke `https://api.openai.com/v1` jika tidak menggunakan AI Gateway. `CF_AIG_TOKEN` adalah token autentikasi AI Gateway dengan permission **AI Gateway: Run**.

File `.env` tidak di-commit ke git. Untuk deployment, injek environment variable langsung via dashboard Cloudflare Pages.

## Development

```bash
npm install
npm run start
```

Buka:

```text
http://localhost:5173
```

Build production:

```bash
npm run build
```

## Docker

Frontend di-build di dalam image, lalu Express serve static `dist/` dan handle API dari satu port.

```bash
docker compose up --build
```

Buka:

```text
http://localhost:3001
```

Hentikan container:

```bash
docker compose down
```

Jika ada perubahan pada `Dockerfile` atau dependency, jalankan ulang dengan `--build`.

## Wrangler (Cloudflare Pages)

Untuk mensimulasikan Cloudflare Pages Functions di local, build frontend terlebih dahulu lalu jalankan Wrangler:

```bash
npm run build
npx wrangler pages dev
```

Buka:

```text
http://localhost:8788
```

Setiap perubahan pada source frontend perlu `npm run build` ulang agar terlihat di Wrangler. Untuk iterasi frontend yang cepat, gunakan mode Development (`npm run start`) yang mendukung hot reload.

Environment variables untuk Wrangler disimpan di `.dev.vars` (tidak di-commit):

```env
AI_URL=https://gateway.ai.cloudflare.com/v1/{account_id}/{gateway_name}/openai
AI_KEY=your-openai-api-key-here
AI_MODEL=gpt-4o-mini
CF_AIG_TOKEN=your-cloudflare-ai-gateway-token-here
```

## Prompt Engineering References

Desain prompt pada project ini mengacu pada penelitian berikut:

- **Delimiter sebagai pemisah data dan instruksi** - input user dibungkus dalam tag `<brief>` untuk mencegah konten deskripsi usaha diinterpretasikan sebagai instruksi tambahan oleh LLM. Berdasarkan: *"Defending Against Prompt Injection with Structured Queries (StruQ)"*, USENIX Security 2025. [BAIR Blog](https://bair.berkeley.edu/blog/2025/04/11/prompt-injection-defense/)

- **Expert persona di system prompt** - system prompt menggunakan persona konsultan berpengalaman, bukan generic "helpful assistant". Untuk creative open-ended task, expert persona meningkatkan kualitas output 0.3–0.9 poin. Berdasarkan: *"When 'A Helpful Assistant' Is Not Really Helpful: Personas in System Prompts Do Not Improve Performances of LLMs"*, Zheng et al., EMNLP 2024. [arXiv 2311.10054](https://arxiv.org/abs/2311.10054)

- **Instruksi negatif eksplisit** - system prompt menyertakan aturan "jangan lakukan X" secara eksplisit. Menambahkan instruksi negatif meningkatkan format consistency dari 86% → 100% pada GPT-4o. Berdasarkan: *"From Prompts to Templates: A Systematic Prompt Template Analysis for Real-world LLM Apps"*, Mao et al., TU Munich, 2025. [arXiv 2504.02052](https://arxiv.org/abs/2504.02052)

- **Jumlah constraint dijaga minimal** - constraint lebih dari 5 menurunkan performa model hingga 19%. GPT-4o-mini memiliki reliable instruction following ~48–58% pada skenario constraint kompleks. Berdasarkan: *"What Prompts Don't Say: Understanding and Managing Underspecification in LLM Prompts"*, Yang et al., CMU, 2025. [arXiv 2505.13360](https://arxiv.org/abs/2505.13360) dan *"Revisiting the Reliability of Language Models in Instruction-Following"*, Dong et al., 2025. [arXiv 2512.14754](https://arxiv.org/abs/2512.14754)


## Notes

> Project ini dibuat sebagai catatan pembelajaran dan demo - bukan untuk production. Fokus utamanya adalah eksplorasi prompting dan integrasi frontend-backend dengan LLM. Beberapa hal seperti autentikasi, persistence data, dan keamanan tingkat production sengaja tidak diimplementasikan.

- **Dua entry point backend** - `server.js` untuk Docker/local menggunakan Express, `functions/api/` untuk Cloudflare Pages menggunakan Pages Functions. Keduanya berbagi handler logic yang sama dari `lib/handlers.js`.
- **Prompt sebagai ES module** - konten prompt disimpan di `prompts/index.js` agar bisa diimport oleh Node.js (server.js) dan Cloudflare Workers (functions/) tanpa bergantung pada filesystem API (`node:fs`).
- **`utils.js` runtime-agnostic** - tidak menggunakan Node.js-specific API sehingga bisa berjalan di Cloudflare Workers (V8 isolate) maupun Node.js.
- **Environment variables** - gunakan `.env` untuk Docker, `.dev.vars` untuk Wrangler, dan dashboard Cloudflare Pages untuk production. Ketiganya tidak di-commit ke git dan menggunakan nilai yang sama agar konsisten.
- **AI Gateway sebagai satu-satunya entry point ke LLM** - semua environment (local, Wrangler, production) menggunakan URL Cloudflare AI Gateway yang sama. Ini memastikan log dan monitoring terpusat di satu dashboard tanpa perbedaan perilaku antar environment.
- **Provider LLM fleksibel** - `AI_URL` bisa diganti ke provider lain yang kompatibel dengan OpenAI API (Groq, Ollama, dll.) tanpa ubah kode.
- **Prompt sebagai satu-satunya sumber** - konten prompt hanya ada di `prompts/index.js`. File markdown dihapus karena tidak digunakan oleh kode dan tidak memberikan keuntungan performa apapun.
