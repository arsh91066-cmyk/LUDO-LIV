import React, {useEffect, useRef, useState} from 'react';
import {Send, Smile} from 'lucide-react';
import {COLOR_THEMES, type ChatMessage} from '../shared/ludo';
import {
  AnimatedEmojiGlyph,
  ChatMessageContent,
  FUNNY_EMOJIS,
} from './AnimatedEmoji';

interface ChatPanelProps {
  messages: ChatMessage[];
  myId: string | null;
  unreadCount?: number;
  onRead?: () => void;
  onSend: (text: string) => void;
}

const QUICK_REPLIES = [
  'Nice roll! 🥳',
  'Haha! 😂',
  'Oh no! 😭',
  'Watch out! 😡',
  'GG! 👏',
];

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  myId,
  unreadCount = 0,
  onRead,
  onSend,
}) => {
  const [draft, setDraft] = useState('');
  const [emojiTrayOpen, setEmojiTrayOpen] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSend(trimmed);
    onRead?.();
    setDraft('');
    setEmojiTrayOpen(false);
  };

  return (
    <div
      onClick={() => onRead?.()}
      className="flex h-full w-full min-w-0 flex-col rounded-2xl border border-slate-800 bg-slate-900/90 overflow-hidden"
    >
      <div className="border-b border-slate-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-white">Table Chat</h3>
          {unreadCount > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 font-mono text-[10px] font-bold text-white">
              {unreadCount}
            </span>
          )}
        </div>
        <span className="text-xs text-slate-400 font-mono tabular-nums">
          {messages.length} msgs
        </span>
      </div>

      <div
        ref={listRef}
        className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-[180px] max-h-[300px] lg:max-h-[340px]"
      >
        {messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No messages yet. Say hello or send a funny reaction!
          </p>
        ) : (
          messages.map((m) => {
            const isMe = m.senderId === myId;
            const theme = COLOR_THEMES[m.senderColor];
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 mb-0.5 px-1">
                  <span className={`text-[11px] font-semibold ${theme.text}`}>
                    {isMe ? 'You' : m.senderName}
                  </span>
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-snug break-words ${
                    isMe
                      ? 'bg-emerald-600 text-white rounded-br-sm'
                      : 'bg-slate-800 text-slate-100 rounded-bl-sm'
                  }`}
                >
                  <ChatMessageContent text={m.text} />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Funny Animated Emoji 1-Tap Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2 border-t border-slate-800/70 bg-slate-950/40">
        {FUNNY_EMOJIS.map((em) => (
          <button
            key={em.id}
            type="button"
            title={`Send ${em.label}`}
            aria-label={`Send ${em.label} emoji`}
            onClick={() => {
              onSend(em.char);
              onRead?.();
            }}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-800/80 hover:bg-slate-700 active:scale-95 transition-all"
          >
            <AnimatedEmojiGlyph id={em.id} size={28} />
          </button>
        ))}
      </div>

      {/* Quick Replies */}
      <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2 border-t border-slate-800/70">
        {QUICK_REPLIES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => {
              onSend(phrase);
              onRead?.();
            }}
            className="min-h-[34px] rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            {phrase}
          </button>
        ))}
      </div>

      {/* Optional Labeled Emoji Picker Drawer for Typing */}
      {emojiTrayOpen && (
        <div className="grid grid-cols-5 gap-1.5 border-t border-slate-800 bg-slate-950/90 p-2.5">
          {FUNNY_EMOJIS.map((em) => (
            <button
              key={em.id}
              type="button"
              onClick={() => setDraft((prev) => `${prev}${em.char}`)}
              className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-slate-800 bg-slate-900 py-1.5 hover:bg-slate-800 transition-colors"
            >
              <AnimatedEmojiGlyph id={em.id} size={26} />
              <span className="text-[10px] font-medium text-slate-300 truncate max-w-full px-1">
                {em.label}
              </span>
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-800 p-2.5"
      >
        <button
          type="button"
          onClick={() => setEmojiTrayOpen((o) => !o)}
          aria-label="Toggle funny emoji picker"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
            emojiTrayOpen
              ? 'border-amber-400 bg-amber-500/20 text-amber-300'
              : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
          }`}
        >
          <Smile className="h-5 w-5" />
        </button>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={240}
          placeholder="Message table..."
          className="h-11 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Send message"
          disabled={!draft.trim()}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
};
