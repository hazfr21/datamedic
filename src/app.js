"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const { escape: esc, clearRate } = Reports;
  const icon = key => `<svg class="icon" aria-hidden="true"><use href="#i-${key}"/></svg>`;
  const count = n => n.toLocaleString("en-US");
  const plural = (n, noun) => count(n) + " " + noun + (n === 1 ? "" : "s");
  const field = (value, cls = "") => `<span class="cell ${cls}" title="${esc(value.slice(0, 400))}">${esc(value.slice(0, 200))}${value.length > 200 ? "…" : ""}</span>`;
  const display = value => value === "" ? '<em class="dim">Blank</em>' : field(value, "value");
  const tag = kind => `<span class="tag ${kind}">${icon(kind)}${Medic.labels[kind]}</span>`;
  const pageSize = 8;
  const edits = new Map();
  let data, check, source, view, filter, range, page, items, request = 0;
  const controls = ["trim", "dedupe", "empty"];

  function notify(message = "") {
    $("notice").textContent = message;
    $("notice").hidden = !message;
  }
  function show(title, html, wide = false) {
    $("title").textContent = title;
    $("body").innerHTML = html;
    $("dialog").classList.toggle("wide", wide);
    $("dialog").showModal();
    $("dialog").scrollTop = 0;
  }
  $("close").onclick = () => $("dialog").close();
  function download(text, type, suffix) {
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob([text], { type }));
    a.href = url;
    const sheet = source.book ? "-" + source.book.sheets[source.index].name : "";
    a.download = (source.name.replace(/\.[^.]+$/, "") + sheet).replace(/[^\p{L}\p{N}._-]/gu, "_").slice(0, 120) + suffix;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function load(result, origin) {
    data = result.data;
    check = Medic.audit(data);
    source = origin;
    const { name, book, index, demo } = source;
    $("filename").textContent = name;
    $("filename").title = name;
    $("demo").hidden = !demo;
    $("size").textContent = plural(data.rows.length, "row") + " · " + plural(data.names.length, "column");
    $("sheet").hidden = !book;
    $("sheet").replaceChildren();
    if (book) {
      book.sheets.forEach((s, i) => $("sheet").add(new Option(s.name, i)));
      $("sheet").value = index;
    }
    notify(result.formulas ? `Using cached results for ${plural(result.formulas, "formula")}. ${count(result.missingCache)} without a saved result appear blank. CSV keeps values only.` : "");
    $("tipTitle").textContent = demo ? "Try your own data" : "Working locally";
    $("tipBody").textContent = demo ? "This example uses fictional orders. Drop a CSV, TSV or XLSX file anywhere to check yours." :
      "The report covers the original table. Switching files or sheets clears the current plan.";
    $("tipAction").textContent = demo ? "Download sample CSV ↓" : "Clear file and load sample";
    $("tipAction").onclick = demo ? () => download(sampleCSV, "text/csv", ".csv") : () => {
      if (discard()) sample();
    };
    $("rate").textContent = clearRate(check, data.rows.length);
    $("result").textContent = count(check.clear) + " of " + plural(data.rows.length, "row") + " passed";
    $("progress").setAttribute("stroke-dasharray", (100 * check.clear / data.rows.length) + " 100");
    $("total").textContent = count(check.flags.length);
    rowMap();
    resetPlan();
    switchView("flags");
  }
  function sample() {
    request++;
    load({ data: Medic.parse(sampleCSV) }, { name: "store_orders.csv", demo: true });
  }
  function discard() {
    return !edits.size && !controls.some(id => $(id).checked) || confirm("Discard the current cleanup plan and switch datasets?");
  }

  async function read(file, book = null, index = 0) {
    if (!file) return;
    const previous = source;
    if (source?.book) $("sheet").value = source.index;
    if (!(book && book !== source?.book) && !discard()) return;
    const token = ++request;
    notify("Reading spreadsheet on this device…");
    try {
      if (file.size > Medic.limits.bytes) throw Error("File exceeds 5 MiB. Split it into smaller tables.");
      if (!/\.(xlsx|csv|tsv)$/i.test(file.name)) throw Error("Choose a .csv, .tsv or .xlsx file. Save older .xls files as .xlsx first.");
      let result;
      if (/\.xlsx$/i.test(file.name)) {
        const selecting = !!book;
        book ??= await Workbook.open(await file.arrayBuffer());
        if (token !== request) return;
        if (!selecting && book.sheets.length > 1) {
          notify();
          show("Choose a worksheet", '<p>DataMedic checks one sheet at a time. Row 1 should contain the headers.</p><select id="pick" aria-label="Choose a worksheet"></select><div class="actions"><button class="primary" id="confirmSheet">Check sheet</button></div>');
          book.sheets.forEach((s, i) => $("pick").add(new Option(s.name, i)));
          $("confirmSheet").onclick = () => {
            const selected = Number($("pick").value);
            $("dialog").close();
            read(file, book, selected);
          };
          return;
        }
        result = await book.sheet(index);
      } else {
        let text;
        try { text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); }
        catch { throw Error("Cannot decode this file. Save it as UTF-8 CSV or TSV."); }
        result = { data: Medic.parse(text, /\.tsv$/i.test(file.name) ? "\t" : undefined) };
      }
      if (token === request) load(result, { name: file.name, file, book, index });
    } catch (err) {
      if (token !== request) return;
      const message = err.constructor === Error ? err.message : "Cannot open this spreadsheet. Try exporting it as UTF-8 CSV.";
      notify(message + " Still showing " + previous.name + ".");
    }
  }
  $("sheet").onchange = () => read(source.file, source.book, Number($("sheet").value));
  $("open").onclick = () => $("file").click();
  $("file").onchange = () => {
    const file = $("file").files[0];
    $("file").value = "";
    read(file);
  };
  document.ondragover = event => {
    event.preventDefault();
    if (event.dataTransfer.types.includes("Files") && !$("dialog").open) $("drop").hidden = false;
  };
  document.ondragleave = event => { if (!event.relatedTarget) $("drop").hidden = true; };
  document.ondrop = event => {
    event.preventDefault();
    $("drop").hidden = true;
    if (!$("dialog").open) read(event.dataTransfer.files[0]);
  };

  function rowMap() {
    const n = data.rows.length, span = Math.ceil(n / 180);
    $("scale").textContent = span === 1 ? "1 square = 1 row" : "Up to " + count(span) + " rows per square";
    $("legend").innerHTML = Object.entries({ clear: "Clear", ...Medic.labels })
      .map(([key, label]) => `<span class="${key}">${label}</span>`).join("");
    const tiles = document.createDocumentFragment();
    for (let start = 0; start < n; start += span) {
      const end = Math.min(start + span, n);
      let kind = "clear", total = 0;
      for (let i = start; i < end; i++) {
        const flags = check.byRow.get(i);
        if (flags && !total) kind = flags[0].kind;
        if (flags) total += flags.length;
      }
      const label = (end === start + 1 ? "Row " + (start + 2) : `Rows ${start + 2}–${end + 1}`) +
        (total ? " · " + plural(total, "flag") + " · " + Medic.labels[kind] : " · Clear");
      const tile = document.createElement("button");
      tile.className = kind;
      tile.setAttribute("aria-label", label);
      tile.title = label;
      tile.tabIndex = start === 0 ? 0 : -1;
      tile.onclick = () => {
        switchView(total ? "flags" : "rows", [start, end]);
        focusTable();
      };
      tiles.append(tile);
    }
    $("tiles").replaceChildren(tiles);
  }
  $("tiles").onkeydown = event => {
    const buttons = Array.from($("tiles").children);
    const columns = getComputedStyle($("tiles")).gridTemplateColumns.split(" ").length;
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: columns, ArrowUp: -columns }[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = buttons[buttons.indexOf(event.target) + delta];
    if (!next) return;
    event.target.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  };
  function focusTable() {
    $("tabs").scrollIntoView({ block: "nearest" });
    $("scroll").focus({ preventScroll: true });
  }
  $("review").onclick = () => { switchView("flags"); focusTable(); };
  function switchView(next, rows = null) {
    view = next;
    range = rows;
    filter = "all";
    $("query").value = "";
    $("query").parentElement.hidden = view !== "rows";
    $("filters").hidden = view !== "flags";
    for (const b of $("tabs").children) b.setAttribute("aria-pressed", b.dataset.view === view);
    selectItems();
  }
  for (const b of $("tabs").children) b.onclick = () => switchView(b.dataset.view);
  $("clearRange").onclick = () => switchView(view);
  $("query").oninput = () => selectItems();

  function selectItems() {
    const within = r => !range || (r >= range[0] && r < range[1]);
    $("clearRange").hidden = !range;
    if (range) $("clearRange").textContent = "Rows " + (range[0] + 2) + "–" + (range[1] + 1) + "  ×";
    if (view === "flags") {
      const subset = check.flags.filter(f => within(f.r));
      const counts = { all: subset.length, missing: 0, duplicate: 0, format: 0, outlier: 0 };
      subset.forEach(f => counts[f.kind]++);
      $("filters").innerHTML = Object.entries(counts).map(([key, n]) =>
        `<button class="${key}" aria-pressed="${filter === key}">${Medic.labels[key] || "All"} ${count(n)}</button>`).join("");
      for (const button of $("filters").children) button.onclick = () => {
        filter = button.className;
        selectItems();
        $("filters").querySelector("[aria-pressed=true]").focus({ preventScroll: true });
      };
      items = filter === "all" ? subset : subset.filter(f => f.kind === filter);
    } else if (view === "columns") items = check.profiles;
    else {
      const q = $("query").value.toLowerCase();
      items = data.rows.map((_, r) => r).filter(r => within(r) && (!q || data.rows[r].some(v => v.toLowerCase().includes(q))));
    }
    page = 0;
    render();
  }
  const editButton = (r, c) => `<button class="edit" data-r="${r}" data-c="${c}" aria-label="Inspect row ${r + 2}${c < 0 ? "" : ", column " + (c + 1)}">${icon(edits.has(r + ":" + c) ? "check" : c < 0 ? "next" : "edit")}</button>`;
  function render() {
    const start = page * pageSize, list = items.slice(start, start + pageSize);
    let headings, lines;
    if (view === "flags") {
      headings = ["Row", "Finding", "Column", "Value", "Details", ""];
      lines = list.map(({ r, c, kind, reason }) => `<tr>
        <td>${r + 2}</td><td>${tag(kind)}</td>
        <td>${c === -1 ? "All columns" : field(data.names[c])}</td>
        <td>${c === -1 ? "—" : display(data.rows[r][c])}</td>
        <td class="reason">${esc(reason)}</td><td>${editButton(r, c)}</td></tr>`);
    } else if (view === "columns") {
      headings = ["#", "Column", "Inferred type", "Distinct", "Missing", "Cell flags"];
      lines = list.map((p, i) => `<tr><td>${start + i + 1}</td><td>${field(p.name)}</td><td>${p.type}</td>
        <td>${count(p.unique)}</td><td>${count(p.missing)}</td><td>${count(p.flags)}</td></tr>`);
    } else {
      headings = ["Row", "Inspect", ...data.names];
      lines = list.map(r => `<tr><td>${r + 2}</td><td>${editButton(r, -1)}</td>${data.rows[r].map(v =>
        "<td>" + display(v) + "</td>").join("")}</tr>`);
    }
    const empty = view === "flags" ? check.flags.length ? "No findings in this selection." : "All rows passed these checks." : "No matching rows.";
    $("results").className = view === "flags" ? "findings" : "";
    $("results").innerHTML = "<thead><tr>" + headings.map(h => "<th>" + field(h) + "</th>").join("") +
      "</tr></thead><tbody>" + (lines.join("") || `<tr><td class="empty" colspan="${headings.length}">${empty}</td></tr>`) + "</tbody>";
    $("scroll").scrollLeft = 0;
    $("prev").disabled = !page;
    $("next").disabled = start + list.length >= items.length;
    $("counter").textContent = (list.length ? count(start + 1) + "–" + count(start + list.length) + " of " : "") +
      plural(items.length, { flags: "finding", columns: "column", rows: "row" }[view]);
    $("current").textContent = (page + 1) + " / " + Math.max(1, Math.ceil(items.length / pageSize));
  }
  $("prev").onclick = () => { page--; render(); };
  $("next").onclick = () => { page++; render(); };

  function inspect(r, c) {
    if (c < 0) {
      show("Row " + (r + 2), `<p>Original values. Use the pencil to stage a correction.</p>
        <div class="scroll"><table><tbody>${data.rows[r].map((v, i) =>
        `<tr><td>${i + 1} · ${esc(data.names[i])}</td><td>${esc(v) || "—"}</td><td>${editButton(r, i)}</td></tr>`).join("")}</tbody></table></div>`);
      return;
    }
    const key = r + ":" + c, original = data.rows[r][c];
    const current = edits.get(key) ?? original;
    show("Edit row " + (r + 2) + " · Column " + (c + 1), `<h3>${esc(data.names[c])}</h3>
      <p>Original value &nbsp; <code>${esc(JSON.stringify(original))}</code></p>
      <label>New value<textarea id="replacement" maxlength="32767"></textarea></label>
      <p>This change will appear in your preview. The report and table continue to show the original.</p>
      <div class="actions"><button id="undo">Restore original</button><button id="stage" class="primary">Add to plan</button></div>`);
    $("replacement").value = current;
    $("replacement").focus();
    $("undo").onclick = () => { edits.delete(key); finishEdit(); };
    $("stage").onclick = () => {
      const value = $("replacement").value;
      if (value === original) edits.delete(key);
      else if (value !== current.replace(/\r\n?/g, "\n")) edits.set(key, value);
      finishEdit();
    };
  }
  function finishEdit() {
    $("dialog").close();
    explainPlan();
    render();
    $("preview").focus();
  }
  function onEdit(event) {
    const btn = event.target.closest("button.edit");
    if (btn) inspect(Number(btn.dataset.r), Number(btn.dataset.c));
  }
  $("results").onclick = onEdit;
  $("body").onclick = onEdit;

  function explainPlan() {
    $("manual").hidden = !edits.size;
    $("manual").textContent = plural(edits.size, "manual edit") + " staged";
    const totals = [check.padded, check.counts.duplicate, check.empty];
    controls.forEach((id, i) => {
      $(id).nextElementSibling.textContent = count(totals[i]);
      $(id).disabled = !totals[i] && !edits.size && !(id === "dedupe" && $("trim").checked);
      if ($(id).disabled) $(id).checked = false;
    });
    $("reset").disabled = !edits.size && !controls.some(id => $(id).checked);
  }
  function resetPlan() {
    edits.clear();
    controls.forEach(id => { $(id).checked = false; });
    explainPlan();
  }
  $("reset").onclick = () => { resetPlan(); render(); };
  $("options").onchange = explainPlan;

  $("preview").onclick = () => {
    const options = Object.fromEntries(controls.map(id => [id, $(id).checked]));
    const plan = Medic.plan(data, options, edits);
    const after = Medic.audit(plan.data);
    const n = plan.data.rows.length;
    let shown = 0;
    show("Preview changes", `<div class="stats">
      <div>Rows<strong>${count(data.rows.length)} → ${count(n)}</strong></div>
      <div>Findings<strong>${count(check.flags.length)} → ${count(after.flags.length)}</strong></div>
      <div>Rows without flags<strong>${$("rate").textContent} → ${clearRate(after, n)}</strong></div>
      </div><p>Edits and trimming run before row removal. Duplicate removal keeps the first match. Rows below refer to the original table.</p>
      ${plan.guarded ? `<p>CSV guard adds an apostrophe to ${plural(plan.guarded, "formula-like field")}.</p>` : ""}
      ${!n ? "<p>This plan would remove every data row. Change the selection before downloading.</p>" : ""}
      ${plan.changes.length ? `<h3>${plural(plan.changes.length, "change")}</h3><div class="scroll" tabindex="0">
      <table><thead><tr><th>Row</th><th>Column</th><th>Before</th><th>After</th><th>Rule</th></tr></thead>
      <tbody id="changes"></tbody></table></div><button id="more" class="text">Show more</button>` : "<p>No changes selected. You can still download a CSV copy.</p>"}
      <div class="actions"><button id="back">Back to plan</button><button id="afterJson" ${n ? "" : "disabled"}>Updated report (JSON)</button><button id="save" class="primary" ${n ? "" : "disabled"}>${icon("download")} Download CSV</button></div>`, true);
    function addRows() {
      const lines = plan.changes.slice(shown, shown + 50);
      $("changes").insertAdjacentHTML("beforeend", lines.map(({ r, c, from, to, reason }) =>
        `<tr><td>${r + 2}</td><td>${c === -1 ? "All" : esc(data.names[c])}</td><td>${esc(JSON.stringify(from))}</td>
          <td>${esc(JSON.stringify(to))}</td><td>${reason}</td></tr>`).join(""));
      shown += lines.length;
      $("more").hidden = shown >= plan.changes.length;
    }
    if (plan.changes.length) { addRows(); $("more").onclick = addRows; }
    $("back").onclick = () => $("dialog").close();
    $("afterJson").onclick = () => download(Reports.json(plan.data, after), "application/json", ".cleaned.report.json");
    $("save").onclick = () => download(Medic.csv(plan.data), "text/csv;charset=utf-8", ".cleaned.csv");
  };
  $("report").onclick = () => {
    show("Export original report", `<h3>Printable HTML</h3>
      <p>Summary, column profiles and up to 500 findings. Open the saved file to print or save as PDF.</p>
      <h3>Complete JSON</h3><p>Every finding with row and column numbers, plus summary counts.</p>
      <p>Both include column names and derived statistics. They omit raw data cells and staged edits. Review before sharing.</p>
      <div class="actions"><button id="json">Download JSON</button><button class="primary" id="html">${icon("download")} Download HTML</button></div>`);
    $("html").onclick = () => download(Reports.html(data, check), "text/html;charset=utf-8", ".report.html");
    $("json").onclick = () => download(Reports.json(data, check), "application/json", ".report.json");
  };
  $("guide").onclick = () => show("How it works", `<h3>1. Open a table</h3>
    <p>Use UTF-8 CSV (comma or semicolon), TSV or an unencrypted XLSX worksheet. The first row contains headers. Maximum 5 MiB, 50,000 rows, 256 columns and 150,000 data cells. Files are processed here in memory.</p>
    <h3>2. Inspect the flags</h3>
    <p>The percentage counts rows with no findings. Each square takes the color of the first finding in its group. Select it to inspect those rows. Use arrow keys to move between squares.</p>
    <p>Blanks include whitespace. Duplicates match every cell exactly. Formatting covers extra spaces and unusual numeric or date patterns. Outliers fall more than 1.5 interquartile ranges beyond the quartiles. Unusual values may be correct.</p>
    <h3>3. Choose changes</h3>
    <p>Edit individual cells using the pencil or open any row in Data preview. Option counts describe the original data. Preview runs your plan and checks the result again. Changing sheets or refreshing clears the plan.</p>
    <h3>4. Download a copy</h3>
    <p>CSV contains values only. Spreadsheet programs can reinterpret dates and leading zeros. Import identifier columns as text. Formula-like text is prefixed with an apostrophe. Export report always uses the original table.</p>`);
  sample();
})();
