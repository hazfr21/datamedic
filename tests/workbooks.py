"""Create fictional workbooks with two independent Excel writers for browser tests."""

from datetime import datetime
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import openpyxl
import xlsxwriter

OUTPUT = Path(__file__).parent
HEADERS = ["Code", "City", "Day", "Paid", "Total"]


def shared_strings() -> None:
    with xlsxwriter.Workbook(OUTPUT / "orders.xlsx", {"date_1904": True}) as book:
        book.add_worksheet("Empty")
        sheet = book.add_worksheet("Sales")
        date_style = book.add_format({"num_format": "yyyy-mm-dd"})
        sheet.write_row(0, 0, HEADERS)
        sheet.write_row(1, 0, ["0012", "Melaka"])
        sheet.write_datetime(1, 2, datetime(2026, 7, 13), date_style)
        sheet.write_boolean(1, 3, True)
        sheet.write_formula(1, 4, "=6*7", None, 42)
        sheet.write_string(3, 0, "Line 1\r\nLine 2 _x000D_")
        sheet.write_string(3, 1, "Penang")


def inline_strings() -> None:
    book = openpyxl.Workbook()
    sheet = book.active
    sheet.append(HEADERS)
    sheet.append(["0001", "Kuching", datetime(2024, 2, 29), False, "=3+3"])
    book.save(OUTPUT / "inline.xlsx")


def markup_cases() -> None:
    workbook = ('<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                '<sheets><sheet name="Data" r:id="r1"/></sheets></workbook>')
    relationships = ('<Relationships><Relationship Id="r1" '
                     'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
                     'Target="worksheets/sheet1.xml"/></Relationships>')
    sheet = ('<worksheet><sheetData><row><c r="A1" t="inlineStr"><is><t>Header</t></is></c></row>'
             '<row><c r="A2" t="inlineStr"><is><t>Value</t></is></c></row></sheetData></worksheet>')
    def write_case(name: str, book: str = workbook, shared: bytes | None = None,
                   styles: bytes | None = None) -> None:
        with ZipFile(OUTPUT / name, "w", ZIP_DEFLATED, compresslevel=9) as archive:
            archive.writestr("xl/workbook.xml", book)
            archive.writestr("xl/_rels/workbook.xml.rels", relationships)
            archive.writestr("xl/worksheets/sheet1.xml", sheet)
            if shared is not None:
                archive.writestr("xl/sharedStrings.xml", shared)
            if styles is not None:
                archive.writestr("xl/styles.xml", styles)

    literal = (b"<sst><!--" + b"<si>" * 200_000 + b"--><?p " + b"<si>" * 200_000 + b"?>" +
               b"<si><t><![CDATA[<si><si><si><si>v]]></t></si>" * 75_001 + b"</sst>")
    for name, shared, styles in (
        ("xml-flood.xlsx", b"<sst>" + b"<si/>" * 2_400_000 + b"</sst>", None),
        ("xml-prefix-flood.xlsx", '<sst xmlns:é="urn:x">'.encode() + '<é:si/>'.encode() * 400_000 + b"</sst>", None),
        ("xml-split-flood.xlsx", b"<sst>" + b"<si/>" * 1_000 + b"</sst>",
         b"<styleSheet>" + b"<x/>" * 1_249_000 + b"</styleSheet>"),
        ("xml-literal-markers.xlsx", literal, None),
    ):
        write_case(name, shared=shared, styles=styles)

    attributes = "".join(f' a{n}=""' for n in range(900_000))
    write_case("xml-attribute-flood.xlsx", book=workbook.replace("><sheets>", attributes + "><sheets>", 1))
    node = '<x a="" b="" c="" d="" e="" f="" g="" h="" i="" j=""/>'
    write_case("xml-attribute-spread.xlsx", book=workbook.replace("<sheets>", node * 90_000 + "<sheets>", 1))
    combined = '<x a=""/>' * 500_000 + '<x/>' * 500_000
    write_case("xml-combined-flood.xlsx", book=workbook.replace("<sheets>", combined + "<sheets>", 1))
    value = ' marker="' + "=" * 600_000 + '>ok" other=\'x=>y\''
    write_case("xml-attribute-value.xlsx", book=workbook.replace("><sheets>", value + "><sheets>", 1))


def rich_text_limit() -> None:
    workbook = ('<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                '<sheets><sheet name="Data" r:id="r1"/></sheets></workbook>')
    relationships = ('<Relationships><Relationship Id="r1" '
                     'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
                     'Target="worksheets/sheet1.xml"/></Relationships>')
    rows = ["<worksheet><sheetData>"]
    for row in range(1, 41_668):
        cells = "".join(
            f'<c r="{col}{row}" t="inlineStr"><is><r><t>A</t></r><r><t>B</t></r><r><t>C</t></r></is></c>'
            for col in "ABC"
        )
        rows.append(f'<row r="{row}">{cells}</row>')
    rows.append("</sheetData></worksheet>")
    with ZipFile(OUTPUT / "rich-text-limit.xlsx", "w", ZIP_DEFLATED, compresslevel=9) as archive:
        archive.writestr("xl/workbook.xml", workbook)
        archive.writestr("xl/_rels/workbook.xml.rels", relationships)
        archive.writestr("xl/worksheets/sheet1.xml", "".join(rows))


def attribute_limit() -> None:
    workbook = ('<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                '<sheets><sheet name="Data" r:id="r1"/></sheets></workbook>')
    relationships = ('<Relationships><Relationship Id="r1" '
                     'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
                     'Target="worksheets/sheet1.xml"/></Relationships>')
    rows = ["<worksheet><sheetData>"]
    for row in range(1, 50_002):
        cells = "".join(f'<c r="{col}{row}" t="s" s="0"><v>0</v></c>' for col in "ABC")
        rows.append(f'<row r="{row}">{cells}</row>')
    rows.append("</sheetData></worksheet>")
    with ZipFile(OUTPUT / "attribute-limit.xlsx", "w", ZIP_DEFLATED, compresslevel=9) as archive:
        archive.writestr("xl/workbook.xml", workbook)
        archive.writestr("xl/_rels/workbook.xml.rels", relationships)
        archive.writestr("xl/sharedStrings.xml", "<sst><si><t>x</t></si></sst>")
        archive.writestr("xl/styles.xml", '<styleSheet><cellXfs><xf numFmtId="0"/></cellXfs></styleSheet>')
        archive.writestr("xl/worksheets/sheet1.xml", "".join(rows))


if __name__ == "__main__":
    shared_strings()
    inline_strings()
    markup_cases()
    rich_text_limit()
    attribute_limit()
