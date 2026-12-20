const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const assert = require("node:assert/strict");

const target = pathToFileURL(path.join(__dirname, "..", "index.html")).href;

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ["--disable-gpu", "--disable-software-rasterizer"],
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: {width: 1280, height: 900} });
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const fs = require("node:fs/promises");
    const Medic = require("../src/core.js");
    const requests = [];
    page.on("request", r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
    const download = async id => {
      const [event] = await Promise.all([page.waitForEvent("download"), page.click("#" + id)]);
      return fs.readFile(await event.path(), "utf8");
    };
    const upload = (name, text) => page.setInputFiles("#file", {
      name, mimeType: "application/octet-stream", buffer: Buffer.from(text),
    });
    const expectText = async (selector, text) => {
      await page.locator(selector).filter({ hasText: text }).first().waitFor();
    };

    await page.goto(target);
    await expectText("#result", "151 of 180");
    await page.click("#filters .outlier");
    assert.equal(await page.locator("#results tbody tr").count(), 4);
    await page.click("#tiles .missing");
    assert.equal(await page.locator("#results tbody tr").count(), 1);
    await page.click("#clearRange");
    await page.click("#next");
    await expectText("#counter", "9–16");
    await page.click("#prev");
    await page.click("#results .edit");
    await page.fill("#replacement", "Books");
    await page.click("#stage");
    await page.check("#trim");
    await page.check("#dedupe");
    await page.click("#preview");
    await expectText(".stats", "180 → 174");
    await expectText(".stats", "29 → 15");
    const updated = JSON.parse(await download("afterJson"));
    assert.equal(updated.findings.length, 15);
    assert.equal(updated.dataRows, 174);
    const cleaned = Medic.parse(await download("save"));
    assert.equal(cleaned.rows[1][2], "Books");
    assert.equal(cleaned.rows.length, 174);
    assert.equal(Medic.audit(cleaned).flags.length, 15);
    await page.click("#close");
    await page.click("#report");
    const report = JSON.parse(await download("json"));
    assert.equal(report.findings.length, 29);
    const html = await download("html");
    assert.match(html, /151 rows passed/);
    assert.doesNotMatch(html, /MY-4901/);
    await page.click("#close");
    await page.click("#reset");
    await page.click('[data-view="columns"]');
    await expectText("#results", "Identifier");
    await page.click('[data-view="rows"]');
    await page.fill("#query", "MY-4901");
    assert.equal(await page.locator("#results tbody tr").count(), 1);
    await page.click("#results .edit");
    await page.click("#body .edit");
    assert.equal(await page.inputValue("#replacement"), "MY-4901");
    await page.click("#close");
    console.log("PASS  finding filters, row map, manual edit, re-audit, CSV, JSON and HTML");

    await upload("broken.csv", 'A,B\n"unclosed,2');
    await expectText("#notice", "unclosed");
    await expectText("#filename", "store_orders.csv");
    await upload("small.tsv", "ID\tName\n0001\t<img src=x>\n0002\t=CMD\n");
    await expectText("#filename", "small.tsv");
    await page.click('[data-view="rows"]');
    assert.equal(await page.locator("#results img").count(), 0);
    await page.click("#preview");
    await expectText("#changes", "CSV guard");
    const guarded = Medic.parse(await download("save"));
    assert.equal(guarded.rows[1][1], "'=CMD");
    await page.click("#close");
    await upload("large.csv", "x".repeat(Medic.limits.bytes + 1));
    await expectText("#notice", "5 MiB");
    await upload("bad.xlsx", "not a spreadsheet");
    await expectText("#notice", "unencrypted");
    console.log("PASS  unsupported input, oversized files, safe rendering and CSV guards");

    await page.setInputFiles("#file", path.join(__dirname, "orders.xlsx"));
    await page.selectOption("#pick", "1");
    await page.click("#confirmSheet");
    await expectText("#filename", "orders.xlsx");
    await expectText("#notice", "cached");
    await page.click("#preview");
    const sales = Medic.parse(await download("save"));
    assert.deepEqual(sales.rows[0], ["0012", "Melaka", "2026-07-13", "TRUE", "42"]);
    assert.deepEqual(sales.rows[1], ["", "", "", "", ""]);
    assert.equal(sales.rows[2][1], "Penang");
    await page.click("#close");
    await page.selectOption("#sheet", "0");
    await expectText("#notice", "header row");
    assert.equal(await page.inputValue("#sheet"), "1");
    await page.setInputFiles("#file", path.join(__dirname, "inline.xlsx"));
    await expectText("#filename", "inline.xlsx");
    await expectText("#notice", "1 without");
    await page.click("#preview");
    const inline = Medic.parse(await download("save"));
    assert.deepEqual(inline.rows[0], ["0001", "Kuching", "2024-02-29T00:00:00", "FALSE", ""]);
    await page.click("#close");
    console.log("PASS  both Excel date systems, shared and inline strings, sparse sheets and formula caches");

    await page.click("#tipAction");
    for (const width of [1280, 920, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, "Horizontal page overflow at " + width);
      await page.click("#preview");
      await expectText("#body", "No changes selected");
      await page.keyboard.press("Escape");
    }
    await page.locator("#tiles button").first().focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expectText("#counter", "1 of 1");
    assert.deepEqual(requests, []);
    console.log("PASS  responsive layout, keyboard controls and no HTTP requests");

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
