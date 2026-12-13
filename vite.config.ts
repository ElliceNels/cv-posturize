import { defineConfig } from "vite";

// `npm run dev` serves the pages with live reload; the API and WebSockets go to the server it starts alongside.
export default defineConfig({
    build: {
        // The app, and the camera-only page a phone opens from the QR code.
        rolldownOptions: { input: ["index.html", "camera.html"] },
    },
    server: {
        // Cloudflare Quick Tunnel addresses, so a phone can reach the dev server over HTTPS.
        allowedHosts: [".trycloudflare.com"],
        proxy: {
            "/api": "http://localhost:5000",
            "/ws": { target: "ws://localhost:5000", ws: true },
        },
    },
});
