import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {getApp, getApps, initializeApp} from 'firebase-admin/app';
import {getAuth as getAdminAuth, type Auth as AdminAuth} from 'firebase-admin/auth';
import {WebSocketServer, WebSocket} from 'ws';
import {
  type ActiveMatchSummary,
  type ChatMessage,
  COLOR_ORDER,
  type GameMode,
  type GameSoundEvent,
  getLegalTokenIds,
  getOuterTrackIndex,
  MODE_COLORS,
  pickRandomColorsForCount,
  pickRandomUnusedColor,
  type PlayerColor,
  type QueueStats,
  type RoomPlayer,
  type RoomState,
  SAFE_TRACK_INDICES,
  type TokenState,
} from './src/shared/ludo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TURN_TIMEOUT_MS = 25000;
const PARTIAL_MATCH_START_DELAY_MS = 15000;
const EMPTY_ROOM_GRACE_MS = 5 * 60 * 1000;

let adminAuth: AdminAuth | null = null;
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {projectId?: string};
    if (cfg.projectId && cfg.projectId !== 'remixed-project-id') {
      const adminApp = getApps().length
        ? getApp()
        : initializeApp({projectId: cfg.projectId});
      adminAuth = getAdminAuth(adminApp);
    }
  }
} catch (err) {
  console.warn('Firebase Admin token verifier unavailable:', err);
}

interface ClientSession {
  id: string;
  wsToken: string;
  ws: WebSocket;
  name: string;
  camEnabled: boolean;
  micEnabled: boolean;
  roomId: string | null;
  queueMode: GameMode | null;
}

interface InternalRoom {
  state: RoomState;
  turnTimer: ReturnType<typeof setTimeout> | null;
  botTimer: ReturnType<typeof setTimeout> | null;
  noMoveTimer: ReturnType<typeof setTimeout> | null;
  emptyGraceTimer: ReturnType<typeof setTimeout> | null;
}

const clients = new Map<string, ClientSession>();
const rooms = new Map<string, InternalRoom>();
const queues: Record<GameMode, string[]> = {
  '2p': [],
  '3p': [],
  '4p': [],
};
const queueAutoStart: Record<
  GameMode,
  {timer: ReturnType<typeof setTimeout>; autoStartAt: number} | null
> = {
  '2p': null,
  '3p': null,
  '4p': null,
};

const BOT_NAMES = ['Aarav Bot', 'Nova Bot', 'Kaito Bot', 'Zara Bot'];

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function createInitialTokens(): TokenState[] {
  return [
    {id: 0, progress: -1},
    {id: 1, progress: -1},
    {id: 2, progress: -1},
    {id: 3, progress: -1},
  ];
}

function parseGameMode(raw: unknown): GameMode {
  if (raw === '3p' || raw === '4p') return raw;
  return '2p';
}

function getNeededForMode(mode: GameMode): number {
  if (mode === '2p') return 2;
  if (mode === '3p') return 3;
  return 4;
}

function sendToClient(client: ClientSession | undefined, payload: unknown): void {
  if (!client || client.ws.readyState !== WebSocket.OPEN) return;
  client.ws.send(JSON.stringify(payload));
}

function broadcastRoom(room: InternalRoom, soundEvent?: GameSoundEvent): void {
  for (const player of room.state.players) {
    if (player.isBot || !player.connected) continue;
    const client = clients.get(player.id);
    if (client && client.roomId === room.state.roomId) {
      sendToClient(client, {
        type: 'room:state',
        room: room.state,
        soundEvent: soundEvent ?? null,
      });
    }
  }
}

function getQueueStats(): QueueStats {
  let activeMatches = 0;
  for (const r of rooms.values()) {
    if (r.state.status === 'PLAYING') activeMatches++;
  }
  return {
    waiting2p: queues['2p'].length,
    waiting3p: queues['3p'].length,
    waiting4p: queues['4p'].length,
    activeMatches,
    onlinePlayers: clients.size,
  };
}

function broadcastQueueStats(): void {
  const stats = getQueueStats();
  for (const client of clients.values()) {
    sendToClient(client, {type: 'queue:stats', stats});
  }
}

function clearQueueAutoStart(mode: GameMode): void {
  const entry = queueAutoStart[mode];
  if (entry) {
    clearTimeout(entry.timer);
    queueAutoStart[mode] = null;
  }
}

function removeFromQueues(clientId: string): GameMode | null {
  const c = clients.get(clientId);
  const prevMode = c?.queueMode ?? null;
  if (c) c.queueMode = null;
  queues['2p'] = queues['2p'].filter((id) => id !== clientId);
  queues['3p'] = queues['3p'].filter((id) => id !== clientId);
  queues['4p'] = queues['4p'].filter((id) => id !== clientId);
  return prevMode;
}

function clearRoomTimers(room: InternalRoom): void {
  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.noMoveTimer) {
    clearTimeout(room.noMoveTimer);
    room.noMoveTimer = null;
  }
}

function clearEmptyGraceTimer(room: InternalRoom): void {
  if (room.emptyGraceTimer) {
    clearTimeout(room.emptyGraceTimer);
    room.emptyGraceTimer = null;
  }
}

function findActiveMatchForPlayer(playerId: string): ActiveMatchSummary | null {
  for (const room of rooms.values()) {
    if (room.state.status === 'GAME_OVER') continue;
    const player = room.state.players.find((p) => !p.isBot && p.id === playerId);
    if (!player) continue;
    return {
      roomId: room.state.roomId,
      code: room.state.code,
      mode: room.state.mode,
      status: room.state.status,
      playerColor: player.color,
      playersCount: room.state.players.length,
      humanCount: room.state.players.filter((p) => !p.isBot).length,
      isHost: room.state.hostId === playerId,
      lastActionText: room.state.lastActionText,
      resumeToken: playerId,
    };
  }
  return null;
}

function getNextTurnColor(room: InternalRoom): PlayerColor {
  const players = room.state.players;
  const currentIdx = players.findIndex((p) => p.color === room.state.currentTurnColor);
  for (let offset = 1; offset <= players.length; offset++) {
    const candidate = players[(currentIdx + offset) % players.length];
    if (candidate.rank === null) {
      return candidate.color;
    }
  }
  return players[0].color;
}

function scheduleTurnActions(room: InternalRoom): void {
  clearRoomTimers(room);
  if (room.state.status !== 'PLAYING' || !room.state.currentTurnColor) return;

  // Pause turn progression if all human players are temporarily offline so they can resume cleanly
  const hasConnectedHuman = room.state.players.some((p) => !p.isBot && p.connected);
  if (!hasConnectedHuman) {
    room.state.turnDeadline = null;
    return;
  }

  const currentPlayer = room.state.players.find(
    (p) => p.color === room.state.currentTurnColor
  );
  if (!currentPlayer) return;

  room.state.turnDeadline = Date.now() + TURN_TIMEOUT_MS;

  if (currentPlayer.isBot || !currentPlayer.connected) {
    room.botTimer = setTimeout(() => {
      if (room.state.status !== 'PLAYING') return;
      if (room.state.phase === 'ROLL') {
        executeRoll(room, currentPlayer.id);
      } else if (room.state.phase === 'MOVE') {
        const chosenId = pickBestBotToken(room, currentPlayer);
        if (chosenId !== null) {
          executeMove(room, currentPlayer.id, chosenId);
        }
      }
    }, currentPlayer.isBot ? 750 : 2500);
    return;
  }

  room.turnTimer = setTimeout(() => {
    if (room.state.status !== 'PLAYING') return;
    if (room.state.currentTurnColor !== currentPlayer.color) return;
    if (room.state.phase === 'ROLL') {
      executeRoll(room, currentPlayer.id);
    } else if (room.state.phase === 'MOVE') {
      const fallbackToken = room.state.legalTokenIds[0];
      if (fallbackToken !== undefined) {
        executeMove(room, currentPlayer.id, fallbackToken);
      }
    }
  }, TURN_TIMEOUT_MS);
}

function pickBestBotToken(room: InternalRoom, bot: RoomPlayer): number | null {
  const dice = room.state.diceValue;
  const legal = room.state.legalTokenIds;
  if (!dice || legal.length === 0) return null;

  let bestId = legal[0];
  let bestScore = -999;

  for (const tid of legal) {
    const token = bot.tokens[tid];
    const nextProg = token.progress === -1 ? 0 : token.progress + dice;
    let score = 0;

    if (nextProg === 56) score += 120;

    if (nextProg >= 0 && nextProg <= 50) {
      const targetIdx = getOuterTrackIndex(bot.color, nextProg);
      if (targetIdx !== null && !SAFE_TRACK_INDICES.has(targetIdx)) {
        for (const opp of room.state.players) {
          if (opp.color === bot.color) continue;
          const hit = opp.tokens.some(
            (ot) => getOuterTrackIndex(opp.color, ot.progress) === targetIdx
          );
          if (hit) score += 95;
        }
      }
      if (targetIdx !== null && SAFE_TRACK_INDICES.has(targetIdx)) {
        score += 35;
      }
    }

    if (token.progress === -1) score += 55;
    if (token.progress <= 50 && nextProg > 50) score += 65;
    score += nextProg * 0.4;

    if (score > bestScore) {
      bestScore = score;
      bestId = tid;
    }
  }

  return bestId;
}

function advanceTurn(room: InternalRoom): void {
  room.state.currentTurnColor = getNextTurnColor(room);
  room.state.phase = 'ROLL';
  room.state.diceValue = null;
  room.state.consecutiveSixes = 0;
  room.state.legalTokenIds = [];
  const nextP = room.state.players.find((p) => p.color === room.state.currentTurnColor);
  if (nextP) {
    room.state.lastActionText = `${nextP.name}'s turn to roll`;
  }
  broadcastRoom(room, 'turn');
  scheduleTurnActions(room);
}

function executeRoll(room: InternalRoom, playerId: string): void {
  if (room.state.status !== 'PLAYING' || room.state.phase !== 'ROLL') return;
  const player = room.state.players.find((p) => p.id === playerId);
  if (!player || player.color !== room.state.currentTurnColor) return;

  clearRoomTimers(room);

  const dice = Math.floor(Math.random() * 6) + 1;
  room.state.diceValue = dice;
  room.state.rollSeq += 1;

  if (dice === 6) {
    room.state.consecutiveSixes += 1;
  } else {
    room.state.consecutiveSixes = 0;
  }

  if (room.state.consecutiveSixes >= 3) {
    room.state.phase = 'NO_MOVES';
    room.state.legalTokenIds = [];
    room.state.lastActionText = `${player.name} rolled three 6s — turn forfeited`;
    broadcastRoom(room, 'roll');
    room.noMoveTimer = setTimeout(() => advanceTurn(room), 1500);
    return;
  }

  const legal = getLegalTokenIds(player.tokens, dice);
  room.state.legalTokenIds = legal;

  if (legal.length === 0) {
    room.state.phase = 'NO_MOVES';
    room.state.lastActionText = `${player.name} rolled ${dice} — no moves available`;
    broadcastRoom(room, 'roll');
    room.noMoveTimer = setTimeout(() => advanceTurn(room), 1450);
    return;
  }

  room.state.phase = 'MOVE';
  room.state.lastActionText = `${player.name} rolled ${dice}`;
  broadcastRoom(room, 'roll');
  scheduleTurnActions(room);
}

function executeMove(room: InternalRoom, playerId: string, tokenId: number): void {
  if (room.state.status !== 'PLAYING' || room.state.phase !== 'MOVE') return;
  const player = room.state.players.find((p) => p.id === playerId);
  if (!player || player.color !== room.state.currentTurnColor) return;
  if (!room.state.legalTokenIds.includes(tokenId) || room.state.diceValue === null) return;

  clearRoomTimers(room);

  const dice = room.state.diceValue;
  const token = player.tokens[tokenId];
  const prevProgress = token.progress;
  const newProgress = prevProgress === -1 ? 0 : prevProgress + dice;
  token.progress = newProgress;

  let capturedSomeone = false;
  const capturedNames: string[] = [];

  if (newProgress >= 0 && newProgress <= 50) {
    const landedTrack = getOuterTrackIndex(player.color, newProgress);
    if (landedTrack !== null && !SAFE_TRACK_INDICES.has(landedTrack)) {
      for (const opp of room.state.players) {
        if (opp.color === player.color) continue;
        for (const oppToken of opp.tokens) {
          const oppTrack = getOuterTrackIndex(opp.color, oppToken.progress);
          if (oppTrack === landedTrack) {
            oppToken.progress = -1;
            capturedSomeone = true;
            if (!capturedNames.includes(opp.name)) {
              capturedNames.push(opp.name);
            }
          }
        }
      }
    }
  }

  const reachedHome = newProgress === 56;
  const allFinished = player.tokens.every((t) => t.progress === 56);

  if (allFinished && player.rank === null) {
    const finishedCount = room.state.players.filter((p) => p.rank !== null).length;
    player.rank = finishedCount + 1;
    room.state.status = 'GAME_OVER';
    room.state.phase = 'FINISHED';
    room.state.winnerColor = player.color;
    room.state.legalTokenIds = [];
    room.state.turnDeadline = null;
    room.state.lastActionText = `${player.name} won the match!`;
    broadcastRoom(room, 'win');
    broadcastQueueStats();
    return;
  }

  let sound: GameSoundEvent = 'move';
  if (capturedSomeone) {
    sound = 'capture';
    room.state.lastActionText = `${player.name} captured ${capturedNames.join(', ')}! Bonus roll`;
  } else if (reachedHome) {
    sound = 'home';
    room.state.lastActionText = `${player.name} reached Home! Bonus roll`;
  } else if (prevProgress === -1) {
    room.state.lastActionText = `${player.name} deployed a token`;
  } else {
    room.state.lastActionText = `${player.name} moved ${dice} steps`;
  }

  if (dice === 6 || capturedSomeone || reachedHome) {
    room.state.phase = 'ROLL';
    room.state.diceValue = null;
    room.state.legalTokenIds = [];
    if (dice !== 6) room.state.consecutiveSixes = 0;
    broadcastRoom(room, sound);
    scheduleTurnActions(room);
  } else {
    broadcastRoom(room, sound);
    advanceTurn(room);
  }
}

function createRoomFromClients(
  mode: GameMode,
  isPrivate: boolean,
  hostSession: ClientSession,
  otherSessions: ClientSession[],
  fillWithBots: boolean
): InternalRoom {
  const fullModeColors = MODE_COLORS[mode];
  const allSessions = [hostSession, ...otherSessions].slice(0, fullModeColors.length);
  const totalCount = fillWithBots ? fullModeColors.length : allSessions.length;

  const assignedColors =
    isPrivate && !fillWithBots && allSessions.length === 1
      ? [COLOR_ORDER[Math.floor(Math.random() * COLOR_ORDER.length)]]
      : pickRandomColorsForCount(totalCount);

  const roomId = makeId('room');
  let code = makeRoomCode();
  while (Array.from(rooms.values()).some((r) => r.state.code === code)) {
    code = makeRoomCode();
  }

  const players: RoomPlayer[] = [];
  for (let i = 0; i < allSessions.length; i++) {
    const s = allSessions[i];
    players.push({
      id: s.id,
      name: s.name,
      color: assignedColors[i],
      isBot: false,
      connected: true,
      inCall: false,
      camEnabled: s.camEnabled,
      micEnabled: s.micEnabled,
      tokens: createInitialTokens(),
      rank: null,
    });
  }

  if (fillWithBots) {
    let botIdx = 0;
    while (players.length < fullModeColors.length) {
      const seatIdx = players.length;
      players.push({
        id: makeId('bot'),
        name: BOT_NAMES[botIdx % BOT_NAMES.length],
        color: assignedColors[seatIdx],
        isBot: true,
        connected: true,
        inCall: false,
        camEnabled: false,
        micEnabled: false,
        tokens: createInitialTokens(),
        rank: null,
      });
      botIdx++;
    }
  }

  const shouldStartNow = !isPrivate || players.length === fullModeColors.length;
  if (shouldStartNow) {
    players.sort(
      (a, b) => COLOR_ORDER.indexOf(a.color) - COLOR_ORDER.indexOf(b.color)
    );
  }

  const state: RoomState = {
    roomId,
    code,
    mode,
    isPrivate,
    hostId: hostSession.id,
    status: shouldStartNow ? 'PLAYING' : 'LOBBY',
    players,
    currentTurnColor: shouldStartNow ? players[0].color : null,
    phase: 'ROLL',
    diceValue: null,
    rollSeq: 0,
    consecutiveSixes: 0,
    legalTokenIds: [],
    turnDeadline: shouldStartNow ? Date.now() + TURN_TIMEOUT_MS : null,
    winnerColor: null,
    lastActionText: shouldStartNow
      ? `Match started with ${players.length} players! ${players[0].name} rolls first.`
      : `Room ${code} created. Waiting for players...`,
    messages: [],
  };

  const room: InternalRoom = {
    state,
    turnTimer: null,
    botTimer: null,
    noMoveTimer: null,
    emptyGraceTimer: null,
  };
  rooms.set(roomId, room);

  for (const s of allSessions) {
    removeFromQueues(s.id);
    s.roomId = roomId;
  }

  broadcastRoom(room);
  if (shouldStartNow) {
    scheduleTurnActions(room);
  }
  broadcastQueueStats();
  return room;
}

function startJoinedMatchFromQueue(mode: GameMode): void {
  clearQueueAutoStart(mode);
  queues[mode] = queues[mode].filter((id) => {
    const c = clients.get(id);
    return c && c.ws.readyState === WebSocket.OPEN && !c.roomId;
  });
  const needed = getNeededForMode(mode);
  if (queues[mode].length < 2) {
    tryMatchmake(mode);
    return;
  }
  const pickedIds = queues[mode].splice(0, needed);
  const pickedSessions = pickedIds
    .map((id) => clients.get(id))
    .filter((c): c is ClientSession => Boolean(c));
  if (pickedSessions.length >= 2) {
    createRoomFromClients(mode, false, pickedSessions[0], pickedSessions.slice(1), false);
  }
  tryMatchmake(mode);
}

function tryMatchmake(mode: GameMode): void {
  const needed = getNeededForMode(mode);
  queues[mode] = queues[mode].filter((id) => {
    const c = clients.get(id);
    return c && c.ws.readyState === WebSocket.OPEN && !c.roomId;
  });

  while (queues[mode].length >= needed) {
    clearQueueAutoStart(mode);
    const pickedIds = queues[mode].splice(0, needed);
    const pickedSessions = pickedIds
      .map((id) => clients.get(id))
      .filter((c): c is ClientSession => Boolean(c));
    if (pickedSessions.length === needed) {
      createRoomFromClients(mode, false, pickedSessions[0], pickedSessions.slice(1), false);
    }
  }

  // If 3P or 4P has >= 2 players waiting but isn't full yet, auto-start with joined players after 15s
  if ((mode === '3p' || mode === '4p') && queues[mode].length >= 2) {
    if (!queueAutoStart[mode]) {
      const autoStartAt = Date.now() + PARTIAL_MATCH_START_DELAY_MS;
      const timer = setTimeout(() => {
        queueAutoStart[mode] = null;
        startJoinedMatchFromQueue(mode);
      }, PARTIAL_MATCH_START_DELAY_MS);
      queueAutoStart[mode] = {timer, autoStartAt};
    }
  } else {
    clearQueueAutoStart(mode);
  }

  const autoStartAt = queueAutoStart[mode]?.autoStartAt ?? null;
  for (const id of queues[mode]) {
    const c = clients.get(id);
    sendToClient(c, {
      type: 'matchmake:waiting',
      mode,
      playersInQueue: queues[mode].length,
      needed,
      autoStartAt,
    });
  }
  broadcastQueueStats();
}

function handleDisconnectFromRoom(session: ClientSession): void {
  if (!session.roomId) return;
  const room = rooms.get(session.roomId);
  session.roomId = null;
  if (!room) return;

  const player = room.state.players.find((p) => p.id === session.id && !p.isBot);
  if (!player) return;

  // Keep player's seat and exact token positions intact so they can reconnect!
  player.connected = false;
  player.inCall = false;
  player.camEnabled = false;
  player.micEnabled = false;

  const connectedHumans = room.state.players.filter(
    (p) => !p.isBot && p.connected
  );

  for (const other of connectedHumans) {
    sendToClient(clients.get(other.id), {
      type: 'webrtc:peer_left',
      peerId: session.id,
    });
  }

  if (connectedHumans.length === 0) {
    clearRoomTimers(room);
    if (room.state.status === 'GAME_OVER') {
      rooms.delete(room.state.roomId);
      broadcastQueueStats();
      return;
    }
    // Pause match and hold the room for 5 minutes so accidental app close can recover cleanly
    room.state.turnDeadline = null;
    clearEmptyGraceTimer(room);
    room.emptyGraceTimer = setTimeout(() => {
      clearRoomTimers(room);
      rooms.delete(room.state.roomId);
      broadcastQueueStats();
    }, EMPTY_ROOM_GRACE_MS);
    return;
  }

  room.state.lastActionText = `${player.name} went offline (can reconnect)`;
  broadcastRoom(room);
  if (room.state.status === 'PLAYING' && room.state.currentTurnColor === player.color) {
    scheduleTurnActions(room);
  }
}

function handleLeaveRoom(session: ClientSession, explicitRoomId?: string): void {
  const targetRoomId = explicitRoomId ?? session.roomId;
  if (!targetRoomId) return;
  const room = rooms.get(targetRoomId);
  if (session.roomId === targetRoomId) {
    session.roomId = null;
  }
  if (!room) return;

  const player = room.state.players.find((p) => p.id === session.id);
  if (!player) return;

  const otherConnectedHumans = room.state.players.filter(
    (p) => !p.isBot && p.id !== session.id && p.connected
  );
  const otherAnyHumans = room.state.players.filter(
    (p) => !p.isBot && p.id !== session.id
  );

  if (otherAnyHumans.length === 0 || otherConnectedHumans.length === 0 && room.state.status === 'GAME_OVER') {
    clearRoomTimers(room);
    clearEmptyGraceTimer(room);
    rooms.delete(room.state.roomId);
    broadcastQueueStats();
    return;
  }

  if (room.state.status === 'LOBBY') {
    room.state.players = room.state.players.filter((p) => p.id !== session.id);
    if (room.state.players.filter((p) => !p.isBot).length === 0) {
      clearRoomTimers(room);
      clearEmptyGraceTimer(room);
      rooms.delete(room.state.roomId);
      broadcastQueueStats();
      return;
    }
    if (room.state.hostId === session.id && room.state.players.length > 0) {
      room.state.hostId = room.state.players[0].id;
    }
    room.state.lastActionText = `${player.name} left the lobby`;
  } else {
    player.connected = false;
    player.isBot = true;
    player.inCall = false;
    player.camEnabled = false;
    player.micEnabled = false;
    player.name = `${player.name} (Bot)`;
    room.state.lastActionText = `${player.name} took over after leave`;
    if (room.state.currentTurnColor === player.color) {
      scheduleTurnActions(room);
    }
  }

  for (const other of otherConnectedHumans) {
    sendToClient(clients.get(other.id), {
      type: 'webrtc:peer_left',
      peerId: session.id,
    });
  }

  if (otherConnectedHumans.length === 0) {
    clearRoomTimers(room);
    room.state.turnDeadline = null;
    clearEmptyGraceTimer(room);
    room.emptyGraceTimer = setTimeout(() => {
      clearRoomTimers(room);
      rooms.delete(room.state.roomId);
      broadcastQueueStats();
    }, EMPTY_ROOM_GRACE_MS);
  }

  broadcastRoom(room);
  broadcastQueueStats();
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ok: true, stats: getQueueStats()});
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({noServer: true});

  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => {});
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (pathname !== '/__vite_hmr') {
      socket.destroy();
    }
  });

  // Keep WebSockets alive across Cloud Run & mobile proxies
  const heartbeatInterval = setInterval(() => {
    for (const client of clients.values()) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.ping();
      }
    }
  }, 25000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (ws) => {
    const wsToken = makeId('ws');
    let session: ClientSession = {
      id: makeId('temp'),
      wsToken,
      ws,
      name: `Guest ${Math.floor(1000 + Math.random() * 9000)}`,
      camEnabled: true,
      micEnabled: true,
      roomId: null,
      queueMode: null,
    };
    let authenticated = false;

    ws.on('error', () => {});

    ws.on('message', async (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      switch (msg.type) {
        case 'ping': {
          sendToClient(session, {type: 'pong'});
          break;
        }

        case 'auth:session':
        case 'auth:guest': {
          let resolvedId: string;
          let resolvedGuestToken: string | null = null;
          let resolvedName = String(msg.name || '').trim().slice(0, 18);

          if (typeof msg.idToken === 'string' && msg.idToken.length > 0 && adminAuth) {
            try {
              const decoded = await adminAuth.verifyIdToken(msg.idToken);
              resolvedId = `fb_${decoded.uid}`;
              if (!resolvedName) {
                resolvedName =
                  String(decoded.name || decoded.email?.split('@')[0] || 'Player').slice(0, 18);
              }
            } catch {
              sendToClient(session, {
                type: 'auth:error',
                message: 'Session expired. Please sign in again.',
              });
              return;
            }
          } else {
            const rawToken = typeof msg.guestToken === 'string' ? msg.guestToken.trim() : '';
            const safeToken = /^[a-zA-Z0-9_-]{8,64}$/.test(rawToken)
              ? rawToken
              : makeId('gt');
            resolvedGuestToken = safeToken;
            resolvedId = `guest_${safeToken}`;
          }

          if (!resolvedName) {
            resolvedName = `Guest ${Math.floor(1000 + Math.random() * 9000)}`;
          }

          // Clean up any previous socket reference for the same user identity
          const existingClient = clients.get(resolvedId);
          if (existingClient && existingClient.wsToken !== wsToken) {
            existingClient.ws.onclose = null;
            try {
              existingClient.ws.close();
            } catch {
              // ignore
            }
          }

          if (authenticated && session.id !== resolvedId) {
            clients.delete(session.id);
          }

          session.id = resolvedId;
          session.name = resolvedName;
          session.camEnabled = Boolean(msg.camEnabled);
          session.micEnabled = Boolean(msg.micEnabled);
          authenticated = true;
          clients.set(resolvedId, session);

          const activeMatch = findActiveMatchForPlayer(resolvedId);

          // If the client was already inside an active room and experienced a transient WS drop,
          // rebind immediately when requested via autoReconnectRoomId
          const autoRoomId =
            typeof msg.autoReconnectRoomId === 'string' ? msg.autoReconnectRoomId : null;
          if (autoRoomId && activeMatch && activeMatch.roomId === autoRoomId) {
            const room = rooms.get(autoRoomId);
            const player = room?.state.players.find((p) => !p.isBot && p.id === resolvedId);
            if (room && player) {
              clearEmptyGraceTimer(room);
              session.roomId = room.state.roomId;
              player.connected = true;
              player.camEnabled = session.camEnabled;
              player.micEnabled = session.micEnabled;
              sendToClient(session, {
                type: 'auth:ok',
                playerId: session.id,
                name: session.name,
                guestToken: resolvedGuestToken,
                stats: getQueueStats(),
                activeMatch: null,
              });
              broadcastRoom(room);
              if (room.state.status === 'PLAYING' && !room.turnTimer && !room.botTimer && !room.noMoveTimer) {
                scheduleTurnActions(room);
              }
              broadcastQueueStats();
              break;
            }
          }

          sendToClient(session, {
            type: 'auth:ok',
            playerId: session.id,
            name: session.name,
            guestToken: resolvedGuestToken,
            stats: getQueueStats(),
            activeMatch,
          });
          broadcastQueueStats();
          break;
        }

        case 'room:reconnect': {
          if (!authenticated) break;
          const activeMatch =
            typeof msg.roomId === 'string'
              ? (() => {
                  const r = rooms.get(msg.roomId);
                  if (!r || r.state.status === 'GAME_OVER') return null;
                  const p = r.state.players.find((pl) => !pl.isBot && pl.id === session.id);
                  return p ? r : null;
                })()
              : null;

          if (!activeMatch) {
            sendToClient(session, {
              type: 'room:error',
              message: 'That match has already ended.',
            });
            sendToClient(session, {type: 'room:abandoned'});
            break;
          }

          const player = activeMatch.state.players.find(
            (p) => !p.isBot && p.id === session.id
          );
          if (!player) break;

          clearEmptyGraceTimer(activeMatch);
          removeFromQueues(session.id);
          session.roomId = activeMatch.state.roomId;
          player.connected = true;
          player.camEnabled = session.camEnabled;
          player.micEnabled = session.micEnabled;
          activeMatch.state.lastActionText = `${player.name} reconnected to the match!`;
          broadcastRoom(activeMatch);

          if (
            activeMatch.state.status === 'PLAYING' &&
            !activeMatch.turnTimer &&
            !activeMatch.botTimer &&
            !activeMatch.noMoveTimer
          ) {
            scheduleTurnActions(activeMatch);
          }
          broadcastQueueStats();
          break;
        }

        case 'room:abandon': {
          if (!authenticated) break;
          const targetId = typeof msg.roomId === 'string' ? msg.roomId : undefined;
          handleLeaveRoom(session, targetId);
          sendToClient(session, {type: 'room:abandoned'});
          break;
        }

        case 'matchmake:join': {
          if (!authenticated) break;
          const mode = parseGameMode(msg.mode);
          if (session.roomId) handleLeaveRoom(session);
          const prevMode = removeFromQueues(session.id);
          if (prevMode && prevMode !== mode) {
            tryMatchmake(prevMode);
          }
          session.queueMode = mode;
          queues[mode].push(session.id);
          tryMatchmake(mode);
          break;
        }

        case 'matchmake:cancel': {
          if (!authenticated) break;
          const prevMode = removeFromQueues(session.id);
          if (prevMode) {
            tryMatchmake(prevMode);
          } else {
            broadcastQueueStats();
          }
          sendToClient(session, {type: 'matchmake:cancelled'});
          break;
        }

        case 'matchmake:start_joined': {
          if (!authenticated) break;
          const mode = parseGameMode(msg.mode);
          if (queues[mode].includes(session.id) && queues[mode].length >= 2) {
            startJoinedMatchFromQueue(mode);
          }
          break;
        }

        case 'matchmake:fill_bots': {
          if (!authenticated) break;
          const mode = parseGameMode(msg.mode);
          removeFromQueues(session.id);
          const extraLimit = getNeededForMode(mode) - 1;
          const extraIds = queues[mode].splice(0, extraLimit);
          const extraSessions = extraIds
            .map((id) => clients.get(id))
            .filter((c): c is ClientSession => Boolean(c && c.id !== session.id));
          tryMatchmake(mode);
          createRoomFromClients(mode, false, session, extraSessions, true);
          break;
        }

        case 'room:create': {
          if (!authenticated) break;
          const mode = parseGameMode(msg.mode);
          if (session.roomId) handleLeaveRoom(session);
          removeFromQueues(session.id);
          createRoomFromClients(mode, true, session, [], false);
          break;
        }

        case 'room:join': {
          if (!authenticated) break;
          const code = String(msg.code || '').trim().toUpperCase();
          const targetRoom = Array.from(rooms.values()).find(
            (r) => r.state.code === code && r.state.status === 'LOBBY'
          );
          if (!targetRoom) {
            sendToClient(session, {
              type: 'room:error',
              message: 'Room not found or match already started.',
            });
            break;
          }
          const colors = MODE_COLORS[targetRoom.state.mode];
          if (targetRoom.state.players.length >= colors.length) {
            sendToClient(session, {
              type: 'room:error',
              message: 'Room is already full.',
            });
            break;
          }
          if (session.roomId) handleLeaveRoom(session);
          removeFromQueues(session.id);

          const usedColors = new Set(targetRoom.state.players.map((p) => p.color));
          const nextColor = pickRandomUnusedColor(usedColors, colors.length);

          targetRoom.state.players.push({
            id: session.id,
            name: session.name,
            color: nextColor,
            isBot: false,
            connected: true,
            inCall: false,
            camEnabled: session.camEnabled,
            micEnabled: session.micEnabled,
            tokens: createInitialTokens(),
            rank: null,
          });
          session.roomId = targetRoom.state.roomId;
          targetRoom.state.lastActionText = `${session.name} joined the table`;

          if (targetRoom.state.players.length === colors.length) {
            targetRoom.state.players.sort(
              (a, b) => COLOR_ORDER.indexOf(a.color) - COLOR_ORDER.indexOf(b.color)
            );
            targetRoom.state.status = 'PLAYING';
            targetRoom.state.currentTurnColor = targetRoom.state.players[0].color;
            targetRoom.state.phase = 'ROLL';
            targetRoom.state.lastActionText = `Table full! ${targetRoom.state.players[0].name} rolls first.`;
            broadcastRoom(targetRoom, 'turn');
            scheduleTurnActions(targetRoom);
          } else {
            broadcastRoom(targetRoom);
          }
          broadcastQueueStats();
          break;
        }

        case 'room:start_now': {
          if (!authenticated || !session.roomId) break;
          const room = rooms.get(session.roomId);
          if (!room || room.state.hostId !== session.id || room.state.status !== 'LOBBY') break;

          const fillBots = msg.fillBots !== false;
          if (!fillBots && room.state.players.length >= 2) {
            const randomColors = pickRandomColorsForCount(room.state.players.length);
            room.state.players.forEach((p, idx) => {
              p.color = randomColors[idx];
            });
            room.state.players.sort(
              (a, b) => COLOR_ORDER.indexOf(a.color) - COLOR_ORDER.indexOf(b.color)
            );
            room.state.status = 'PLAYING';
            room.state.currentTurnColor = room.state.players[0].color;
            room.state.phase = 'ROLL';
            room.state.lastActionText = `Match started with ${room.state.players.length} players! ${room.state.players[0].name} rolls first.`;
            broadcastRoom(room, 'turn');
            scheduleTurnActions(room);
            broadcastQueueStats();
            break;
          }

          const colors = MODE_COLORS[room.state.mode];
          const used = new Set(room.state.players.map((p) => p.color));
          let botIdx = 0;
          while (room.state.players.length < colors.length) {
            const c = pickRandomUnusedColor(used, colors.length);
            used.add(c);
            room.state.players.push({
              id: makeId('bot'),
              name: BOT_NAMES[botIdx % BOT_NAMES.length],
              color: c,
              isBot: true,
              connected: true,
              inCall: false,
              camEnabled: false,
              micEnabled: false,
              tokens: createInitialTokens(),
              rank: null,
            });
            botIdx++;
          }
          room.state.players.sort(
            (a, b) => COLOR_ORDER.indexOf(a.color) - COLOR_ORDER.indexOf(b.color)
          );
          room.state.status = 'PLAYING';
          room.state.currentTurnColor = room.state.players[0].color;
          room.state.phase = 'ROLL';
          room.state.lastActionText = `Match started! ${room.state.players[0].name} rolls first.`;
          broadcastRoom(room, 'turn');
          scheduleTurnActions(room);
          broadcastQueueStats();
          break;
        }

        case 'room:leave': {
          handleLeaveRoom(session);
          sendToClient(session, {type: 'room:left'});
          break;
        }

        case 'game:roll': {
          if (!session.roomId) break;
          const room = rooms.get(session.roomId);
          if (room) executeRoll(room, session.id);
          break;
        }

        case 'game:move': {
          if (!session.roomId) break;
          const room = rooms.get(session.roomId);
          if (room && typeof msg.tokenId === 'number') {
            executeMove(room, session.id, msg.tokenId);
          }
          break;
        }

        case 'game:rematch': {
          if (!session.roomId) break;
          const room = rooms.get(session.roomId);
          if (!room || room.state.status !== 'GAME_OVER') break;
          clearRoomTimers(room);
          const freshColors = pickRandomColorsForCount(room.state.players.length);
          room.state.players.forEach((p, idx) => {
            p.color = freshColors[idx];
            p.tokens = createInitialTokens();
            p.rank = null;
          });
          room.state.players.sort(
            (a, b) => COLOR_ORDER.indexOf(a.color) - COLOR_ORDER.indexOf(b.color)
          );
          room.state.status = 'PLAYING';
          room.state.currentTurnColor = room.state.players[0].color;
          room.state.phase = 'ROLL';
          room.state.diceValue = null;
          room.state.consecutiveSixes = 0;
          room.state.legalTokenIds = [];
          room.state.winnerColor = null;
          room.state.lastActionText = `Rematch started with new random colors! ${room.state.players[0].name} rolls first.`;
          broadcastRoom(room, 'turn');
          scheduleTurnActions(room);
          break;
        }

        case 'chat:send': {
          if (!session.roomId) break;
          const room = rooms.get(session.roomId);
          if (!room) break;
          const player = room.state.players.find((p) => p.id === session.id);
          if (!player) break;
          const text = String(msg.text || '').trim().slice(0, 240);
          if (!text) break;

          const chatMsg: ChatMessage = {
            id: makeId('msg'),
            senderId: player.id,
            senderName: player.name,
            senderColor: player.color,
            text,
            timestamp: Date.now(),
          };
          room.state.messages = [...room.state.messages.slice(-49), chatMsg];
          for (const p of room.state.players) {
            if (!p.isBot && p.connected) {
              sendToClient(clients.get(p.id), {
                type: 'chat:message',
                message: chatMsg,
              });
            }
          }
          break;
        }

        case 'call:state': {
          session.camEnabled = Boolean(msg.camEnabled);
          session.micEnabled = Boolean(msg.micEnabled);
          if (!session.roomId) break;
          const room = rooms.get(session.roomId);
          if (!room) break;
          const player = room.state.players.find((p) => p.id === session.id);
          if (!player) break;
          const wasInCall = player.inCall;
          player.inCall = Boolean(msg.inCall);
          player.camEnabled = session.camEnabled;
          player.micEnabled = session.micEnabled;
          broadcastRoom(room);

          if (wasInCall && !player.inCall) {
            for (const other of room.state.players) {
              if (!other.isBot && other.id !== session.id) {
                sendToClient(clients.get(other.id), {
                  type: 'webrtc:peer_left',
                  peerId: session.id,
                });
              }
            }
          }
          break;
        }

        case 'webrtc:offer':
        case 'webrtc:answer':
        case 'webrtc:ice': {
          if (!session.roomId || !msg.targetId) break;
          const room = rooms.get(session.roomId);
          if (!room) break;
          const targetInRoom = room.state.players.some(
            (p) => p.id === msg.targetId && !p.isBot
          );
          if (!targetInRoom) break;
          sendToClient(clients.get(msg.targetId), {
            type: msg.type,
            fromId: session.id,
            sdp: msg.sdp,
            candidate: msg.candidate,
          });
          break;
        }
      }
    });

    ws.on('close', () => {
      if (!authenticated) return;
      const current = clients.get(session.id);
      if (current && current.wsToken !== wsToken) {
        return;
      }
      const prevQueue = removeFromQueues(session.id);
      handleDisconnectFromRoom(session);
      clients.delete(session.id);
      if (prevQueue) {
        tryMatchmake(prevQueue);
      } else {
        broadcastQueueStats();
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: {server},
        ws: {server, path: '/__vite_hmr'},
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ludo Live server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
