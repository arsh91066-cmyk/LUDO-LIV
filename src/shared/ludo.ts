export type PlayerColor = 'red' | 'green' | 'yellow' | 'blue';

export type GameMode = '2p' | '3p' | '4p';

export type AuthProvider = 'guest' | 'email' | 'google';

export interface AuthUser {
  id: string;
  name: string;
  provider: AuthProvider;
  email?: string;
}

export interface ActiveMatchSummary {
  roomId: string;
  code: string;
  mode: GameMode;
  status: 'LOBBY' | 'PLAYING';
  playerColor: PlayerColor;
  playersCount: number;
  humanCount: number;
  isHost: boolean;
  lastActionText: string;
  resumeToken: string;
}

export type TurnPhase = 'ROLL' | 'MOVE' | 'NO_MOVES' | 'FINISHED';

export interface TokenState {
  id: number; // 0..3
  progress: number; // -1 = in yard, 0..50 = outer track steps from start, 51..55 = home stretch, 56 = finished
}

export interface RoomPlayer {
  id: string;
  name: string;
  color: PlayerColor;
  isBot: boolean;
  connected: boolean;
  inCall: boolean;
  camEnabled: boolean;
  micEnabled: boolean;
  tokens: TokenState[];
  rank: number | null; // 1 = winner
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: PlayerColor;
  text: string;
  timestamp: number;
}

export type GameSoundEvent = 'roll' | 'move' | 'capture' | 'home' | 'win' | 'turn';

export interface RoomState {
  roomId: string;
  code: string;
  mode: GameMode;
  isPrivate: boolean;
  hostId: string;
  status: 'LOBBY' | 'PLAYING' | 'GAME_OVER';
  players: RoomPlayer[];
  currentTurnColor: PlayerColor | null;
  phase: TurnPhase;
  diceValue: number | null;
  rollSeq: number;
  consecutiveSixes: number;
  legalTokenIds: number[];
  turnDeadline: number | null;
  winnerColor: PlayerColor | null;
  lastActionText: string;
  messages: ChatMessage[];
}

export interface QueueStats {
  waiting2p: number;
  waiting3p: number;
  waiting4p: number;
  activeMatches: number;
  onlinePlayers: number;
}

export const COLOR_ORDER: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

export const MODE_COLORS: Record<GameMode, PlayerColor[]> = {
  '2p': ['red', 'yellow'],
  '3p': ['red', 'green', 'yellow'],
  '4p': ['red', 'green', 'yellow', 'blue'],
};

export function getColorsForPlayerCount(mode: GameMode, count: number): PlayerColor[] {
  if (count <= 2) return ['red', 'yellow'];
  if (count === 3) return ['red', 'green', 'yellow'];
  return MODE_COLORS[mode];
}

export function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getOppositeColor(color: PlayerColor): PlayerColor {
  switch (color) {
    case 'red':
      return 'yellow';
    case 'yellow':
      return 'red';
    case 'green':
      return 'blue';
    case 'blue':
      return 'green';
  }
}

export function pickRandomColorsForCount(count: number): PlayerColor[] {
  if (count <= 2) {
    const pairs: [PlayerColor, PlayerColor][] = [
      ['red', 'yellow'],
      ['green', 'blue'],
    ];
    const chosen = pairs[Math.floor(Math.random() * pairs.length)];
    return shuffleArray(chosen).slice(0, Math.max(1, count));
  }
  return shuffleArray(COLOR_ORDER).slice(0, Math.min(4, count));
}

export function pickRandomUnusedColor(
  usedColors: Set<PlayerColor>,
  targetCount?: number
): PlayerColor {
  if (targetCount === 2 && usedColors.size === 1) {
    const existing = Array.from(usedColors)[0];
    const opp = getOppositeColor(existing);
    if (!usedColors.has(opp)) return opp;
  }
  const available = COLOR_ORDER.filter((c) => !usedColors.has(c));
  if (available.length === 0) {
    return COLOR_ORDER[Math.floor(Math.random() * COLOR_ORDER.length)];
  }
  return available[Math.floor(Math.random() * available.length)];
}

export const START_OFFSET: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

// Safe track indices (4 start squares + 4 star squares)
export const SAFE_TRACK_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_TRACK_INDICES = new Set<number>([8, 21, 34, 47]);
export const START_TRACK_INDICES: Record<number, PlayerColor> = {
  0: 'red',
  13: 'green',
  26: 'yellow',
  39: 'blue',
};

// Exact 52 [row, col] coordinates on a 15x15 grid (0..14)
export const OUTER_TRACK_COORDS: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],             // 0..4   Red arm top
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],     // 5..10  Top arm left
  [0, 7], [0, 8],                                     // 11..12 Top turn
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],             // 13..17 Green start & down
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],// 18..23 Right arm top
  [7, 14], [8, 14],                                   // 24..25 Right turn
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],         // 26..30 Yellow start & left
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],// 31..36 Bottom arm right
  [14, 7], [14, 6],                                   // 37..38 Bottom turn
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],         // 39..43 Blue start & up
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],     // 44..49 Left arm bottom
  [7, 0], [6, 0],                                     // 50..51 Left turn
];

export const HOME_STRETCH_COORDS: Record<PlayerColor, [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

export const YARD_SLOT_COORDS: Record<PlayerColor, [number, number][]> = {
  red: [[1.35, 1.35], [1.35, 3.65], [3.65, 1.35], [3.65, 3.65]],
  green: [[1.35, 10.35], [1.35, 12.65], [3.65, 10.35], [3.65, 12.65]],
  yellow: [[10.35, 10.35], [10.35, 12.65], [12.65, 10.35], [12.65, 12.65]],
  blue: [[10.35, 1.35], [10.35, 3.65], [12.65, 1.35], [12.65, 3.65]],
};

export const HOME_GOAL_COORDS: Record<PlayerColor, [number, number]> = {
  red: [7, 6.12],
  green: [6.12, 7],
  yellow: [7, 7.88],
  blue: [7.88, 7],
};

export function getOuterTrackIndex(color: PlayerColor, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (START_OFFSET[color] + progress) % 52;
}

export function getTokenBoardCoord(
  color: PlayerColor,
  tokenId: number,
  progress: number
): [number, number] {
  if (progress < 0) {
    return YARD_SLOT_COORDS[color][tokenId];
  }
  if (progress <= 50) {
    const trackIdx = (START_OFFSET[color] + progress) % 52;
    return OUTER_TRACK_COORDS[trackIdx];
  }
  if (progress <= 55) {
    return HOME_STRETCH_COORDS[color][progress - 51];
  }
  return HOME_GOAL_COORDS[color];
}

export function getLegalTokenIds(tokens: TokenState[], dice: number): number[] {
  const legal: number[] = [];
  for (const token of tokens) {
    if (token.progress === 56) continue;
    if (token.progress === -1) {
      if (dice === 6) legal.push(token.id);
    } else if (token.progress + dice <= 56) {
      legal.push(token.id);
    }
  }
  return legal;
}

export const COLOR_THEMES: Record<
  PlayerColor,
  {
    label: string;
    bg: string;
    border: string;
    text: string;
    lightBg: string;
    hex: string;
    ring: string;
  }
> = {
  red: {
    label: 'Red',
    bg: 'bg-rose-600',
    border: 'border-rose-500',
    text: 'text-rose-400',
    lightBg: 'bg-rose-500/15',
    hex: '#E11D48',
    ring: 'ring-rose-400',
  },
  green: {
    label: 'Green',
    bg: 'bg-emerald-600',
    border: 'border-emerald-500',
    text: 'text-emerald-400',
    lightBg: 'bg-emerald-500/15',
    hex: '#059669',
    ring: 'ring-emerald-400',
  },
  yellow: {
    label: 'Amber',
    bg: 'bg-amber-500',
    border: 'border-amber-400',
    text: 'text-amber-400',
    lightBg: 'bg-amber-500/15',
    hex: '#D97706',
    ring: 'ring-amber-300',
  },
  blue: {
    label: 'Blue',
    bg: 'bg-blue-600',
    border: 'border-blue-500',
    text: 'text-blue-400',
    lightBg: 'bg-blue-500/15',
    hex: '#2563EB',
    ring: 'ring-blue-400',
  },
};
