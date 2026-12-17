import React from 'react';

export type FunnyEmojiId =
  | 'laugh'
  | 'rofl'
  | 'angry'
  | 'weep'
  | 'cry'
  | 'crazy'
  | 'shock'
  | 'party'
  | 'cool'
  | 'clap';

export interface FunnyEmojiDef {
  id: FunnyEmojiId;
  char: string;
  label: string;
}

export const FUNNY_EMOJIS: FunnyEmojiDef[] = [
  {id: 'laugh', char: '😂', label: 'Laughing'},
  {id: 'rofl', char: '🤣', label: 'ROFL'},
  {id: 'angry', char: '😡', label: 'Angry'},
  {id: 'weep', char: '😢', label: 'Weeping'},
  {id: 'cry', char: '😭', label: 'Crying'},
  {id: 'crazy', char: '🤪', label: 'Tease'},
  {id: 'shock', char: '😱', label: 'Shocked'},
  {id: 'party', char: '🥳', label: 'Party'},
  {id: 'cool', char: '😎', label: 'Cool'},
  {id: 'clap', char: '👏', label: 'Clap'},
];

const CHAR_TO_EMOJI: Record<string, FunnyEmojiDef> = Object.fromEntries(
  FUNNY_EMOJIS.map((e) => [e.char, e])
);

export const AnimatedEmojiGlyph: React.FC<{
  id: FunnyEmojiId;
  size?: number;
  className?: string;
}> = ({id, size = 32, className = ''}) => {
  const uid = React.useId().replace(/:/g, '');
  const s = {width: size, height: size};

  switch (id) {
    case 'laugh':
      return (
        <span
          style={s}
          className={`inline-flex items-center justify-center emo-laugh ${className}`}
          aria-label="Laughing"
        >
          <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
            <circle cx="32" cy="32" r="27" fill="#FACC15" stroke="#B45309" strokeWidth="2.5" />
            <circle cx="24" cy="24" r="10" fill="#FEF08A" opacity="0.45" />
            {/* Laughing squinted eyes */}
            <path d="M16,25 Q22,19 27,25" fill="none" stroke="#0F172A" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M37,25 Q42,19 48,25" fill="none" stroke="#0F172A" strokeWidth="3.2" strokeLinecap="round" />
            {/* Big open laughing mouth */}
            <path d="M18,34 Q32,31 46,34 Q44,51 32,51 Q20,51 18,34 Z" fill="#7F1D1D" stroke="#0F172A" strokeWidth="2.2" />
            <path d="M22,35 L42,35 Q39,39 25,39 Z" fill="#FFFFFF" />
            <ellipse cx="32" cy="46" rx="8" ry="4" fill="#FB7185" />
            {/* Joy tears */}
            <path d="M12,28 Q7,33 11,38 Q15,35 12,28 Z" fill="#38BDF8" stroke="#0284C7" strokeWidth="1.2" className="emo-tear-drop" />
            <path d="M52,28 Q57,33 53,38 Q49,35 52,28 Z" fill="#38BDF8" stroke="#0284C7" strokeWidth="1.2" className="emo-tear-drop" />
          </svg>
        </span>
      );

    case 'rofl':
      return (
        <span
          style={s}
          className={`inline-flex items-center justify-center emo-rofl ${className}`}
          aria-label="Rolling on the floor laughing"
        >
          <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
            <circle cx="32" cy="32" r="27" fill="#FBBF24" stroke="#B45309" strokeWidth="2.5" />
            <path d="M17,22 L27,26 L17,30" fill="none" stroke="#0F172A" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M47,22 L37,26 L47,30" fill="none" stroke="#0F172A" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M18,35 Q32,32 46,35 Q45,52 32,52 Q19,52 18,35 Z" fill="#7F1D1D" stroke="#0F172A" strokeWidth="2.2" />
            <ellipse cx="32" cy="46" rx="9" ry="4.5" fill="#FB7185" />
            <path d="M10,27 Q5,32 9,37 Q13,34 10,27 Z" fill="#38BDF8" className="emo-tear-drop" />
            <path d="M54,27 Q59,32 55,37 Q51,34 54,27 Z" fill="#38BDF8" className="emo-tear-drop" />
          </svg>
        </span>
      );

    case 'angry':
      return (
        <span
          style={s}
          className={`inline-flex items-center justify-center emo-angry ${className}`}
          aria-label="Angry"
        >
          <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
            {/* Rising steam puffs */}
            <circle cx="14" cy="11" r="4.5" fill="#FCA5A5" className="emo-steam" />
            <circle cx="50" cy="11" r="4.5" fill="#FCA5A5" className="emo-steam" />
            <circle cx="32" cy="34" r="25" fill="#EF4444" stroke="#991B1B" strokeWidth="2.5" />
            {/* Furrowed angry brows */}
            <line x1="16" y1="23" x2="28" y2="29" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" />
            <line x1="48" y1="23" x2="36" y2="29" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" />
            {/* Glaring eyes */}
            <circle cx="23" cy="31" r="3.4" fill="#0F172A" />
            <circle cx="41" cy="31" r="3.4" fill="#0F172A" />
            <circle cx="24" cy="30" r="1.2" fill="#FFFFFF" />
            <circle cx="42" cy="30" r="1.2" fill="#FFFFFF" />
            {/* Gritted angry mouth */}
            <path d="M21,45 Q32,38 43,45" fill="none" stroke="#0F172A" strokeWidth="3.4" strokeLinecap="round" />
            <rect x="23" y="42" width="18" height="5" rx="2" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
            <line x1="29" y1="42" x2="29" y2="47" stroke="#0F172A" strokeWidth="1.2" />
            <line x1="35" y1="42" x2="35" y2="47" stroke="#0F172A" strokeWidth="1.2" />
          </svg>
        </span>
      );

    case 'weep':
      return (
        <span
          style={s}
          className={`inline-flex items-center justify-center emo-weep ${className}`}
          aria-label="Weeping"
        >
          <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
            <circle cx="32" cy="32" r="27" fill="#FDE047" stroke="#CA8A04" strokeWidth="2.5" />
            {/* Sad raised brows */}
            <path d="M16,22 Q21,18 26,21" fill="none" stroke="#0F172A" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M48,22 Q43,18 38,21" fill="none" stroke="#0F172A" strokeWidth="2.8" strokeLinecap="round" />
            {/* Puppy eyes */}
            <circle cx="22" cy="29" r="4.2" fill="#0F172A" />
            <circle cx="42" cy="29" r="4.2" fill="#0F172A" />
            <circle cx="23.5" cy="27.5" r="1.6" fill="#FFFFFF" />
            <circle cx="43.5" cy="27.5" r="1.6" fill="#FFFFFF" />
            {/* Quivering frown */}
            <path d="M22,46 Q32,39 42,46" fill="none" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
            {/* Falling tear */}
            <path d="M44,33 Q49,40 44,45 Q39,40 44,33 Z" fill="#38BDF8" stroke="#0284C7" strokeWidth="1.3" className="emo-tear-drop" />
          </svg>
        </span>
      );

    case 'cry':
      return (
        <span
          style={s}
          className={`inline-flex items-center justify-center emo-cry ${className}`}
          aria-label="Crying loudly"
        >
          <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
            <circle cx="32" cy="32" r="27" fill="#FACC15" stroke="#B45309" strokeWidth="2.5" />
            {/* Waterfall tears */}
            <rect x="17" y="28" width="9" height="27" rx="4.5" fill="#38BDF8" opacity="0.88" className="emo-tear-drop" />
            <rect x="38" y="28" width="9" height="27" rx="4.5" fill="#38BDF8" opacity="0.88" className="emo-tear-drop" />
            {/* Tightly shut crying eyes */}
            <path d="M15,27 Q22,22 28,27" fill="none" stroke="#0F172A" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M36,27 Q42,22 49,27" fill="none" stroke="#0F172A" strokeWidth="3.2" strokeLinecap="round" />
            {/* Wailing mouth */}
            <ellipse cx="32" cy="45" rx="9" ry="7.5" fill="#7F1D1D" stroke="#0F172A" strokeWidth="2.2" />
            <ellipse cx="32" cy="48.5" rx="5.5" ry="3" fill="#FB7185" />
          </svg>
        </span>
      );

    case 'crazy':
      return (
        <span
          style={s}
          className={`inline-flex items-center justify-center emo-crazy ${className}`}
          aria-label="Silly teasing"
        >
          <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
            <circle cx="32" cy="32" r="27" fill="#FACC15" stroke="#CA8A04" strokeWidth="2.5" />
            {/* Goofy mismatched eyes */}
            <circle cx="22" cy="25" r="6" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
            <circle cx="23" cy="24" r="2.7" fill="#0F172A" />
            <circle cx="42" cy="27" r="4.8" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
            <circle cx="41" cy="28" r="2.3" fill="#0F172A" />
            {/* Big silly grin + tongue */}
            <path d="M19,38 Q32,48 45,38" fill="#7F1D1D" stroke="#0F172A" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M27,42 L37,42 L37,51 Q32,57 27,51 Z" fill="#FB7185" stroke="#0F172A" strokeWidth="1.8" />
            <line x1="32" y1="43" x2="32" y2="51" stroke="#BE123C" strokeWidth="1.4" />
          </svg>
        </span>
      );

    case 'shock':
      return (
        <span
          style={s}
          className={`inline-flex items-center justify-center emo-shock ${className}`}
          aria-label="Shocked"
        >
          <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
            <defs>
              <linearGradient id={`shock-bg-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#93C5FD" />
                <stop offset="48%" stopColor="#FDE047" />
              </linearGradient>
            </defs>
            <circle cx="32" cy="32" r="27" fill={`url(#shock-bg-${uid})`} stroke="#1E40AF" strokeWidth="2.3" />
            <ellipse cx="22" cy="26" rx="5.5" ry="7" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
            <ellipse cx="42" cy="26" rx="5.5" ry="7" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
            <circle cx="22" cy="27" r="2.2" fill="#0F172A" />
            <circle cx="42" cy="27" r="2.2" fill="#0F172A" />
            <ellipse cx="32" cy="45" rx="6.5" ry="8.5" fill="#7F1D1D" stroke="#0F172A" strokeWidth="2.2" />
            {/* Hands on cheeks */}
            <ellipse cx="12" cy="45" rx="5" ry="8" fill="#FDE047" stroke="#B45309" strokeWidth="2" />
            <ellipse cx="52" cy="45" rx="5" ry="8" fill="#FDE047" stroke="#B45309" strokeWidth="2" />
          </svg>
        </span>
      );

    case 'party':
      return (
        <span
          style={s}
          className={`inline-flex items-center justify-center emo-party ${className}`}
          aria-label="Party celebration"
        >
          <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
            <circle cx="32" cy="34" r="25" fill="#FACC15" stroke="#B45309" strokeWidth="2.3" />
            {/* Party hat */}
            <polygon points="18,17 30,3 35,19" fill="#EC4899" stroke="#0F172A" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="30" cy="3" r="3" fill="#38BDF8" />
            <path d="M18,30 Q22,25 27,30" fill="none" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
            <path d="M37,30 Q42,25 46,30" fill="none" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
            <path d="M23,41 Q32,48 41,41" fill="none" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
            {/* Party blower */}
            <path d="M35,43 L54,37 L54,43 Z" fill="#34D399" stroke="#0F172A" strokeWidth="1.6" />
            <circle cx="53" cy="24" r="2.5" fill="#FB7185" />
            <circle cx="11" cy="23" r="2.5" fill="#38BDF8" />
          </svg>
        </span>
      );

    case 'cool':
      return (
        <span
          style={s}
          className={`inline-flex items-center justify-center emo-party ${className}`}
          aria-label="Cool"
        >
          <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
            <circle cx="32" cy="32" r="27" fill="#FACC15" stroke="#B45309" strokeWidth="2.5" />
            {/* Cool shades */}
            <rect x="11" y="20" width="19" height="12" rx="4" fill="#0F172A" />
            <rect x="34" y="20" width="19" height="12" rx="4" fill="#0F172A" />
            <line x1="29" y1="24" x2="35" y2="24" stroke="#0F172A" strokeWidth="3" />
            <line x1="15" y1="23" x2="21" y2="29" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
            <line x1="38" y1="23" x2="44" y2="29" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
            <path d="M22,43 Q34,49 44,39" fill="none" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </span>
      );

    case 'clap':
      return (
        <span
          style={s}
          className={`inline-flex items-center justify-center emo-laugh ${className}`}
          aria-label="Clapping"
        >
          <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
            {/* Spark lines */}
            <line x1="20" y1="8" x2="24" y2="15" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
            <line x1="32" y1="5" x2="32" y2="13" stroke="#FB7185" strokeWidth="3" strokeLinecap="round" />
            <line x1="44" y1="8" x2="40" y2="15" stroke="#34D399" strokeWidth="3" strokeLinecap="round" />
            {/* Clapping hands */}
            <ellipse cx="26" cy="38" rx="11" ry="16" transform="rotate(-20 26 38)" fill="#FDE047" stroke="#B45309" strokeWidth="2.2" />
            <ellipse cx="38" cy="36" rx="11" ry="16" transform="rotate(18 38 36)" fill="#FACC15" stroke="#B45309" strokeWidth="2.2" />
          </svg>
        </span>
      );
  }
};

// Renders chat text replacing supported funny emojis with custom animated SVGs
export const ChatMessageContent: React.FC<{
  text: string;
  compact?: boolean;
}> = ({text, compact = false}) => {
  const chars = Array.from(text.trim());
  const nonSpaceChars = chars.filter((ch) => ch.trim() !== '');
  const isPureEmojiBurst =
    nonSpaceChars.length > 0 &&
    nonSpaceChars.length <= 3 &&
    nonSpaceChars.every((ch) => Boolean(CHAR_TO_EMOJI[ch]));

  if (isPureEmojiBurst) {
    const glyphSize = compact ? 28 : nonSpaceChars.length === 1 ? 42 : 34;
    return (
      <span className="inline-flex items-center gap-1.5 py-0.5">
        {nonSpaceChars.map((ch, idx) => (
          <AnimatedEmojiGlyph
            key={idx}
            id={CHAR_TO_EMOJI[ch].id}
            size={glyphSize}
          />
        ))}
      </span>
    );
  }

  // Split text preserving funny emoji characters for inline animation
  const parts: React.ReactNode[] = [];
  let textBuffer = '';

  chars.forEach((ch, idx) => {
    const def = CHAR_TO_EMOJI[ch];
    if (def) {
      if (textBuffer) {
        parts.push(<React.Fragment key={`t-${idx}`}>{textBuffer}</React.Fragment>);
        textBuffer = '';
      }
      parts.push(
        <AnimatedEmojiGlyph
          key={`e-${idx}`}
          id={def.id}
          size={compact ? 18 : 22}
          className="align-middle mx-0.5"
        />
      );
    } else {
      textBuffer += ch;
    }
  });
  if (textBuffer) {
    parts.push(<React.Fragment key="t-end">{textBuffer}</React.Fragment>);
  }

  return <span className="inline-flex flex-wrap items-center gap-y-0.5">{parts}</span>;
};
