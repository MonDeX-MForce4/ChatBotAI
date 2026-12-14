import { auth } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js";
import {
    hasCompletedMigration,
    migrateLocalConversations,
    loadConversationsFromFirestore,
    saveConversationToFirestore,
    saveMessageToFirestore,
    deleteConversationFromFirestore,
    getMigrationKey
} from "./firestore-service.js";

let currentUser = null;
let chatInitialized = false;

function getConversationStorageKey() {
    return `chat_conversations_v2_${currentUser.uid}`;
}

const WELCOME_TITLE = "Hôm nay bạn muốn hỏi gì?";
const WELCOME_SUBTITLE =
    "Hỗ trợ tư vấn tuyển sinh đại học";

// LV1: Câu hỏi gợi ý được khai báo cố định trong mã nguồn.
const SUGGESTED_QUESTION = "Khối lượng học tập của chương trình đào tạo";

const messagesEl = document.getElementById("messages");
const form = document.getElementById("chatForm");
const input = document.getElementById("userInput");
const sendBtn = document.getElementById("sendBtn");

const themeBtn = document.getElementById("themeBtn");
const paletteBtn = document.getElementById("paletteBtn");
const palettePopover = document.getElementById("palettePopover");
const paletteGrid = document.getElementById("paletteGrid");

const CHAT_PALETTES = {
    teal:   { primary: "#0D9488", dark: "#0F766E", soft: "#CCFBF1", darkSoft: "#183B39", darkAccent: "#5EEAD4", darkBubble: "#0F766E" },
    blue:   { primary: "#3B82F6", dark: "#2563EB", soft: "#DBEAFE", darkSoft: "#1E3A5F", darkAccent: "#93C5FD", darkBubble: "#1D4ED8" },
    purple: { primary: "#8B5CF6", dark: "#7C3AED", soft: "#EDE9FE", darkSoft: "#38265F", darkAccent: "#C4B5FD", darkBubble: "#6D28D9" },
    pink:   { primary: "#EC4899", dark: "#DB2777", soft: "#FCE7F3", darkSoft: "#54213E", darkAccent: "#F9A8D4", darkBubble: "#BE185D" },
    orange: { primary: "#F97316", dark: "#EA580C", soft: "#FFEDD5", darkSoft: "#512D1B", darkAccent: "#FDBA74", darkBubble: "#C2410C" },
    red:    { primary: "#EF4444", dark: "#DC2626", soft: "#FEE2E2", darkSoft: "#512323", darkAccent: "#FCA5A5", darkBubble: "#B91C1C" },
    green:  { primary: "#16A34A", dark: "#15803D", soft: "#DCFCE7", darkSoft: "#1C402B", darkAccent: "#86EFAC", darkBubble: "#166534" },
    yellow: { primary: "#CA8A04", dark: "#A16207", soft: "#FEF9C3", darkSoft: "#493B19", darkAccent: "#FDE68A", darkBubble: "#854D0E" },
    gray:   { primary: "#64748B", dark: "#475569", soft: "#E2E8F0", darkSoft: "#303B4A", darkAccent: "#CBD5E1", darkBubble: "#475569" },
    white:  { primary: "#FFFFFF", dark: "#E5E7EB", soft: "#F1F5F9", darkSoft: "#3F3F46", darkAccent: "#FFFFFF", darkBubble: "#FFFFFF", text: "#1F2937" }
};

function applyChatPalette(name) {
    const key = CHAT_PALETTES[name] ? name : "teal";
    const palette = CHAT_PALETTES[key];
    const darkMode = document.body.classList.contains("dark");
    const values = {
        "--primary": darkMode ? palette.darkAccent : palette.primary,
        "--primary-dark": darkMode ? palette.darkAccent : palette.dark,
        "--primary-soft": darkMode ? palette.darkSoft : palette.soft,
        "--user-bubble": darkMode ? palette.darkBubble : palette.primary,
        "--bot-bubble": darkMode ? "#2B2B30" : "#F4F7F7",
        "--user-text": palette.text || "#FFFFFF"
    };
    Object.entries(values).forEach(([variable, value]) => {
        document.documentElement.style.setProperty(variable, value);
        document.body.style.setProperty(variable, value);
    });
    document.documentElement.dataset.palette = key;
    if (paletteGrid) {
        paletteGrid.querySelectorAll("[data-palette]").forEach(button => {
            const active = button.dataset.palette === key;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });
    }
    try { localStorage.setItem("chat_palette", key); }
    catch (error) { console.warn("Không thể lưu màu giao diện:", error); }
}

function refreshChatPalette() {
    let saved = "teal";
    try { saved = localStorage.getItem("chat_palette") || "teal"; } catch (_) {}
    applyChatPalette(saved);
}

if (paletteBtn && palettePopover) {
    paletteBtn.addEventListener("click", () => {
        const opening = palettePopover.hidden;
        palettePopover.hidden = !opening;
        paletteBtn.setAttribute("aria-expanded", String(opening));
    });
    paletteGrid?.addEventListener("click", event => {
        const choice = event.target.closest("[data-palette]");
        if (!choice) return;
        applyChatPalette(choice.dataset.palette);
        palettePopover.hidden = true;
        paletteBtn.setAttribute("aria-expanded", "false");
    });
    document.addEventListener("click", event => {
        if (!event.target.closest(".palette-control")) {
            palettePopover.hidden = true;
            paletteBtn.setAttribute("aria-expanded", "false");
        }
    });
}
refreshChatPalette();

const newChatBtn = document.getElementById("newChatBtn");
const toggleSidebarBtn = document.getElementById("toggleSidebarBtn");
const sidebar = document.getElementById("sidebar");
const chatListEl = document.getElementById("chatList");

let conversations = [];
let activeConversationId = null;
let isBotTyping = false;

// ================== TIỆN ÍCH ==================

function makeId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getCurrentTime() {
    return new Date().toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit"
    });
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function getActiveConversation() {
    return conversations.find(
        conversation => conversation.id === activeConversationId
    );
}

// ================== LƯU LỊCH SỬ ==================

function saveConversations() {
    try {
        localStorage.setItem(
            getConversationStorageKey(),
            JSON.stringify(conversations)
        );
    } catch (error) {
        console.warn("Không thể lưu lịch sử trò chuyện:", error);
    }
}

function getConversationTitle(messages) {
    const firstMessage = messages.find(
        message => message.sender === "user"
    );

    if (!firstMessage) {
        return "Cuộc trò chuyện mới";
    }

    const text = String(firstMessage.html || "")
        .replace(/<[^>]*>/g, "")
        .trim();

    return text.length > 32
        ? text.slice(0, 32) + "…"
        : text || "Cuộc trò chuyện mới";
}

function loadConversations() {
    try {
        const saved = JSON.parse(
            localStorage.getItem(getConversationStorageKey())
        );

        if (Array.isArray(saved) && saved.length > 0) {
            return saved;
        }
    } catch (error) {
        console.warn("Không thể đọc lịch sử trò chuyện:", error);
    }

    return [];
}

function normalizeLocalConversations(items) {
    return items.map(conversation => {
        const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
        messages.forEach((message, index) => {
            if (!message.id) message.id = `legacy_${String(index).padStart(8, "0")}`;
            if (!Number.isFinite(Number(message.order))) message.order = index;
        });
        if (!conversation.createdAt) {
            conversation.createdAt = Number(conversation.updatedAt) || Date.now();
        }
        return conversation;
    });
}

function markCloudSyncPending() {
    if (!currentUser) return;
    try { localStorage.removeItem(getMigrationKey(currentUser.uid)); } catch (_) {}
}

async function syncConversationMetadata(conversation) {
    if (!currentUser || !conversation) return;
    try {
        await saveConversationToFirestore(currentUser.uid, conversation);
    } catch (error) {
        markCloudSyncPending();
        console.error("Không thể đồng bộ thông tin cuộc trò chuyện lên Firestore:", error);
    }
}

async function syncConversationMessage(conversation, message, index) {
    if (!currentUser || !conversation || !message) return;
    try {
        await saveMessageToFirestore(currentUser.uid, conversation.id, message, index);
    } catch (error) {
        markCloudSyncPending();
        console.error("Không thể đồng bộ tin nhắn lên Firestore:", error);
    }
}

function updateConversation() {
    const conversation = getActiveConversation();

    if (!conversation) return;

    conversation.title = getConversationTitle(conversation.messages);
    conversation.updatedAt = Date.now();

    saveConversations();
    renderConversationList();
    syncConversationMetadata(conversation);
}

// ================== HIỂN THỊ GIAO DIỆN ==================

function showWelcomeScreen() {
    messagesEl.innerHTML = `
        <div class="welcome-screen">
            <div class="welcome-content">
                <h1>${WELCOME_TITLE}</h1>
                <p>${WELCOME_SUBTITLE}</p>

            </div>
        </div>
    `;

}


function renderMessage(sender, text, time, shouldSave = true) {
    messagesEl.querySelector(".welcome-screen")?.remove();

    const message = document.createElement("div");
    message.className = `message ${sender}`;

    if (sender === "bot") {
        const avatar = document.createElement("div");
        avatar.className = "mini-avatar";
        avatar.textContent = "🎓";
        message.appendChild(avatar);
    }

    const content = document.createElement("div");
    content.className = "message-content";

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    // Hiển thị văn bản an toàn, không thực thi HTML từ nội dung chat.
    // Hiển thị Markdown an toàn cho câu trả lời của chatbot
if (sender === "bot" && window.marked && window.DOMPurify) {
    const html = window.marked.parse(text, {
        breaks: true
    });

    bubble.innerHTML = window.DOMPurify.sanitize(html);
} else {
    // Tin nhắn người dùng vẫn hiển thị dưới dạng văn bản thuần
    bubble.textContent = text;
}

    const timeElement = document.createElement("div");
    timeElement.className = "time";
    timeElement.textContent = time;

    content.append(bubble, timeElement);
    message.appendChild(content);
    messagesEl.appendChild(message);

    messagesEl.scrollTop = messagesEl.scrollHeight;

    if (shouldSave) {
        const conversation = getActiveConversation();

        if (conversation) {
            const messageRecord = {
                id: makeId(),
                sender,
                html: text,
                time,
                order: Date.now() + conversation.messages.length / 1000
            };
            conversation.messages.push(messageRecord);

            updateConversation();
            syncConversationMessage(conversation, messageRecord, conversation.messages.length - 1);
        }
    }
}

function showTyping() {
    hideTyping();

    const typing = document.createElement("div");
    typing.className = "message bot typing";
    typing.id = "typing";

    typing.innerHTML = `
        <div class="mini-avatar">🎓</div>
        <div class="bubble">
            <span></span><span></span><span></span>
        </div>
    `;

    messagesEl.querySelector(".welcome-screen")?.remove();
    messagesEl.appendChild(typing);
    messagesEl.scrollTop = messagesEl.scrollHeight;
}

function hideTyping() {
    document.getElementById("typing")?.remove();
}

// ================== DANH SÁCH CUỘC TRÒ CHUYỆN ==================

function renderConversationList() {
    if (!chatListEl) return;

    chatListEl.innerHTML = "";

    const sortedConversations = [...conversations].sort(
        (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
    );

    sortedConversations.forEach(conversation => {
        const item = document.createElement("div");

        item.className = "chat-list-item";

        if (conversation.id === activeConversationId) {
            item.classList.add("active");
        }

        const openButton = document.createElement("button");
        openButton.type = "button";
        openButton.className = "chat-title-btn";
        openButton.textContent =
            conversation.title || "Cuộc trò chuyện mới";

        openButton.addEventListener("click", () => {
            switchConversation(conversation.id);
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "delete-chat-btn";
        deleteButton.textContent = "⋯";
        deleteButton.title = "Xóa cuộc trò chuyện";

        deleteButton.setAttribute("aria-label", "Tùy chọn cuộc trò chuyện");
        deleteButton.setAttribute("aria-expanded", "false");

        const actionMenu = document.createElement("div");
        actionMenu.className = "chat-item-menu";
        actionMenu.hidden = true;

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "chat-item-delete-action";
        removeButton.textContent = "Xóa";
        removeButton.addEventListener("click", async event => {
            event.stopPropagation();
            removeButton.disabled = true;
            removeButton.textContent = "Đang xóa...";

            try {
                await deleteConversationFromFirestore(currentUser.uid, conversation.id);
                conversations = conversations.filter(entry => entry.id !== conversation.id);

                if (activeConversationId === conversation.id) {
                    activeConversationId = null;
                    if (conversations.length > 0) {
                        const latest = [...conversations].sort(
                            (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
                        )[0];
                        switchConversation(latest.id);
                    } else {
                        createNewChat();
                    }
                }

                saveConversations();
                renderConversationList();
            } catch (error) {
                console.error("Không thể xóa cuộc trò chuyện trên Firestore:", error);
                removeButton.disabled = false;
                removeButton.textContent = "Xóa";
                alert("Không thể xóa cuộc trò chuyện trên Firestore. Vui lòng kiểm tra kết nối và thử lại.");
            }
        });

        actionMenu.appendChild(removeButton);
        deleteButton.addEventListener("click", event => {
            event.stopPropagation();
            const opening = actionMenu.hidden;
            // Close any other open row menus before opening this one.
            chatListEl.querySelectorAll(".chat-item-menu").forEach(menu => {
                menu.hidden = true;
            });
            chatListEl.querySelectorAll(".delete-chat-btn").forEach(button => {
                button.setAttribute("aria-expanded", "false");
            });
            actionMenu.hidden = !opening;
            deleteButton.setAttribute("aria-expanded", String(opening));
        });

        item.append(openButton, deleteButton, actionMenu);
        chatListEl.appendChild(item);
    });
}

// ================== CHUYỂN CUỘC TRÒ CHUYỆN ==================

function switchConversation(id) {
    activeConversationId = id;

    const conversation = getActiveConversation();

    if (!conversation) return;

    messagesEl.innerHTML = "";

    if (conversation.messages.length === 0) {
        showWelcomeScreen();
    } else {
        conversation.messages.forEach(message => {
            renderMessage(
                message.sender,
                message.html,
                message.time,
                false
            );
        });
    }

    renderConversationList();

    if (window.innerWidth <= 700 && sidebar) {
        sidebar.classList.remove("open");
    }
}

function createNewChat() {
    if (isBotTyping) return;

    const conversation = {
        id: makeId(),
        title: "Cuộc trò chuyện mới",
        messages: [],
        updatedAt: Date.now()
    };

    conversations.unshift(conversation);
    activeConversationId = conversation.id;

    saveConversations();
    syncConversationMetadata(conversation);
    showWelcomeScreen();
    renderConversationList();

    input?.focus();

    if (window.innerWidth <= 700 && sidebar) {
        sidebar.classList.remove("open");
    }
}

// ================== KẾT NỐI CHATBOT ==================

// Sẽ thay phần này bằng lời gọi API Python khi backend sẵn sàng.

async function callChatbotAPI(question) {
    const response = await fetch("http://127.0.0.1:8000/chat", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ question: question })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            data.detail || "Không thể kết nối với chatbot."
        );
    }

    if (typeof data.answer !== "string") {
        throw new Error("Chatbot không trả về câu trả lời hợp lệ.");
    }

    return data.answer;
}


async function sendMessage(text) {
    text = text.trim();

    if (!text || isBotTyping) return;

    if (!getActiveConversation()) {
        createNewChat();
    }

    renderMessage("user", text, getCurrentTime());

    input.value = "";
    input.style.height = "";
    isBotTyping = true;

    if (sendBtn) sendBtn.disabled = true;

    showTyping();

    try {
        const answer = await callChatbotAPI(text);

        hideTyping();
        renderMessage("bot", answer, getCurrentTime());
    } catch (error) {
        hideTyping();

        renderMessage(
            "bot",
            "Hiện không thể kết nối đến máy chủ chatbot. " +
            "Vui lòng kiểm tra kết nối và thử lại sau.",
            getCurrentTime()
        );

        console.info("Chatbot API:", error.message);
    } finally {
        isBotTyping = false;

        if (sendBtn) sendBtn.disabled = false;

        input?.focus();
    }
}

// ================== SỰ KIỆN ==================

if (form) {
    form.addEventListener("submit", event => {
        event.preventDefault();
        sendMessage(input.value);
    });
}

if (input) {
    input.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            if (form?.requestSubmit) form.requestSubmit();
            else sendMessage(input.value);
        }
        // Shift+Enter is intentionally left to the textarea's native newline behavior.
    });
}

// LV1: câu hỏi gợi ý nằm trong thanh bên, ngay trên thông tin tài khoản.
const suggestedQuestionButton = document.getElementById("suggestedQuestionButton");
if (suggestedQuestionButton) {
    suggestedQuestionButton.addEventListener("click", () => {
        if (isBotTyping) return;
        if (window.innerWidth <= 700) sidebar?.classList.remove("open");
        sendMessage(SUGGESTED_QUESTION);
    });
}

if (newChatBtn) {
    newChatBtn.addEventListener("click", createNewChat);
}

if (toggleSidebarBtn) {
    toggleSidebarBtn.addEventListener("click", () => {
        if (window.innerWidth <= 700) {
            sidebar?.classList.toggle("open");
        } else {
            document.body.classList.toggle("sidebar-collapsed");
        }
    });
}

if (themeBtn) {
    themeBtn.addEventListener("click", () => {
        document.body.classList.toggle("dark");

        const darkMode = document.body.classList.contains("dark");

        themeBtn.textContent = darkMode ? "☀️" : "🌙";
        refreshChatPalette();

        try {
            localStorage.setItem(
                "chat_theme",
                darkMode ? "dark" : "light"
            );
        } catch (error) {
            console.warn("Không thể lưu cài đặt giao diện:", error);
        }
    });
}

// ================== KHỞI TẠO SAU KHI XÁC THỰC ==================

async function initializeChat() {
    if (chatInitialized) return;
    chatInitialized = true;

    try {
        if (localStorage.getItem("chat_theme") === "dark") {
            document.body.classList.add("dark");
            if (themeBtn) themeBtn.textContent = "☀️";
        }
        refreshChatPalette();
    } catch (error) {
        console.warn("Không thể tải cài đặt giao diện:", error);
    }

    const localConversations = normalizeLocalConversations(loadConversations());
    conversations = localConversations;
    if (localConversations.length) saveConversations();

    try {
        if (!hasCompletedMigration(currentUser.uid)) {
            const result = await migrateLocalConversations(currentUser.uid, localConversations);
            console.info(
                `Đã xác minh dữ liệu LocalStorage trên Firestore: ${result.conversations} cuộc trò chuyện, ${result.messages} tin nhắn.`
            );
        }

        conversations = await loadConversationsFromFirestore(currentUser.uid);
        saveConversations();
    } catch (error) {
        console.error("Không thể tải/chuyển lịch sử từ Firestore. Tạm dùng bản LocalStorage:", error);
        markCloudSyncPending();
        conversations = localConversations;
    }

    if (conversations.length === 0) {
        const firstConversation = {
            id: makeId(),
            title: "Cuộc trò chuyện mới",
            messages: [],
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        conversations.push(firstConversation);
        activeConversationId = firstConversation.id;
        saveConversations();
        syncConversationMetadata(firstConversation);
    } else {
        const latest = [...conversations].sort(
            (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
        )[0];
        activeConversationId = latest.id;
    }

    switchConversation(activeConversationId);
    updateProfileFooter();
}

function updateProfileFooter() {
    const avatar = document.querySelector(".profile-dot");
    const label = accountFooter?.querySelector(".sidebar-label");

    if (avatar) {
        avatar.textContent = (
            currentUser.displayName || currentUser.email || "U"
        ).charAt(0).toUpperCase();
    }

    if (label) {
        label.textContent = currentUser.displayName || currentUser.email;
    }
}

const accountFooter = document.querySelector(".sidebar-footer");
const accountModal = document.getElementById("accountModal");
const closeAccountModal = document.getElementById("closeAccountModal");
const logoutButton = document.getElementById("logoutButton");

function openAccountModal() {
    if (!currentUser || !accountModal) return;

    const nicknameEl = document.getElementById("accountNickname");
    const emailEl = document.getElementById("accountEmail");
    const uidEl = document.getElementById("accountUid");
    const createdAtEl = document.getElementById("accountCreatedAt");

    if (nicknameEl) nicknameEl.textContent = currentUser.displayName || "Chưa cập nhật";
    if (emailEl) emailEl.textContent = currentUser.email || "Không có email";
    if (uidEl) uidEl.textContent = currentUser.uid;

    const creationDate = currentUser.metadata?.creationTime
        ? new Date(currentUser.metadata.creationTime)
        : null;
    if (createdAtEl) {
        createdAtEl.textContent = creationDate && !Number.isNaN(creationDate.getTime())
            ? creationDate.toLocaleString("vi-VN")
            : "Không xác định";
    }

    accountModal.hidden = false;
    document.body.classList.add("modal-open");
}

function hideAccountModal() {
    if (accountModal) accountModal.hidden = true;
    document.body.classList.remove("modal-open");
}

if (accountFooter) {
    accountFooter.style.cursor = "pointer";
    accountFooter.title = "Xem thông tin tài khoản";
    accountFooter.setAttribute("role", "button");
    accountFooter.setAttribute("tabindex", "0");
    accountFooter.addEventListener("click", openAccountModal);
    accountFooter.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openAccountModal();
        }
    });
}

closeAccountModal?.addEventListener("click", hideAccountModal);
accountModal?.addEventListener("click", event => {
    if (event.target === accountModal) hideAccountModal();
});
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && accountModal && !accountModal.hidden) hideAccountModal();
});

logoutButton?.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "Đang đăng xuất...";
    try {
        await signOut(auth);
        window.location.replace("index.html");
    } catch (error) {
        console.error("Logout error:", error);
        alert("Đăng xuất thất bại: " + error.message);
        logoutButton.disabled = false;
        logoutButton.textContent = "Đăng xuất";
    }
});

onAuthStateChanged(auth, user => {
    if (!user) {
        window.location.replace("index.html");
        return;
    }

    currentUser = user;
    initializeChat();
});
