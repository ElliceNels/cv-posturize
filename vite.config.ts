import { defineConfig } from "vite";

// `npm run dev` serves the page with live reload; the API and WebSocket go to the server (`npm run server`).
export default defineConfig({
  server: {
    proxy: {
      "/api": "http://localhost:5000",
      "/ws": { target: "ws://localhost:5000", ws: true },
    },
  },
});
