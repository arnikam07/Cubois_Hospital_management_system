import { defineConfig } from "vite";
import { Template } from "@huggingface/jinja";
import tailwindcss from "@tailwindcss/vite";
const backend = "http://127.0.0.1:3000";

export default defineConfig({
  plugins: [
    tailwindcss(),
    {
      name: "jinja-app-shell",
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          return new Template(html).render({
            page_title: "ED Command · Clinical triage",
            language: "en",
          });
        },
      },
    },
  ],
  server: {
    proxy: {
      "/auth": backend,
      "/queue": backend,
      "/events": backend,
      "/Encounter": backend,
      "/alerts": backend,
    },
  },
});
