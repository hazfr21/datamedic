/* Pure table operations. Input and output cell values are always strings. */
"use strict";

const Medic = (() => {
  const limits = { rows: 50000, columns: 256, cells: 150000, bytes: 5 * 1024 * 1024, length: 32767 };
  const labels = {
    missing: "Missing", duplicate: "Duplicate", format: "Formatting", outlier: "Outlier"
  };

  function checkSize(rows, columns) {
    if (rows > limits.rows || columns > limits.columns || rows * columns > limits.cells) {
      throw new Error("Use up to 50,000 data rows, 256 columns and 150,000 data cells per sheet.");
    }
  }

  function table(header, rows) {
    if (!rows.length || !header.length) throw new Error("Use a header row followed by at least one data row.");
    checkSize(rows.length, header.length);
    const seen = new Set(), suffix = new Map();
    const names = header.map((value, i) => {
      const name = value.trim() || "Column " + (i + 1);
      let candidate = name, n = suffix.get(name) || 1;
      while (seen.has(candidate)) candidate = name + " (" + (++n) + ")";
      seen.add(candidate);
      suffix.set(name, n);
      return candidate;
    });
    return { header, names, rows };
  }

  function delimiter(text) {
    const totals = new Map([[",", 0], [";", 0], ["\t", 0]]);
    let quoted = false;
    for (const c of text) {
      if (c === '"') quoted = !quoted;
      if (quoted) continue;
      if (c === "\r" || c === "\n") break;
      if (totals.has(c)) totals.set(c, totals.get(c) + 1);
    }
    return [...totals].sort((a, b) => b[1] - a[1])[0][0];
  }

  function parse(source, separator) {
    const text = source.replace(/^\uFEFF/, "");
    if (text.includes("\0")) throw new Error("Save this file as UTF-8 CSV or TSV first.");
    const sep = separator || delimiter(text);
    const records = [];
    let row = [], field = "", quoted = false, closed = false;
    const fail = message => { throw new Error("Record " + (records.length + 1) + " — " + message); };
    function endField() {
      if (field.length > limits.length) fail("a cell exceeds 32,767 characters.");
      row.push(field);
      checkSize(records.length, row.length);
      field = "";
      closed = false;
    }
    function endRow() {
      endField();
      if (records.length && row.length !== records[0].length) {
        fail("expected " + records[0].length + " fields, found " + row.length + ". Check the delimiter or quotes.");
      }
      records.push(row);
      row = [];
    }
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') field += c;
        else if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (c === sep) endField();
      else if (c === "\r" || c === "\n") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        endRow();
      } else if (closed) fail("unexpected text after closing quote.");
      else if (c === '"') {
        if (field) fail("unexpected quote in an unquoted field.");
        quoted = true;
      } else field += c;
      if (field.length > limits.length) fail("a cell exceeds 32,767 characters.");
    }
    if (quoted) fail("unclosed quoted field.");
    if (field.length || row.length || closed) endRow();
    return table(records.shift() || [], records);
  }

  const numeric = s => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s) && Number.isFinite(Number(s));
  const identifier = name => /(^|[\s_-])(id|code|sku|zip|postcode|phone|tel|postal|ref|year|number|no)([\s_-]|$)/i.test(name);
  function dateShape(s) {
    const parts = /^(\d{4}|\d{1,2})([./-])(\d{1,2})\2(\d{1,2}|\d{4})$/.exec(s);
    if (!parts || (parts[1].length === 4) === (parts[4].length === 4)) return "";
    return parts[1].length === 4 ? "year first with " + parts[2] : "year last with " + parts[2];
  }
  function quantile(sorted, p) {
    const index = (sorted.length - 1) * p, low = Math.floor(index), weight = index - low;
    return sorted[low] * (1 - weight) + sorted[Math.ceil(index)] * weight;
  }

  function audit(data) {
    const { rows, names } = data;
    const flags = [], byRow = new Map(), keys = new Map();
    const counts = { missing: 0, duplicate: 0, format: 0, outlier: 0 };
    let padded = 0, empty = 0;
    function flag(r, c, kind, reason) {
      const item = { r, c, kind, reason };
      flags.push(item);
      if (!byRow.has(r)) byRow.set(r, []);
      byRow.get(r).push(item);
      counts[kind]++;
    }
    rows.forEach((row, r) => {
      const key = JSON.stringify(row);
      if (keys.has(key)) flag(r, -1, "duplicate", "Matches row " + (keys.get(key) + 2) + " exactly");
      else keys.set(key, r);
      if (row.every(v => !v.trim())) empty++;
    });

    const profiles = names.map((name, c) => {
      const values = rows.map(row => row[c].trim());
      const present = values.filter(Boolean);
      const numbers = present.filter(numeric).map(Number).sort((a, b) => a - b);
      const shapes = new Map();
      for (const v of present) {
        const shape = dateShape(v);
        if (shape) shapes.set(shape, 1 + (shapes.get(shape) || 0));
      }
      const [shape, frequency] = [...shapes].sort((a, b) => b[1] - a[1])[0] || ["", 0];
      const isId = identifier(name) || present.some(v => /^0\d+$/.test(v));
      const mostlyNumeric = numbers.length >= 3 && numbers.length >= present.length * 0.8;
      const mostlyDates = frequency >= 2 && frequency > present.length / 2;
      let fences = null;
      if (!isId && mostlyNumeric && numbers.length >= 5) {
        const a = quantile(numbers, 0.25), b = quantile(numbers, 0.75);
        const margin = (b - a) * 1.5;
        if (margin > 0 && Number.isFinite(margin)) fences = [a - margin, b + margin];
      }
      const start = flags.length;
      values.forEach((value, r) => {
        if (value !== rows[r][c]) padded++;
        if (!value) return flag(r, c, "missing", "Empty or whitespace only");
        if (value !== rows[r][c]) flag(r, c, "format", "Extra space at either end");
        if (mostlyNumeric && !isId && !numeric(value)) flag(r, c, "format", "Expected a number");
        if (mostlyDates && dateShape(value) !== shape) flag(r, c, "format", "Expected " +
          (shape.startsWith("year first") ? "YYYY-MM-DD" : "DD-MM-YYYY or MM-DD-YYYY").replaceAll("-", shape.at(-1)));
        if (fences && numeric(value) && (+value < fences[0] || +value > fences[1])) {
          flag(r, c, "outlier", "Outside " + fences.map(n => Number(n.toPrecision(5))).join(" to "));
        }
      });
      const type = !present.length ? "Empty" : isId ? "Identifier" : mostlyDates ? "Date" :
        numbers.length === present.length ? "Number" : mostlyNumeric ? "Mixed" : "Text";
      return { name, type, missing: rows.length - present.length, unique: new Set(present).size,
        flags: flags.length - start, fences };
    });
    flags.sort((a, b) => a.r - b.r || a.c - b.c);
    return { flags, byRow, counts, profiles, padded, empty, clear: rows.length - byRow.size };
  }

  // Keep ordinary signed numbers numeric. Prefix other formula-like fields, including headers.
  function protect(value) {
    return /^(?:[\t\r\n]|[\s\u0000-\u001f]*[=+\-@＝＋－＠])/.test(value) && !numeric(value)
      ? "'" + value : value;
  }
  function plan(data, options, edits = new Map()) {
    const rows = [], changes = [], seen = new Map();
    let guarded = 0;
    function record(r, c, from, to, reason) {
      changes.push({ r, c, from, to, reason });
    }
    const header = data.header.map((v, c) => {
      const safe = protect(v);
      if (safe !== v) { guarded++; record(-1, c, v, safe, "CSV guard"); }
      return safe;
    });
    data.rows.forEach((row, r) => {
      const next = row.map((v, c) => {
        const value = edits.get(r + ":" + c) ?? v;
        return options.trim ? value.trim() : value;
      });
      if (options.empty && next.every(v => !v.trim())) {
        return record(r, -1, "Blank row", "Removed", "Empty");
      }
      const key = JSON.stringify(next);
      if (options.dedupe && seen.has(key)) {
        return record(r, -1, "Matches row " + (seen.get(key) + 2), "Removed", "Duplicate");
      }
      seen.set(key, r);
      rows.push(next.map((v, c) => {
        const safe = protect(v);
        if (safe !== v) guarded++;
        if (safe !== row[c]) record(r, c, row[c], safe, safe !== v ? "CSV guard" :
          edits.has(r + ":" + c) ? "Edit" : "Trim");
        return safe;
      }));
    });
    return { data: { header, names: data.names, rows }, changes, guarded };
  }
  function csv(data) {
    const quote = s => '"' + protect(s).replaceAll('"', '""') + '"';
    return "\uFEFF" + [data.header, ...data.rows].map(row => row.map(quote).join(",")).join("\r\n") + "\r\n";
  }

  return { limits, labels, checkSize, table, parse, audit, plan, csv, quantile };
})();
if (typeof module !== "undefined") module.exports = Medic;
