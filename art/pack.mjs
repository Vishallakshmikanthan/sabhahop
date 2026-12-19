// Run after studio.py -- cards models in a fresh background Blender session.
import { execFileSync } from "node:child_process";
for (const name of ["veena", "drum", "pot", "tambura", "violin", "hall"]) {
  const args = [
    "exec",
    "--yes",
    "--package=gltfpack@1.3.0",
    "--",
    "gltfpack",
    "-i",
    ".local/models/" + name + ".glb",
    "-o",
    "apps/web/public/" + name + ".glb",
    "-cc",
    "-ce",
    "ext",
    "-km",
    "-si",
    "0.67",
  ];
  execFileSync("npm", args, {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
}
