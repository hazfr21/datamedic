/* A bounded reader for the tabular subset of Office Open XML. */
"use strict";

const Workbook = (() => {
  const maxPart = 12 * 1024 * 1024;
  const decode = bytes => new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const invalid = message => { throw new Error(message || "Cannot read this workbook. Try exporting the sheet as CSV."); };
  const all = (node, tag) => Array.from(node.getElementsByTagNameNS("*", tag));
  const first = (node, tag) => node.getElementsByTagNameNS("*", tag)[0];
  const text = node => all(node, "t").filter(t => t.parentNode.localName !== "rPh").map(t => t.textContent).join("");

  function archive(buffer) {
    const view = new DataView(buffer);
    const u16 = n => view.getUint16(n, true);
    const u32 = n => view.getUint32(n, true);
    let end = buffer.byteLength - 22;
    while (end >= Math.max(0, buffer.byteLength - 65557) && u32(end) !== 0x06054b50) end--;
    if (end < Math.max(0, buffer.byteLength - 65557)) invalid("Choose an unencrypted .xlsx file or a UTF-8 CSV.");
    const files = new Map(), count = u16(end + 10);
    if (count > 1500) invalid("This workbook has too many parts. Export one sheet as CSV.");
    let offset = u32(end + 16);
    for (let i = 0; i < count; i++) {
      if (offset + 46 > end || u32(offset) !== 0x02014b50 || (u16(offset + 8) & 1)) invalid();
      const len = u16(offset + 28);
      const name = decode(new Uint8Array(buffer, offset + 46, len));
      if (files.has(name)) invalid();
      files.set(name, { method: u16(offset + 10), packed: u32(offset + 20), size: u32(offset + 24),
        start: u32(offset + 42), crc: u32(offset + 16) });
      offset += 46 + len + u16(offset + 30) + u16(offset + 32);
    }

    return async (path, optional = false) => {
      const part = files.get(path);
      if (!part && optional) return null;
      if (!part || part.start + 30 > end || u32(part.start) !== 0x04034b50) invalid();
      if (part.size > maxPart) invalid("A worksheet or shared table exceeds 12 MiB when expanded. Try CSV.");
      const pos = part.start + 30 + u16(part.start + 26) + u16(part.start + 28);
      if (pos + part.packed > end) invalid();
      let bytes = new Uint8Array(buffer, pos, part.packed);
      if (part.method === 8) {
        if (!window.DecompressionStream) invalid("Try a recent browser with ZIP support, or use CSV.");
        const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        bytes = new Uint8Array(part.size);
        let at = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (at + value.length > part.size) { await reader.cancel(); invalid(); }
          bytes.set(value, at);
          at += value.length;
        }
        if (at !== part.size) invalid();
      } else if (part.method !== 0 || bytes.length !== part.size) invalid();
      if (crc32(bytes) !== part.crc) invalid("The workbook failed its integrity check. Export a new copy.");
      const xml = decode(bytes);
      if (/<!DOCTYPE|<!ENTITY/i.test(xml)) invalid();
      const doc = new DOMParser().parseFromString(xml, "application/xml");
      if (first(doc, "parsererror")) invalid();
      return doc;
    };
  }

  // ZIP's per-part checksum catches accidental corruption before cells can be exported.
  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });
  function crc32(bytes) {
    let crc = -1;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    return (crc ^ -1) >>> 0;
  }

  function styles(doc) {
    if (!doc) return [];
    const custom = new Map(all(doc, "numFmt").map(n => [+n.getAttribute("numFmtId"), n.getAttribute("formatCode")]));
    return Array.from(first(doc, "cellXfs")?.children || [], style => {
      const id = +style.getAttribute("numFmtId");
      const fmt = (custom.get(id) || "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
      if (id === 22 || (/[dy]/i.test(fmt) && /[hs]/i.test(fmt))) return "datetime";
      if ((id >= 14 && id <= 17) || /[dy]/i.test(fmt)) return "date";
      return "";
    });
  }
  function asDate(value, format, epoch1904) {
    const serial = Number(value);
    if (!format || !value || !Number.isFinite(serial) || serial < 0 || serial > 2957000) return value;
    // Excel's 1900 date system includes a fictitious leap day.
    if (!epoch1904 && Math.floor(serial) === 60) return value;
    const origin = epoch1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, serial < 60 ? 31 : 30);
    const iso = new Date(origin + Math.round(serial * 86400000)).toISOString();
    return format === "date" && Number.isInteger(serial) ? iso.slice(0, 10) : iso.slice(0, -1).replace(/\.000$/, "");
  }

  async function open(buffer) {
    const read = archive(buffer);
    const book = await read("xl/workbook.xml");
    const rels = await read("xl/_rels/workbook.xml.rels");
    const epoch1904 = /^(1|true)$/.test(first(book, "workbookPr")?.getAttribute("date1904"));
    const targets = new Map();
    for (const rel of all(rels, "Relationship")) {
      if (rel.getAttribute("TargetMode") === "External" || !rel.getAttribute("Type")?.endsWith("/worksheet")) continue;
      const path = rel.getAttribute("Target");
      targets.set(rel.getAttribute("Id"), path.startsWith("/") ? path.slice(1) : "xl/" + path);
    }
    const sheets = all(book, "sheet").map(sheet => ({
      name: sheet.getAttribute("name"), path: targets.get(sheet.getAttribute("r:id"))
    })).filter(sheet => sheet.path);
    if (!sheets.length) invalid("No worksheets found. Try saving as CSV.");
    const shared = await read("xl/sharedStrings.xml", true);
    const strings = shared ? all(shared, "si").map(text) : [];
    const formats = styles(await read("xl/styles.xml", true));

    async function sheet(index) {
      const doc = await read(sheets[index].path);
      const sparse = [];
      let width = 0, formulas = 0, missingCache = 0, characters = 0;
      for (const cell of all(doc, "c")) {
        const address = /^([A-Z]{1,3})([1-9]\d*)$/.exec(cell.getAttribute("r"));
        if (!address) invalid();
        let col = 0;
        for (const ch of address[1]) col = col * 26 + ch.charCodeAt(0) - 64;
        const row = Number(address[2]) - 1;
        const type = cell.getAttribute("t");
        const raw = first(cell, "v")?.textContent || "";
        const formula = first(cell, "f");
        if (!formula && !raw && type !== "inlineStr") continue;
        if (formula) { formulas++; if (!raw) missingCache++; }
        let value = raw;
        if (type === "inlineStr") value = text(cell);
        else if (type === "s") {
          if (!/^\d+$/.test(raw) || strings[Number(raw)] === undefined) invalid();
          value = strings[Number(raw)];
        } else if (type === "b" && raw) value = raw === "1" ? "TRUE" : "FALSE";
        else if (!type || type === "n") value = asDate(raw, formats[+cell.getAttribute("s")], epoch1904);
        characters += value.length;
        if (value.length > Medic.limits.length || characters > maxPart) invalid("Too much cell text. Export a smaller sheet.");
        width = Math.max(width, col);
        Medic.checkSize(Math.max(row, sparse.length - 1), width);
        sparse[row] ??= [];
        if (sparse[row][col - 1] !== undefined) invalid();
        sparse[row][col - 1] = value;
      }
      const full = Array.from({ length: sparse.length }, (_, r) =>
        Array.from({ length: width }, (_, c) => sparse[r]?.[c] ?? ""));
      const data = Medic.table(full.shift() || [], full);
      return { data, formulas, missingCache };
    }
    return { sheets, sheet };
  }
  return { open };
})();
