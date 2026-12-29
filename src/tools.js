"use strict";

// Each tool has its own file types, primary action and preview. The audit uses
// the full inspector. The other tools return one focused, paginated table.
const Tools = (() => {
  const catalog = {
    check: {
      title: "Check spreadsheet", group: "analyze",
      description: "Find missing values, duplicates and unusual data in one report."
    },
    duplicates: {
      title: "Remove duplicates", group: "clean",
      description: "Keep the first copy of each row and remove exact matches.",
      rule: "dedupe"
    },
    fill: {
      title: "Fill missing cells", group: "clean",
      description: "Replace blank cells with a value you choose, one column at a time."
    },
    spaces: {
      title: "Trim spaces", group: "clean",
      description: "Remove extra spaces at the start and end of each value.",
      rule: "trim"
    },
    blank: {
      title: "Remove empty rows", group: "clean",
      description: "Remove rows that contain only blanks or spaces.",
      rule: "empty"
    },
    outliers: {
      title: "Find outliers", group: "analyze",
      description: "Review rows with unusually high or low numbers."
    },
    csv: {
      title: "Excel to CSV", group: "convert", accept: ".xlsx",
      description: "Save a worksheet from your Excel file as a CSV."
    },
    excel: {
      title: "CSV to Excel", group: "convert", accept: ".csv,.tsv",
      description: "Turn a CSV or TSV file into an Excel workbook with filters."
    }
  };
  const art = id => `<svg class="art" aria-hidden="true"><use href="#${id}"/></svg>`;
  const iconId = id => "tool-" + id;
  function draw() {
    const catalogNode = document.getElementById("catalog");
    for (const [id, tool] of Object.entries(catalog)) {
      const card = document.createElement("a");
      card.className = "tool";
      card.href = "#" + id;
      card.dataset.category = tool.group;
      card.innerHTML = `${art(iconId(id))}
        <strong>${tool.title}</strong><span>${tool.description}</span>
        <svg class="icon" aria-hidden="true"><use href="#i-arrow"/></svg>`;
      catalogNode.append(card);
    }
    const buttons = document.querySelectorAll("[data-group]");
    for (const button of buttons) button.onclick = () => {
      const group = button.dataset.group;
      buttons.forEach(b => b.setAttribute("aria-pressed", b === button));
      for (const item of catalogNode.children) {
        item.hidden = group !== "all" && group !== item.dataset.category;
      }
    };
  }

  function prepare(id, data, check, choice = null) {
    const tool = catalog[id];
    const number = (n, singular, plural = singular + "s") =>
      n.toLocaleString("en-US") + " " + (n === 1 ? singular : plural);
    const lines = (source, title, hint, suffix) => ({
      title, hint, suffix, columns: ["Row", ...source.header], length: source.rows.length,
      at: i => [i + 2, ...source.rows[i]]
    });
    if (id === "excel") {
      return {
        ...lines(data, "Your workbook is ready", "All cells are saved as text to preserve codes and leading zeros.", ".xlsx"),
        output: data, label: "Download Excel"
      };
    }
    if (id === "csv") {
      const plan = Medic.plan(data, {});
      return {
        ...lines(plan.data, "Your CSV is ready", "Only values in this worksheet will be saved. Formatting and formulas are left out.", ".csv"),
        ...asCSV(plan)
      };
    }
    if (id === "outliers") {
      const flags = check.flags.filter(f => f.kind === "outlier");
      const indices = Array.from(new Set(flags.map(f => f.r)));
      const plan = Medic.plan({ ...data, rows: indices.map(i => data.rows[i]) }, {});
      return {
        ...asCSV(plan), label: "Download flagged rows", suffix: ".outliers.csv",
        title: flags.length ? number(flags.length, "outlier") + " in " + number(indices.length, "row") : "No outliers found",
        hint: flags.length ? "Export the original rows for review. Unusual values may be correct." :
          "This check needs at least five numbers and a nonzero interquartile range in a numeric column.",
        columns: ["Row", "Column", "Value", "Expected range"],
        length: flags.length,
        at: i => {
          const f = flags[i];
          return [f.r + 2, data.names[f.c], data.rows[f.r][f.c], f.reason.replace("Outside ", "")];
        }
      };
    }

    const edits = new Map();
    const blankCells = id === "fill" ? check.flags.filter(f =>
      f.kind === "missing" && (choice === null || f.c === choice.column)) : [];
    if (id === "fill" && !choice?.value.trim()) {
      return {
        title: blankCells.length ? number(blankCells.length, "blank cell") : "No blank cells found",
        hint: blankCells.length ? "Choose a column, enter a replacement and preview it before saving." : "Every cell already has a value.",
        columns: ["Row", "Column", "Current value"], length: blankCells.length,
        at: i => [blankCells[i].r + 2, data.names[blankCells[i].c], "Blank"]
      };
    }
    if (id === "fill") {
      for (const { r, c } of blankCells) edits.set(r + ":" + c, choice.value);
    }
    const plan = Medic.plan(data, tool.rule ? { [tool.rule]: true } : {}, edits);
    const changes = plan.changes;
    const removed = data.rows.length - plan.data.rows.length;
    const rowTool = id === "duplicates" || id === "blank";
    const targets = rowTool ? removed : id === "fill" ? edits.size : check.padded;
    const names = { duplicates: "duplicate row", blank: "empty row", spaces: "cell to trim", fill: "cell to fill" };
    let title = number(targets, names[id], { spaces: "cells to trim", fill: "cells to fill" }[id]);
    if (!targets) title = "No changes needed";
    let hint = rowTool ? number(plan.data.rows.length, "row") + " will remain. " +
      (id === "duplicates" ? "The first copy of each row stays in the file." : "Only completely blank rows are removed.") :
      "Compare the original and replacement values below. Quotes show where each value begins and ends.";
    if (!targets) hint = "Your file already passes this check. You can run a full check or choose another tool.";
    if (!plan.data.rows.length) hint = "Every row is empty. This would leave only headers, so no file will be exported.";
    if (rowTool && !plan.guarded) {
      const duplicate = id === "duplicates";
      return {
        ...asCSV(plan), title, hint, suffix: ".cleaned.csv",
        length: changes.length,
        columns: duplicate ? ["Remove row", "Keep row", "Row preview"] : ["Remove row", "Reason"],
        at: i => {
          const { r, from } = changes[i];
          if (!duplicate) return [r + 2, "All cells are blank"];
          const preview = data.rows[r].filter(v => v.trim()).slice(0, 4).join(" · ");
          return [r + 2, from.replace("Matches row ", ""), preview || "Blank row"];
        }
      };
    }
    return {
      ...asCSV(plan), title, hint, suffix: ".cleaned.csv",
      length: changes.length,
      columns: ["Row", "Column", "Before", "After", "Rule"],
      at: i => {
        const x = changes[i];
        return [x.r + 2, x.c < 0 ? "Whole row" : data.names[x.c],
          x.c < 0 ? x.from : JSON.stringify(x.from), x.c < 0 ? x.to : JSON.stringify(x.to),
          x.reason === "Edit" ? "Fill" : x.reason];
      }
    };
  }

  function asCSV(plan) {
    return { output: plan.data, label: "Download CSV", guarded: plan.guarded };
  }

  return { catalog, draw, prepare, image: id => art(iconId(id)) };
})();
