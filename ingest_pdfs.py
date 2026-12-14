
from pathlib import Path
from pypdf import PdfReader

DATA_DIR = Path("Data")

pdf_files = sorted(
    path for path in DATA_DIR.rglob("*")
    if path.is_file() and path.suffix.lower() == ".pdf"
)

print("So file PDF tim thay:", len(pdf_files))

if not pdf_files:
    print("Khong tim thay PDF. Hay kiem tra thu muc Data.")
    raise SystemExit(1)

print("\n5 file dau tien:")

for pdf_file in pdf_files[:5]:
    print("-", pdf_file.relative_to(DATA_DIR))

print("\nKiem tra doc PDF:")

success = 0
failed = 0

for pdf_file in pdf_files:
    try:
        reader = PdfReader(str(pdf_file))
        if len(reader.pages) > 0:
            success += 1
        else:
            failed += 1
            print("PDF khong co trang:", pdf_file)
    except Exception as e:
        failed += 1
        print("Loi doc PDF:", pdf_file, "|", e)

print("\nTong ket:")
print("Doc duoc:", success)
print("Can kiem tra:", failed)
