import {useCallback, useEffect, useRef, useState} from 'react';
import {
  type ChatMessage,
  COLOR_ORDER,
  type GameMode,
  type GameSoundEvent,
  getLegalTokenIds,
  getOuterTrackIndex,
  pickRandomColorsForCount,
  type PlayerColor,
  type RoomPlayer,
  type RoomState,
  SAFE_TRACK_INDICES,
  type TokenState,
} from '../shared/ludo';

export interface OfflineSeatConfig {
  name: string;
  isBot: boolean;
}

export interface OfflineMatchConfig {
  playerCount: 2 | 3 | 4;
  seats: OfflineSeatConfig[];
}

function createInitialTokens(): TokenState[] {
  return [
    {id: 0, progress: -1},
    {id: 1, progress: -1},
    {id: 2, progress: -1},
    {id: 3, progress: -1},
  ];
}

function rollDie(): number {
  return Math.floor(Math.random() * 6) + 1;
}

function chooseBotToken(
  room: RoomState,
  bot: RoomPlayer,
  legalIds: number[],
  dice: number
): number {
  if (legalIds.length === 1) return legalIds[0];

  let bestId = legalIds[0];
  let bestScore = -1;

  for (const id of legalIds) {
    const token = bot.tokens[id];
    const nextProg = token.progress === -1 ? 0 : token.progress + dice;
    let score = Math.random() * 2;

    if (nextProg === 56) score += 100;

    if (nextProg >= 0 && nextProg <= 50) {
      const targetIdx = getOuterTrackIndex(bot.color, nextProg);
      if (targetIdx !== null && !SAFE_TRACK_INDICES.has(targetIdx)) {
        for (const opp of room.players) {
          if (opp.color === bot.color) continue;
          const hitsOpp = opp.tokens.some(
            (ot) => getOuterTrackIndex(opp.color, ot.progress) === targetIdx
          );
          if (hitsOpp) score += 60;
        }
      }
      if (targetIdx !== null && SAFE_TRACK_INDICES.has(targetIdx)) score += 20;
    }

    if (token.progress === -1 && dice === 6) score += 30;
    score += nextProg * 0.4;

    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }

  return bestId;
}

function buildOfflineRoom(config: OfflineMatchConfig): RoomState {
  const mode: GameMode =
    config.playerCount === 2 ? '2p' : config.playerCount === 3 ? '3p' : '4p';
  const randomColors = pickRandomColorsForCount(config.playerCount);

  const players: RoomPlayer[] = config.seats
    .slice(0, config.playerCount)
    .map((seat, idx) => ({
      id: `offline-${idx}-${Date.now()}`,
      name: seat.name.trim() || (seat.isBot ? `Bot ${idx + 1}` : `Player ${idx + 1}`),
      color: randomColors[idx],
      isBot: seat.isBot,
      connected: true,
      inCall: false,
      camEnabled: false,
      micEnabled: false,
      tokens: createInitialTokens(),
      rank: null,
    }));

  // Sort clockwise around board so turns rotate naturally Red -> Green -> Yellow -> Blue
  players.sort(
    (a, b) => COLOR_ORDER.indexOf(a.color) - COLOR_ORDER.indexOf(b.color)
  );

  // Pick a random starter (prefer human first if mixed, or random among humans)
  const humanPlayers = players.filter((p) => !p.isBot);
  const starterPool = humanPlayers.length > 0 ? humanPlayers : players;
  const starter = starterPool[Math.floor(Math.random() * starterPool.length)];

  return {
    roomId: `offline-${Date.now()}`,
    code: 'OFFLINE',
    mode,
    isPrivate: true,
    hostId: starter.id,
    status: 'PLAYING',
    players,
    currentTurnColor: starter.color,
    phase: 'ROLL',
    diceValue: null,
    rollSeq: 0,
    consecutiveSixes: 0,
    legalTokenIds: [],
    turnDeadline: null,
    winnerColor: null,
    lastActionText: `Offline match started! ${starter.name} rolls first.`,
    messages: [],
  };
}

export function useOfflineLudo(
  onSoundEvent: (event: GameSoundEvent | 'chat') => void
) {
  const [offlineRoom, setOfflineRoom] = useState<RoomState | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  roomRef.current = offlineRoom;

  const lastConfigRef = useRef<OfflineMatchConfig | null>(null);
  const botTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noMoveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soundRef = useRef(onSoundEvent);
  soundRef.current = onSoundEvent;

  const clearBotTimer = useCallback(() => {
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
  }, []);

  const clearNoMoveTimer = useCallback(() => {
    if (noMoveTimerRef.current) {
      clearTimeout(noMoveTimerRef.current);
      noMoveTimerRef.current = null;
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    clearBotTimer();
    clearNoMoveTimer();
  }, [clearBotTimer, clearNoMoveTimer]);

  useEffect(() => clearAllTimers, [clearAllTimers]);

  const getNextColor = (players: RoomPlayer[], current: PlayerColor | null): PlayerColor => {
    const idx = players.findIndex((p) => p.color === current);
    for (let i = 1; i <= players.length; i++) {
      const cand = players[(idx + i) % players.length];
      if (cand.rank === null) return cand.color;
    }
    return players[0].color;
  };

  const executeOfflineMove = useCallback((tokenId: number) => {
    const prev = roomRef.current;
    if (!prev || prev.status !== 'PLAYING' || prev.phase !== 'MOVE' || prev.diceValue === null) {
      return;
    }
    if (!prev.legalTokenIds.includes(tokenId)) return;

    const currentPlayer = prev.players.find((p) => p.color === prev.currentTurnColor);
    if (!currentPlayer) return;

    const dice = prev.diceValue;
    const players = prev.players.map((p) => ({
      ...p,
      tokens: p.tokens.map((t) => ({...t})),
    }));
    const player = players.find((p) => p.color === prev.currentTurnColor)!;
    const token = player.tokens.find((t) => t.id === tokenId);
    if (!token) return;

    const newProgress = token.progress === -1 ? 0 : token.progress + dice;
    if (newProgress > 56) return;
    token.progress = newProgress;

    let capturedCount = 0;
    const landedTrack = getOuterTrackIndex(player.color, newProgress);
    if (landedTrack !== null && !SAFE_TRACK_INDICES.has(landedTrack)) {
      for (const opp of players) {
        if (opp.color === player.color) continue;
        for (const ot of opp.tokens) {
          if (getOuterTrackIndex(opp.color, ot.progress) === landedTrack) {
            ot.progress = -1;
            capturedCount++;
          }
        }
      }
    }

    const reachedHome = newProgress === 56;
    const allHome = player.tokens.every((t) => t.progress === 56);

    if (allHome) {
      player.rank = 1;
      soundRef.current('win');
      setOfflineRoom({
        ...prev,
        players,
        status: 'GAME_OVER',
        phase: 'FINISHED',
        winnerColor: player.color,
        legalTokenIds: [],
        lastActionText: `${player.name} won the offline match!`,
      });
      return;
    }

    let sound: GameSoundEvent = 'move';
    let bonusRoll = false;
    let actionText = `${player.name} moved a token`;

    if (capturedCount > 0) {
      sound = 'capture';
      bonusRoll = true;
      actionText = `${player.name} captured an opponent token! Bonus roll`;
    } else if (reachedHome) {
      sound = 'home';
      bonusRoll = true;
      actionText = `${player.name} got a token Home! Bonus roll`;
    } else if (dice === 6) {
      bonusRoll = true;
      actionText = `${player.name} rolled 6! Bonus roll`;
    }

    soundRef.current(sound);

    if (bonusRoll) {
      setOfflineRoom({
        ...prev,
        players,
        phase: 'ROLL',
        diceValue: null,
        legalTokenIds: [],
        lastActionText: actionText,
      });
    } else {
      const nextColor = getNextColor(players, player.color);
      const nextPlayer = players.find((p) => p.color === nextColor);
      setOfflineRoom({
        ...prev,
        players,
        currentTurnColor: nextColor,
        phase: 'ROLL',
        diceValue: null,
        consecutiveSixes: 0,
        legalTokenIds: [],
        lastActionText: `${actionText} · ${nextPlayer?.name ?? 'Next'}'s turn`,
      });
    }
  }, []);

  const executeOfflineRoll = useCallback(() => {
    const prev = roomRef.current;
    if (!prev || prev.status !== 'PLAYING' || prev.phase !== 'ROLL') return;

    const player = prev.players.find((p) => p.color === prev.currentTurnColor);
    if (!player) return;

    const dice = rollDie();
    const nextRollSeq = prev.rollSeq + 1;
    const nextSixes = dice === 6 ? prev.consecutiveSixes + 1 : 0;

    soundRef.current('roll');

    if (nextSixes >= 3) {
      setOfflineRoom({
        ...prev,
        diceValue: dice,
        rollSeq: nextRollSeq,
        consecutiveSixes: 0,
        phase: 'NO_MOVES',
        legalTokenIds: [],
        lastActionText: `${player.name} rolled three 6s! Turn skipped.`,
      });
      return;
    }

    const legal = getLegalTokenIds(player.tokens, dice);
    if (legal.length === 0) {
      setOfflineRoom({
        ...prev,
        diceValue: dice,
        rollSeq: nextRollSeq,
        consecutiveSixes: nextSixes,
        phase: 'NO_MOVES',
        legalTokenIds: [],
        lastActionText: `${player.name} rolled ${dice} (no moves)`,
      });
      return;
    }

    setOfflineRoom({
      ...prev,
      diceValue: dice,
      rollSeq: nextRollSeq,
      consecutiveSixes: nextSixes,
      phase: 'MOVE',
      legalTokenIds: legal,
      lastActionText: `${player.name} rolled ${dice}`,
    });
  }, []);

  // Automatically advance turn after NO_MOVES pause (isolated so bot effect never cancels it)
  useEffect(() => {
    clearNoMoveTimer();
    if (!offlineRoom || offlineRoom.status !== 'PLAYING' || offlineRoom.phase !== 'NO_MOVES') {
      return;
    }
    noMoveTimerRef.current = setTimeout(() => {
      const cur = roomRef.current;
      if (!cur || cur.status !== 'PLAYING' || cur.phase !== 'NO_MOVES') return;
      const nextColor = getNextColor(cur.players, cur.currentTurnColor);
      const nextPlayer = cur.players.find((p) => p.color === nextColor);
      soundRef.current('turn');
      setOfflineRoom({
        ...cur,
        currentTurnColor: nextColor,
        phase: 'ROLL',
        diceValue: null,
        consecutiveSixes: 0,
        legalTokenIds: [],
        lastActionText: `${nextPlayer?.name ?? 'Next'}'s turn`,
      });
    }, 950);
    return clearNoMoveTimer;
  }, [
    offlineRoom?.status,
    offlineRoom?.phase,
    offlineRoom?.rollSeq,
    clearNoMoveTimer,
  ]);

  // Schedule Bot turns automatically
  useEffect(() => {
    clearBotTimer();
    if (!offlineRoom || offlineRoom.status !== 'PLAYING') return;

    const currentPlayer = offlineRoom.players.find(
      (p) => p.color === offlineRoom.currentTurnColor
    );
    if (!currentPlayer || !currentPlayer.isBot) return;

    if (offlineRoom.phase === 'ROLL') {
      botTimerRef.current = setTimeout(() => {
        executeOfflineRoll();
      }, 950);
    } else if (
      offlineRoom.phase === 'MOVE' &&
      offlineRoom.legalTokenIds.length > 0 &&
      offlineRoom.diceValue !== null
    ) {
      botTimerRef.current = setTimeout(() => {
        const cur = roomRef.current;
        if (!cur || cur.phase !== 'MOVE' || cur.diceValue === null) return;
        const bot = cur.players.find((p) => p.color === cur.currentTurnColor);
        if (!bot || !bot.isBot) return;
        const chosen = chooseBotToken(cur, bot, cur.legalTokenIds, cur.diceValue);
        executeOfflineMove(chosen);
      }, 780);
    }
    return clearBotTimer;
  }, [
    offlineRoom?.status,
    offlineRoom?.phase,
    offlineRoom?.currentTurnColor,
    offlineRoom?.rollSeq,
    clearBotTimer,
    executeOfflineRoll,
    executeOfflineMove,
  ]);

  const startOfflineMatch = useCallback(
    (config: OfflineMatchConfig) => {
      clearAllTimers();
      lastConfigRef.current = config;
      const newRoom = buildOfflineRoom(config);
      setOfflineRoom(newRoom);
      soundRef.current('turn');
    },
    [clearAllTimers]
  );

  const rematchOffline = useCallback(() => {
    if (!lastConfigRef.current) return;
    clearAllTimers();
    const newRoom = buildOfflineRoom(lastConfigRef.current);
    setOfflineRoom(newRoom);
    soundRef.current('turn');
  }, [clearAllTimers]);

  const sendOfflineChat = useCallback((text: string) => {
    const trimmed = text.trim().slice(0, 240);
    if (!trimmed) return;
    setOfflineRoom((prev) => {
      if (!prev) return prev;
      const current = prev.players.find((p) => p.color === prev.currentTurnColor);
      const speaker =
        (current && !current.isBot ? current : prev.players.find((p) => !p.isBot)) ??
        prev.players[0];
      const msg: ChatMessage = {
        id: `off-msg-${Date.now()}-${Math.random()}`,
        senderId: speaker.id,
        senderName: speaker.name,
        senderColor: speaker.color,
        text: trimmed,
        timestamp: Date.now(),
      };
      return {
        ...prev,
        messages: [...prev.messages.slice(-49), msg],
      };
    });
    soundRef.current('chat');
  }, []);

  const exitOfflineMatch = useCallback(() => {
    clearAllTimers();
    setOfflineRoom(null);
  }, [clearAllTimers]);

  const rollOfflineDiceByHuman = useCallback(() => {
    const prev = roomRef.current;
    if (!prev || prev.status !== 'PLAYING' || prev.phase !== 'ROLL') return;
    const player = prev.players.find((p) => p.color === prev.currentTurnColor);
    if (!player || player.isBot) return;
    executeOfflineRoll();
  }, [executeOfflineRoll]);

  return {
    offlineRoom,
    startOfflineMatch,
    rollOfflineDice: rollOfflineDiceByHuman,
    moveOfflineToken: executeOfflineMove,
    rematchOffline,
    sendOfflineChat,
    exitOfflineMatch,
  };
}
