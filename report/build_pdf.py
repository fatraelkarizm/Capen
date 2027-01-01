"""Print report/cover.html and report/body.html to PDF with Microsoft Edge and join them.

Run from the project folder: python report/build_pdf.py
Output: report/CPC351_Group24_Project.pdf
"""
import subprocess
from pathlib import Path

from io import BytesIO

from pypdf import PdfReader, PdfWriter
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

HERE = Path(__file__).resolve().parent
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"


def to_pdf(html, pdf):
    subprocess.run([EDGE, "--headless", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={pdf}", html.as_uri()], check=True, capture_output=True)


parts = []
for name in ("cover", "body"):
    out = HERE / f"_{name}.pdf"
    to_pdf(HERE / f"{name}.html", out)
    parts.append(out)

# Footer as in the Group 24 Assignment 02 report: "Page | n" on the left,
# course and group on the right. The cover has no footer; numbering starts at 1.
pdfmetrics.registerFont(TTFont("Calibri", r"C:\Windows\Fonts\calibri.ttf"))


def footer(n, width, height):
    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=(width, height))
    c.setFont("Calibri", 9)
    c.drawString(72, 40, f"Page | {n}")
    c.drawRightString(width - 72, 50, "CPC351/CPC351W Principles of Data Analytics (Project)")
    c.drawRightString(width - 72, 39, "Group 24  |  S1-2026/2027")
    c.save()
    buf.seek(0)
    return PdfReader(buf).pages[0]


w = PdfWriter()
w.append(str(parts[0]))
for i, page in enumerate(PdfReader(str(parts[1])).pages, start=1):
    page = w.add_page(page)          # attach to the writer first, then stamp
    box = page.mediabox
    page.merge_page(footer(i, float(box.width), float(box.height)))
final = HERE / "CPC351_Group24_Project.pdf"
w.write(str(final))
for p in parts:
    p.unlink()
print(final, len(w.pages), "pages")
