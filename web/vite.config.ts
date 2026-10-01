import path from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import ragPlugin from "./rag/plugin";

export default defineConfig(({ mode }) => {
  // GROQ_API_KEY lives in web/.env.local (git-ignored) and is only read here, on the server.
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [
      react(),
      tailwindcss(),
      ragPlugin({ apiKey: env.GROQ_API_KEY, model: env.GROQ_MODEL, root: path.resolve(__dirname, "..") }),
    ],
    build: { chunkSizeWarningLimit: 1400 },
  };
});
