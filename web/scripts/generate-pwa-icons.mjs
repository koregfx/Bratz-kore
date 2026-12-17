import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";

const source = fileURLToPath(new URL("./logo.png", import.meta.url));
const dir = fileURLToPath(new URL("../public/icons/", import.meta.url));
mkdirSync(dir, { recursive: true });

for (const [file, size, maskable] of [
  ["favicon-32", 32],
  ["apple-touch-icon", 180],
  ["icon-192", 192],
  ["icon-512", 512],
  ["icon-maskable-192", 192, true],
  ["icon-maskable-512", 512, true],
]) {
  const edge = maskable ? Math.round(size * 0.84) : size;
  // Suppress faint cutout noise before downsampling the transparent artwork.
  execFileSync("convert", [
    source, "-channel", "A", "-level", "25%,95%", "+channel",
    "-resize", String(edge), "-gravity", "center",
    "-background", "none", "-extent", `${size}x${size}`,
    "-strip", `PNG32:${dir}${file}.png`,
  ]);
}
