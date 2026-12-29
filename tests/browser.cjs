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
    assert.equal(await page.locator(".tool:visible").count(), 8);
    assert.equal(await page.isVisible("#loaded"), false);
    for (const [group, expected] of [["clean", 4], ["analyze", 2], ["convert", 2], ["all", 8]]) {
      await page.click('[data-group="' + group + '"]');
      assert.equal(await page.locator(".tool:visible").count(), expected);
    }
    const choose = async tool => {
      if (!await page.isVisible("#home")) await page.click("#allTools");
      await page.click('.tool[href="#' + tool + '"]');
      await page.waitForSelector("#choose");
      assert.equal(await page.isVisible("#loaded"), false);
    };
    const trial = async tool => {
      await choose(tool);
      await page.click("#trial");
      await page.waitForSelector("#loaded");
    };
    const saveCSV = async () => {
      const parsed = Medic.parse(await download("saveTask"));
      await page.click("#again");
      return parsed;
    };
    await choose("duplicates");
    await page.goBack();
    await page.waitForSelector("#home");
    await trial("duplicates");
    await expectText("#outcome", "6 duplicate rows");
    const unique = await saveCSV();
    assert.equal(unique.rows.length, 174);
    assert.equal(Medic.audit(unique).counts.duplicate, 0);
    await page.click("#audit");
    await expectText("#result", "151 of 180");
    await trial("blank");
    await expectText("#outcome", "3 empty rows");
    assert.equal((await saveCSV()).rows.length, 180);
    await trial("spaces");
    assert.equal(Medic.audit(await saveCSV()).padded, 0);
    await trial("outliers");
    const outliers = await saveCSV();
    assert.equal(outliers.rows.length, 4);
    assert.equal(outliers.rows[0][4], "912.00");
    await choose("fill");
    await upload("customers.csv", "ID,Name,City\n001,,Kuching\n002,Mei,\n003, ,KL");
    await page.waitForSelector("#fillOptions");
    await page.fill("#value", "Unknown");
    await page.click("#applyFill");
    await expectText("#outcome", "2 cells to fill");
    await page.fill("#value", "Other");
    assert.equal(await page.isVisible("#saveTask"), false);
    await page.click("#applyFill");
    const filled = await saveCSV();
    assert.equal(filled.rows[0][1], "Other");
    assert.equal(filled.rows[1][2], "");
    await choose("blank");
    await upload("all-empty.csv", "x,y\n,\n,");
    await expectText("#hint", "only headers");
    assert.equal(await page.isVisible("#saveTask"), false);
    await page.goBack();
    await page.waitForSelector("#picker");
    console.log("PASS  catalog, back navigation, targeted cleanups, single-column fill and outlier export");

    await choose("excel");
    await upload("wrong.xlsx", "x,y");
    await expectText("#notice", "Choose a CSV or TSV");
    const original = [
      "=ID,Note,Note,",
      "0001,李,=1+1,_x0041_",
      '0020,"A & B","<text>",_x000D_',
      '0030,Test,"multi\nline",_x005F_x000D_',
    ].join("\n");
    await upload("table.csv", original);
    await expectText("#outcome", "workbook is ready");
    const headers = page.locator("#output thead th");
    assert.deepEqual(await headers.allTextContents(), ["Row", "=ID", "Note", "Note", ""]);
    const [workbook] = await Promise.all([page.waitForEvent("download"), page.click("#saveTask")]);
    assert.equal(workbook.suggestedFilename(), "table.xlsx");
    const book = await workbook.path();
    const { execFileSync } = require("node:child_process");
    execFileSync(process.env.PYTHON || "python3", ["-c", [
      "from openpyxl import load_workbook",
      "import sys",
      "with open(sys.argv[1], 'rb') as downloaded:",
      "    sheet = load_workbook(downloaded).active",
      "assert [cell.value for cell in sheet[1]] == ['=ID', 'Note', 'Note', '']",
      "assert sheet['A2'].value == '0001'",
      "assert sheet['B2'].value == chr(26446)",
      "assert sheet['C2'].data_type == 's' and sheet['C2'].value == '=1+1'",
      "assert sheet['C3'].value == '<text>' and sheet['B3'].value == 'A & B'",
      "assert sheet.auto_filter.ref == 'A1:D4' and sheet.freeze_panes == 'A2'",
    ].join("\n"), book]);
    await page.click("#again");
    await choose("csv");
    await upload("wrong.csv", "x,y");
    await expectText("#notice", "Choose an Excel");
    await page.setInputFiles("#file", {
      name: "table.xlsx", mimeType: "application/octet-stream", buffer: await fs.readFile(book)
    });
    await expectText("#outcome", "CSV is ready");
    const converted = await saveCSV();
    assert.deepEqual(converted.header, ["'=ID", "Note", "Note", ""]);
    assert.deepEqual(await headers.allTextContents(), ["Row", ...converted.header]);
    assert.deepEqual(converted.rows, Medic.plan(Medic.parse(original), {}).data.rows);
    await trial("csv");
    await expectText("#outcome", "CSV is ready");
    await trial("excel");
    await expectText("#outcome", "workbook is ready");
    console.log("PASS  Excel export reopened independently with openpyxl, text preservation and conversion back to CSV");

    await page.click("#allTools");
    await page.click("#example");
    await expectText("#result", "151 of 180");
    await page.click("#review");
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
    for (const name of ["xml-flood.xlsx", "xml-prefix-flood.xlsx", "xml-split-flood.xlsx",
      "xml-attribute-flood.xlsx", "xml-attribute-spread.xlsx", "xml-combined-flood.xlsx"]) {
      await page.setInputFiles("#file", path.join(__dirname, name));
      await expectText("#notice", "too much XML markup");
      await expectText("#filename", "small.tsv");
    }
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
    assert.equal(sales.rows[2][0], "Line 1\r\nLine 2 _x000D_");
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

    const directOpen = async name => {
      const encoded = (await fs.readFile(path.join(__dirname, name))).toString("base64");
      return page.evaluate(async bytes => {
        const binary = atob(bytes);
        const buffer = Uint8Array.from(binary, character => character.charCodeAt(0)).buffer;
        const workbook = await Workbook.open(buffer);
        const data = (await workbook.sheet(0)).data;
        return { rows: data.rows.length, first: data.rows[0][0] };
      }, encoded);
    };
    assert.deepEqual(await directOpen("xml-literal-markers.xlsx"), { rows: 1, first: "Value" });
    assert.deepEqual(await directOpen("xml-attribute-value.xlsx"), { rows: 1, first: "Value" });
    assert.equal((await directOpen("rich-text-limit.xlsx")).rows, 41_666);
    assert.deepEqual(await directOpen("attribute-limit.xlsx"), { rows: 50_000, first: "x" });
    console.log("PASS  literal XML text and large sheets remain readable");

    await page.click("#allTools");
    await page.click("#example");
    await expectText("#result", "151 of 180");
    await page.click("#review");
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
    await page.click("#allTools");
    // Navigation completes in the hashchange handler, after the click returns.
    await page.waitForSelector("#catalog .tool", { state: "visible" });
    for (const width of [1280, 920, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      assert.equal(await page.locator(".tool:visible").count(), 8);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.click('[href="#spaces"]');
    await page.waitForSelector("#choose");
    const dt = await page.evaluateHandle(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(["City,Rate\n Shah Alam ,2"], "cities.csv"));
      return transfer;
    });
    await page.dispatchEvent("body", "drop", { dataTransfer: dt });
    await expectText("#outcome", "1 cell to trim");
    assert.equal((await saveCSV()).rows[0][0], "Shah Alam");
    await dt.dispose();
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
