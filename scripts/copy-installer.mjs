import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "apps/desktop/src-tauri/target/release/bundle/nsis/NarutoCardGameSim_0.1.0_x64-setup.exe");
const dest = join(root, "NarutoCardGameSim-Setup.exe");

if (!existsSync(src)) {
  console.error(`Installer not found: ${src}`);
  process.exit(1);
}

mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
console.log(`Copied installer to ${dest}`);
