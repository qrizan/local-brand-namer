import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(() => {
  return {
    // tailwind CSS v4 dijalankan sebagai Vite plugin (tidak perlu tailwind.config.js)
    plugins: [tailwindcss()],

    // proxy API requests ke Express backend saat development
    server: {
      proxy: {
        "/api": {
          target: "http://127.0.0.1:3001",
          changeOrigin: true,
        },
      },
    },
  };
});
