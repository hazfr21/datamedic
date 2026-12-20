"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Medic = require("../src/core.js");
const Reports = require("../src/reports.js");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const demo = Medic.parse(read("examples/store_orders.csv"));

test("downloadable sample matches the offline dashboard", () => {
  const offline = vm.runInNewContext(read("src/example.js") + "\nsampleCSV");
  assert.deepEqual(Medic.parse(offline), demo);
  const result = Medic.audit(demo);
  assert.deepEqual(result.counts, { missing: 9, duplicate: 6, format: 10, outlier: 4 });
  assert.equal(result.clear, 151);
  const plan = Medic.plan(demo, { trim: true, dedupe: true });
  assert.equal(plan.changes.length, 13);
  assert.equal(plan.data.rows.length, 174);
  assert.equal(Medic.audit(plan.data).flags.length, 16);
});

test("handles BOM, CRLF, embedded line breaks, escaped quotes and final blanks", () => {
  const text = '\ufeffCity,Note,Extra\r\n"Penang","Hello, ""world""\n2",\r\n';
  const parsed = Medic.parse(text);
  assert.deepEqual(parsed.rows, [["Penang", 'Hello, "world"\n2', ""]]);
  assert.deepEqual(Medic.parse(Medic.csv(parsed)), parsed);
});

test("supports TSV and semicolon data with quoted separators", () => {
  assert.deepEqual(Medic.parse('"one,two";B\n京;3').rows, [["京", "3"]]);
  assert.deepEqual(Medic.parse("A\tB\n1\t2").rows, [["1", "2"]]);
  assert.deepEqual(Medic.parse("A\n\"\"\n").rows, [[""]]);
});

test("rejects incomplete or ambiguous input instead of silently discarding cells", () => {
  for (const s of ["", "A,B", "A,B\n1", "a\nb,c", 'a\n"open', 'a\n"x"z', 'a\ns"o', "x\n\0"]) {
    assert.throws(() => Medic.parse(s));
  }
  assert.throws(() => Medic.parse("a\n" + "x".repeat(32768)));
  assert.throws(() => Medic.checkSize(50001, 1));
  assert.throws(() => Medic.checkSize(20000, 8));
  assert.throws(() => Medic.checkSize(1, 257));
});

test("disambiguates displayed column names while retaining original headers", () => {
  const a = Medic.parse("A,A,A (2),\n1,2,3,4");
  assert.equal(new Set(a.names).size, 4);
  assert.deepEqual(a.header, ["A", "A", "A (2)", ""]);
});

test("literal NA, zero and whitespace have different meanings", () => {
  const data = Medic.parse("a,b\n0,NA\n ,\n ,\n0,na");
  const result = Medic.audit(data);
  assert.equal(result.counts.missing, 4);
  assert.equal(result.empty, 2);
  assert.equal(result.counts.duplicate, 1);
  assert.equal(result.clear, 2);
  assert.equal(Medic.plan(data, { empty: true }).data.rows.length, 2);
});

test("numeric outliers require spread and avoid identifier columns", () => {
  assert.equal(Medic.quantile([1, 2, 3, 4], .25), 1.75);
  const a = Medic.audit(Medic.parse("Value,Order ID,RefNum,Constant\n1,1,01,2\n2,2,02,2\n3,3,03,2\n4,4,04,2\n500,500,500,200"));
  assert.deepEqual(a.profiles[0].fences, [-1, 7]);
  assert.equal(a.counts.outlier, 1);
  assert.equal(a.flags[0].r, 4);
});

test("dominant number and date patterns surface exceptions", () => {
  const a = Medic.audit(Medic.parse("Price,Date\n1,2026-01-01\n2,2026-01-02\n3,2026-01-03\n4,2026-01-04\nn/a,05/01/2026"));
  assert.equal(a.counts.format, 2);
  assert.equal(a.byRow.size, 1);
});

test("edits precede trimming, then exact deduplication, without mutation", () => {
  const a = Medic.parse("a,b\none, two \nx,two\n,");
  const before = structuredClone(a);
  const p = Medic.plan(a, { trim: true, empty: true, dedupe: true }, new Map([["1:0", "one"]]));
  assert.deepEqual(a, before);
  assert.deepEqual(p.data.rows, [["one", "two"]]);
  assert.deepEqual(p.changes.map(x => x.reason), ["Trim", "Duplicate", "Empty"]);
  assert.equal(Medic.plan(p.data, { trim: true, empty: true, dedupe: true }).changes.length, 0);
});

test("CSV guards are visible, idempotent, and leave signed numbers untouched", () => {
  const data = Medic.table(["=header", "amount"], [[" @test", "-42.5"], ["+A1", "+3"], ["\tname", "0012"]]);
  const p = Medic.plan(data, {});
  assert.equal(p.guarded, 4);
  assert.deepEqual(Medic.parse(Medic.csv(p.data)).rows, [["' @test", "-42.5"], ["'+A1", "+3"], ["'\tname", "0012"]]);
  assert.equal(Medic.csv(p.data), Medic.csv(data));
});

test("reports escape headers, omit raw cell contents and preserve locations", () => {
  const data = Medic.parse("<b>City</b>,Note\nSecretSample,\nSecretSample,");
  const a = Medic.audit(data);
  const html = Reports.html(data, a);
  const json = Reports.json(data, a);
  assert.match(html, /&lt;b&gt;City/);
  assert.doesNotMatch(html, /<b>City/);
  assert.doesNotMatch(html + json, /SecretSample/);
  assert.equal(JSON.parse(json).findings[1].column, null);
  assert.equal(JSON.parse(json).findings[1].row, 3);
});

test("round-trips a deterministic matrix of punctuation and multilingual strings", () => {
  const cases = ["", "😃", "a,b", "日本語", "a\"b", "a\nb", "a\rb", "a;b", "0000", " \t", "a\tb"];
  const a = Medic.table(["A", "B"], cases.flatMap(x => cases.map(y => [x, y])));
  assert.deepEqual(Medic.parse(Medic.csv(a)), a);
});

test("performs all checks at the stated cell limit", () => {
  const records = Array.from({ length: 50000 }, (_, i) => i + ",Penang,30");
  const input = Medic.parse("ID,City,Amount\n" + records.join("\n"));
  assert.equal(Medic.audit(input).clear, 50000);
  assert.equal(Reports.clearRate({ clear: 49999 }, 50000), ">99%");
});
