
import os
import json
import time
from pathlib import Path

import chromadb
from dotenv import load_dotenv
from langchain_google_genai import GoogleGenerativeAIEmbeddings

load_dotenv()

DATA_FILE = Path("processed_data/chunks.jsonl")
DB_DIR = "./chroma_db"
COLLECTION_NAME = "academic_pdf_all"
BATCH_SIZE = 5
MAX_RETRIES = 3

if not os.getenv("GOOGLE_API_KEY"):
    raise ValueError("Khong tim thay GOOGLE_API_KEY trong file .env")

with DATA_FILE.open("r", encoding="utf-8") as file:
    chunks = [json.loads(line) for line in file if line.strip()]

print("Tong chunk:", len(chunks))

client = chromadb.PersistentClient(path=DB_DIR)
collection = client.get_or_create_collection(
    name=COLLECTION_NAME,
    metadata={"hnsw:space": "cosine"}
)

embeddings_model = GoogleGenerativeAIEmbeddings(
    model="gemini-embedding-001",
    google_api_key=os.getenv("GOOGLE_API_KEY")
)

# Chi xu ly cac chunk chua duoc luu
existing_ids = set()
for start in range(0, collection.count(), 500):
    result = collection.get(
        limit=500,
        offset=start,
        include=[]
    )
    existing_ids.update(result["ids"])

pending = [item for item in chunks if item["id"] not in existing_ids]

print("Chunk da co:", len(existing_ids))
print("Chunk can xu ly:", len(pending))

for start in range(0, len(pending), BATCH_SIZE):
    batch = pending[start:start + BATCH_SIZE]
    documents = [item["text"] for item in batch]

    for attempt in range(1, MAX_RETRIES + 1):
        try:
            vectors = embeddings_model.embed_documents(documents)

            collection.upsert(
                ids=[item["id"] for item in batch],
                documents=documents,
                embeddings=vectors,
                metadatas=[
                    {
                        "source": item["source"],
                        "category": item["category"],
                        "page": item["page"]
                    }
                    for item in batch
                ]
            )

            print(
                f"Da luu {min(start + len(batch), len(pending))}"
                f"/{len(pending)} chunk moi"
            )
            break

        except Exception as error:
            print(f"Lan thu {attempt}/{MAX_RETRIES} that bai: {error}")

            if attempt == MAX_RETRIES:
                raise

            error_text = str(error)

            if "429" in error_text or "RESOURCE_EXHAUSTED" in error_text:
                wait_seconds = 80
                print(f"Da cham quota. Cho {wait_seconds} giay...")
            else:
                wait_seconds = 2 * attempt
                print(f"Cho {wait_seconds} giay roi thu lai...")

            time.sleep(wait_seconds)

print("\nHoan tat!")
print("Tong chunk trong ChromaDB:", collection.count())
