import { defineConfig } from "vite";

// The admin's script and stylesheet (/admin/admin.js and /admin/admin.css), built AFTER the shop's (vite.config.ts) into the
// same folder. It is a build of its own so that the two files of the game's page stay byte for byte what the shop's build
// alone makes: nothing of the admin is ever loaded by a player. The page that loads these two files is the Worker's answer at
// /admin (src/worker/admin-page.ts), so each keeps one name.
export default defineConfig({
  // The shop's build copied public/ already.
  publicDir: false,
  build: {
    outDir: "dist/client",
    // The shop's files, the _headers file and the pictures are in the folder already.
    emptyOutDir: false,
    target: "es2022",
    cssCodeSplit: false,
    rollupOptions: {
      input: { admin: "src/client/admin.ts" },
      output: {
        entryFileNames: "admin/[name].js",
        chunkFileNames: "admin/chunks/[name]-[hash].js",
        assetFileNames: (asset) => (asset.names?.some((n) => n.endsWith(".css")) ? "admin/admin.css" : "admin/chunks/[name]-[hash][extname]"),
      },
    },
  },
});
