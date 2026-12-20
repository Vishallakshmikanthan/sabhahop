import { build } from "esbuild";
await Promise.all(
  ["api", "importer", "worker"].map((name) =>
    build({
      entryPoints: ["services/" + name + "/lambda.ts"],
      bundle: true,
      platform: "node",
      target: "node22",
      outfile: "dist/" + name + "/index.js",
      minify: true,
    }),
  ),
);
