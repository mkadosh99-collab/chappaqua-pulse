// Bundles vercel/app.ts and everything it imports into one file, api/index.js,
// which Vercel runs as the site's API. Run with: npm run build:vercel-api
import { build } from "esbuild";

await build({
  entryPoints: ["vercel/app.ts"],
  outfile: "api/index.js",
  platform: "node",
  target: "node20",
  bundle: true,
  minify: true,
  format: "esm",
  define: { "process.env.NODE_ENV": '"production"' },
  banner: { js: 'import { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);' },
  logLevel: "info",
});
