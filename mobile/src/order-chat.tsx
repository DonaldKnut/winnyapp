import EventSource from "react-native-sse";
import { MaterialIcons } from "@react-native-vector-icons/material-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance
} from "react-native";
import { API_BASE, apiRequest, getSessionToken } from "./api";
import type { OrderMessage } from "./types";

type Props = {
  orderId: string;
  participantId: string;
  participantRole: "CUSTOMER" | "VENDOR";
  otherParticipantName: string;
  unreadMessageCount: number;
  whatsappNumber: string | null;
  storeName: string;
};

const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const colors = {
  card: "#fffefa",
  ink: "#253b2e",
  green: "#315b40",
  greenLight: "#e9eee3",
  muted: "#7d8378",
  line: "#e8e5db",
  danger: "#98594d"
};

export default function OrderChat({
  orderId,
  participantId,
  participantRole,
  otherParticipantName,
  unreadMessageCount,
  whatsappNumber,
  storeName
}: Props) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<OrderMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);
  const [readAtUnreadCount, setReadAtUnreadCount] = useState<number | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const otherTypingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesRef = useRef<ScrollViewInstance>(null);
  const typingActive = useRef(false);
  const unread = readAtUnreadCount === unreadMessageCount ? 0 : unreadMessageCount;
  const conversationPath = `/orders/${encodeURIComponent(orderId)}/messages`;

  const loadMessages = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      setMessages(await apiRequest<OrderMessage[]>(conversationPath));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this conversation.");
    } finally {
      setLoading(false);
    }
  }, [conversationPath]);

  const markMessagesRead = useCallback(async () => {
    try {
      await apiRequest(`${conversationPath}/read`, { method: "POST" });
      setReadAtUnreadCount(unreadMessageCount);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update unread messages.");
    }
  }, [conversationPath, unreadMessageCount]);

  const sendTypingStatus = useCallback(async (isTyping: boolean) => {
    try {
      await apiRequest(`${conversationPath}/typing`, {
        method: "POST",
        body: JSON.stringify({ isTyping })
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update typing status.");
    }
  }, [conversationPath]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLive(false);
    void loadMessages(true);
    const token = getSessionToken();
    const source = new EventSource<"message.created" | "typing.changed">(
      `${API_BASE}${conversationPath}/events`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} }
    );
    source.addEventListener("open", () => {
      if (active) setLive(true);
    });
    source.addEventListener("error", () => {
      if (active) setLive(false);
    });
    source.addEventListener("message.created", (event) => {
      if (!active || !event.data) return;
      try {
        const { senderId } = JSON.parse(event.data) as { senderId: string };
        void loadMessages();
        if (senderId !== participantId) void markMessagesRead();
      } catch {
        if (active) setError("Received an unreadable chat update.");
      }
    });
    source.addEventListener("typing.changed", (event) => {
      if (!active || !event.data) return;
      try {
        const update = JSON.parse(event.data) as { userId: string; isTyping: boolean };
        if (update.userId === participantId) return;
        setOtherTyping(update.isTyping);
        if (otherTypingTimer.current) clearTimeout(otherTypingTimer.current);
        if (update.isTyping) {
          otherTypingTimer.current = setTimeout(() => setOtherTyping(false), 3500);
        }
      } catch {
        if (active) setError("Received an unreadable typing update.");
      }
    });
    const fallback = setInterval(() => { void loadMessages(); }, 15_000);
    return () => {
      active = false;
      source.removeAllEventListeners();
      source.close();
      clearInterval(fallback);
    };
  }, [conversationPath, loadMessages, markMessagesRead, open, participantId]);

  useEffect(() => () => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (otherTypingTimer.current) clearTimeout(otherTypingTimer.current);
    if (typingActive.current) void sendTypingStatus(false);
  }, [sendTypingStatus]);

  function updateDraft(value: string) {
    setDraft(value);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (!value.trim()) {
      if (typingActive.current) {
        typingActive.current = false;
        void sendTypingStatus(false);
      }
      return;
    }
    if (!typingActive.current) {
      typingActive.current = true;
      void sendTypingStatus(true);
    }
    typingTimer.current = setTimeout(() => {
      typingActive.current = false;
      void sendTypingStatus(false);
    }, 1000);
  }

  async function sendMessage() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    try {
      const message = await apiRequest<OrderMessage>(conversationPath, {
        method: "POST",
        body: JSON.stringify({ body })
      });
      setMessages((current) =>
        current.some((item) => item.id === message.id) ? current : [...current, message]
      );
      updateDraft("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send your message.");
    } finally {
      setSending(false);
    }
  }

  async function openWhatsApp() {
    if (!whatsappNumber) return;
    const phone = whatsappNumber.replace(/\D/g, "");
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(
      `Hi ${storeName}, I have a question about order ${orderId.slice(-8).toUpperCase()}.`
    )}`;
    try {
      await Linking.openURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open WhatsApp.");
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => {
            const opening = !open;
            setOpen(opening);
            if (opening) void markMessagesRead();
            else {
              setOtherTyping(false);
              if (otherTypingTimer.current) clearTimeout(otherTypingTimer.current);
            }
          }}
          style={styles.chatButton}
        >
          <MaterialIcons name="chat-bubble-outline" size={17} color={colors.green} />
          <Text style={styles.chatButtonText}>
            {open ? "Close chat" : participantRole === "CUSTOMER" ? "Message kitchen" : "Message customer"}
          </Text>
          {!open && unread > 0 ? (
            <Text style={styles.unreadBadge}>{unread > 99 ? "99+" : unread}</Text>
          ) : null}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => void openWhatsApp()}
          disabled={!whatsappNumber}
          style={[styles.whatsappButton, !whatsappNumber && styles.whatsappDisabled]}
        >
          <MaterialIcons name="forum" size={17} color={whatsappNumber ? "#28773d" : colors.muted} />
          <Text style={[styles.whatsappText, !whatsappNumber && styles.unavailableText]}>
            {whatsappNumber ? "WhatsApp" : "Not set up"}
          </Text>
        </Pressable>
      </View>
      {open ? (
        <View style={styles.panel}>
          <View style={styles.heading}>
            <View style={styles.flexOne}>
              <Text style={styles.headingTitle}>Chat with {otherParticipantName}</Text>
              <Text style={styles.orderLabel}>ORDER {orderId.slice(-8).toUpperCase()}</Text>
            </View>
            <View style={styles.connection}>
              <View style={[styles.connectionDot, live && styles.liveDot]} />
              <Text style={styles.connectionLabel}>{live ? "LIVE" : "SYNCING"}</Text>
            </View>
          </View>
          <ScrollView
            ref={messagesRef}
            style={styles.messages}
            contentContainerStyle={styles.messageList}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            onContentSizeChange={() => messagesRef.current?.scrollToEnd({ animated: true })}
          >
            {loading && messages.length === 0 ? (
              <Text style={styles.emptyText}>Loading conversation…</Text>
            ) : messages.length === 0 ? (
              <Text style={styles.emptyText}>No messages yet. Send a note to the kitchen.</Text>
            ) : messages.map((message) => {
              const mine = message.sender.id === participantId;
              return (
                <View key={message.id} style={[styles.message, mine ? styles.mine : styles.theirs]}>
                  <View style={styles.messageHeader}>
                    <Text style={styles.sender}>{mine ? "You" : message.sender.name}</Text>
                    <Text style={styles.time}>{clock.format(new Date(message.createdAt))}</Text>
                  </View>
                  <Text style={styles.messageBody}>{message.body}</Text>
                </View>
              );
            })}
          </ScrollView>
          {otherTyping ? (
            <Text accessibilityLiveRegion="polite" style={styles.typingText}>
              {otherParticipantName} is typing…
            </Text>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.composer}>
            <TextInput
              accessibilityLabel={participantRole === "CUSTOMER" ? "Message the kitchen" : "Message the customer"}
              style={styles.input}
              value={draft}
              onChangeText={updateDraft}
              onBlur={() => {
                if (typingTimer.current) clearTimeout(typingTimer.current);
                if (typingActive.current) {
                  typingActive.current = false;
                  void sendTypingStatus(false);
                }
              }}
              maxLength={2000}
              placeholder="Write a message…"
              placeholderTextColor="#96998f"
              returnKeyType="send"
              onSubmitEditing={() => void sendMessage()}
              blurOnSubmit={false}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send message"
              onPress={() => void sendMessage()}
              disabled={sending || !draft.trim()}
              style={[styles.sendButton, (sending || !draft.trim()) && styles.sendDisabled]}
            >
              <MaterialIcons name="send" size={18} color="white" />
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 10 },
  actions: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 },
  chatButton: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderColor: "#dfe6da", borderRadius: 9, paddingHorizontal: 11, backgroundColor: "#f2f5ee" },
  chatButtonText: { color: colors.green, fontSize: 11, fontWeight: "700" },
  unreadBadge: { overflow: "hidden", borderRadius: 10, paddingHorizontal: 6, paddingVertical: 3, backgroundColor: "#bd5546", color: "white", fontSize: 9, fontWeight: "800" },
  whatsappButton: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: "#d6e8d8", borderRadius: 9, paddingHorizontal: 11, backgroundColor: "#edf6ed" },
  whatsappDisabled: { borderColor: colors.line, backgroundColor: "#f6f5f0" },
  whatsappText: { color: "#28773d", fontSize: 11, fontWeight: "700" },
  unavailableText: { color: colors.muted },
  panel: { overflow: "hidden", marginTop: 9, borderWidth: 1, borderColor: colors.line, borderRadius: 11, backgroundColor: "#fbfaf6" },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderBottomWidth: 1, borderColor: colors.line, padding: 11 },
  flexOne: { flex: 1 },
  headingTitle: { color: colors.ink, fontSize: 12, fontWeight: "700" },
  orderLabel: { marginTop: 4, color: colors.muted, fontSize: 8, fontWeight: "700", letterSpacing: 0.8 },
  connection: { flexDirection: "row", alignItems: "center", gap: 5 },
  connectionDot: { width: 7, height: 7, borderRadius: 5, backgroundColor: "#999b91" },
  liveDot: { backgroundColor: "#65a056" },
  connectionLabel: { color: colors.muted, fontSize: 8, fontWeight: "700" },
  messages: { maxHeight: 250, minHeight: 76 },
  messageList: { gap: 8, padding: 10 },
  emptyText: { paddingVertical: 18, color: colors.muted, fontSize: 11, textAlign: "center" },
  message: { maxWidth: "88%", borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 9, backgroundColor: "white" },
  mine: { alignSelf: "flex-end", borderColor: "#dce8d7", borderBottomRightRadius: 4, backgroundColor: "#edf3e9" },
  theirs: { alignSelf: "flex-start", borderBottomLeftRadius: 4 },
  messageHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  sender: { color: colors.green, fontSize: 9, fontWeight: "700" },
  time: { color: "#92958b", fontSize: 8 },
  messageBody: { marginTop: 4, color: "#424e43", fontSize: 12, lineHeight: 17 },
  typingText: { marginHorizontal: 11, marginBottom: 8, color: "#71806d", fontSize: 10, fontStyle: "italic" },
  error: { marginHorizontal: 10, marginTop: 7, color: colors.danger, fontSize: 10, lineHeight: 15 },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderColor: colors.line, padding: 9 },
  input: { flex: 1, minHeight: 42, borderWidth: 1, borderColor: colors.line, borderRadius: 9, paddingHorizontal: 11, backgroundColor: "white", color: colors.ink, fontSize: 12 },
  sendButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: colors.green },
  sendDisabled: { opacity: 0.5 }
});
