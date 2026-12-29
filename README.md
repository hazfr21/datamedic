# DataMedic

[**Open the app**](https://hazfr21.github.io/datamedic/) · [Try the sample CSV](examples/store_orders.csv) · [Compare reports in Python](tools/compare.py) · [![Checks](https://github.com/hazfr21/datamedic/actions/workflows/checks.yml/badge.svg)](https://github.com/hazfr21/datamedic/actions/workflows/checks.yml)

Eight browser tools for cleaning, checking and converting spreadsheets. Choose one job, select a file, review the result and download a copy. Your file stays on your device.

| Clean up | Analyze | Convert |
| --- | --- | --- |
| [Remove duplicates](https://hazfr21.github.io/datamedic/#duplicates) | [Check spreadsheet](https://hazfr21.github.io/datamedic/#check) | [Excel to CSV](https://hazfr21.github.io/datamedic/#csv) |
| [Fill missing cells](https://hazfr21.github.io/datamedic/#fill) | [Find outliers](https://hazfr21.github.io/datamedic/#outliers) | [CSV to Excel](https://hazfr21.github.io/datamedic/#excel) |
| [Trim spaces](https://hazfr21.github.io/datamedic/#spaces) | | |
| [Remove empty rows](https://hazfr21.github.io/datamedic/#blank) | | |

Each tool offers a sample file. **Full check** opens the original table in the inspector. The quick tools preview just the requested change, and **Find outliers** exports only the flagged rows. To combine multiple changes, use **Check spreadsheet**.

[![The sample audit shows 151 clear rows out of 180. The map locates nine blanks, six duplicates, ten formatting issues and four outliers.](docs/sample-audit.svg)](https://hazfr21.github.io/datamedic/)

## Try it in one minute

1. Choose **Try a sample** on the homepage to open a full report for 180 fictional orders. Choose **Outlier** to inspect row 13. Its RM 912 total could be a genuine large order. Leave it in place.
2. Select **Trim whitespace** and **Remove duplicates**. Open **Preview changes** to see every removal and cell edit.
3. Download the CSV and the updated JSON report. Use **Export report** on the dashboard for the original JSON or a printable HTML summary.

| Sample result | Original | After these two rules |
| --- | ---: | ---: |
| Data rows | 180 | 174 |
| Rows without flags | 151 (83.89%) | 158 (90.80%) |
| Missing cells | 9 | 9 |
| Duplicate rows | 6 | 0 |
| Formatting findings | 10 | 3 |
| Numeric outliers | 4 | 4 |
| **Total findings** | **29** | **16** |

The remaining three formatting findings are dates. Review their intended meaning before changing the day or month. A higher percentage alone cannot establish that the data is accurate.

## Check your own spreadsheet

For a full report, choose **Open file** or drag a file onto the homepage. For workbooks, select one sheet. The first row is the header. Each row number refers to a logical spreadsheet record, even if a quoted CSV cell spans multiple lines.

- **Findings** lists locations, values and reasons. Open **Row map** and select a square to filter by row group. Use arrow keys and Enter to navigate the map.
- **Columns** shows inferred types, distinct nonblank values and cell findings. Whole-row duplicates count separately.
- **Data preview** searches original cells, including rows without findings. Open a row to stage a correction.
- **Cleanup plan** applies manual edits, optional whitespace trimming, optional blank-row removal and optional exact deduplication, in that order. The first matching row survives. Every option starts off.

The browser holds the active table in memory. Nothing in the app sends spreadsheet contents to a server or stores them in browser storage. Changing sheets or refreshing clears the plan. For offline use, download and extract this repository, then open `index.html` in a recent browser. No build step or account is required.

## How the audit works

| Check | Rule |
| --- | --- |
| Missing | Empty or whitespace-only cells. Literal values such as `NA`, `null` and `0` remain data. |
| Duplicate | Exact, case-sensitive match across every field, counting occurrences after the first. |
| Formatting | Surrounding whitespace, exceptions in a column with at least three numbers and 80% numeric coverage, or a different date pattern from a strict majority of at least two values. Date checks compare shapes only. |
| Outlier | Beyond Q1 − 1.5 × IQR or Q3 + 1.5 × IQR. Quartiles use linear interpolation. Requires a mostly numeric column, at least five numbers and positive IQR. Common identifier headers and leading-zero codes suppress numeric checks. |

The score divides rows with **zero findings** by all data rows. One cell can have several findings. A square takes the color of the first finding in its group. Cleaning runs the same checks again, so an edit can reveal additional issues.

## Compare reports in Python

Python 3.10+ can compare two JSON exports with the same ordered column names. The command uses only the standard library. It checks report totals and row references, then prints changes in counts and the percentage of clear rows.

```sh
python tools/compare.py store_orders.report.json store_orders.cleaned.report.json
```

Add `--fail-on-drop` to return exit code 1 if the clear-row fraction falls. Invalid or incompatible reports return 2. Otherwise the command returns 0. A row-count change triggers a warning because removing records can change the denominator. The comparison covers aggregate counts, without matching individual records across versions.

## File formats and limits

- UTF-8 CSV with comma or semicolon delimiters, TSV and unencrypted XLSX. CSV records must have a consistent field count. Quote delimiters and embedded newlines. Decimal points are supported for numeric inference.
- Up to 5 MiB per file, 50,000 data rows, 256 columns, 150,000 data cells and 32,767 characters per input cell. The workbook reader also limits expanded XML parts and cell text to 12 MiB each and rejects excessive XML structure.
- XLSX support covers ordinary rectangular tables, shared or inline strings, common date formats, booleans and cached formula results. It requires browser support for raw DEFLATE. Formulas never run. Missing cached values appear blank. Formatted display values, merged headers, charts and macros are outside the reader's scope.
- **CSV to Excel** outputs an uncompressed XLSX with one worksheet, a frozen header and filters. Cells are explicitly stored as text to preserve codes and avoid running formulas. Convert numeric columns to numbers in Excel before doing arithmetic. The exported workbook can exceed the input size limit.
- CSV export contains values only. Formula-like text receives a leading apostrophe, shown in the preview. Spreadsheet programs can reinterpret dates and identifiers. Import codes as text when leading zeros matter.
- HTML includes up to 500 findings. JSON includes all locations. Both omit raw data cells, but headers, inferred statistics and download names can reveal context. Review before sharing.

## Development

[Audit and transformations](src/core.js) · [Workbook reader and writer](src/xlsx.js) · [Tool previews](src/tools.js) · [Reports](src/reports.js) · [Browser interface](src/app.js) · [Python comparator](tools/compare.py)

Run the analysis tests with Node.js 24 and the integration tests with Python 3.10+. Use an isolated Python environment for the optional workbook writers.

```sh
node --test tests/core.test.cjs
python tests/test_compare.py
python -m pip install openpyxl==3.1.5 XlsxWriter==3.2.9
python tests/workbooks.py
npm install --no-save --no-package-lock --ignore-scripts playwright-core@1.62.1
CHROME_PATH="$(command -v google-chrome)" node tests/browser.cjs
```

For other platforms set `CHROME_PATH` to a locally installed Chrome or Chromium executable. Set `PYTHON` to your Python executable if it is not `python3`. The [checks workflow](.github/workflows/checks.yml) creates two workbooks with independent writers, opens them in a browser, checks downloads and tests narrow screens. When reporting an issue, include a small invented example and the expected result. Keep private data out of GitHub.
