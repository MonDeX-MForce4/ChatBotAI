
from pathlib import Path
import json
from pypdf import PdfReader
import hashlib
from langchain_text_splitters import RecursiveCharacterTextSplitter

DATA_DIR = Path("Data")
OUTPUT_DIR = Path("processed_data")
OUTPUT_FILE = OUTPUT_DIR / "chunks.jsonl"

splitter = RecursiveCharacterTextSplitter(
    chunk_size=1000,
    chunk_overlap=150,
    length_function=len
)

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

pdf_files = sorted(
    path for path in DATA_DIR.rglob("*")
    if path.is_file() and path.suffix.lower() == ".pdf"
)

print("So file PDF:", len(pdf_files))

total_chunks = 0
empty_pages = 0
failed_files = 0

with OUTPUT_FILE.open("w", encoding="utf-8") as output:
    for file_index, pdf_file in enumerate(pdf_files, start=1):
        try:
            reader = PdfReader(str(pdf_file))

            for page_index, page in enumerate(reader.pages, start=1):
                text = page.extract_text() or ""

                if not text.strip():
                    empty_pages += 1
                    continue

                chunks = splitter.split_text(text)

                for chunk_index, chunk in enumerate(chunks, start=1):
                    record = {
                        "id": (
                                f"{hashlib.md5(pdf_file.name.encode('utf-8')).hexdigest()[:12]}"
                                f"_{page_index}_{chunk_index}"
                            ),
                        "text": chunk,
                        "source": pdf_file.name,
                        "category": pdf_file.parent.name,
                        "page": page_index
                    }

                    output.write(
                        json.dumps(record, ensure_ascii=False) + "\n"
                    )
                    total_chunks += 1

        except Exception as error:
            failed_files += 1
            print("Loi:", pdf_file, "|", error)

        if file_index % 10 == 0 or file_index == len(pdf_files):
            print(f"Da xu ly {file_index}/{len(pdf_files)} file")

print("\nHoan tat!")
print("Tong chunk:", total_chunks)
print("Trang khong co van ban:", empty_pages)
print("File gap loi:", failed_files)
print("Du lieu duoc luu tai:", OUTPUT_FILE)
