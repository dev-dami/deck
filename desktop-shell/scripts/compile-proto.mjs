import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const protobuf = require("protobufjs");

// Compiles a .proto file into a protobufjs JSON descriptor (matching
// @grpc/proto-loader's keepCase: true parsing) alongside a copy of the
// source .proto for fallback.
export function compileProto(srcProto, outDir) {
  const root = new protobuf.Root();
  root.loadSync(srcProto, { keepCase: true });
  root.resolveAll();
  const json = JSON.stringify(root.toJSON({ keepComments: false }));
  mkdirSync(outDir, { recursive: true });
  copyFileSync(srcProto, join(outDir, "deck.proto"));
  const outJson = join(outDir, "deck.proto.json");
  writeFileSync(outJson, json, "utf8");
  return { json, outJson };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  const srcProto = process.argv[2] ? resolve(process.argv[2]) : resolve(here, "..", "..", "proto", "deck", "v1", "deck.proto");
  const outDir = process.argv[3] ? resolve(process.argv[3]) : resolve(here, "..", "dist", "app", "proto");
  compileProto(srcProto, outDir);
}
