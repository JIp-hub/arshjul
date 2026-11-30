// Visual/interaction smoke test at phone width. Does not claim to emulate iOS installed mode.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { resolve, extname, join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");
const modules = process.env.ARSHJUL_TEST_MODULES || resolve(root, "node_modules");
const { chromium, devices } = require(resolve(modules, "playwright-core"));
const chromeExecutable = process.env.ARSHJUL_CHROME_BIN ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const mime = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
  if (path === "/supabase-config.js") {
    response.writeHead(200, { "content-type": "text/javascript" });
    response.end("window.ARSHJUL_CONFIG={};");
    return;
  }
  const file = resolve(root, `.${path === "/" ? "/index.html" : path}`);
  if (!file.startsWith(`${root}/`)) { response.writeHead(403); response.end(); return; }
  try {
    response.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" });
    response.end(await readFile(file));
  } catch { response.writeHead(404); response.end(); }
});
await new Promise((resolve) => server.listen(8765, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({ executablePath: chromeExecutable,
    headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:8765/", { waitUntil: "networkidle" });
  const metrics = await page.evaluate(() => ({
    screenWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    headerTop: document.querySelector("h1").getBoundingClientRect().top,
    installVisible: getComputedStyle(document.querySelector("#installHelp")).display !== "none",
    viewportFit: document.querySelector('meta[name="viewport"]').content.includes("viewport-fit=cover"),
    icon: document.querySelector('link[rel="apple-touch-icon"]').getAttribute("href"),
    manifest: document.querySelector('link[rel="manifest"]').getAttribute("href")
  }));
  assert.ok(metrics.documentWidth <= metrics.screenWidth, "phone width must not scroll horizontally");
  assert.ok(metrics.headerTop >= 16, "heading must have top inset");
  assert.ok(metrics.installVisible && metrics.viewportFit && metrics.icon && metrics.manifest);
  await page.locator("#installHelp summary").click();
  assert.match(await page.locator("#installHelp").innerText(), /Safari.*Chrome/s);
  const manifestResponse = await page.request.get("http://127.0.0.1:8765/manifest.webmanifest");
  assert.equal(manifestResponse.status(), 200);
  const manifest = await manifestResponse.json();
  assert.equal(manifest.display, "standalone");
  for (const file of ["icon-180.png", "icon-192.png", "icon-512.png", "arshjulet.svg"]) {
    assert.equal((await page.request.get(`http://127.0.0.1:8765/icons/${file}`)).status(), 200);
  }
  assert.deepEqual(errors, []);
  console.log("PASS phone-width layout, install instructions, manifest and icon delivery");

  // A persistent Chrome profile avoids the automatic installability failure in private contexts.
  const androidProfile = await mkdtemp(join(tmpdir(), "arshjul-android-"));
  let android;
  try {
    android = await chromium.launchPersistentContext(androidProfile, {
      ...devices["Pixel 9"], executablePath: chromeExecutable, headless: true,
      args: ["--no-sandbox"]
    });
    const androidPage = android.pages()[0] || await android.newPage();
    await androidPage.goto("http://127.0.0.1:8765/", { waitUntil: "networkidle" });
    assert.ok(await androidPage.evaluate(() => navigator.userAgent.includes("Android")));
    assert.ok(await androidPage.locator("#installHelp").isVisible());
    await androidPage.locator("#installHelp summary").click();
    assert.match(await androidPage.locator("#installHelp").innerText(), /Android.*Chrome/s);
    assert.ok(await androidPage.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth));
    const devtools = await android.newCDPSession(androidPage);
    const appManifest = await devtools.send("Page.getAppManifest");
    const installability = await devtools.send("Page.getInstallabilityErrors");
    assert.ok(appManifest.url, "Android Chrome must load the app manifest");
    assert.deepEqual(appManifest.errors, [], "Android Chrome must accept the app manifest");
    assert.deepEqual(installability.installabilityErrors, [],
      "Android Chrome must report no installation blockers");

    await android.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query) => query === "(display-mode: standalone)"
        ? { ...original(query), matches: true }
        : original(query);
      const emptyQuery = () => ({
        select() { return this; }, eq() { return this; }, order() { return this; },
        then(resolve) { resolve({ data: [], error: null }); }
      });
      window.supabase = { createClient: () => ({ from: emptyQuery, auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signInWithOtp: async (payload) => { window.__androidOtpSend = payload; return { error: null }; },
        verifyOtp: async (payload) => { window.__androidOtpVerify = payload;
          return { data: { session: { user: { id: "android-test-user" }, access_token: "synthetic-token" } },
            error: null }; }
      } }) };
    });
    const androidStandalone = await android.newPage();
    await androidStandalone.route("**/supabase-config.js", (route) => route.fulfill({
      contentType: "text/javascript",
      body: 'window.ARSHJUL_CONFIG={supabaseUrl:"http://127.0.0.1:54321",supabasePublishableKey:"test-public-key"};'
    }));
    await androidStandalone.goto("http://127.0.0.1:8765/", { waitUntil: "networkidle" });
    assert.equal(await androidStandalone.locator("#installHelp").isVisible(), false);
    assert.equal(await androidStandalone.locator("body").evaluate((body) =>
      body.classList.contains("ios-standalone")), false);
    await androidStandalone.locator("#authPanel").waitFor({ state: "visible" });
    assert.match(await androidStandalone.locator("#authSummary").innerText(), /Hemskärmsappen/);
    const androidLayout = await androidStandalone.evaluate(() => ({
      headingTop: document.querySelector("h1").getBoundingClientRect().top,
      navigationTop: document.querySelector(".primary-controls").getBoundingClientRect().top,
      width: document.documentElement.scrollWidth
    }));
    assert.ok(androidLayout.headingTop >= 16 &&
      androidLayout.navigationTop > androidLayout.headingTop &&
      androidLayout.width <= devices["Pixel 9"].viewport.width,
    "Android standalone layout must fit below the title without side scrolling");
    await androidStandalone.locator("#showCodeFormBtn").click();
    await androidStandalone.locator("#otpForm").waitFor({ state: "visible" });
    const codeLayout = await androidStandalone.evaluate(() => ({
      headingBottom: document.querySelector("h1").getBoundingClientRect().bottom,
      instructionsTop: document.querySelector("#authPanelTitle").getBoundingClientRect().top
    }));
    assert.ok(codeLayout.headingBottom < codeLayout.instructionsTop,
      "Android code form must not overlap the heading");
    await androidStandalone.locator("#otpEmail").fill("android-member@example.invalid");
    await androidStandalone.locator("#otpCode").fill("123456");
    await androidStandalone.locator("#verifyCodeBtn").click();
    await androidStandalone.waitForFunction(() => Boolean(window.__androidOtpVerify));
    assert.deepEqual(await androidStandalone.evaluate(() => window.__androidOtpVerify),
      { email: "android-member@example.invalid", token: "123456", type: "email" });
    console.log("PASS Android Chrome installability, Pixel layout and standalone UI");
  } finally {
    await android?.close();
    await rm(androidProfile, { recursive: true, force: true });
  }

  // Exercise the actual app controls in a simulated standalone context.
  const installed = await browser.newContext({ viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
  await installed.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
    const emptyQuery = () => ({
      select() { return this; }, eq() { return this; }, order() { return this; },
      then(resolve) { resolve({ data: [], error: null }); }
    });
    window.supabase = { createClient: () => ({ from: emptyQuery, auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithOtp: async (payload) => { window.__otpSend = payload; return { error: null }; },
      verifyOtp: async (payload) => { window.__otpVerify = payload;
        return { data: { session: { user: { id: "synthetic-user" }, access_token: "synthetic-token" } }, error: null }; }
    } }) };
  });
  const installedPage = await installed.newPage();
  await installedPage.route("**/supabase-config.js", (route) => route.fulfill({
    contentType: "text/javascript",
    body: 'window.ARSHJUL_CONFIG={supabaseUrl:"http://127.0.0.1:54321",supabasePublishableKey:"test-public-key"};'
  }));
  await installedPage.goto("http://127.0.0.1:8765/", { waitUntil: "networkidle" });
  await installedPage.locator("#authPanel").waitFor({ state: "visible" });
  assert.match(await installedPage.locator("#authSummary").innerText(), /Hemskärmsappen/);
  assert.equal(await installedPage.locator("#installHelp").isVisible(), false);
  assert.equal(await installedPage.locator("body").evaluate((body) => body.classList.contains("ios-standalone")), true);
  await installedPage.locator("#showCodeFormBtn").click();
  await installedPage.locator("#otpForm").waitFor({ state: "visible" });
  assert.equal(await installedPage.locator("#otpCode").evaluate((input) => document.activeElement === input), false);
  const openingLayout = await installedPage.evaluate(() => ({
    headingBottom: document.querySelector("h1").getBoundingClientRect().bottom,
    instructionsTop: document.querySelector("#authPanelTitle").getBoundingClientRect().top
  }));
  assert.ok(openingLayout.headingBottom < openingLayout.instructionsTop,
    "heading must not cover login instructions");
  await installedPage.evaluate(() => window.scrollTo(0, 400));
  const scrolledHeadingBottom = await installedPage.locator("h1").evaluate((heading) => heading.getBoundingClientRect().bottom);
  assert.ok(scrolledHeadingBottom < 64, "heading must scroll away instead of covering content");
  await installedPage.locator("#showCodeFormBtn").click();
  await installedPage.locator("#authEmail").fill("member@example.invalid");
  await installedPage.locator("#magicLinkBtn").click();
  await installedPage.locator("#otpForm").waitFor({ state: "visible" });
  const sent = await installedPage.evaluate(() => window.__otpSend);
  assert.equal(sent.options.shouldCreateUser, false);
  await installedPage.locator("#otpCode").fill("123456");
  await installedPage.locator("#verifyCodeBtn").click();
  await installedPage.waitForFunction(() => Boolean(window.__otpVerify));
  const verified = await installedPage.evaluate(() => window.__otpVerify);
  assert.deepEqual(verified, { email: "member@example.invalid", token: "123456", type: "email" });
  await installedPage.locator("#authActions").waitFor({ state: "visible" });
  await installedPage.waitForTimeout(450);
  const signedInLayout = await installedPage.evaluate(() => ({
    scrollY: window.scrollY,
    headingTop: document.querySelector("h1").getBoundingClientRect().top,
    navigationTop: document.querySelector("#showWheelBtn").getBoundingClientRect().top
  }));
  assert.ok(signedInLayout.scrollY <= 1, "successful login must return to the top");
  assert.ok(signedInLayout.headingTop >= 64 && signedInLayout.navigationTop > signedInLayout.headingTop,
    "heading and navigation must remain below the status area after login");
  const unsafeNavigation = await installedPage.evaluate(() => {
    const nav = document.querySelector(".primary-controls");
    window.scrollTo(0, nav.getBoundingClientRect().top - 20);
    const bounds = nav.getBoundingClientRect();
    document.dispatchEvent(new Event("visibilitychange"));
    return { top: bounds.top, bottom: bounds.bottom };
  });
  assert.ok(unsafeNavigation.top < 80 && unsafeNavigation.bottom > 0,
    "test must position navigation in the unsafe top area");
  await installedPage.waitForTimeout(450);
  assert.ok(await installedPage.evaluate(() => window.scrollY) <= 1,
    "resuming the installed app must correct unsafe scroll restoration");
  await installed.close();
  console.log("PASS standalone sign-in guidance and email-code controls");
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
