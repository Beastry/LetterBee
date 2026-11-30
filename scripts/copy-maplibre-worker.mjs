import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const source = require.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs");
const targetDirectory = path.join(process.cwd(), "public/vendor");
const target = path.join(targetDirectory, "maplibre-gl-worker.mjs");

await mkdir(targetDirectory, { recursive: true });
await copyFile(source, target);
