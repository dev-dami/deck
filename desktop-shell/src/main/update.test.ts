import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { UpdateEvent } from "../shared/bridge";

const mocks = vi.hoisted(() => {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  const autoUpdater = {
    logger: null as unknown,
    autoDownload: false,
    autoInstallOnAppQuit: false,
    on: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
      const list = listeners.get(event) ?? [];
      list.push(fn);
      listeners.set(event, list);
      return autoUpdater;
    }),
    emit(event: string, ...args: unknown[]) {
      for (const fn of listeners.get(event) ?? []) fn(...args);
    },
    resetListeners() {
      listeners.clear();
    },
    checkForUpdates: vi.fn<() => Promise<{ isUpdateAvailable: boolean; updateInfo: { version: string } } | null>>(),
    quitAndInstall: vi.fn<() => void>(),
  };
  const app = {
    isPackaged: false,
    getVersion: vi.fn(() => "5.0.0"),
  };
  const log = {
    error: vi.fn(),
  };
  return { app, log, autoUpdater };
});

vi.mock("electron", () => ({ app: mocks.app }));
vi.mock("electron-log/main", () => ({ default: mocks.log }));
vi.mock("electron-updater", () => ({ autoUpdater: mocks.autoUpdater }));

import { Updater } from "./update";

describe("Updater", () => {
  let events: UpdateEvent[];

  beforeEach(() => {
    events = [];
    mocks.app.isPackaged = false;
    mocks.app.getVersion.mockReset().mockReturnValue("5.0.0");
    mocks.log.error.mockReset();
    mocks.autoUpdater.logger = null;
    mocks.autoUpdater.autoDownload = false;
    mocks.autoUpdater.autoInstallOnAppQuit = false;
    mocks.autoUpdater.resetListeners();
    mocks.autoUpdater.on.mockClear();
    mocks.autoUpdater.checkForUpdates.mockReset();
    mocks.autoUpdater.quitAndInstall.mockReset();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  test("skips wiring and update checks in a development build", async () => {
    const updater = new Updater((ev) => events.push(ev));
    updater.start();

    expect(mocks.autoUpdater.logger).toBeNull();
    expect(mocks.autoUpdater.autoDownload).toBe(false);
    expect(mocks.autoUpdater.autoInstallOnAppQuit).toBe(false);
    expect(mocks.autoUpdater.on).not.toHaveBeenCalled();

    await updater.check(false);
    expect(events).toEqual([]);
    expect(mocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();

    await updater.check(true);
    expect(events).toEqual([{ type: "status", message: "Updates are off in a development build." }]);
    expect(mocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();

    updater.install();
    expect(mocks.autoUpdater.quitAndInstall).not.toHaveBeenCalled();
  });

  test("packaged start() configures autoUpdater, emits ready on update-downloaded, and install() calls quitAndInstall()", () => {
    vi.useFakeTimers();
    mocks.app.isPackaged = true;
    const updater = new Updater((ev) => events.push(ev));

    updater.start();

    expect(mocks.autoUpdater.logger).toBe(mocks.log);
    expect(mocks.autoUpdater.autoDownload).toBe(true);
    expect(mocks.autoUpdater.autoInstallOnAppQuit).toBe(true);
    expect(updater.ready).toBeNull();

    // Before an update is downloaded, install() is a no-op.
    updater.install();
    expect(mocks.autoUpdater.quitAndInstall).not.toHaveBeenCalled();

    // Background errors are logged without notifying the window.
    const err = new Error("network down");
    mocks.autoUpdater.emit("error", err);
    expect(mocks.log.error).toHaveBeenCalledWith("update failed:", err);
    expect(events).toEqual([]);

    // Once downloaded, ready state is recorded and install() triggers quitAndInstall().
    mocks.autoUpdater.emit("update-downloaded", { version: "5.1.0" });
    expect(updater.ready).toBe("5.1.0");
    expect(events).toEqual([{ type: "ready", version: "5.1.0" }]);

    updater.install();
    expect(mocks.autoUpdater.quitAndInstall).toHaveBeenCalledTimes(1);
  });

  test("packaged start() schedules an initial silent background check after 10 seconds", async () => {
    vi.useFakeTimers();
    mocks.app.isPackaged = true;
    mocks.autoUpdater.checkForUpdates.mockResolvedValue({
      isUpdateAvailable: false,
      updateInfo: { version: "5.0.0" },
    });
    const updater = new Updater((ev) => events.push(ev));

    updater.start();
    expect(mocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(10_000);
    expect(mocks.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(events).toEqual([]);
  });

  test("check(true) reports available, latest, disabled, error, and already-ready statuses", async () => {
    mocks.app.isPackaged = true;
    const updater = new Updater((ev) => events.push(ev));

    mocks.autoUpdater.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: true,
      updateInfo: { version: "5.1.0" },
    });
    await updater.check(true);

    mocks.autoUpdater.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: false,
      updateInfo: { version: "5.0.0" },
    });
    await updater.check(true);

    mocks.autoUpdater.checkForUpdates.mockResolvedValueOnce(null);
    await updater.check(true);

    const boom = new Error("502 bad gateway");
    mocks.autoUpdater.checkForUpdates.mockRejectedValueOnce(boom);
    await updater.check(true);

    expect(mocks.log.error).toHaveBeenCalledWith("update check failed:", boom);

    updater.ready = "5.1.0";
    await updater.check(true);

    expect(mocks.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(4);
    expect(events).toEqual([
      { type: "status", message: "Downloading Deck 5.1.0…" },
      { type: "status", message: "Deck 5.0.0 is the latest version." },
      { type: "status", message: "Updates are off for this build." },
      { type: "status", message: "Could not check for updates. The log has the details." },
      { type: "status", message: "Deck 5.1.0 is ready. Restart to install it." },
    ]);
  });

  test("check(false) stays silent on errors and status outcomes", async () => {
    mocks.app.isPackaged = true;
    const updater = new Updater((ev) => events.push(ev));

    const boom = new Error("offline");
    mocks.autoUpdater.checkForUpdates.mockRejectedValueOnce(boom);
    await updater.check(false);
    expect(mocks.log.error).toHaveBeenCalledWith("update check failed:", boom);

    mocks.autoUpdater.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: true,
      updateInfo: { version: "5.1.0" },
    });
    await updater.check(false);

    mocks.autoUpdater.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: false,
      updateInfo: { version: "5.0.0" },
    });
    await updater.check(false);

    updater.ready = "5.1.0";
    await updater.check(false);

    expect(mocks.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(3);
    expect(events).toEqual([]);
  });
});
