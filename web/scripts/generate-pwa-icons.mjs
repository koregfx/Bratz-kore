import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";

const source = fileURLToPath(new URL("./logo.png", import.meta.url));
const dir = fileURLToPath(new URL("../public/icons/", import.meta.url));
mkdirSync(dir, { recursive: true });

const artwork = [source, "-channel", "A", "-level", "25%,95%", "+channel"];

// Keep the in-app logo and browser favicon transparent.
for (const [file, size] of [["favicon-32", 32], ["icon-192", 192]]) {
  execFileSync("convert", [
    ...artwork, "-resize", String(size), "-strip", `PNG32:${dir}${file}.png`,
  ]);
}

// Launchers supply their own corner masks. Leave the entire tile opaque.
for (const [file, size, scale] of [
  ["orbit-apple-180", 180, 1],
  ["orbit-192", 192, 1],
  ["orbit-512", 512, 1],
  ["orbit-maskable-192", 192, 0.8],
  ["orbit-maskable-512", 512, 0.8],
]) {
  execFileSync("convert", [
    "-size", `${size}x${size}`, "-define", "gradient:angle=135",
    "gradient:#692950-#24132f",
    "(", ...artwork, "-resize", String(Math.round(size * scale)), ")",
    "-gravity", "center", "-composite", "-strip", `PNG24:${dir}${file}.png`,
  ]);
}
