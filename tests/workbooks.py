"""Create fictional workbooks with two independent Excel writers for browser tests."""

from datetime import datetime
from pathlib import Path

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


if __name__ == "__main__":
    shared_strings()
    inline_strings()
