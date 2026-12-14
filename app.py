
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Tái sử dụng logic chatbot hiện có
from chatbot import search_documents, generate_answer

app = FastAPI(title="ChatBoxAI API")

# Cho phép giao diện chạy bằng VS Code Live Server
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "http://127.0.0.1:5501",
        "http://localhost:5501",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class ChatRequest(BaseModel):
    question: str


@app.get("/")
def home():
    return {"message": "ChatBoxAI API is running"}


@app.post("/chat")
def chat(request: ChatRequest):
    question = request.question.strip()

    if not question:
        raise HTTPException(
            status_code=400,
            detail="Vui lòng nhập câu hỏi."
        )

    try:
        # Bước 1: Tìm tài liệu trong ChromaDB
        documents = search_documents(question)

        # Bước 2: Sinh câu trả lời bằng chatbot hiện tại
        answer = generate_answer(question, documents)

        # Bước 3: Trả kết quả về giao diện web
        if not isinstance(answer, str):
            answer = str(answer)

        return {"answer": answer}

    except Exception:
        # Chi tiết lỗi được giữ ở Terminal backend
        import logging
        logging.exception("Lỗi khi xử lý câu hỏi chatbot")

        raise HTTPException(
            status_code=500,
            detail="Chatbot gặp lỗi khi xử lý câu hỏi. "
                   "Vui lòng thử lại sau."
        )
