// Export the approved artwork without redrawing or regenerating its design.
// Requires Node.js and macOS's built-in sips command; no paid services.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "design/icons/arshjulet-approved-v2.png");
const icons = join(root, "icons");
const resize = (size, output) => execFileSync("sips", [
  "--resampleHeightWidth", String(size), String(size), source, "--out", output
], { stdio: "pipe" });

for (const size of [180, 192, 512]) {
  resize(size, join(icons, `icon-${size}.png`));
}

// The approved wheel is ~86% wide. Resizing its canvas to 464 within 512
// keeps the full wheel inside the maskable safe circle (radius 40%).
const temporary = mkdtempSync(join(tmpdir(), "arshjul-icon-"));
try {
  const padded = join(temporary, "maskable.png");
  resize(464, padded);
  execFileSync("sips", ["--padToHeightWidth", "512", "512", "--padColor", "f8fbff",
    padded, "--out", join(icons, "icon-maskable-512.png")], { stdio: "pipe" });
} finally {
  rmSync(temporary, { recursive: true, force: true });
}

// Keep the existing SVG favicon URL with exactly the same approved artwork.
// It is self-contained and does not request another image or external URL.
const data = readFileSync(join(icons, "icon-512.png")).toString("base64");
writeFileSync(join(icons, "arshjulet.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Årshjulet">\n` +
  `<image width="512" height="512" href="data:image/png;base64,${data}"/>\n</svg>\n`);
console.log("Exported approved icon: 180, 192, 512, maskable 512 and SVG favicon.");
