// Playwright check of the Coach tab scroll (CONTRACT-v4, Agent G; owner request 3: "load the bottom of the
// conversation"). Dev mode only, not part of `npm test` (Playwright is not a dependency):
//   npm run dev   (or python3 -m http.server 8093)
//   node tools/chat-scroll-check.mjs http://127.0.0.1:8080 docs/screens/chat-bottom-2026-12.png
// Env: PLAYWRIGHT_DIR (folder holding a `playwright` package, default: the global npm root), CHROME (browser binary).
// It seeds the dev db (?seed), writes a 7-day chat into it, reloads, and checks: first load, late layout growth
// (scroll anchoring off, as on iOS Safari), tab switches, a streaming reply while scrolled up, a reply at the bottom.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
const dir = process.env.PLAYWRIGHT_DIR || `${execSync("npm root -g").toString().trim()}/`;
const { chromium } = createRequire(dir.endsWith("/") ? dir : `${dir}/`)("playwright");

const [base = "http://127.0.0.1:8080", shot = "docs/screens/chat-bottom-2026-12.png"] = process.argv.slice(2);
const browser = await chromium.launch({ ...(process.env.CHROME || process.platform === "linux" ? { executablePath: process.env.CHROME || "/usr/bin/google-chrome" } : {}), args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "light" });
// iOS Safari has no CSS scroll anchoring: turn it off so late layout behaves as on the owner's phone
await ctx.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = "* { overflow-anchor: none !important; }"; document.head.appendChild(st); }); });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !/status of 404/.test(m.text())) errors.push(m.text()); });
page.on("response", (r) => { if (r.status() === 404 && !/favicon/.test(r.url())) errors.push(`404 ${r.url()}`); });

const results = [];
const check = (name, ok, extra = "") => { results.push(`${ok ? "PASS" : "FAIL"} ${name} ${extra}`); };
const dist = () => page.evaluate(() => Math.round(document.documentElement.scrollHeight - (window.innerHeight + window.scrollY)));
const lastVisible = () => page.evaluate(() => {
  const msgs = [...document.querySelectorAll("#view-coach .chat-list > *")];
  const last = msgs.at(-1);
  if (!last) return false;
  const r = last.getBoundingClientRect();
  return r.top < window.innerHeight && r.bottom > 0;
});

// 1) seed the dev db, then write a long chat (6 days, long markdown replies) straight into the persisted mock db
await page.goto(`${base}/index.html?seed#coach`);
await page.waitForSelector("#chat-input");
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const { createMockDb } = await import("/src/store-mock.js");
  const db = createMockDb({ persist: "localStorage" });
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const now = new Date();
  for (let back = 6; back >= 0; back--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    const date = iso(d);
    const messages = [];
    for (let i = 0; i < 6; i++) {
      const ts = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 8 + i, 5).toISOString();
      const n = 7 - back;
      messages.push({ id: `u${date}${i}`, ts, role: "user", text: `Day ${n}, question ${i + 1}: how should I warm up for the squats and what weight should I use today?`, actions: [], error: null });
      messages.push({ id: `a${date}${i}`, ts: ts.replace(":05:", ":06:"), role: "assistant",
        text: `**Day ${n} · answer ${i + 1}.** Ramp up like this:\n\n- Bar × 8\n- 60 kg × 5\n- 80 kg × 3\n- **Back squat** 3×5 @ 100 kg, RIR 2, rest 3 min\n\nIf the knee goes above 3/10, drop to 90 kg and keep the depth you can control.${i === 5 && back === 0 ? "\n\nThis is the **newest message** in the chat." : ""}`,
        actions: [], error: null });
    }
    await db.doc(`data/users/dev-user/chat/days/${date}`).set({ date, messages });
  }
  await db.__mock.flush?.();
});

// 2) first load (a fresh page, as when the owner opens the app on the Coach tab)
await page.goto(`${base}/index.html#coach`);
await page.waitForSelector("#view-coach .msg-coach");
await page.evaluate(() => document.fonts?.ready);
await page.waitForTimeout(1200);
const count = await page.evaluate(() => document.querySelectorAll("#view-coach .chat-list .msg").length);
check("long chat rendered", count >= 60, `(${count} messages)`);
check("first load opens at the newest message", (await dist()) <= 2 && (await lastVisible()), `(distance ${await dist()} px, scrollY ${await page.evaluate(() => Math.round(scrollY))})`);
check("newest text on screen", await page.evaluate(() => { const el = [...document.querySelectorAll(".msg-coach")].find((x) => /newest message/.test(x.textContent)); const r = el?.getBoundingClientRect(); return !!r && r.top < innerHeight && r.bottom > 0; }));
await page.screenshot({ path: shot });

// 3) late layout: the thread grows after load (e.g. a font swap / a card) → still at the bottom
await page.evaluate(() => { document.querySelectorAll("#view-coach .msg").forEach((m, i) => { if (i < 10) m.style.paddingTop = "40px"; }); });
await page.waitForTimeout(300);
check("late layout growth above keeps the bottom", (await dist()) <= 2, `(distance ${await dist()} px)`);
await page.evaluate(() => { const all = document.querySelectorAll("#view-coach .chat-list .msg"); all[all.length - 1].style.paddingBottom = "160px"; });
await page.waitForTimeout(300);
check("late layout growth at the end keeps the bottom", (await dist()) <= 2, `(distance ${await dist()} px)`);

// 4) tab switch: History scrolled down, then back to Coach
await page.click("#tab-history");
await page.waitForTimeout(400);
await page.evaluate(() => window.scrollTo(0, 300));
await page.click("#tab-coach");
await page.waitForTimeout(400);
check("tab switch opens at the newest message", (await dist()) <= 2, `(distance ${await dist()} px)`);
// scrolled up, leave and come back → bottom again
await page.mouse.move(200, 400);
await page.mouse.wheel(0, -1500);
await page.waitForTimeout(300);
await page.click("#tab-plan");
await page.waitForTimeout(300);
await page.click("#tab-coach");
await page.waitForTimeout(400);
check("re-entering after scrolling up opens at the newest message", (await dist()) <= 2, `(distance ${await dist()} px)`);

// 5) a reply streams: at the bottom it follows; scrolled up it keeps the owner's place
await page.fill("#chat-input", "What's my workout today?");
await page.click("#chat-send");
await page.waitForSelector(".msg-stream:not([hidden])", { timeout: 5000 });
await page.waitForTimeout(150);
await page.mouse.move(200, 400);
await page.mouse.wheel(0, -1200);
await page.waitForTimeout(150);
const yUp = await page.evaluate(() => Math.round(scrollY));
await page.waitForSelector(".msg-stream[hidden]", { timeout: 30000, state: "attached" });
await page.waitForTimeout(800);
const yAfter = await page.evaluate(() => Math.round(scrollY));
check("scrolled up during streaming keeps the position", Math.abs(yAfter - yUp) <= 4 && (await dist()) > 100, `(y ${yUp} → ${yAfter}, distance ${await dist()} px)`);

await page.fill("#chat-input", "Thanks!");
await page.click("#chat-send");
await page.waitForSelector(".msg-stream[hidden]", { timeout: 30000, state: "attached" });
await page.waitForTimeout(1000);
check("a reply at the bottom ends at the newest message", (await dist()) <= 2 && (await lastVisible()), `(distance ${await dist()} px)`);

// 6) screenshot: the reloaded chat opened at the bottom
await page.goto(`${base}/index.html#coach`);
await page.waitForSelector("#view-coach .msg-coach");
await page.evaluate(() => document.fonts?.ready);
await page.waitForTimeout(1200);
check("reload opens at the newest message", (await dist()) <= 2, `(distance ${await dist()} px)`);

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(results.join("\n"));
await browser.close();
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
