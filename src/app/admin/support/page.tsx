"use client";

import React, { useCallback, useEffect, useState } from "react";

type Thread = { userId: string; eventId: string; title: string; name: string; text: string; waiting: boolean };
type Message = { id: string; from: "user" | "support"; text: string; eventId?: string; context?: string; attachment?: { url: string; name: string } };

export default function SupportInboxPage() {
  const [key, setKey] = useState("");
  const [savedKey, setSavedKey] = useState("");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [active, setActive] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");

  const call = useCallback(
    async (query = "", init?: RequestInit) => {
      const res = await fetch(`/api/support/admin${query}`, {
        ...init,
        headers: { "Content-Type": "application/json", "x-support-key": savedKey },
      });
      if (!res.ok) throw new Error(res.status === 401 ? "Wrong key" : "Request failed");
      return res.json();
    },
    [savedKey]
  );

  const load = useCallback(async () => {
    if (!savedKey) return;
    try {
      setThreads((await call()).threads);
      if (active) setMessages((await call(`?userId=${encodeURIComponent(active.userId)}&eventId=${encodeURIComponent(active.eventId)}`)).messages);
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }, [savedKey, active, call]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [load]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !reply.trim()) return;
    try {
      await call("", { method: "POST", body: JSON.stringify({ userId: active.userId, eventId: active.eventId, text: reply }) });
      setReply("");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const field = { border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 12px" };
  const button = { background: "#7c3aed", color: "#fff", borderRadius: 8, padding: "8px 16px" };

  return (
    <main style={{ maxWidth: 900, margin: "0 auto", padding: 24, fontFamily: "sans-serif", background: "#fff", color: "#0f172a", minHeight: "100vh" }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 16 }}>Support inbox</h1>
      <form onSubmit={(e) => { e.preventDefault(); setSavedKey(key); }} style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Support admin key" style={{ ...field, flex: 1 }} />
        <button style={button}>Open</button>
      </form>
      {error && <p style={{ color: "#dc2626" }}>{error}</p>}
      <div style={{ display: "flex", gap: 16 }}>
        <ul style={{ width: 280, flexShrink: 0 }}>
          {threads.map((t) => (
            <li key={`${t.userId}-${t.eventId}`}>
              <button
                onClick={() => { setActive(t); setMessages([]); setReply(""); }}
                style={{ display: "block", width: "100%", textAlign: "left", padding: 10, borderRadius: 8, background: active?.userId === t.userId && active.eventId === t.eventId ? "#ede9fe" : "transparent" }}
              >
                <strong>{t.name}</strong>
                <span style={{ fontSize: 12, color: "#7c3aed", display: "block" }}>{t.title || "General"}</span>
                {t.waiting && <span style={{ color: "#dc2626" }}> • new</span>}
                <div style={{ fontSize: 13, color: "#64748b", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{t.text}</div>
              </button>
            </li>
          ))}
        </ul>
        {active && (
          <section style={{ flex: 1, minWidth: 0 }}>
            {messages.map((m) => (
              <div key={m.id} style={{ display: "flex", justifyContent: m.from === "support" ? "flex-end" : "flex-start", marginBottom: 8 }}>
                <p style={{ maxWidth: "75%", padding: "8px 12px", borderRadius: 14, whiteSpace: "pre-wrap", background: m.from === "support" ? "#ede9fe" : "#f1f5f9" }}>
                  {m.context && <small style={{ display: "block", marginBottom: 4, color: "#64748b" }}>{m.context}</small>}
                  {m.text}
                  {m.attachment && <a href={m.attachment.url} target="_blank" rel="noreferrer" style={{ display: "block", marginTop: 4, color: "#7c3aed" }}>Open {m.attachment.name}</a>}
                  {m.eventId && <small style={{ display: "block", marginTop: 4, color: "#64748b" }}>Event ID: {m.eventId}</small>}
                </p>
              </div>
            ))}
            <form onSubmit={send} style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply" style={{ ...field, flex: 1 }} />
              <button style={button}>Send</button>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}
