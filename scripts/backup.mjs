// Weekly backup to your PC: exports the database and downloads all photos into ./backups/<date>/
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const dir = `backups/${new Date().toISOString().slice(0, 10)}`;
mkdirSync(`${dir}/photos`, { recursive: true });
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const run = (...args) => execFileSync(npx, ["wrangler", ...args], { stdio: "inherit", shell: process.platform === "win32" });

run("d1", "export", "family-app-db", "--remote", `--output=${dir}/database.sql`);
const out = execFileSync(npx, ["wrangler", "d1", "execute", "family-app-db", "--remote", "--json",
  "--command=SELECT photo_key FROM shopping_items WHERE photo_key IS NOT NULL"], { encoding: "utf8", shell: process.platform === "win32" });
const keys = JSON.parse(out)[0].results.map((r) => r.photo_key);
for (const key of keys) {
  run("r2", "object", "get", `family-app-photos/${key}`, "--remote", `--file=${dir}/photos/${key.replace(/\//g, "_")}`);
}
console.log(`Backup saved in ${dir} (${keys.length} photos).`);
