import { defineConfig } from "vite";

// Builds web/ into the folder Flask serves as /static/dist/.
export default defineConfig({
  root: "web/html",
  base: "/static/dist/",
  build: { outDir: "../../src/posturize/static/dist", emptyOutDir: true },
});
