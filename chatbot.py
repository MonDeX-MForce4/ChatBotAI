
import os
import chromadb
from dotenv import load_dotenv
from langchain_google_genai import (
    GoogleGenerativeAIEmbeddings,
    ChatGoogleGenerativeAI,
)

# Doc bien moi truong tu file .env
load_dotenv()

# Cau hinh
DB_DIR = "./chroma_db"
COLLECTION_NAME = "academic_pdf_all"
EMBEDDING_MODEL = "gemini-embedding-001"
CHAT_MODEL = "gemini-3.1-flash-lite"

# Lay API key
api_key = os.getenv("GOOGLE_API_KEY")

if not api_key:
    raise ValueError(
        "Không tìm thấy GOOGLE_API_KEY trong file .env"
    )

# Khoi tao mo hinh embedding
embeddings_model = GoogleGenerativeAIEmbeddings(
    model=EMBEDDING_MODEL,
    google_api_key=api_key,
)

# Khoi tao mo hinh tao cau tra loi
chat_model = ChatGoogleGenerativeAI(
    model=CHAT_MODEL,
    google_api_key=api_key,
    temperature=0,
    max_output_tokens=2048,
)

# Ket noi ChromaDB
client = chromadb.PersistentClient(path=DB_DIR)
collection = client.get_collection(name=COLLECTION_NAME)

print("Đã kết nối Gemini và ChromaDB thành công.")
print("Tổng số chunk trong cơ sở dữ liệu:", collection.count())


def search_documents(question, top_k=6):
    # Chuyen cau hoi thanh vector
    query_vector = embeddings_model.embed_query(question)

    # Tim cac chunk gan voi cau hoi nhat
    results = collection.query(
        query_embeddings=[query_vector],
        n_results=top_k,
        include=["documents", "metadatas", "distances"],
    )

    documents = []

    if not results["documents"] or not results["documents"][0]:
        return documents

    for i, content in enumerate(results["documents"][0]):
        metadata = results["metadatas"][0][i]
        distance = results["distances"][0][i]

        documents.append({
            "content": content,
            "source": metadata.get("source", "Không rõ"),
            "page": metadata.get("page", "Không rõ"),
            "distance": distance,
        })

    return documents


def has_relevant_documents(documents, threshold=0.32):
    """
    ChromaDB đang sử dụng cosine distance:
    Giá trị càng nhỏ thì kết quả càng gần về ngữ nghĩa.
    Threshold 0.32 chỉ là ngưỡng thử nghiệm ban đầu.
    """
    if not documents:
        return False

    return any(
        doc["distance"] <= threshold
        for doc in documents
    )


def generate_answer(question, documents):
    if not has_relevant_documents(documents):
        return (
            "Xin lỗi, tôi không tìm thấy thông tin trong các tài liệu hiện có để trả lời câu hỏi này  "
        )

    context_parts = []

    for doc in documents:
        context_parts.append(
            f"[Nguồn: {doc['source']}, trang {doc['page']}]\n"
            f"{doc['content']}"
        )

    context = "\n\n".join(context_parts)

    prompt = f"""
Bạn là chatbot tư vấn tuyển sinh đại học.

Hãy trả lời câu hỏi chỉ dựa trên nội dung tài liệu được cung cấp.

Quy tắc:
1. Không sử dụng kiến thức bên ngoài tài liệu.
2. Không tự suy đoán hoặc bịa thông tin.
3. Nếu tài liệu chỉ hỗ trợ một phần câu hỏi, hãy trả lời phần có căn cứ
   và nêu rõ phần thông tin còn thiếu.
4. Nếu tài liệu không có thông tin cần thiết, hãy nói rõ điều đó.
5. Dẫn nguồn bằng tên file và số trang cho các thông tin được trả lời.
6. Trả lời bằng tiếng Việt, rõ ràng, dễ hiểu và đi thẳng vào câu hỏi.
7. Sử dụng Markdown đơn giản để trình bày câu trả lời dễ đọc.
8. Khi liệt kê nhiều ý, mỗi ý nằm trên một dòng riêng.
9. Sử dụng dấu gạch đầu dòng hoặc danh sách đánh số khi phù hợp.
10. Có thể sử dụng tiêu đề ngắn hoặc chữ in đậm để phân chia nội dung
    khi câu trả lời dài.
11. Không viết toàn bộ câu trả lời thành một đoạn văn quá dài.
12. Giữ nguyên tên file và số trang khi dẫn nguồn.
13. Không lặp lại thông tin không cần thiết
14. Khi câu hỏi yêu cầu liệt kê, tổng hợp hoặc trình bày các nội dung
    có liên quan, hãy cố gắng trình bày đầy đủ các ý có căn cứ trong
    tài liệu được cung cấp, không tự ý bỏ sót các ý quan trọng.
15. Không tự ý kết thúc câu trả lời khi nội dung vẫn còn các ý liên quan
    có căn cứ trong tài liệu. Nếu không thể trình bày đầy đủ do giới hạn
    nội dung đầu vào hoặc đầu ra, hãy nêu rõ phần chưa được trình bày.

TÀI LIỆU TRUY XUẤT:
{context}

CÂU HỎI:
{question}
"""

    response = chat_model.invoke(prompt)
    content = response.content

    if isinstance(content, str):
        answer = content
    elif isinstance(content, list):
        texts = []

        for item in content:
            if isinstance(item, dict) and item.get("type") == "text":
                text_content = item.get("text")

                if isinstance(text_content, str):
                    texts.append(text_content)

        answer = "\n".join(texts)
    else:
        answer = str(content)

    # Gemini may stop because the configured output-token limit was reached.
    finish_reason = str(
        response.response_metadata.get("finish_reason", "")
    ).upper()
    if "MAX_TOKENS" in finish_reason or "MAX OUTPUT TOKENS" in finish_reason:
        answer += (
            "\n\n_Lưu ý: Câu trả lời có thể chưa đầy đủ vì đã chạm giới hạn "
            "độ dài phản hồi. Bạn có thể yêu cầu tôi tiếp tục phần còn lại._"
        )

    return answer


if __name__ == "__main__":
    print("\n===== CHATBOT TƯ VẤN TUYỂN SINH ĐẠI HỌC =====")
    print("Nhập 'thoát' để kết thúc.\n")

    while True:
        question = input("Nhập câu hỏi học vụ của bạn: ").strip()

        if question.lower() in ["thoát", "exit", "quit"]:
            print("Chatbot: Tạm biệt, không hẹn gặp lại")
            break

        if not question:
            continue

        try:
            print("\nĐang tìm kiếm tài liệu...")
            documents = search_documents(question)

            print("Đang tạo câu trả lời...")
            answer = generate_answer(question, documents)

            print("\nChatbot:")
            print(answer)
            print()

        except Exception as e:
            print("\nĐã xảy ra lỗi:", e)
            print("Bạn có thể thử lại câu hỏi.\n")
