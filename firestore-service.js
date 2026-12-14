// Firestore persistence for ChatBoxAI conversation history.
// Firebase SDK version is kept in sync with firebase-config.js (12.5.0).
import {
    collection,
    doc,
    getDoc,
    getDocs,
    setDoc,
    deleteDoc,
    writeBatch
} from "https://www.gstatic.com/firebasejs/12.5.0/firebase-firestore.js";
import { db } from "./firebase-config.js";

const MIGRATION_VERSION = "chat_firestore_migration_v1";
const BATCH_LIMIT = 400;

export function getMigrationKey(uid) {
    return `${MIGRATION_VERSION}_${uid}`;
}

export function hasCompletedMigration(uid) {
    try {
        return localStorage.getItem(getMigrationKey(uid)) === "done";
    } catch (_) {
        return false;
    }
}

function userConversationsRef(uid) {
    return collection(db, "users", uid, "conversations");
}

function conversationRef(uid, conversationId) {
    return doc(db, "users", uid, "conversations", conversationId);
}

function messagesRef(uid, conversationId) {
    return collection(db, "users", uid, "conversations", conversationId, "messages");
}

function messageRef(uid, conversationId, messageId) {
    return doc(db, "users", uid, "conversations", conversationId, "messages", messageId);
}

function conversationMetadata(conversation) {
    const updatedAt = Number(conversation.updatedAt) || Date.now();
    return {
        title: String(conversation.title || "Cuộc trò chuyện mới"),
        createdAt: Number(conversation.createdAt) || updatedAt,
        updatedAt
    };
}

function normalizeMessage(message, index) {
    return {
        id: String(message.id || `legacy_${String(index).padStart(8, "0")}`),
        sender: message.sender === "bot" ? "bot" : "user",
        html: String(message.html ?? message.content ?? ""),
        time: String(message.time || ""),
        order: Number.isFinite(Number(message.order)) ? Number(message.order) : index
    };
}

async function commitOperations(operations) {
    for (let offset = 0; offset < operations.length; offset += BATCH_LIMIT) {
        const batch = writeBatch(db);
        const slice = operations.slice(offset, offset + BATCH_LIMIT);
        for (const operation of slice) operation(batch);
        await batch.commit();
    }
}

export async function saveConversationToFirestore(uid, conversation) {
    const ref = conversationRef(uid, conversation.id);
    await setDoc(ref, conversationMetadata(conversation), { merge: true });
}

export async function saveMessageToFirestore(uid, conversationId, message, index) {
    const normalized = normalizeMessage(message, index);
    await setDoc(messageRef(uid, conversationId, normalized.id), normalized, { merge: true });
}

export async function loadConversationsFromFirestore(uid) {
    const conversationSnapshot = await getDocs(userConversationsRef(uid));
    const conversations = [];

    for (const conversationDocument of conversationSnapshot.docs) {
        const conversationData = conversationDocument.data();
        const messageSnapshot = await getDocs(messagesRef(uid, conversationDocument.id));
        const messages = messageSnapshot.docs
            .map(messageDocument => {
                const data = messageDocument.data();
                return {
                    id: data.id || messageDocument.id,
                    sender: data.sender === "bot" ? "bot" : "user",
                    html: String(data.html ?? data.content ?? ""),
                    time: String(data.time || ""),
                    order: Number.isFinite(Number(data.order)) ? Number(data.order) : 0
                };
            })
            .sort((a, b) => a.order - b.order);

        conversations.push({
            id: conversationDocument.id,
            title: String(conversationData.title || "Cuộc trò chuyện mới"),
            createdAt: Number(conversationData.createdAt) || Number(conversationData.updatedAt) || Date.now(),
            updatedAt: Number(conversationData.updatedAt) || 0,
            messages
        });
    }

    return conversations.sort((a, b) => b.updatedAt - a.updatedAt);
}

// Idempotent migration: existing remote message IDs are never overwritten.
// Legacy messages receive deterministic IDs, so retrying after a partial failure
// does not create duplicate messages.
export async function migrateLocalConversations(uid, localConversations) {
    const remoteSnapshot = await getDocs(userConversationsRef(uid));
    const remoteById = new Map(remoteSnapshot.docs.map(item => [item.id, item.data()]));
    const operations = [];
    const expected = [];

    for (const conversation of localConversations) {
        if (!conversation?.id) continue;
        const metadata = conversationMetadata(conversation);
        const remoteMetadata = remoteById.get(conversation.id);

        if (!remoteMetadata || metadata.updatedAt > (Number(remoteMetadata.updatedAt) || 0)) {
            operations.push(batch => batch.set(conversationRef(uid, conversation.id), metadata, { merge: true }));
        }

        const remoteMessagesSnapshot = await getDocs(messagesRef(uid, conversation.id));
        const existingMessageIds = new Set(remoteMessagesSnapshot.docs.map(item => item.id));
        const normalizedMessages = (Array.isArray(conversation.messages) ? conversation.messages : [])
            .map(normalizeMessage);

        normalizedMessages.forEach((message, index) => {
            if (!existingMessageIds.has(message.id)) {
                const orderedMessage = { ...message, order: index };
                operations.push(batch => batch.set(
                    messageRef(uid, conversation.id, orderedMessage.id),
                    orderedMessage,
                    { merge: false }
                ));
            }
        });

        expected.push({
            id: conversation.id,
            messageIds: normalizedMessages.map(message => message.id)
        });
    }

    await commitOperations(operations);

    // Verify every migrated conversation and each legacy message before marking success.
    for (const item of expected) {
        const conversationSnapshot = await getDoc(conversationRef(uid, item.id));
        if (!conversationSnapshot.exists()) {
            throw new Error(`Không xác minh được cuộc trò chuyện ${item.id} trên Firestore.`);
        }

        const messageSnapshot = await getDocs(messagesRef(uid, item.id));
        const actualIds = new Set(messageSnapshot.docs.map(message => message.id));
        const missing = item.messageIds.filter(id => !actualIds.has(id));
        if (missing.length) {
            throw new Error(`Còn ${missing.length} tin nhắn chưa được xác minh trong ${item.id}.`);
        }
    }

    try {
        localStorage.setItem(getMigrationKey(uid), "done");
    } catch (error) {
        console.warn("Không thể ghi dấu hoàn tất di chuyển lịch sử:", error);
    }

    return { conversations: expected.length, messages: expected.reduce((sum, item) => sum + item.messageIds.length, 0) };
}

export async function deleteConversationFromFirestore(uid, conversationId) {
    const snapshot = await getDocs(messagesRef(uid, conversationId));
    const operations = snapshot.docs.map(messageDocument => batch => batch.delete(messageDocument.ref));
    await commitOperations(operations);
    await deleteDoc(conversationRef(uid, conversationId));
}
