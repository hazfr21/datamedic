"use strict";

const Reports = (() => {
  const { labels } = typeof module !== "undefined" ? require("./core.js") : Medic;
  function escape(value) {
    return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  }
  function clearRate(check, total) {
    if (!total) return "—";
    const rate = 100 * check.clear / total;
    return (rate > 99 && rate < 100 ? ">99" : rate > 0 && rate < 1 ? "<1" : Math.round(rate)) + "%";
  }
  function json(data, check) {
    return JSON.stringify({
      version: "1.0", generated: new Date().toISOString(), dataRows: data.rows.length,
      clearRows: check.clear, totals: check.counts, profiles: check.profiles,
      findings: check.flags.map(({ r, c, kind, reason }) => ({
        row: r + 2, column: c < 0 ? null : c + 1, kind, reason
      }))
    }, null, 2);
  }
  function html(data, check) {
    const cells = values => "<tr>" + values.map(v => "<td>" + escape(v) + "</td>").join("") + "</tr>";
    const profiles = check.profiles.map((p, c) =>
      cells([c + 1, p.name, p.type, p.unique, p.missing, p.flags])).join("");
    const counts = Object.entries(check.counts).map(([key, n]) =>
      "<li>" + labels[key] + " <strong>" + n + "</strong></li>").join("");
    const findings = check.flags.slice(0, 500).map(f =>
      cells([f.r + 2, f.c === -1 ? "All" : f.c + 1, labels[f.kind], f.reason])).join("");
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>DataMedic quality report</title>
<style>
body{margin:4% auto;padding:0 4%;max-width:920px;font:15px/1.55 system-ui;color:#183839}
h1{font-size:30px;letter-spacing:-1px}h2{margin-top:2em;font-size:19px}strong{color:#076b60}
table{border-collapse:collapse;width:100%;font-size:14px;text-align:left}
td,th{border-bottom:1px solid #d6e4df;padding:8px;overflow-wrap:anywhere}th{background:#edf6f2}
section{overflow:auto}ul{display:flex;gap:24px;flex-wrap:wrap;list-style:none;padding:0}
@media print{body{font-size:11pt;margin:0;padding:0}tr{break-inside:avoid}section{overflow:visible}}
</style></head><body><strong>DataMedic / Original data</strong>
<h1>Data quality report</h1>
<p>${new Date().toISOString().slice(0,10)} UTC · ${data.rows.length} rows · ${data.names.length} columns</p>
<h2>${escape(clearRate(check, data.rows.length))} of rows without flags</h2>
<p>${check.clear} rows passed all checks. One row can have several findings. Review flags before making changes.</p>
<ul>${counts}</ul>
<h2>Column profiles</h2><section><table><thead><tr><th>#</th><th>Field</th><th>Inferred type</th><th>Distinct</th><th>Missing</th><th>Flags</th></tr></thead><tbody>${profiles}</tbody></table></section>
<p>Distinct values exclude blanks and ignore surrounding spaces. Exact duplicate records count once per extra row, outside column totals.</p>
<h2>Findings (${check.flags.length})</h2>
<p>The header is row 1. Columns start at 1. The report omits raw cell values and the filename.</p>
${check.flags.length > 500 ? "<p>Showing the first 500 findings. Export JSON for all locations.</p>" : ""}
${findings ? '<section><table><thead><tr><th>Row</th><th>Column</th><th>Check</th><th>Reason</th></tr></thead><tbody>' + findings + '</tbody></table></section>' : "<p>No flags.</p>"}
<h2>How to interpret results</h2>
<p>Blanks include whitespace-only cells. Formatting checks look for padding, non-numeric entries in mostly numeric columns and unusual date patterns. Numeric outliers use 1.5 × IQR beyond the quartiles with at least five numbers and a nonzero spread. These are suggestions for review. Passing does not establish accuracy.</p>
</body></html>`;
  }
  return { escape, clearRate, html, json };
})();
if (typeof module !== "undefined") module.exports = Reports;
