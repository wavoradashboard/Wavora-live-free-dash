import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Maximize2,
  RotateCcw,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, getStoredToken } from '../lib/api';
import { formatCurrency } from '../lib/format';
import type { DashboardSnapshot, UserProfile } from '../types';

export interface PearMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  isError?: boolean;
  isStreaming?: boolean;
}

const STORAGE_PREFIX = 'wavora_pear_chat_v1:';

export function PearMark({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M14 5.2C14 3.4 15.3 2 17.2 2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M14.6 4.8C16.2 3.1 19 2.6 20.6 3.5C19.8 5.2 17.5 6.3 15 6"
        fill="currentColor"
        fillOpacity="0.45"
      />
      <path
        d="M14 6.5C10.9 6.5 9.6 9.3 9.2 12.1C8.8 14.9 6 16.7 6 20C6 23.6 9.4 26 14 26C18.6 26 22 23.6 22 20C22 16.7 19.2 14.9 18.8 12.1C18.4 9.3 17.1 6.5 14 6.5Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M10.4 19.3C10.4 21.1 11.8 22.4 13.7 22.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeOpacity="0.7"
      />
    </svg>
  );
}

function loadStoredMessages(scopeKey: string): PearMessage[] {
  if (!scopeKey) return [];
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${scopeKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PearMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m) =>
          m &&
          typeof m.id === 'string' &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string',
      )
      .slice(-40);
  } catch {
    return [];
  }
}

function saveStoredMessages(scopeKey: string, messages: PearMessage[]): void {
  if (!scopeKey) return;
  try {
    sessionStorage.setItem(
      `${STORAGE_PREFIX}${scopeKey}`,
      JSON.stringify(messages.filter((m) => !m.isError).slice(-40)),
    );
  } catch {
    // ignore storage errors
  }
}

function renderInlineFormatting(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-[#f3eff7]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 rounded-md bg-white/10 text-[#c4d1ca] font-mono text-[11px]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function FormattedPearText({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        <ol key={blockKey++} className="list-decimal pl-5 space-y-1 text-[#e4dfe9]/95">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineFormatting(item)}
            </li>
          ))}
        </ol>,
      );
    } else {
      blocks.push(
        <ul key={blockKey++} className="list-disc pl-5 space-y-1 text-[#e4dfe9]/95">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineFormatting(item)}
            </li>
          ))}
        </ul>,
      );
    }
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    const orderedMatch = line.match(/^\d+[.)]\s+(.*)$/);

    if (bulletMatch) {
      if (listItems.length > 0 && listOrdered) flushList();
      listOrdered = false;
      listItems.push(bulletMatch[1]);
      continue;
    }
    if (orderedMatch) {
      if (listItems.length > 0 && !listOrdered) flushList();
      listOrdered = true;
      listItems.push(orderedMatch[1]);
      continue;
    }

    flushList();

    const headingMatch = line.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      blocks.push(
        <p key={blockKey++} className="font-display font-bold text-[#f3eff7] text-sm pt-1">
          {renderInlineFormatting(headingMatch[1])}
        </p>,
      );
    } else {
      blocks.push(
        <p key={blockKey++} className="leading-relaxed text-[#e4dfe9]/95">
          {renderInlineFormatting(line)}
        </p>,
      );
    }
  }
  flushList();

  return <div className="space-y-2 text-[13px] sm:text-sm break-words">{blocks}</div>;
}

function makeMessageId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

interface PearChatCoreProps {
  scopeKey: string;
  isAdminFullView: boolean;
  impersonatingUserId: string | null;
  user: UserProfile;
  snapshot: DashboardSnapshot;
  compact?: boolean;
  onNotify?: (type: 'success' | 'error', message: string) => void;
}

function usePearChat(params: {
  scopeKey: string;
  impersonatingUserId: string | null;
}) {
  const { scopeKey, impersonatingUserId } = params;
  const [messages, setMessages] = useState<PearMessage[]>(() => loadStoredMessages(scopeKey));
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setMessages(loadStoredMessages(scopeKey));
    setLastFailedPrompt(null);
    setLoading(false);
    setStreamingId(null);
  }, [scopeKey]);

  useEffect(() => {
    saveStoredMessages(
      scopeKey,
      messages.filter((m) => !m.isStreaming && m.content.trim().length > 0),
    );
  }, [scopeKey, messages]);

  function stopStreaming() {
    abortRef.current?.abort();
    abortRef.current = null;
  }

  async function sendMessage(rawText?: string) {
    const text = (rawText ?? input).trim();
    if (!text || loading) return;

    const userMsg: PearMessage = {
      id: makeMessageId('usr'),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    const replyId = makeMessageId('pear');
    const historyForApi = messages
      .filter((m) => !m.isError && !m.isStreaming && m.content.trim().length > 0)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    if (rawText === undefined) setInput('');
    setLastFailedPrompt(null);
    setLoading(true);
    setStreamingId(replyId);

    const controller = new AbortController();
    abortRef.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 20000);
    let accumulated = '';
    let gotAnyDelta = false;
    let streamErrored = false;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const token = getStoredToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const requestBody = JSON.stringify({
      message: text,
      history: historyForApi,
      ...(impersonatingUserId ? { asUserId: impersonatingUserId } : {}),
    });

    const upsertAssistantText = (content: string, isStreaming: boolean) => {
      setMessages((prev) => {
        const exists = prev.some((m) => m.id === replyId);
        if (!exists) {
          return [
            ...prev,
            {
              id: replyId,
              role: 'assistant',
              content,
              createdAt: new Date().toISOString(),
              isStreaming,
            },
          ];
        }
        return prev.map((m) => (m.id === replyId ? { ...m, content, isStreaming } : m));
      });
    };

    try {
      const response = await fetch('/api/pear/chat/stream', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: requestBody,
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !response.body || !contentType.includes('text/event-stream')) {
        if (!response.ok) {
          const errJson = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errJson?.error || `Request failed (${response.status}).`);
        }
        const fallback = await apiRequest<{ model: string; reply: string }>('/api/pear/chat', {
          method: 'POST',
          signal: controller.signal,
          body: requestBody,
        });
        accumulated = fallback.reply;
        upsertAssistantText(accumulated, false);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const chunk of events) {
          const lines = chunk.split('\n');
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const jsonText = line.slice(5).trim();
            if (!jsonText) continue;
            try {
              const evt = JSON.parse(jsonText) as {
                type?: string;
                text?: string;
                error?: string;
              };
              if (evt.type === 'delta' && typeof evt.text === 'string' && evt.text.length > 0) {
                gotAnyDelta = true;
                accumulated += evt.text;
                upsertAssistantText(accumulated, true);
              } else if (evt.type === 'error') {
                streamErrored = true;
                throw new Error(evt.error || 'Pear could not reply right now.');
              }
            } catch (parseErr) {
              if (streamErrored) throw parseErr;
            }
          }
        }
      }

      if (gotAnyDelta) {
        upsertAssistantText(accumulated.trim(), false);
      } else {
        throw new Error('Pear did not return a response. Please retry.');
      }
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      if (isAbort && gotAnyDelta) {
        upsertAssistantText(accumulated.trim(), false);
        return;
      }
      const msg = isAbort
        ? 'Pear took too long to respond. Please try again.'
        : err instanceof Error
          ? err.message
          : 'Pear could not respond right now. Please retry.';
      setLastFailedPrompt(text);
      setMessages((prev) => {
        const cleaned = prev.filter((m) => m.id !== replyId);
        return [
          ...cleaned,
          {
            id: makeMessageId('err'),
            role: 'assistant',
            content: msg,
            createdAt: new Date().toISOString(),
            isError: true,
          },
        ];
      });
    } finally {
      window.clearTimeout(timer);
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoading(false);
      setStreamingId(null);
    }
  }

  function clearChat() {
    abortRef.current?.abort();
    abortRef.current = null;
    setMessages([]);
    setLastFailedPrompt(null);
    setLoading(false);
    setStreamingId(null);
    try {
      sessionStorage.removeItem(`${STORAGE_PREFIX}${scopeKey}`);
    } catch {
      // ignore
    }
  }

  return {
    messages,
    input,
    setInput,
    loading,
    streamingId,
    lastFailedPrompt,
    sendMessage,
    stopStreaming,
    clearChat,
  };
}

function PearConversationPanel({
  scopeKey,
  isAdminFullView,
  impersonatingUserId,
  user,
  compact = false,
  onNotify,
}: PearChatCoreProps) {
  const {
    messages,
    input,
    setInput,
    loading,
    streamingId,
    lastFailedPrompt,
    sendMessage,
    stopStreaming,
    clearChat,
  } = usePearChat({ scopeKey, impersonatingUserId });

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const hasVisibleStreamingBubble = Boolean(
    streamingId && messages.some((m) => m.id === streamingId && m.content.length > 0),
  );

  // Auto-grow composer textarea smoothly as user types
  useEffect(() => {
    const ta = inputRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`;
  }, [input]);

  const suggestions = useMemo(
    () =>
      isAdminFullView
        ? [
            'Pending queue summary do',
            'Processing me kitne tracks hain?',
            'Pro vs Free members count batao',
            'Pending payouts aur tickets check karo',
            'Free vs Pro distribution rules batao',
          ]
        : [
            'Mere sab releases ka status batao',
            'Mera total revenue kitna hai?',
            'CRBT cut 00:00 kaise select karu?',
            'Pro vs Free plan me kya difference hai?',
            'Apne next song ko promote karne ke tips do',
          ],
    [isAdminFullView],
  );

  const lastMessageLength = messages.length > 0 ? messages[messages.length - 1].content.length : 0;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (streamingId) {
      el.scrollTop = el.scrollHeight;
    } else {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [messages.length, lastMessageLength, loading, streamingId]);

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  }

  async function handleCopy(msg: PearMessage) {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1800);
      onNotify?.('success', 'Copied Pear reply.');
    } catch {
      onNotify?.('error', 'Unable to copy text.');
    }
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Scrollable chat transcript */}
      <div
        ref={scrollRef}
        className={`flex-1 min-h-0 overflow-y-auto yume-scroll ${
          compact ? 'px-4 py-4 space-y-3.5' : 'px-4 sm:px-6 py-5 space-y-4'
        }`}
      >
        {messages.length === 0 ? (
          <div className={`${compact ? 'py-4' : 'py-8 sm:py-12'} max-w-xl mx-auto text-center space-y-5`}>
            <div className="mx-auto w-14 h-14 rounded-2xl bg-[#c4d1ca]/15 border border-[#c4d1ca]/35 flex items-center justify-center text-[#c4d1ca] shadow-lg shadow-[#c4d1ca]/10">
              <PearMark className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#e4dfe9]">
                Hey {user.stageName || user.name}, I&apos;m Pear
              </h3>
              <p className="text-xs sm:text-sm text-[#a198ac] leading-relaxed">
                {isAdminFullView
                  ? 'Ask me anything about music, Wavora Live rules, release queues, members, payouts, tickets, or track metadata.'
                  : 'Ask me anything about music, your releases, royalties, CRBT cuts, cover art specs, Spotify mapping, or growth strategy.'}
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {suggestions.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 hover:border-[#cfa7b8]/40 px-3.5 py-2 text-xs font-medium text-[#e4dfe9]/90 transition-colors cursor-pointer text-left"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div
                    className={`w-7 h-7 rounded-xl shrink-0 flex items-center justify-center mt-0.5 border ${
                      msg.isError
                        ? 'bg-[#d49a9e]/15 border-[#d49a9e]/35 text-[#dfb0b3]'
                        : 'bg-[#c4d1ca]/15 border-[#c4d1ca]/30 text-[#c4d1ca]'
                    }`}
                  >
                    <PearMark className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`group max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                    isUser
                      ? 'bg-[#cfa7b8] text-[#16141d] rounded-tr-md'
                      : msg.isError
                        ? 'bg-[#d49a9e]/12 border border-[#d49a9e]/30 text-[#dfb0b3] rounded-tl-md'
                        : 'bg-white/[0.06] border border-white/10 text-[#e4dfe9] rounded-tl-md'
                  }`}
                >
                  {isUser ? (
                    <p className="text-[13px] sm:text-sm font-medium whitespace-pre-wrap break-words leading-relaxed">
                      {msg.content}
                    </p>
                  ) : msg.isError ? (
                    <div className="space-y-2 text-xs sm:text-sm">
                      <p>{msg.content}</p>
                      {lastFailedPrompt && (
                        <button
                          type="button"
                          onClick={() => void sendMessage(lastFailedPrompt)}
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 bg-white/10 hover:bg-white/15 text-[#e4dfe9] text-xs font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <FormattedPearText content={msg.content} />
                      {msg.isStreaming ? (
                        <span className="inline-block w-1.5 h-3.5 ml-0.5 align-middle rounded-sm bg-[#c4d1ca] animate-pulse" />
                      ) : (
                        <div className="mt-2 flex items-center justify-between gap-2 pt-1.5 border-t border-white/6">
                          <span className="text-[10px] font-semibold tracking-wider uppercase text-[#c4d1ca]/75">
                            Pear
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg)}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#a198ac] hover:text-[#e4dfe9] cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-[#c4d1ca]" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}

        {loading && !hasVisibleStreamingBubble && (
          <div className="flex gap-2.5 justify-start">
            <div className="w-7 h-7 rounded-xl shrink-0 flex items-center justify-center mt-0.5 bg-[#c4d1ca]/15 border border-[#c4d1ca]/30 text-[#c4d1ca]">
              <PearMark className="w-4 h-4 animate-pulse" />
            </div>
            <div className="rounded-2xl rounded-tl-md bg-white/[0.06] border border-white/10 px-4 py-3 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#c4d1ca] animate-bounce [animation-delay:-0.2s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#c4d1ca] animate-bounce [animation-delay:-0.1s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#c4d1ca] animate-bounce" />
              <span className="ml-1.5 text-xs text-[#a198ac]">Pear is replying…</span>
            </div>
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleFormSubmit}
        className={`shrink-0 border-t border-white/10 bg-[#14121b]/65 ${
          compact ? 'p-3' : 'p-3.5 sm:p-4'
        }`}
      >
        <div className="flex items-end gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearChat}
              title="Clear conversation"
              aria-label="Clear conversation"
              className="w-10 h-10 shrink-0 rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 flex items-center justify-center text-[#a198ac] hover:text-[#dfb0b3] transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Pear about music or your distribution..."
            className="flex-1 min-h-[42px] max-h-[120px] yume-input rounded-2xl px-3.5 py-2.5 text-sm resize-none leading-snug"
          />
          {loading ? (
            <button
              type="button"
              onClick={stopStreaming}
              title="Stop reply"
              aria-label="Stop Pear reply"
              className="w-10 h-10 shrink-0 rounded-xl bg-[#d49a9e]/20 hover:bg-[#d49a9e]/30 border border-[#d49a9e]/45 text-[#dfb0b3] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send message to Pear"
              className="w-10 h-10 shrink-0 rounded-xl yume-cta flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
        <p className="mt-2 text-[10px] text-[#a198ac]/70 text-center">
          Pear specializes only in music &amp; your Wavora Live distribution data.
        </p>
      </form>
    </div>
  );
}

export function PearChatWorkspace({
  scopeKey,
  isAdminFullView,
  impersonatingUserId,
  user,
  snapshot,
  onNotify,
}: {
  scopeKey: string;
  isAdminFullView: boolean;
  impersonatingUserId: string | null;
  user: UserProfile;
  snapshot: DashboardSnapshot;
  onNotify?: (type: 'success' | 'error', message: string) => void;
}) {
  const stats = useMemo(() => {
    const processingCount = snapshot.releases.filter((r) => r.status === 'Processing').length;
    const liveCount = snapshot.releases.filter((r) => r.status === 'Live').length;
    const submittedCount = snapshot.releases.filter((r) => r.status === 'Submitted').length;

    let inr = 0;
    let usd = 0;
    for (const s of snapshot.statements) {
      if (s.currency === 'USD') usd += s.amount;
      else inr += s.amount;
    }

    if (isAdminFullView) {
      const pendingTickets = snapshot.tickets.filter((t) => t.status === 'Pending').length;
      const pendingPayouts = snapshot.payouts.filter((p) => p.status === 'Pending').length;
      return [
        { label: 'Releases', value: String(snapshot.releases.length) },
        { label: 'Submitted', value: String(submittedCount) },
        { label: 'Processing', value: String(processingCount) },
        { label: 'Pending Ops', value: String(pendingTickets + pendingPayouts) },
      ];
    }

    return [
      { label: 'Releases', value: String(snapshot.releases.length) },
      { label: 'Live', value: String(liveCount) },
      { label: 'Processing', value: String(processingCount) },
      {
        label: 'Royalties',
        value: inr > 0 || usd === 0 ? formatCurrency(inr, 'INR') : formatCurrency(usd, 'USD'),
      },
    ];
  }, [snapshot, isAdminFullView]);

  return (
    <div className="space-y-4">
      <div className="yume-panel rounded-[26px] sm:rounded-[30px] p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-[#c4d1ca]/15 border border-[#c4d1ca]/35 flex items-center justify-center text-[#c4d1ca] shrink-0">
            <PearMark className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#e4dfe9]">
                Pear
              </h1>
              <span className="text-[11px] font-semibold text-[#c4d1ca] uppercase tracking-[0.1em]">
                Music &amp; Distribution AI
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#a198ac] truncate">
              {isAdminFullView
                ? 'Connected to live platform queue, members, payouts & music guidance.'
                : 'Connected to your releases, tracks, royalties & music guidance.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          {stats.map((item) => (
            <div
              key={item.label}
              className="rounded-2xl bg-[#14121b]/65 border border-white/8 px-3.5 py-2.5 min-w-[88px]"
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#a198ac]">
                {item.label}
              </p>
              <p className="font-display text-base font-bold text-[#e4dfe9] font-tabular">
                {item.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="yume-panel rounded-[26px] sm:rounded-[30px] overflow-hidden h-[calc(100dvh-290px)] min-h-[440px] max-h-[760px] flex flex-col">
        <PearConversationPanel
          scopeKey={scopeKey}
          isAdminFullView={isAdminFullView}
          impersonatingUserId={impersonatingUserId}
          user={user}
          snapshot={snapshot}
          onNotify={onNotify}
        />
      </div>
    </div>
  );
}

export function PearQuickDrawer({
  open,
  onClose,
  onOpenFullView,
  scopeKey,
  isAdminFullView,
  impersonatingUserId,
  user,
  snapshot,
  onNotify,
}: {
  open: boolean;
  onClose: () => void;
  onOpenFullView: () => void;
  scopeKey: string;
  isAdminFullView: boolean;
  impersonatingUserId: string | null;
  user: UserProfile;
  snapshot: DashboardSnapshot;
  onNotify?: (type: 'success' | 'error', message: string) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#07050d]/65 backdrop-blur-sm"
            aria-hidden="true"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            role="dialog"
            aria-modal="true"
            aria-label="Pear AI Assistant"
            className="relative z-10 w-full sm:w-[440px] max-w-full h-[100dvh] bg-[#16131f] border-l border-white/10 shadow-2xl flex flex-col"
          >
            <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3.5 border-b border-white/10 bg-[#1a1625]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#c4d1ca]/15 border border-[#c4d1ca]/35 flex items-center justify-center text-[#c4d1ca] shrink-0">
                  <PearMark className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold text-[#e4dfe9] leading-tight">
                    Pear
                  </h2>
                  <p className="text-[11px] text-[#a198ac] truncate">
                    Music &amp; Distribution Assistant
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullView();
                  }}
                  title="Open full view"
                  aria-label="Open Pear full view"
                  className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#a198ac] hover:text-[#e4dfe9] cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Pear assistant"
                  className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#e4dfe9] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 flex flex-col">
              <PearConversationPanel
                scopeKey={scopeKey}
                isAdminFullView={isAdminFullView}
                impersonatingUserId={impersonatingUserId}
                user={user}
                snapshot={snapshot}
                compact
                onNotify={onNotify}
              />
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
