import { expect, type Page, test } from "@playwright/test";
import { FakeDeck } from "../fake-server";
import { attachBridge } from "./harness";

// The window's layout under load and at its smallest: a long room renders
// the rows in view only, and 960×600 keeps the header and the composer whole.

let fake: FakeDeck;

test.beforeEach(async ({ page }) => {
  fake = await FakeDeck.start({ tickMs: 100, bigRoom: 500 });
  await attachBridge(page);
});

test.afterEach(async () => {
  await fake.close();
});

async function pair(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Pair with a Deck" }).click();
  await page.getByLabel("Pairing link or invite line").fill(fake.pairLink);
  await page.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(page.locator(".project")).toHaveText("deck");
}

const sidebar = (page: Page) => page.getByRole("navigation", { name: "Threads" });
const composer = (page: Page) => page.getByRole("textbox", { name: "Message" });

test("a room of 500 messages renders the rows in view and follows the last one", async ({ page }) => {
  await pair(page);
  await sidebar(page).getByRole("button", { name: "Big room", exact: true }).click();
  await expect(page.locator(".msg").last()).toContainText("Big 500");
  // Pages of 100 come in as the person asks for older ones.
  const older = page.getByRole("button", { name: "Load older messages" });
  for (let i = 0; i < 4; i++) {
    await older.click();
    await expect(page.getByRole("button", { name: "Loading…" })).toHaveCount(0);
  }
  await expect(older).toHaveCount(0);
  const count = await page.locator(".msg").count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(100);

  // The person scrolled up: the pill takes them back to the last message.
  const jump = page.getByRole("button", { name: "Jump to latest" });
  await expect(jump).toBeVisible();
  await jump.click();
  await expect(page.locator(".msg", { hasText: "Big 500" })).toBeInViewport();
  await expect(jump).toHaveCount(0);
  expect(await page.locator(".msg").count()).toBeLessThan(100);

  // At the bottom, the timeline follows a new turn and its reply.
  await composer(page).fill("one more");
  await composer(page).press("Enter");
  await expect(page.locator('[data-agent="claude-1"].msg').last()).toContainText("one more");
  await expect(page.locator(".msg").last()).toBeInViewport();
  await expect(jump).toHaveCount(0);
});

test("at 960×600 the header, the lane strip and the composer show whole", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await pair(page);
  await sidebar(page).getByRole("button", { name: "Fix the pairing lockout", exact: true }).click();
  await expect(page.locator(".title")).toHaveText("Fix the pairing lockout");
  // The strip shows once the roster names a second agent.
  await expect(page.locator(".lanes")).toBeVisible();
  // Nothing covers the title, the lanes or the prompt.
  const covered = () =>
    page.evaluate(() =>
      [".title", ".lanes", 'textarea[aria-label="Message"]', ".panel-toggles"].map((s) => {
        const el = document.querySelector(s);
        if (el === null) return `${s}: missing`;
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return el.contains(at) ? "" : `${s}: covered`;
      }),
    );
  expect(await covered()).toEqual(["", "", "", ""]);
  await expect(page.locator(".topbar")).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".composer-box")).toBeInViewport({ ratio: 1 });
  // The header's parts sit side by side, and the strip wraps in place of a scroll.
  const title = await page.locator(".title").boundingBox();
  const toggles = await page.locator(".panel-toggles").boundingBox();
  expect(title !== null && toggles !== null && title.x + title.width <= toggles.x).toBe(true);
  const lanes = page.locator(".lanes");
  expect(await lanes.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  // Below 1100px the side panel floats over the room, which keeps its width.
  const before = await page.locator("main.center").boundingBox();
  await page.locator(".panel-toggles").getByRole("button", { name: /Diff/ }).click();
  const panel = page.getByRole("complementary", { name: "Side panel" });
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((el) => getComputedStyle(el).position)).toBe("absolute");
  expect((await page.locator("main.center").boundingBox())?.width).toBe(before?.width);});

// The x of each part of the shell, left to right.
const xs = (page: Page, sel: string[]) =>
  page.evaluate((ss) => ss.map((s) => document.querySelector(s)?.getBoundingClientRect().x ?? -1), sel);
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("deck.desktop.prefs") ?? "{}"));

test("the layout mirrors: the sidebar on the right, the side panel opposite it or beside it", async ({ page }) => {
  await pair(page);
  await sidebar(page).getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Appearance" }).click();
  await page.getByRole("radiogroup", { name: "Sidebar", exact: true }).getByRole("radio", { name: "Sidebar on the right" }).click();
  await page.getByRole("radiogroup", { name: "Side panel" }).getByRole("radio", { name: "Panel beside the sidebar" }).click();
  expect(await kept(page)).toMatchObject({ sidebarSide: "right", panelDock: "beside" });
  const [room, nav] = await xs(page, [".room-sheet", "nav.sidebar"]);
  expect(room).toBeLessThan(nav as number);

  await sidebar(page).getByRole("button", { name: "Back to threads" }).click();
  await sidebar(page).getByRole("button", { name: "Fix the pairing lockout", exact: true }).click();
  await page.locator(".panel-toggles").getByRole("button", { name: /Diff/ }).click();
  await expect(page.getByRole("complementary", { name: "Side panel" })).toBeVisible();
  // Room, then the panel beside the sidebar, then the sidebar.
  const [r, p, n] = await xs(page, [".room-sheet", "aside.panel", "nav.sidebar"]);
  expect(r).toBeLessThan(p as number);
  expect(p).toBeLessThan(n as number);
  // Ctrl+B still hides and shows the sidebar.
  await page.keyboard.press("Control+b");
  await expect(sidebar(page)).toHaveCount(0);
  await page.keyboard.press("Control+b");
  await expect(sidebar(page)).toBeVisible();
});

test("the sidebar's edge resizes it, keeps the width, and drags it across to the other side", async ({ page }) => {
  await pair(page);
  const grip = page.getByRole("separator", { name: "Resize the sidebar" });
  const width = async () => (await sidebar(page).boundingBox())?.width ?? 0;
  expect(await width()).toBe(256);
  const g = await grip.boundingBox();
  if (g === null) throw new Error("no grip");
  const y = g.y + g.height / 2;
  await page.mouse.move(g.x + g.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(g.x + 60, y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(width).toBeGreaterThan(300);
  expect((await kept(page)).sidebarWidth).toBeGreaterThan(300);
  // The keys resize it too.
  const before = await width();
  await grip.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(width).toBe(before - 16);
  // Dragged most of the way across, it moves to the right.
  const h = await grip.boundingBox();
  if (h === null) throw new Error("no grip");
  await page.mouse.move(h.x + h.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(1200, y, { steps: 6 });
  await expect(page.getByText("Move the sidebar here")).toBeVisible();
  await page.mouse.up();
  await expect.poll(async () => (await kept(page)).sidebarSide).toBe("right");
  const [room, nav] = await xs(page, [".room-sheet", "nav.sidebar"]);
  expect(room).toBeLessThan(nav as number);
  expect(await width()).toBe(before - 16);
});

test("with the sidebar on the right, the notifications open inside the window", async ({ page }) => {
  await pair(page);
  await sidebar(page).getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Appearance" }).click();
  await page.getByRole("radiogroup", { name: "Sidebar", exact: true }).getByRole("radio", { name: "Sidebar on the right" }).click();
  await sidebar(page).getByRole("button", { name: "Back to threads" }).click();
  await page.getByRole("button", { name: /^Notifications/ }).click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await expect(panel).toBeVisible();
  const box = (await panel.boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
});

// The threads as a bar across the top (Settings > Appearance > Layout,
// "Threads in a top bar"): the chips are a strip whose arrows and Home and
// End walk them, whose open thread stays in view clear of the strip's fade
// at an edge, and which says of each part what it is.
test("in the top bar the arrows walk the threads, and the open chip stays in view", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("deck.desktop.prefs", JSON.stringify({ theme: "dark", sidebarSide: "top" })));
  // Narrow enough that the bar has no room for every chip at once.
  await page.setViewportSize({ width: 760, height: 700 });
  await pair(page);
  const bar = sidebar(page);
  const strip = bar.locator("ul.thread-strip");
  // The strip says what it is.
  await expect(strip).toHaveAccessibleName("Threads in the bar");
  const chips = strip.locator("[data-session]");
  const chip = (i: number) => chips.nth(i).getByRole("button");
  const count = await chips.count();
  expect(count).toBeGreaterThan(3);
  // The chips run past the strip's width, so the open one can sit behind
  // its fade: what the arrows and the scroll have to answer for.
  expect(await strip.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  // A chip is its thread's name, and the word of its state's dot.
  const names = await strip.locator("[data-session] > [role=button]").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? ""));
  expect(names.some((n) => /^Docs pass, \S/.test(n))).toBe(true);

  // The arrows walk the chips, Home and End go to its ends, and the chip
  // they land on is the one Enter opens.
  await chip(0).focus();
  await page.keyboard.press("ArrowRight");
  await expect(chip(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(chip(count - 1)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(chip(0)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(chip(count - 1)).toBeFocused();
  const lastTitle = await chips.nth(count - 1).locator(".session-title").textContent();
  const secondTitle = await chips.nth(1).locator(".session-title").textContent();
  await page.keyboard.press("Enter");
  await expect(page.locator(".title")).toHaveText(lastTitle ?? "");
  await expect(chip(count - 1)).toHaveAttribute("aria-current", "page");

  // The open thread's chip sits in the strip and clear of its fade.
  const stripBox = (await strip.boundingBox())!;
  const openBox = (await chip(count - 1).boundingBox())!;
  expect(openBox.x).toBeGreaterThanOrEqual(stripBox.x);
  expect(stripBox.x + stripBox.width - (openBox.x + openBox.width)).toBeGreaterThanOrEqual(20);
  await expect(chip(count - 1)).toBeInViewport();

  // Back from Settings, the strip is a new one: the open chip is still there.
  await bar.getByRole("button", { name: "Settings" }).click();
  await bar.getByRole("button", { name: "Back to threads" }).click();
  await expect(chip(count - 1)).toHaveAttribute("aria-current", "page");
  const backBox = (await chip(count - 1).boundingBox())!;
  expect(Math.abs(backBox.x - openBox.x)).toBeLessThanOrEqual(1);
  await expect(chip(count - 1)).toBeInViewport();

  // The wheel still scrolls the strip sideways, and Ctrl+2 still opens the
  // second thread.
  await strip.hover();
  await page.mouse.wheel(0, -400);
  await expect.poll(() => strip.evaluate((el) => el.scrollLeft)).toBe(0);
  await page.keyboard.press("Control+2");
  await expect(page.locator(".title")).toHaveText(secondTitle ?? "");

  // Every thread is still in the bar's menu, which says it opens a menu.
  const all = bar.getByRole("button", { name: "All threads" });
  await expect(all).toHaveAttribute("aria-haspopup", "menu");
  await all.click();
  const menu = page.getByRole("menu", { name: "All threads" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveCount(count);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

test("sidebar exposes thread status and keeps keyboard actions separate from opening", async ({ page }) => {
  await pair(page);
  const nav = sidebar(page);
  const docs = nav.getByRole("button", { name: "Docs pass", exact: true });
  const active = nav.getByRole("button", { name: "Fix the pairing lockout", exact: true });
  await expect(docs).toHaveAccessibleDescription(/Needs you/);
  await expect(nav.locator(".session :is(button,[role=button]) :is(button,input)")).toHaveCount(0);
  await active.click();
  await expect(active).toHaveAttribute("aria-current", "page");
  await active.press("d");
  await expect(docs).toBeFocused();
  await docs.press("F2");
  const input = nav.getByRole("textbox", { name: "Thread title" });
  await expect(input).toBeFocused();
  await input.press("Escape");
  await expect(docs).toBeFocused();
  await expect(active).toHaveAttribute("aria-current", "page");
});

test("the project explorer filters attention and routes workspace actions", async ({ page }) => {
  await pair(page);
  const nav = sidebar(page);
  const filters = nav.getByRole("group", { name: "Filter threads" });
  await filters.getByRole("button", { name: "Waiting" }).click();
  await expect(nav.getByRole("button", { name: "Docs pass", exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Long history", exact: true })).toHaveCount(0);
  await filters.getByRole("button", { name: "All" }).click();
  await nav.getByRole("button", { name: "Fix the pairing lockout", exact: true }).click();
  const tools = nav.getByRole("group", { name: "Workspace tools" });
  const view = page.getByRole("tablist", { name: "View", exact: true });
  await view.getByRole("tab", { name: "Graph" }).click();
  await expect(view.getByRole("tab", { name: "Graph" })).toHaveAttribute("aria-selected", "true");
  await view.getByRole("tab", { name: "Conversation" }).click();
  await tools.getByRole("button", { name: "Search", exact: true }).click();
  const palette = page.getByRole("dialog", { name: "Commands" });
  await palette.getByRole("button", { name: "Commands" }).click();
  await expect(palette.locator("input")).toHaveValue("> ");
  await page.keyboard.press("Escape");
  await tools.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("navigation", { name: "On this page" })).toBeVisible();
  await tools.getByRole("button", { name: "Show threads" }).click();
  await expect(composer(page)).toBeVisible();
  await page.locator(".panel-toggles").getByRole("button", { name: /Diff/ }).click();
  await page.getByRole("button", { name: "Collapse all files" }).click();
  await page.getByRole("combobox", { name: "Jump to changed file" }).selectOption({ index: 2 });
  await expect(page.locator(".file").nth(1).locator(".file-head button").first()).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".file").nth(1).locator(".file-head button").first()).toBeFocused();
});
