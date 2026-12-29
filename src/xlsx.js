/* A bounded reader for the tabular subset of Office Open XML. */
"use strict";

const Workbook = (() => {
  const maxPart = 12 * 1024 * 1024;
  // A small ZIP can expand into millions of tiny XML nodes. These bounds leave
  // room for large sheets with rich text and for shared strings across sheets.
  const maxMarkup = 1250000;
  const maxSharedEntries = 375000;
  const maxAttributes = 750000;
  const maxStructure = 1500000;
  const decode = bytes => new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const invalid = message => { throw new Error(message || "Cannot read this workbook. Try exporting the sheet as CSV."); };
  const all = (node, tag) => Array.from(node.getElementsByTagNameNS("*", tag));
  const first = (node, tag) => node.getElementsByTagNameNS("*", tag)[0];
  function sharedEntry(xml, at) {
    if (xml[at + 1] === "!" || xml[at + 1] === "?") return false;
    let local = at + 1;
    for (let end = local; end < xml.length; end++) {
      const ch = xml[end];
      if (ch === ":") local = end + 1;
      else if (ch === "<") return false;
      else if (ch === "/" || ch === ">" || ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
        return end - local === 2 && xml[local] === "s" && xml[local + 1] === "i";
      }
    }
    return false;
  }
  function text(node) {
    // Decode each run once so _x005F_x000D_ stays literal and _x000D_ becomes a carriage return.
    return all(node, "t").filter(t => t.parentNode.localName !== "rPh")
      .map(t => t.textContent.replace(/_x005[Ff]_([xX][0-9a-fA-F]{4}_)|_x000[Dd]_/g,
        (_, literal) => literal ? "_" + literal : "\r"))
      .join("");
  }

  function archive(buffer) {
    const view = new DataView(buffer);
    const u16 = n => view.getUint16(n, true);
    const u32 = n => view.getUint32(n, true);
    let end = buffer.byteLength - 22;
    while (end >= Math.max(0, buffer.byteLength - 65557) && u32(end) !== 0x06054b50) end--;
    if (end < Math.max(0, buffer.byteLength - 65557)) invalid("Choose an unencrypted .xlsx file or a UTF-8 CSV.");
    const files = new Map(), count = u16(end + 10);
    let commonMarkup = 0, commonAttributes = 0;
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

    return async (path, optional = false, sheet = false) => {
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
      // Count markup markers before DOMParser allocates nodes. Keep shared
      // workbook parts in the budget, but replace the sheet portion when a
      // different worksheet is selected.
      let markup = 0, entries = 0, attributes = 0;
      const checkBudget = () => {
        if (markup + commonMarkup > maxMarkup || attributes + commonAttributes > maxAttributes ||
            markup + commonMarkup + attributes + commonAttributes > maxStructure) {
          invalid("This workbook has too much XML markup. Export one sheet as CSV.");
        }
      };
      for (let at = xml.indexOf("<"); at !== -1;) {
        const end = xml.startsWith("<!--", at) ? "-->" :
          xml.startsWith("<![CDATA[", at) ? "]]>" : xml.startsWith("<?", at) ? "?>" : "";
        if (end) {
          const closing = xml.indexOf(end, at + 2);
          if (closing < 0) invalid();
          markup++;
          checkBudget();
          at = xml.indexOf("<", closing + end.length);
          continue;
        }
        if (xml[at + 1] === "/") {
          const closing = xml.indexOf(">", at + 2);
          if (closing < 0) invalid();
          at = xml.indexOf("<", closing + 1);
          continue;
        }
        markup++;
        checkBudget();
        if (path === "xl/sharedStrings.xml" && sharedEntry(xml, at) && ++entries > maxSharedEntries) {
          invalid("This workbook has too much XML markup. Export one sheet as CSV.");
        }
        let quote = "", closing = at + 1;
        for (; closing < xml.length; closing++) {
          const ch = xml[closing];
          if (ch === "<") invalid();
          if (quote) { if (ch === quote) quote = ""; }
          else if (ch === '"' || ch === "'") quote = ch;
          else if (ch === "=") { attributes++; checkBudget(); }
          else if (ch === ">") break;
        }
        if (closing === xml.length) invalid();
        at = xml.indexOf("<", closing + 1);
      }
      if (!sheet) { commonMarkup += markup; commonAttributes += attributes; }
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
      const doc = await read(sheets[index].path, false, true);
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
  // Store text cells explicitly so identifiers, leading zeros and formula-like text
  // retain their original meaning when opened in a spreadsheet application.
  function encode(data) {
    const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml";
    const rel = (type, target) =>
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${office}/${type}" Target="${target}"/></Relationships>`;
    const column = n => n > 26
      ? column(Math.floor((n - 1) / 26)) + column((n - 1) % 26 + 1)
      : String.fromCharCode(64 + n);
    function xml(s) {
      if (/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(s)) {
        throw Error("This file contains control characters Excel cannot display. Remove them and try again.");
      }
      return s.replace(/_x[0-9a-f]{4}_/gi, token => "_x005F_" + token.slice(1))
        .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\r", "&#13;");
    }
    const cols = data.names.map((_, c) => column(c + 1));
    const rows = [data.header, ...data.rows].map((row, i) => {
      const values = row.map((s, c) =>
        `<c r="${cols[c]}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${xml(s)}</t></is></c>`).join("");
      return `<row r="${i + 1}">${values}</row>`;
    }).join("");
    return pack({
      "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/xl/workbook.xml" ContentType="${mime}.sheet.main+xml"/>
        <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${mime}.worksheet+xml"/></Types>`,
      "_rels/.rels": rel("officeDocument", "xl/workbook.xml"),
      "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="${office}"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      "xl/_rels/workbook.xml.rels": rel("worksheet", "worksheets/sheet1.xml"),
      "xl/worksheets/sheet1.xml": `<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
        <cols><col min="1" max="${cols.length}" width="19" customWidth="1"/></cols>
        <sheetData>${rows}</sheetData><autoFilter ref="A1:${cols.at(-1)}${data.rows.length + 1}"/></worksheet>`
    });
  }

  // Five small ZIP entries using the STORE method. No remote libraries or macros.
  function pack(parts) {
    const encoder = new TextEncoder();
    const local = [], directory = [];
    let offset = 0, length = 0;
    function header(size, signature) {
      const view = new DataView(new ArrayBuffer(size));
      view.setUint32(0, signature, true);
      return view;
    }
    for (const [path, xml] of Object.entries(parts)) {
      const name = encoder.encode(path);
      const bytes = encoder.encode(xml);
      const file = header(30, 0x04034b50);
      file.setUint16(4, 20, true);
      file.setUint16(12, 33, true); // DOS epoch, 1980-01-01.
      file.setUint32(14, crc32(bytes), true);
      file.setUint32(18, bytes.length, true);
      file.setUint32(22, bytes.length, true);
      file.setUint16(26, name.length, true);
      const entry = header(46, 0x02014b50);
      entry.setUint16(4, 20, true);
      new Uint8Array(entry.buffer).set(new Uint8Array(file.buffer, 4, 26), 6);
      entry.setUint32(42, offset, true);
      local.push(file, name, bytes);
      directory.push(entry, name);
      offset += 30 + name.length + bytes.length;
      length += 46 + name.length;
    }
    const end = header(22, 0x06054b50);
    end.setUint16(8, directory.length / 2, true);
    end.setUint16(10, directory.length / 2, true);
    end.setUint32(12, length, true);
    end.setUint32(16, offset, true);
    return new Blob([...local, ...directory, end], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  return { open, encode };
})();
