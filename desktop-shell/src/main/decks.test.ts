import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtempSync, copyFileSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PassThrough } from "node:stream";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import { Duration, Effect, Either, Fiber, TestClock, TestContext } from "effect";
import { describe, expect, test, vi } from "vitest";
import { RpcError } from "../shared/effect";
import { HandshakeFailed, loadService, readHandshake, stopChild, type Tail, unary, unaryEffect } from "./decks";

const TOKEN = "ab".repeat(32);
const HANDSHAKE = JSON.stringify({ v: 1, sock: "/tmp/deck-1.sock", token: TOKEN, pid: 7, version: "1.2.3" });

// A child process with pipes, as far as the start code looks at one.
function fakeChild() {
  const c = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: { end: vi.fn() },
    kill: vi.fn(() => true),
    exitCode: null as number | null,
    signalCode: null as string | null,
  });
  return c;
}
const asChild = (c: ReturnType<typeof fakeChild>) => c as unknown as ChildProcess;
const tick = () => new Promise((r) => setImmediate(r));

describe("readHandshake", () => {
  test("reads the handshake line among others, and passes stderr lines on", async () => {
    const c = fakeChild();
    const lines: string[] = [];
    const out = Effect.runPromise(readHandshake(asChild(c), { text: "" }, (l) => lines.push(l)));
    c.stderr.write("starting\n");
    c.stdout.write("Deck is starting\n");
    c.stdout.write(`${HANDSHAKE}\n`);
    await expect(out).resolves.toMatchObject({ sock: "/tmp/deck-1.sock", version: "1.2.3" });
    expect(lines).toEqual(["starting"]);
  });

  test("a Deck that exits first fails with its own error line", async () => {
    const c = fakeChild();
    const tail: Tail = { text: "" };
    const out = Effect.runPromise(Effect.either(readHandshake(asChild(c), tail, () => {})));
    c.stderr.write("Error: none of claude, codex was found on PATH\nUsage:\n  deck serve [flags]\n");
    await tick();
    c.emit("exit", 1);
    const r = await out;
    expect(Either.isLeft(r) && r.left).toBeInstanceOf(HandshakeFailed);
    expect(Either.isLeft(r) && r.left).toMatchObject({
      reason: "exit",
      message: "Deck stopped before it was ready: none of claude, codex was found on PATH",
    });
  });

  test("a Deck that cannot run says why", async () => {
    const c = fakeChild();
    const out = Effect.runPromise(Effect.either(readHandshake(asChild(c), { text: "" }, () => {})));
    c.emit("error", new Error("spawn deck ENOENT"));
    const r = await out;
    expect(Either.isLeft(r) && r.left).toMatchObject({ reason: "spawn", message: "Could not run deck: spawn deck ENOENT" });
  });

  test("a missing binary's spawn error, which Node emits on the next tick, is heard", async () => {
    const child = spawn(join(tmpdir(), "no-such-deck-binary"), ["serve", "--rpc"], { stdio: ["pipe", "pipe", "pipe"] });
    const r = await Effect.runPromise(Effect.either(readHandshake(child, { text: "" }, () => {})));
    expect(Either.isLeft(r) && r.left).toMatchObject({ reason: "spawn", message: expect.stringMatching(/^Could not run deck: .*ENOENT/) });
  });

  test("gives up after the start timeout (on the test clock)", async () => {
    const c = fakeChild();
    const r = await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* Effect.fork(Effect.either(readHandshake(asChild(c), { text: "" }, () => {}, 60_000)));
        yield* TestClock.adjust(Duration.seconds(59));
        expect(fiber.unsafePoll()).toBeNull();
        yield* TestClock.adjust(Duration.seconds(1));
        return yield* Fiber.join(fiber);
      }).pipe(Effect.provide(TestContext.TestContext)),
    );
    expect(Either.isLeft(r) && r.left).toMatchObject({ reason: "timeout", message: "Deck did not start in time." });
  });
});

describe("stopChild", () => {
  test("closes stdin and does not kill a Deck that exits", async () => {
    const c = fakeChild();
    const done = Effect.runPromise(stopChild(asChild(c), 50));
    expect(c.stdin.end).toHaveBeenCalledOnce();
    c.emit("exit", 0);
    await done;
    await new Promise((r) => setTimeout(r, 80));
    expect(c.kill).not.toHaveBeenCalled();
    expect(c.listenerCount("exit")).toBe(0);
  });

  test("kills a Deck that does not exit in time", async () => {
    const c = fakeChild();
    await Effect.runPromise(stopChild(asChild(c), 20));
    expect(c.kill).toHaveBeenCalledWith("SIGTERM");
    expect(c.listenerCount("exit")).toBe(0);
  });

  test("a Deck that already exited is left alone", async () => {
    const c = fakeChild();
    c.exitCode = 0;
    await Effect.runPromise(stopChild(asChild(c), 20));
    expect(c.kill).not.toHaveBeenCalled();
  });
});

describe("unaryEffect", () => {
  type Cb = (err: unknown, value: unknown) => void;
  const client = (impl: (req: unknown, opts: { deadline: Date }, cb: Cb) => unknown) =>
    ({ Info: impl }) as unknown as Parameters<typeof unaryEffect>[0];

  test("the answer, or the call's status as an RpcError", async () => {
    await expect(Effect.runPromise(unaryEffect(client((_r, _o, cb) => cb(null, { ok: 1 })), "Info", {}))).resolves.toEqual({ ok: 1 });
    const r = await Effect.runPromise(
      Effect.either(unaryEffect(client((_r, _o, cb) => cb({ code: 14, details: "connect ENOENT", message: "14 UNAVAILABLE" }, null)), "Info", {})),
    );
    expect(Either.isLeft(r) && r.left).toBeInstanceOf(RpcError);
    expect(Either.isLeft(r) && r.left).toMatchObject({ code: 14, message: "connect ENOENT" });
  });

  test("a method the service lacks is UNIMPLEMENTED", async () => {
    const r = await Effect.runPromise(Effect.either(unaryEffect(client(() => {}), "Nope", {})));
    expect(Either.isLeft(r) && r.left).toMatchObject({ code: 12, message: "no method Nope" });
  });

  test("the deadline is the timeout, and interrupting cancels the call", async () => {
    const cancel = vi.fn();
    let deadline = 0;
    const fiber = Effect.runFork(
      unaryEffect(
        client((_r, o) => {
          deadline = o.deadline.getTime() - Date.now();
          return { cancel };
        }),
        "Info",
        {},
        15_000,
      ),
    );
    expect(deadline).toBeGreaterThan(14_000);
    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(cancel).toHaveBeenCalledOnce();
  });

  test("propagates artifact_conflict from grpc-status-details-bin on ABORTED", async () => {
    const enc = new TextEncoder();
    const str = (n: number, s: string) => [(n << 3) | 2, s.length, ...enc.encode(s)];
    const num = (n: number, v: number) => [(n << 3) | 0, v];
    const bytes = (n: number, b: number[]) => [(n << 3) | 2, b.length, ...b];
    const conflict = [...str(1, "art-7"), ...num(2, 1), ...num(3, 2), ...str(4, "stale_revision")];
    const detail = Buffer.from([
      ...num(1, grpc.status.ABORTED),
      ...str(2, "stale"),
      ...bytes(3, [...str(1, "type.googleapis.com/deck.v1.ArtifactConflict"), ...bytes(2, conflict)]),
    ]);
    const metadata = new grpc.Metadata();
    metadata.set("grpc-status-details-bin", detail);

    const aborted = client((_r, _o, cb) => cb({ code: grpc.status.ABORTED, details: "stale", message: "10 ABORTED", metadata }, null));
    const expected = { id: "art-7", baseRevision: 1, currentRevision: 2, reason: "stale_revision" };

    const eff = await Effect.runPromise(Effect.either(unaryEffect(aborted, "Info", {})));
    expect(Either.isLeft(eff) && eff.left).toMatchObject({ code: grpc.status.ABORTED, message: "stale", artifact_conflict: expected });
    await expect(unary(aborted, "Info", {})).resolves.toEqual({
      ok: false,
      code: grpc.status.ABORTED,
      message: "stale",
      artifact_conflict: expected,
    });

    const other = client((_r, _o, cb) => cb({ code: grpc.status.INVALID_ARGUMENT, details: "bad", message: "3 INVALID", metadata }, null));
    await expect(unary(other, "Info", {})).resolves.toEqual({ ok: false, code: grpc.status.INVALID_ARGUMENT, message: "bad" });
  });
});

describe("loadService", () => {
  const repoProto = resolve(__dirname, "..", "..", "..", "proto", "deck", "v1", "deck.proto");
  const builtJson = resolve(__dirname, "..", "..", "dist", "app", "proto", "deck.proto.json");

  test("falls back to protoLoader.loadSync when precompiled JSON is absent", () => {
    const dir = mkdtempSync(join(tmpdir(), "deck-proto-fallback-"));
    try {
      const protoCopy = join(dir, "deck.proto");
      copyFileSync(repoProto, protoCopy);
      const Service = loadService(protoCopy);
      const svc = (Service as unknown as { service: Record<string, grpc.MethodDefinition<object, object>> }).service;
      expect(Object.keys(svc).length).toBeGreaterThan(50);
      expect(svc["Info"]?.path).toBe("/deck.v1.Deck/Info");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("precompiled JSON descriptor matches proto/deck/v1/deck.proto across every RPC", () => {
    const compileScript = resolve(__dirname, "..", "..", "scripts", "compile-proto.mjs");
    const refDef = protoLoader.loadSync(repoProto, {
      keepCase: true,
      longs: Number,
      enums: String,
      defaults: true,
      oneofs: true,
    });
    const RefService = (grpc.loadPackageDefinition(refDef) as unknown as {
      deck: { v1: { Deck: { service: Record<string, grpc.MethodDefinition<object, object>> } } };
    }).deck.v1.Deck;

    const dir = mkdtempSync(join(tmpdir(), "deck-proto-json-"));
    try {
      execFileSync(process.execPath, [compileScript, repoProto, dir]);
      const protoPath = join(dir, "deck.proto");
      const json = readFileSync(`${protoPath}.json`, "utf8");
      // Remove deck.proto so loadService must load from deck.proto.json alone.
      rmSync(protoPath);
      const FastService = loadService(protoPath) as unknown as {
        service: Record<string, grpc.MethodDefinition<object, object>>;
      };

      const refNames = Object.keys(RefService.service).sort();
      const fastNames = Object.keys(FastService.service).sort();
      expect(fastNames).toEqual(refNames);

      for (const name of refNames) {
        const refM = RefService.service[name]!;
        const fastM = FastService.service[name]!;
        expect(fastM.path).toBe(refM.path);
        expect(fastM.requestStream).toBe(refM.requestStream);
        expect(fastM.responseStream).toBe(refM.responseStream);
        expect(fastM.originalName).toBe(refM.originalName);
        expect(Buffer.from(fastM.requestSerialize({}))).toEqual(Buffer.from(refM.requestSerialize({})));
        expect(fastM.responseDeserialize(Buffer.alloc(0))).toEqual(refM.responseDeserialize(Buffer.alloc(0)));
      }

      // Verify round-trip on non-trivial messages with fields, arrays, longs, defaults & oneofs.
      const listReq = { session_id: "s-1", before: "1700000000:m-1", limit: 100 };
      const refBytes = RefService.service["ListMessages"]!.requestSerialize(listReq);
      const fastBytes = FastService.service["ListMessages"]!.requestSerialize(listReq);
      expect(Buffer.from(fastBytes)).toEqual(Buffer.from(refBytes));
      expect(FastService.service["ListMessages"]!.requestDeserialize(fastBytes)).toEqual(
        RefService.service["ListMessages"]!.requestDeserialize(refBytes),
      );

      // Verify generated JSON is also valid for protoLoader.fromJSON.
      const jsonObj = JSON.parse(json) as Record<string, unknown>;
      const fromJsonDef = protoLoader.fromJSON(jsonObj, {
        keepCase: true,
        longs: Number,
        enums: String,
        defaults: true,
        oneofs: true,
      });
      const FromJsonService = (grpc.loadPackageDefinition(fromJsonDef) as unknown as {
        deck: { v1: { Deck: { service: Record<string, grpc.MethodDefinition<object, object>> } } };
      }).deck.v1.Deck;
      expect(Object.keys(FromJsonService.service).sort()).toEqual(refNames);

      // When dist/ has been built, verify it has not drifted from proto/deck/v1/deck.proto.
      if (existsSync(builtJson)) {
        expect(readFileSync(builtJson, "utf8")).toBe(json);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
