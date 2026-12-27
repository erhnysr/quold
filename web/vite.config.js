import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  build: { target: "es2022", rollupOptions: { input: ["index.html", "app.html", "phone.html", "challenge.html"] } },
  server: { proxy: { "/api": "http://127.0.0.1:4173" } },
});
