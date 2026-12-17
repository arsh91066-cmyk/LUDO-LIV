import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {onAuthStateChanged, type User as FirebaseUser} from 'firebase/auth';
import {
  Bot,
  Check,
  Clock,
  Copy,
  Globe,
  LogOut,
  Mail,
  MessageCircle,
  Mic,
  MicOff,
  Play,
  Plus,
  RotateCcw,
  Smartphone,
  Trophy,
  UserCheck,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import {ChatMessageContent} from './components/AnimatedEmoji';
import {ChatPanel} from './components/ChatPanel';
import {DiceRoller} from './components/DiceRoller';
import {LudoBoard} from './components/LudoBoard';
import {OfflineIndicator, PWAInstallButton} from './components/PWAComponents';
import {VideoCallStrip} from './components/VideoCallStrip';
import {
  auth,
  clearActiveMatchSession,
  formatFirebaseAuthError,
  loadActiveMatchSession,
  saveActiveMatchSession,
  signInWithEmail,
  signInWithGoogle,
  signOutFirebase,
  signUpWithEmail,
} from './firebase';
import {
  type OfflineSeatConfig,
  useOfflineLudo,
} from './hooks/useOfflineLudo';
import {useSoundFX} from './hooks/useSoundFX';
import {useWebRTC} from './hooks/useWebRTC';
import {
  type ActiveMatchSummary,
  type ChatMessage,
  COLOR_THEMES,
  type GameMode,
  type GameSoundEvent,
  MODE_COLORS,
  type QueueStats,
  type RoomState,
} from './shared/ludo';

type ScreenState = 'GUEST_ENTRY' | 'LOBBY_HOME' | 'MATCHMAKING' | 'ROOM';
type AuthTab = 'guest' | 'email';

// Browser mein app apne hi server (jahan se khuli hai) se baat karti hai.
// APK / WebView mein page ka host "localhost" ya file:// hota hai, wahan server nahi hota,
// isliye wahan neeche wala RENDER_SERVER_URL use hota hai (env VITE_SERVER_URL se override ho sakta hai).
const RENDER_SERVER_URL = 'https://YOUR-RENDER-LINK.onrender.com';

function getServerOrigin(): string {
  const envUrl = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  const {protocol, host, origin, hostname} = window.location;
  const isWebHost =
    (protocol === 'https:' || protocol === 'http:') &&
    hostname !== 'localhost' &&
    hostname !== '127.0.0.1' &&
    hostname !== 'appassets.androidplatform.net';
  return isWebHost ? origin : RENDER_SERVER_URL;
}

function getWsUrl(): string {
  const url = new URL(getServerOrigin());
  const proto = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${url.host}/ws`;
}

function getOrCreateGuestToken(): string {
  const existing = localStorage.getItem('ludo_guest_token');
  if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
    return existing;
  }
  const token =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : `gt_${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
  localStorage.setItem('ludo_guest_token', token);
  return token;
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isDesktop;
}

export default function App() {
  const [screen, setScreen] = useState<ScreenState>('GUEST_ENTRY');
  const [authTab, setAuthTab] = useState<AuthTab>('guest');
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [guestName, setGuestName] = useState(() => {
    const saved = localStorage.getItem('ludo_guest_name');
    return saved || `Guest ${Math.floor(1000 + Math.random() * 9000)}`;
  });
  const [prefCam, setPrefCam] = useState(true);
  const [prefMic, setPrefMic] = useState(true);

  const [myId, setMyId] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [stats, setStats] = useState<QueueStats>({
    waiting2p: 0,
    waiting3p: 0,
    waiting4p: 0,
    activeMatches: 0,
    onlinePlayers: 0,
  });

  const [selectedMode, setSelectedMode] = useState<GameMode>('2p');
  const [joinCodeInput, setJoinCodeInput] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase().slice(0, 6);
  });
  const [roomError, setRoomError] = useState<string | null>(null);

  const [queueInfo, setQueueInfo] = useState<{
    mode: GameMode;
    playersInQueue: number;
    needed: number;
    startedAt: number;
    autoStartAt: number | null;
  } | null>(null);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [autoStartSeconds, setAutoStartSeconds] = useState<number | null>(null);

  const [room, setRoom] = useState<RoomState | null>(null);
  const [showWinnerModal, setShowWinnerModal] = useState(false);
  const [resumableMatch, setResumableMatch] = useState<ActiveMatchSummary | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [latestToastMsg, setLatestToastMsg] = useState<ChatMessage | null>(null);
  const [mutedPeerIds, setMutedPeerIds] = useState<Record<string, boolean>>({});
  const [hiddenCamPeerIds, setHiddenCamPeerIds] = useState<Record<string, boolean>>({});
  const [isCallFloating, setIsCallFloating] = useState(false);
  const isDesktop = useIsDesktop();

  const wsRef = useRef<WebSocket | null>(null);
  const pendingAuthRef = useRef<{
    name: string;
    cam: boolean;
    mic: boolean;
    idToken?: string;
    guestToken?: string;
    enterLobby: boolean;
  } | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const unmountedRef = useRef(false);
  const mobileChatOpenRef = useRef(mobileChatOpen);
  mobileChatOpenRef.current = mobileChatOpen;
  const myIdRef = useRef<string | null>(myId);
  myIdRef.current = myId;
  const currentRoomIdRef = useRef<string | null>(null);
  currentRoomIdRef.current = room?.roomId ?? null;
  const lastSavedRoomKeyRef = useRef<string | null>(null);
  const firebaseUserRef = useRef<FirebaseUser | null>(null);
  firebaseUserRef.current = firebaseUser;

  const {muted: sfxMuted, toggleMute: toggleSfxMute, playEvent} = useSoundFX();
  const playEventRef = useRef(playEvent);
  playEventRef.current = playEvent;

  const offline = useOfflineLudo(playEvent);
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [offlineReturnScreen, setOfflineReturnScreen] = useState<
    'GUEST_ENTRY' | 'LOBBY_HOME'
  >('GUEST_ENTRY');
  const [offlineCount, setOfflineCount] = useState<2 | 3 | 4>(2);
  const [offlinePreset, setOfflinePreset] = useState<'bots' | 'passplay'>('bots');
  const [offlineSeats, setOfflineSeats] = useState<OfflineSeatConfig[]>([
    {name: 'Player 1', isBot: false},
    {name: 'Bot Luna', isBot: true},
    {name: 'Bot Max', isBot: true},
    {name: 'Bot Nova', isBot: true},
  ]);

  const openOfflineSetup = (
    preset: 'bots' | 'passplay',
    fromScreen: 'GUEST_ENTRY' | 'LOBBY_HOME'
  ) => {
    setOfflineReturnScreen(fromScreen);
    setOfflinePreset(preset);
    const botNames = ['Bot Luna', 'Bot Max', 'Bot Nova'];
    const baseHuman = guestName.trim() || 'Player 1';
    if (preset === 'bots') {
      setOfflineSeats([
        {name: baseHuman, isBot: false},
        {name: botNames[0], isBot: true},
        {name: botNames[1], isBot: true},
        {name: botNames[2], isBot: true},
      ]);
    } else {
      setOfflineSeats([
        {name: baseHuman, isBot: false},
        {name: 'Player 2', isBot: false},
        {name: 'Player 3', isBot: false},
        {name: 'Player 4', isBot: false},
      ]);
    }
    setOfflineModalOpen(true);
  };

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const webrtc = useWebRTC({
    myId,
    players: room?.players ?? [],
    sendSignal: sendWs,
    initialCamEnabled: prefCam,
    initialMicEnabled: prefMic,
  });
  const webrtcSignalRef = useRef(webrtc.handleSignal);
  webrtcSignalRef.current = webrtc.handleSignal;
  const leaveCallRef = useRef(webrtc.leaveCall);
  leaveCallRef.current = webrtc.leaveCall;

  // WebSocket lifecycle with automatic reconnect & keepalive
  const connectWebSocket = useCallback(
    (opts: {
      name: string;
      cam: boolean;
      mic: boolean;
      idToken?: string;
      guestToken?: string;
      enterLobby: boolean;
    }) => {
      pendingAuthRef.current = opts;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (pingTimerRef.current) {
        clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        const authPayload = pendingAuthRef.current;
        if (authPayload) {
          ws.send(
            JSON.stringify({
              type: 'auth:session',
              name: authPayload.name,
              camEnabled: authPayload.cam,
              micEnabled: authPayload.mic,
              idToken: authPayload.idToken,
              guestToken: authPayload.guestToken,
              autoReconnectRoomId: currentRoomIdRef.current,
            })
          );
        }
        pingTimerRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({type: 'ping'}));
          }
        }, 25000);
      };

      ws.onmessage = (evt) => {
        let msg: any;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }

        switch (msg.type) {
          case 'pong':
            break;
          case 'auth:error': {
            setAuthError(msg.message || 'Authentication failed. Please sign in again.');
            break;
          }
          case 'auth:ok': {
            setMyId(msg.playerId);
            if (msg.guestToken) {
              localStorage.setItem('ludo_guest_token', msg.guestToken);
            }
            if (msg.stats) setStats(msg.stats);
            setResumableMatch(msg.activeMatch ?? null);
            if (!msg.activeMatch && firebaseUserRef.current) {
              loadActiveMatchSession(firebaseUserRef.current)
                .then((stored) => {
                  if (stored && firebaseUserRef.current) {
                    return clearActiveMatchSession(firebaseUserRef.current);
                  }
                })
                .catch(() => {});
            }
            if (pendingAuthRef.current?.enterLobby) {
              setScreen((prev) => (prev === 'GUEST_ENTRY' ? 'LOBBY_HOME' : prev));
            }
            break;
          }
          case 'queue:stats': {
            if (msg.stats) setStats(msg.stats);
            break;
          }
          case 'matchmake:waiting': {
            setQueueInfo((prev) => ({
              mode: msg.mode,
              playersInQueue: msg.playersInQueue,
              needed: msg.needed,
              startedAt: prev && prev.mode === msg.mode ? prev.startedAt : Date.now(),
              autoStartAt: typeof msg.autoStartAt === 'number' ? msg.autoStartAt : null,
            }));
            setScreen('MATCHMAKING');
            break;
          }
          case 'matchmake:cancelled': {
            setQueueInfo(null);
            setScreen('LOBBY_HOME');
            break;
          }
          case 'room:state': {
            setRoom(msg.room);
            setResumableMatch(null);
            setQueueInfo(null);
            setRoomError(null);
            setScreen('ROOM');
            if (msg.soundEvent) {
              playEventRef.current(msg.soundEvent as GameSoundEvent);
            }
            break;
          }
          case 'room:error': {
            setRoomError(msg.message || 'Unable to join room.');
            break;
          }
          case 'room:abandoned': {
            setResumableMatch(null);
            break;
          }
          case 'room:left': {
            setRoom(null);
            setResumableMatch(null);
            setMobileChatOpen(false);
            setUnreadChatCount(0);
            setScreen('LOBBY_HOME');
            break;
          }
          case 'chat:message': {
            const chatMsg = msg.message as ChatMessage;
            setRoom((prev) => {
              if (!prev) return prev;
              if (prev.messages.some((m) => m.id === chatMsg.id)) return prev;
              return {...prev, messages: [...prev.messages, chatMsg]};
            });
            playEventRef.current('chat');
            const isFromOther = chatMsg.senderId !== myIdRef.current;
            if (isFromOther && !mobileChatOpenRef.current) {
              setUnreadChatCount((c) => c + 1);
              setLatestToastMsg(chatMsg);
            }
            break;
          }
          case 'webrtc:offer':
          case 'webrtc:answer':
          case 'webrtc:ice':
          case 'webrtc:peer_left': {
            webrtcSignalRef.current(msg);
            break;
          }
        }
      };

      ws.onerror = () => {};

      ws.onclose = () => {
        setWsConnected(false);
        if (pingTimerRef.current) {
          clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (!unmountedRef.current && pendingAuthRef.current) {
          reconnectTimerRef.current = setTimeout(async () => {
            const authCfg = pendingAuthRef.current;
            if (authCfg && !unmountedRef.current) {
              let freshIdToken = authCfg.idToken;
              if (firebaseUserRef.current) {
                try {
                  freshIdToken = await firebaseUserRef.current.getIdToken();
                } catch {
                  // fallback to existing token
                }
              }
              connectWebSocket({...authCfg, idToken: freshIdToken});
            }
          }, 2000);
        }
      };
    },
    []
  );

  // Firebase Auth listener + background check for resumable match on reopen
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (user) {
        const displayName = (
          user.displayName ||
          user.email?.split('@')[0] ||
          'Player'
        ).slice(0, 18);
        setGuestName(displayName);
        try {
          const idToken = await user.getIdToken();
          connectWebSocket({
            name: displayName,
            cam: prefCam,
            mic: prefMic,
            idToken,
            enterLobby: true,
          });
        } catch (err) {
          setAuthError(formatFirebaseAuthError(err));
        }
      } else {
        // If a Guest closed the app by mistake and reopens it, check silently if their last match is running
        const savedToken = localStorage.getItem('ludo_guest_token');
        if (savedToken && !wsRef.current) {
          const savedName = localStorage.getItem('ludo_guest_name') || guestName;
          connectWebSocket({
            name: savedName,
            cam: prefCam,
            mic: prefMic,
            guestToken: savedToken,
            enterLobby: false,
          });
        }
      }
    });
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectWebSocket]);

  // Persist active match pointer in Firestore for signed-in Email/Google players
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (!room) {
      lastSavedRoomKeyRef.current = null;
      return;
    }
    if (room.status === 'GAME_OVER') {
      if (lastSavedRoomKeyRef.current !== `${room.roomId}:ended`) {
        lastSavedRoomKeyRef.current = `${room.roomId}:ended`;
        clearActiveMatchSession(firebaseUser).catch(() => {});
      }
      return;
    }
    const key = `${room.roomId}:${room.status}`;
    if (lastSavedRoomKeyRef.current === key) return;
    lastSavedRoomKeyRef.current = key;
    saveActiveMatchSession(firebaseUser, {
      roomId: room.roomId,
      roomCode: room.code,
      mode: room.mode,
      displayName: guestName,
    }).catch(() => {});
  }, [authReady, firebaseUser, room, guestName]);

  // Matchmaking wait & auto-start countdown timer
  useEffect(() => {
    if (screen !== 'MATCHMAKING' || !queueInfo) {
      setWaitSeconds(0);
      setAutoStartSeconds(null);
      return;
    }
    const tick = () => {
      const now = Date.now();
      setWaitSeconds(Math.floor((now - queueInfo.startedAt) / 1000));
      if (queueInfo.autoStartAt) {
        setAutoStartSeconds(Math.max(0, Math.ceil((queueInfo.autoStartAt - now) / 1000)));
      } else {
        setAutoStartSeconds(null);
      }
    };
    tick();
    const id = setInterval(tick, 400);
    return () => clearInterval(id);
  }, [screen, queueInfo]);

  const activeRoom = offline.offlineRoom ?? room;
  const isOfflineMode = Boolean(offline.offlineRoom);

  // Delay winner modal briefly so players watch the winning token hop home & celebrate on board
  useEffect(() => {
    if (activeRoom?.status !== 'GAME_OVER') {
      setShowWinnerModal(false);
      return;
    }
    const t = setTimeout(() => setShowWinnerModal(true), 1650);
    return () => clearTimeout(t);
  }, [activeRoom?.status]);

  // Dismiss incoming chat toast after 3.5s
  useEffect(() => {
    if (!latestToastMsg) return;
    const t = setTimeout(() => setLatestToastMsg(null), 3500);
    return () => clearTimeout(t);
  }, [latestToastMsg]);

  // Clean up WebSocket on unload
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, []);

  const handleGuestEnter = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const clean = guestName.trim().slice(0, 18) || `Guest ${Math.floor(1000 + Math.random() * 9000)}`;
    setGuestName(clean);
    localStorage.setItem('ludo_guest_name', clean);
    const guestToken = getOrCreateGuestToken();
    if (wsConnected && !firebaseUser) {
      sendWs({
        type: 'auth:session',
        name: clean,
        camEnabled: prefCam,
        micEnabled: prefMic,
        guestToken,
      });
      setScreen('LOBBY_HOME');
      return;
    }
    connectWebSocket({
      name: clean,
      cam: prefCam,
      mic: prefMic,
      guestToken,
      enterLobby: true,
    });
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!emailInput.trim() || !passwordInput) {
      setAuthError('Please enter your email and password.');
      return;
    }
    setAuthBusy(true);
    try {
      if (emailMode === 'signup') {
        const cleanName = guestName.trim().slice(0, 18) || emailInput.split('@')[0].slice(0, 18);
        setGuestName(cleanName);
        await signUpWithEmail(cleanName, emailInput, passwordInput);
      } else {
        await signInWithEmail(emailInput, passwordInput);
      }
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (room) {
      leaveCallRef.current();
      sendWs({type: 'room:leave'});
      setRoom(null);
    }
    if (firebaseUser) {
      await clearActiveMatchSession(firebaseUser).catch(() => {});
      await signOutFirebase().catch(() => {});
    }
    setResumableMatch(null);
    setScreen('GUEST_ENTRY');
  };

  const handleReconnectMatch = () => {
    if (!resumableMatch) return;
    if (wsConnected) {
      sendWs({type: 'room:reconnect', roomId: resumableMatch.roomId});
    } else {
      const token = getOrCreateGuestToken();
      connectWebSocket({
        name: guestName,
        cam: prefCam,
        mic: prefMic,
        guestToken: firebaseUser ? undefined : token,
        enterLobby: true,
      });
    }
  };

  const handleAbandonMatch = () => {
    if (!resumableMatch) return;
    sendWs({type: 'room:abandon', roomId: resumableMatch.roomId});
    setResumableMatch(null);
    if (firebaseUser) {
      clearActiveMatchSession(firebaseUser).catch(() => {});
    }
  };

  const handleLeaveRoom = () => {
    if (isOfflineMode) {
      offline.exitOfflineMatch();
      setMobileChatOpen(false);
      setUnreadChatCount(0);
      setScreen(offlineReturnScreen);
      return;
    }
    leaveCallRef.current();
    sendWs({type: 'room:leave'});
    setRoom(null);
    setResumableMatch(null);
    setMobileChatOpen(false);
    setUnreadChatCount(0);
    setMutedPeerIds({});
    setHiddenCamPeerIds({});
    setIsCallFloating(false);
    setScreen('LOBBY_HOME');
    if (firebaseUser) {
      clearActiveMatchSession(firebaseUser).catch(() => {});
    }
  };

  const toggleMutePeer = useCallback((peerId: string) => {
    setMutedPeerIds((prev) => ({...prev, [peerId]: !prev[peerId]}));
  }, []);

  const toggleHidePeerCam = useCallback((peerId: string) => {
    setHiddenCamPeerIds((prev) => ({...prev, [peerId]: !prev[peerId]}));
  }, []);

  const handleCopyInvite = async () => {
    if (!room) return;
    const url = `${getServerOrigin()}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const offlineHumans = useMemo(
    () => (activeRoom && isOfflineMode ? activeRoom.players.filter((p) => !p.isBot) : []),
    [activeRoom, isOfflineMode]
  );

  const isPassAndPlay = isOfflineMode && offlineHumans.length > 1;

  const currentTurnPlayer = useMemo(
    () =>
      activeRoom?.players.find((p) => p.color === activeRoom.currentTurnColor) ??
      null,
    [activeRoom]
  );

  const effectiveMyId = useMemo(() => {
    if (!isOfflineMode) return myId;
    if (currentTurnPlayer && !currentTurnPlayer.isBot) {
      return currentTurnPlayer.id;
    }
    return offlineHumans[0]?.id ?? activeRoom?.players[0]?.id ?? null;
  }, [isOfflineMode, myId, currentTurnPlayer, offlineHumans, activeRoom]);

  const myPlayer = useMemo(
    () => activeRoom?.players.find((p) => p.id === effectiveMyId) ?? null,
    [activeRoom, effectiveMyId]
  );

  const isMyTurn = Boolean(
    activeRoom &&
      myPlayer &&
      activeRoom.status === 'PLAYING' &&
      activeRoom.currentTurnColor === myPlayer.color &&
      !myPlayer.isBot
  );

  const winnerPlayer = useMemo(
    () =>
      activeRoom?.winnerColor
        ? activeRoom.players.find((p) => p.color === activeRoom.winnerColor) ?? null
        : null,
    [activeRoom]
  );

  const authProviderBadge = useMemo(() => {
    if (!firebaseUser) return 'Guest';
    const isGoogle = firebaseUser.providerData.some((p) => p.providerId === 'google.com');
    return isGoogle ? 'Google' : 'Email';
  }, [firebaseUser]);

  const offlineSetupModal = offlineModalOpen && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-5 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
              <WifiOff className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-white truncate">
                Play Offline
              </h2>
              <p className="text-xs text-slate-400">
                No internet needed · Random colors every match
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOfflineModalOpen(false)}
            aria-label="Close offline setup"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Preset Switch */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-950 p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setOfflinePreset('bots');
              const botNames = ['Bot Luna', 'Bot Max', 'Bot Nova'];
              setOfflineSeats((prev) =>
                prev.map((s, idx) =>
                  idx === 0
                    ? {...s, isBot: false}
                    : {name: botNames[idx - 1], isBot: true}
                )
              );
            }}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs sm:text-sm font-semibold transition-colors ${
              offlinePreset === 'bots'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Bot className="h-4 w-4 shrink-0" />
            <span>vs Bots</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOfflinePreset('passplay');
              setOfflineSeats((prev) =>
                prev.map((s, idx) =>
                  idx === 0
                    ? {...s, isBot: false}
                    : {name: `Player ${idx + 1}`, isBot: false}
                )
              );
            }}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs sm:text-sm font-semibold transition-colors ${
              offlinePreset === 'passplay'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Smartphone className="h-4 w-4 shrink-0" />
            <span>Pass &amp; Play</span>
          </button>
        </div>

        {/* Player Count */}
        <div className="mt-4">
          <span className="block text-xs font-semibold text-slate-300 mb-2">
            Number of Players
          </span>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-950 p-1 border border-slate-800">
            {([2, 3, 4] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => setOfflineCount(cnt)}
                className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                  offlineCount === cnt
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {cnt} Players
              </button>
            ))}
          </div>
        </div>

        {/* Seats Configuration */}
        <div className="mt-4 space-y-2">
          <span className="block text-xs font-semibold text-slate-300">
            Players ({offlineCount})
          </span>
          {offlineSeats.slice(0, offlineCount).map((seat, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-800 font-mono text-xs font-bold text-slate-300">
                {idx + 1}
              </span>
              <input
                type="text"
                value={seat.name}
                maxLength={18}
                onChange={(e) => {
                  const val = e.target.value;
                  setOfflineSeats((prev) =>
                    prev.map((item, i) => (i === idx ? {...item, name: val} : item))
                  );
                }}
                placeholder={seat.isBot ? `Bot ${idx + 1}` : `Player ${idx + 1}`}
                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
              {idx > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    setOfflineSeats((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? {
                              name: item.isBot
                                ? `Player ${idx + 1}`
                                : ['Bot Luna', 'Bot Max', 'Bot Nova'][idx - 1] ?? `Bot ${idx}`,
                              isBot: !item.isBot,
                            }
                          : item
                      )
                    )
                  }
                  className={`flex h-9 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold border transition-colors ${
                    seat.isBot
                      ? 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300'
                      : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {seat.isBot ? <Bot className="h-3.5 w-3.5" /> : <Users className="h-3.5 w-3.5" />}
                  <span>{seat.isBot ? 'Bot' : 'Human'}</span>
                </button>
              ) : (
                <span className="shrink-0 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-300">
                  Human
                </span>
              )}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setOfflineModalOpen(false);
            offline.startOfflineMatch({
              playerCount: offlineCount,
              seats: offlineSeats,
            });
          }}
          className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-500 transition-colors"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Start Offline Match</span>
        </button>
      </div>
    </div>
  );

  const resumableCard = resumableMatch && (
    <div className="rounded-2xl border-2 border-emerald-500/60 bg-emerald-950/40 p-4 shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
            Last Match Still Running
          </p>
          <p className="mt-0.5 text-sm font-bold text-white truncate">
            Room {resumableMatch.code} · {resumableMatch.mode.toUpperCase()} ({resumableMatch.playersCount} players)
          </p>
          <p className="mt-0.5 text-xs text-slate-300 truncate">
            {resumableMatch.lastActionText}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          onClick={handleReconnectMatch}
          className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-500 transition-colors"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Reconnect at Same Position</span>
        </button>
        <button
          type="button"
          onClick={handleAbandonMatch}
          className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors"
        >
          Discard
        </button>
      </div>
    </div>
  );

  // ---------------------------------------------------------------------------
  // 1. AUTH ENTRY SCREEN (GUEST / EMAIL / GOOGLE) — skipped if offline match active
  // ---------------------------------------------------------------------------
  if (screen === 'GUEST_ENTRY' && !activeRoom) {
    return (
      <div className="min-h-dvh w-full overflow-x-clip bg-[radial-gradient(ellipse_at_top,_rgba(217,70,239,0.16),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(16,185,129,0.14),_transparent_55%)] bg-slate-950 text-slate-50 flex flex-col">
        <header className="flex items-center justify-between gap-6 px-4 sm:px-8 py-4 border-b border-slate-800/80">
          <span className="font-display text-xl font-extrabold tracking-tight bg-gradient-to-r from-amber-300 via-fuchsia-400 to-emerald-400 bg-clip-text text-transparent whitespace-nowrap shrink-0">
            Ludo Live
          </span>
          <PWAInstallButton />
        </header>
        <OfflineIndicator />

        <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-md space-y-4">
            {resumableCard}

            <div className="rounded-3xl border-2 border-fuchsia-500/35 bg-slate-900/95 p-6 sm:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.6)]">
              <div className="mb-5">
                <p className="text-xs font-semibold text-amber-300">
                  Free Mobile &amp; Desktop Multiplayer
                </p>
                <h1 className="mt-1.5 font-display text-[26px] font-extrabold tracking-tight text-white">
                  Play Ludo Face-to-Face
                </h1>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                  👑 Roll the dice, race your pawns, and crush your friends! Play
                  instantly as a Guest or sign in with Google or Email so your
                  epic battles never get lost. 🎲🔥
                </p>
              </div>

              {/* Login Method Tabs */}
              <div
                role="tablist"
                aria-label="Sign in method"
                className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800"
              >
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('guest');
                    setAuthError(null);
                  }}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors ${
                    authTab === 'guest'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <UserCheck className="h-4 w-4" />
                  <span>Guest</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('email');
                    setAuthError(null);
                  }}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors ${
                    authTab === 'email'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Mail className="h-4 w-4" />
                  <span>Email</span>
                </button>
              </div>

              {authTab === 'guest' ? (
                <form onSubmit={handleGuestEnter} className="space-y-4">
                  <div>
                    <label
                      htmlFor="guest-name"
                      className="block text-xs font-semibold text-slate-300 mb-2"
                    >
                      Guest Nickname
                    </label>
                    <input
                      id="guest-name"
                      type="text"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      maxLength={18}
                      placeholder="Enter display name"
                      className="h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 text-base text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-slate-300 mb-2">
                      Call Preferences (changeable anytime)
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setPrefCam((v) => !v)}
                        className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors ${
                          prefCam
                            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                            : 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {prefCam ? (
                          <>
                            <Video className="h-4 w-4 shrink-0" />
                            <span>Camera On</span>
                          </>
                        ) : (
                          <>
                            <VideoOff className="h-4 w-4 shrink-0" />
                            <span>Camera Off</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setPrefMic((v) => !v)}
                        className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors ${
                          prefMic
                            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                            : 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {prefMic ? (
                          <>
                            <Mic className="h-4 w-4 shrink-0" />
                            <span>Mic On</span>
                          </>
                        ) : (
                          <>
                            <MicOff className="h-4 w-4 shrink-0" />
                            <span>Mic Muted</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-base font-bold text-white shadow-lg shadow-emerald-950/50 transition-colors hover:bg-emerald-500 active:scale-[0.99]"
                  >
                    <Play className="h-5 w-5 fill-current" />
                    <span>Play as Guest</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">
                      {emailMode === 'signin' ? 'Sign in with Email' : 'Create Email Account'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEmailMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                        setAuthError(null);
                      }}
                      className="font-semibold text-emerald-400 hover:text-emerald-300"
                    >
                      {emailMode === 'signin' ? 'New here? Sign Up' : 'Have an account? Sign In'}
                    </button>
                  </div>

                  {emailMode === 'signup' && (
                    <input
                      type="text"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      maxLength={18}
                      placeholder="Display Name"
                      className="h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                    />
                  )}

                  <input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="Email address"
                    required
                    className="h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />

                  <input
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Password (min 6 characters)"
                    required
                    minLength={6}
                    className="h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white shadow-lg shadow-emerald-950/50 transition-colors hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <Mail className="h-4 w-4" />
                    <span>
                      {authBusy
                        ? 'Signing in...'
                        : emailMode === 'signin'
                        ? 'Sign In with Email'
                        : 'Create Account & Play'}
                    </span>
                  </button>
                </form>
              )}

              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-800" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  or
                </span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>

              <button
                type="button"
                disabled={authBusy}
                onClick={handleGoogleSignIn}
                className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-700 bg-white px-5 text-sm font-bold text-slate-900 shadow-lg transition-colors hover:bg-slate-100 disabled:opacity-50"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              {authError && (
                <p className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
                  {authError}
                </p>
              )}
            </div>

            {/* Instant Offline Play Option (works with zero internet) */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-4 shadow-lg">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    No Internet Needed
                  </p>
                  <p className="text-sm font-semibold text-white">
                    Play Offline Anytime
                  </p>
                </div>
                <WifiOff className="h-5 w-5 shrink-0 text-amber-400" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openOfflineSetup('bots', 'GUEST_ENTRY')}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs sm:text-sm font-semibold text-white hover:bg-slate-700 transition-colors"
                >
                  <Bot className="h-4 w-4 text-fuchsia-400 shrink-0" />
                  <span>vs Bots</span>
                </button>
                <button
                  type="button"
                  onClick={() => openOfflineSetup('passplay', 'GUEST_ENTRY')}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs sm:text-sm font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                >
                  <Smartphone className="h-4 w-4 shrink-0" />
                  <span>Pass &amp; Play</span>
                </button>
              </div>
            </div>
          </div>
        </main>
        {offlineSetupModal}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. LOBBY HOME SCREEN
  // ---------------------------------------------------------------------------
  if (screen === 'LOBBY_HOME' && !activeRoom) {
    return (
      <div className="min-h-dvh w-full overflow-x-clip bg-[radial-gradient(ellipse_at_top,_rgba(217,70,239,0.14),_transparent_55%)] bg-slate-950 text-slate-50 flex flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-8 py-4 border-b border-slate-800/80">
          <span className="font-display text-xl font-extrabold tracking-tight bg-gradient-to-r from-amber-300 via-fuchsia-400 to-emerald-400 bg-clip-text text-transparent whitespace-nowrap shrink-0">
            Ludo Live
          </span>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
            <span className="text-xs sm:text-sm font-medium text-slate-300 truncate max-w-[140px]">
              {guestName} ({authProviderBadge})
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              title="Switch account"
              aria-label="Switch account"
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Switch</span>
            </button>
            <PWAInstallButton />
          </div>
        </header>
        <OfflineIndicator />

        <main className="flex-1 mx-auto w-full max-w-4xl px-4 py-6 sm:py-10 space-y-6">
          {resumableCard}

          {/* Mode selector + World Matchmaking */}
          <section className="rounded-3xl border border-slate-800 bg-slate-900/90 p-5 sm:p-8 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                  Random World Matchmaking
                </h1>
                <p className="mt-1 text-sm text-slate-400">
                  {stats.onlinePlayers} online · {stats.activeMatches} active matches
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Players per match"
                className="grid w-full grid-cols-3 sm:inline-flex sm:w-auto items-center gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800 self-start"
              >
                {(['2p', '3p', '4p'] as GameMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSelectedMode(mode)}
                    className={`min-h-[44px] rounded-lg px-2 sm:px-4 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                      selectedMode === mode
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {mode === '2p' ? '2 Players' : mode === '3p' ? '3 Players' : '4 Players'}
                  </button>
                ))}
              </div>
            </div>

            {(selectedMode === '3p' || selectedMode === '4p') && (
              <p className="mt-3 text-xs text-amber-300/90">
                If all {selectedMode === '3p' ? '3' : '4'} players don&apos;t join within 15s after 2+ players arrive, the match automatically starts with the joined players.
              </p>
            )}

            <div className="mt-5 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={!wsConnected}
                onClick={() => {
                  setRoomError(null);
                  sendWs({type: 'matchmake:join', mode: selectedMode});
                }}
                className="flex min-h-[52px] flex-1 items-center justify-center gap-2.5 rounded-xl bg-emerald-600 px-6 text-base font-bold text-white shadow-lg shadow-emerald-950/40 transition-colors hover:bg-emerald-500 disabled:opacity-50"
              >
                <Globe className="h-5 w-5" />
                <span>
                  Find World Match ({selectedMode === '2p' ? '1v1' : selectedMode.toUpperCase()})
                </span>
              </button>

              <button
                type="button"
                disabled={!wsConnected}
                onClick={() => {
                  setRoomError(null);
                  sendWs({type: 'matchmake:fill_bots', mode: selectedMode});
                }}
                className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-5 text-sm font-semibold text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                <span>Quick Solo vs Bots</span>
              </button>
            </div>
          </section>

          {/* Private Room with Friends */}
          <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5 sm:p-7">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div>
                <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  <Users className="h-5 w-5 text-emerald-400" />
                  <span>Play With Friends</span>
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Create a private table code to invite Android, iOS, or desktop players.
                </p>
              </div>

              <button
                type="button"
                disabled={!wsConnected}
                onClick={() => {
                  setRoomError(null);
                  sendWs({type: 'room:create', mode: selectedMode});
                }}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-5 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Create Table ({selectedMode.toUpperCase()})</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!joinCodeInput.trim()) return;
                setRoomError(null);
                sendWs({type: 'room:join', code: joinCodeInput.trim().toUpperCase()});
              }}
              className="mt-5 flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="Enter 6-letter Room Code"
                className="h-12 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 font-mono text-base tracking-widest text-white uppercase placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!wsConnected || joinCodeInput.trim().length < 4}
                className="min-h-[48px] rounded-xl bg-slate-800 px-6 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                Join Room
              </button>
            </form>

            {roomError && (
              <p className="mt-3 text-sm text-rose-400">{roomError}</p>
            )}
          </section>

          {/* Offline Play (Bots or Pass & Play Friends) */}
          <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5 sm:p-7">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  <WifiOff className="h-5 w-5 text-amber-400 shrink-0" />
                  <span>Play Offline (No Internet Needed)</span>
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Play against smart Bots or Pass &amp; Play locally with 2–4 friends on this device.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openOfflineSetup('bots', 'LOBBY_HOME')}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm font-semibold text-white hover:bg-slate-700 transition-colors"
                >
                  <Bot className="h-4 w-4 text-fuchsia-400 shrink-0" />
                  <span>vs Bots</span>
                </button>
                <button
                  type="button"
                  onClick={() => openOfflineSetup('passplay', 'LOBBY_HOME')}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 text-sm font-semibold text-amber-300 hover:bg-amber-500/25 transition-colors"
                >
                  <Smartphone className="h-4 w-4 shrink-0" />
                  <span>Pass &amp; Play</span>
                </button>
              </div>
            </div>
          </section>
        </main>
        {offlineSetupModal}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. MATCHMAKING WAITING SCREEN
  // ---------------------------------------------------------------------------
  if (screen === 'MATCHMAKING' && queueInfo && !activeRoom) {
    const canStartWithJoined =
      (queueInfo.mode === '3p' || queueInfo.mode === '4p') &&
      queueInfo.playersInQueue >= 2 &&
      queueInfo.playersInQueue < queueInfo.needed;

    return (
      <div className="min-h-dvh bg-slate-950 text-slate-50 flex flex-col items-center justify-center gap-4 p-4">
        <div className="w-full max-w-md">
          <OfflineIndicator rounded />
        </div>
        <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900/95 p-6 sm:p-8 text-center shadow-2xl">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
            <Globe className="h-8 w-8 animate-spin" style={{animationDuration: '5s'}} />
          </div>

          <h2 className="font-display text-2xl font-bold text-white">
            Finding World Players
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            {queueInfo.mode === '2p'
              ? '2-Player Match'
              : queueInfo.mode === '3p'
              ? '3-Player Match'
              : '4-Player Match'}{' '}
            ·{' '}
            <span className="font-mono tabular-nums text-emerald-400">
              {queueInfo.playersInQueue}/{queueInfo.needed} ready
            </span>{' '}
            · <span className="font-mono tabular-nums">{waitSeconds}s</span>
          </p>

          {canStartWithJoined && autoStartSeconds !== null && (
            <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200">
              <Clock className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Starting with {queueInfo.playersInQueue} joined players in{' '}
                <strong className="font-mono">{autoStartSeconds}s</strong> if table isn&apos;t full
              </span>
            </div>
          )}

          <div className="mt-7 space-y-3">
            {canStartWithJoined && (
              <button
                type="button"
                onClick={() =>
                  sendWs({type: 'matchmake:start_joined', mode: queueInfo.mode})
                }
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-500 transition-colors"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Start Now with {queueInfo.playersInQueue} Joined Players</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                sendWs({type: 'matchmake:fill_bots', mode: queueInfo.mode})
              }
              className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors ${
                canStartWithJoined
                  ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              <Play className="h-4 w-4" />
              <span>Start Now with Bots</span>
            </button>

            <button
              type="button"
              onClick={() => sendWs({type: 'matchmake:cancel'})}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-5 text-sm font-medium text-slate-200 hover:bg-slate-700 transition-colors"
            >
              Cancel Search
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 4. PRIVATE ROOM LOBBY OR ACTIVE GAME ROOM (ONLINE & OFFLINE)
  // ---------------------------------------------------------------------------
  if (!activeRoom) {
    return null;
  }

  if (activeRoom.status === 'LOBBY') {
    const isHost = activeRoom.hostId === effectiveMyId;
    const targetSlots = MODE_COLORS[activeRoom.mode].length;
    const canStartWithJoined =
      activeRoom.players.length >= 2 && activeRoom.players.length < targetSlots;
    return (
      <div className="min-h-dvh w-full overflow-x-clip bg-slate-950 text-slate-50 flex flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-8 py-3 border-b border-slate-800">
          <button
            type="button"
            onClick={handleLeaveRoom}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white shrink-0"
          >
            <LogOut className="h-4 w-4" />
            <span>Leave</span>
          </button>
          <span className="font-mono text-xs sm:text-sm font-semibold text-emerald-400 truncate">
            Room {activeRoom.code} · {activeRoom.mode.toUpperCase()}
          </span>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-white hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            {copiedCode ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>Copy Link</span>
              </>
            )}
          </button>
        </header>
        <OfflineIndicator />

        <main className="flex-1 mx-auto w-full max-w-4xl min-w-0 p-3 sm:p-6 grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-6 min-w-0 space-y-4">
            <div className="w-full min-w-0 rounded-2xl border border-slate-800 bg-slate-900/90 p-4 sm:p-5">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                Table Waiting Room ({activeRoom.players.length}/{targetSlots})
              </h2>
              <p className="mt-1 text-sm text-slate-400 break-words">
                Share code <strong className="font-mono text-white">{activeRoom.code}</strong> with friends. Colors are assigned randomly when the match starts!
              </p>

              <div className="mt-4 space-y-2">
                {activeRoom.players.map((p) => {
                  const theme = COLOR_THEMES[p.color];
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-3 min-w-0"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`h-3 w-3 shrink-0 rounded-full ${theme.bg}`} />
                        <span className="truncate text-sm font-semibold text-white">
                          {p.name}
                          {p.id === effectiveMyId ? ' (You)' : ''}
                        </span>
                      </div>
                      <span className="text-xs text-slate-400 shrink-0">{theme.label}</span>
                    </div>
                  );
                })}
              </div>

              {isHost && (
                <div className="mt-5 space-y-2.5">
                  {canStartWithJoined && (
                    <button
                      type="button"
                      onClick={() => sendWs({type: 'room:start_now', fillBots: false})}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-500 transition-colors text-center"
                    >
                      <Play className="h-4 w-4 fill-current shrink-0" />
                      <span>Start with {activeRoom.players.length} Joined Players</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => sendWs({type: 'room:start_now', fillBots: true})}
                    className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition-colors text-center ${
                      canStartWithJoined
                        ? 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                        : 'bg-emerald-600 text-white hover:bg-emerald-500'
                    }`}
                  >
                    <Play className="h-4 w-4 fill-current shrink-0" />
                    <span>
                      {canStartWithJoined ? 'Fill Empty Seats with Bots & Start' : 'Start Now with Bots'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <VideoCallStrip
              players={activeRoom.players}
              myId={effectiveMyId}
              inCall={webrtc.inCall}
              camEnabled={webrtc.camEnabled}
              micEnabled={webrtc.micEnabled}
              localStream={webrtc.localStream}
              remoteStreams={webrtc.remoteStreams}
              mediaNotice={webrtc.mediaNotice}
              mutedPeerIds={mutedPeerIds}
              hiddenCamPeerIds={hiddenCamPeerIds}
              isFloating={false}
              allowMinimize={false}
              onToggleFloating={() => {}}
              onToggleMutePeer={toggleMutePeer}
              onToggleHidePeerCam={toggleHidePeerCam}
              onJoinCall={() => webrtc.joinCall()}
              onLeaveCall={() => webrtc.leaveCall()}
              onToggleCam={() => webrtc.toggleCamera()}
              onToggleMic={() => webrtc.toggleMic()}
            />
          </div>

          <div className="lg:col-span-6 min-w-0">
            <ChatPanel
              messages={activeRoom.messages}
              myId={effectiveMyId}
              onSend={(text) => sendWs({type: 'chat:send', text})}
            />
          </div>
        </main>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 5. ACTIVE GAME ARENA (ONLINE & OFFLINE)
  // ---------------------------------------------------------------------------
  return (
    <div className="min-h-dvh w-full overflow-x-clip bg-slate-950 text-slate-50 flex flex-col">
      {/* Compact Top Bar (<= 52px on mobile) */}
      <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-3 border-b border-slate-800/80 bg-slate-950/90 px-3 sm:px-6 backdrop-blur-md">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleLeaveRoom}
            aria-label="Leave match"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
          <span className="font-display text-base sm:text-lg font-bold text-white truncate">
            {isOfflineMode ? 'Ludo Offline' : 'Ludo Live'}
          </span>
        </div>

        <p className="hidden md:block truncate text-xs font-medium text-slate-300">
          {activeRoom.lastActionText}
        </p>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleSfxMute}
            aria-label={sfxMuted ? 'Unmute game sounds' : 'Mute game sounds'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            {sfxMuted ? (
              <VolumeX className="h-4 w-4 text-slate-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isDesktop) {
                setMobileChatOpen(true);
              }
              setUnreadChatCount(0);
              setLatestToastMsg(null);
            }}
            aria-label="Table chat"
            className="relative flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-800 px-3 text-xs font-semibold text-white hover:bg-slate-700"
          >
            <span className="relative flex items-center justify-center">
              <MessageCircle className="h-4 w-4 text-emerald-400" />
              {unreadChatCount > 0 && (
                <span className="absolute -top-2 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white ring-2 ring-slate-950">
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </span>
            <span>Chat</span>
          </button>
        </div>
      </header>
      <OfflineIndicator inOfflineGame={isOfflineMode} />

      {/* Main Responsive Arena */}
      <main className="flex-1 mx-auto w-full max-w-7xl min-w-0 px-3 py-3 sm:px-6 sm:py-5 grid gap-4 lg:grid-cols-12 items-start pb-28 lg:pb-6">
        {/* Left/Center: Board + Turn Bar */}
        <div className="lg:col-span-7 min-w-0 flex flex-col items-center gap-3">
          {/* Mobile live action ticker */}
          <p className="w-full text-center text-xs font-medium text-slate-300 truncate md:hidden">
            {activeRoom.lastActionText}
          </p>

          {/* Mobile Video Call Strip (only in online mode when <1024px or floating) */}
          {!isOfflineMode && (!isDesktop || isCallFloating) && (
            <div className={isCallFloating ? '' : 'w-full min-w-0'}>
              <VideoCallStrip
                players={activeRoom.players}
                myId={effectiveMyId}
                inCall={webrtc.inCall}
                camEnabled={webrtc.camEnabled}
                micEnabled={webrtc.micEnabled}
                localStream={webrtc.localStream}
                remoteStreams={webrtc.remoteStreams}
                mediaNotice={webrtc.mediaNotice}
                mutedPeerIds={mutedPeerIds}
                hiddenCamPeerIds={hiddenCamPeerIds}
                isFloating={isCallFloating}
                onToggleFloating={() => setIsCallFloating((f) => !f)}
                onToggleMutePeer={toggleMutePeer}
                onToggleHidePeerCam={toggleHidePeerCam}
                onJoinCall={() => webrtc.joinCall()}
                onLeaveCall={() => webrtc.leaveCall()}
                onToggleCam={() => webrtc.toggleCamera()}
                onToggleMic={() => webrtc.toggleMic()}
              />
            </div>
          )}

          {/* Offline compact players bar on mobile */}
          {isOfflineMode && !isDesktop && (
            <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {activeRoom.players.map((p) => {
                const t = COLOR_THEMES[p.color];
                const isTurn = activeRoom.currentTurnColor === p.color;
                const homeCnt = p.tokens.filter((tk) => tk.progress === 56).length;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
                      isTurn
                        ? 'border-amber-400 bg-amber-500/15 text-white'
                        : 'border-slate-800 bg-slate-900/90 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${t.bg}`} />
                      <span className="truncate font-semibold">{p.name}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {homeCnt}/4
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <LudoBoard
            players={activeRoom.players}
            myColor={myPlayer?.color ?? null}
            currentTurnColor={activeRoom.currentTurnColor}
            winnerColor={activeRoom.winnerColor}
            legalTokenIds={activeRoom.legalTokenIds}
            canMove={isMyTurn && activeRoom.phase === 'MOVE'}
            diceValue={activeRoom.diceValue}
            rollSeq={activeRoom.rollSeq}
            onTokenClick={(tokenId) =>
              isOfflineMode
                ? offline.moveOfflineToken(tokenId)
                : sendWs({type: 'game:move', tokenId})
            }
          />

          {/* Desktop Dice Control Bar */}
          <div className="hidden lg:flex w-full max-w-[560px] items-center justify-between gap-4 rounded-2xl border-2 border-slate-800 bg-slate-900/95 p-3.5 shadow-xl">
            <DiceRoller
              value={activeRoom.diceValue}
              rollSeq={activeRoom.rollSeq}
              phase={activeRoom.phase}
              isMyTurn={isMyTurn}
              isPassAndPlay={isPassAndPlay}
              turnColor={activeRoom.currentTurnColor}
              turnPlayerName={currentTurnPlayer?.name ?? 'Player'}
              turnDeadline={activeRoom.turnDeadline}
              onRoll={() =>
                isOfflineMode ? offline.rollOfflineDice() : sendWs({type: 'game:roll'})
              }
            />
          </div>
        </div>

        {/* Right Column (Desktop): Video Call / Offline Players + Live Chat */}
        <aside className="hidden lg:flex lg:col-span-5 min-w-0 flex-col gap-4 sticky top-[68px]">
          {isOfflineMode ? (
            <div className="w-full rounded-2xl border-2 border-slate-800 bg-slate-900/95 p-4 shadow-xl">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Offline Match ({activeRoom.players.length} Players)
                  </h3>
                  <p className="text-xs text-slate-400">
                    {isPassAndPlay ? 'Pass & Play + Random Colors' : 'Solo vs Smart Bots'}
                  </p>
                </div>
                <WifiOff className="h-4 w-4 text-amber-400 shrink-0" />
              </div>
              <div className="space-y-2">
                {activeRoom.players.map((p) => {
                  const t = COLOR_THEMES[p.color];
                  const isTurn = activeRoom.currentTurnColor === p.color;
                  const homeCnt = p.tokens.filter((tk) => tk.progress === 56).length;
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                        isTurn
                          ? 'border-amber-400 bg-amber-500/15 text-white'
                          : 'border-slate-800 bg-slate-950/70 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`h-3 w-3 shrink-0 rounded-full ${t.bg}`} />
                        <span className="truncate font-semibold">{p.name}</span>
                        {p.isBot && (
                          <span className="text-[10px] text-fuchsia-300 shrink-0">· Bot</span>
                        )}
                      </div>
                      <span className="font-mono text-slate-400 shrink-0">
                        {homeCnt}/4 Home
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            isDesktop &&
            !isCallFloating && (
              <VideoCallStrip
                players={activeRoom.players}
                myId={effectiveMyId}
                inCall={webrtc.inCall}
                camEnabled={webrtc.camEnabled}
                micEnabled={webrtc.micEnabled}
                localStream={webrtc.localStream}
                remoteStreams={webrtc.remoteStreams}
                mediaNotice={webrtc.mediaNotice}
                mutedPeerIds={mutedPeerIds}
                hiddenCamPeerIds={hiddenCamPeerIds}
                isFloating={false}
                onToggleFloating={() => setIsCallFloating(true)}
                onToggleMutePeer={toggleMutePeer}
                onToggleHidePeerCam={toggleHidePeerCam}
                onJoinCall={() => webrtc.joinCall()}
                onLeaveCall={() => webrtc.leaveCall()}
                onToggleCam={() => webrtc.toggleCamera()}
                onToggleMic={() => webrtc.toggleMic()}
              />
            )
          )}

          <ChatPanel
            messages={activeRoom.messages}
            myId={effectiveMyId}
            unreadCount={unreadChatCount}
            onRead={() => {
              setUnreadChatCount(0);
              setLatestToastMsg(null);
            }}
            onSend={(text) =>
              isOfflineMode
                ? offline.sendOfflineChat(text)
                : sendWs({type: 'chat:send', text})
            }
          />
        </aside>
      </main>

      {/* Animated Side-of-Screen Incoming Chat Popup (Mobile & Desktop) */}
      {latestToastMsg && !mobileChatOpen && (
        <div
          key={latestToastMsg.id}
          className="fixed right-3 sm:right-5 top-16 z-40 max-w-[280px] sm:max-w-xs animate-slide-in-side"
        >
          <div className="flex items-start gap-2.5 rounded-2xl border-2 border-fuchsia-500/50 bg-slate-900/95 p-3 shadow-[0_12px_36px_rgba(0,0,0,0.75)] backdrop-blur-md">
            <button
              type="button"
              onClick={() => {
                if (!isDesktop) setMobileChatOpen(true);
                setUnreadChatCount(0);
                setLatestToastMsg(null);
              }}
              className="flex flex-1 items-start gap-2.5 text-left min-w-0"
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                  COLOR_THEMES[latestToastMsg.senderColor].bg
                } text-xs font-extrabold text-white shadow`}
              >
                {latestToastMsg.senderName.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-bold truncate ${COLOR_THEMES[latestToastMsg.senderColor].text}`}>
                  {latestToastMsg.senderName}
                </p>
                <div className="mt-0.5 text-xs text-slate-100 line-clamp-2 break-words leading-snug">
                  <ChatMessageContent text={latestToastMsg.text} compact />
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setLatestToastMsg(null)}
              aria-label="Dismiss message notification"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Thumb-Zone Dice & Quick Action Bar */}
      <div className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-slate-950/95 px-3 pt-2.5 pb-safe backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <DiceRoller
              value={activeRoom.diceValue}
              rollSeq={activeRoom.rollSeq}
              phase={activeRoom.phase}
              isMyTurn={isMyTurn}
              isPassAndPlay={isPassAndPlay}
              turnColor={activeRoom.currentTurnColor}
              turnPlayerName={currentTurnPlayer?.name ?? 'Player'}
              turnDeadline={activeRoom.turnDeadline}
              onRoll={() =>
                isOfflineMode ? offline.rollOfflineDice() : sendWs({type: 'game:roll'})
              }
            />
          </div>

          {!isOfflineMode && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => webrtc.toggleCamera()}
                aria-label={webrtc.camEnabled ? 'Turn camera off' : 'Turn camera on'}
                className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border ${
                  webrtc.camEnabled
                    ? 'border-slate-700 bg-slate-800 text-white'
                    : 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                }`}
              >
                {webrtc.camEnabled ? (
                  <Video className="h-4 w-4" />
                ) : (
                  <VideoOff className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => webrtc.toggleMic()}
                aria-label={webrtc.micEnabled ? 'Mute mic' : 'Unmute mic'}
                className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border ${
                  webrtc.micEnabled
                    ? 'border-slate-700 bg-slate-800 text-white'
                    : 'border-rose-500/40 bg-rose-500/20 text-rose-300'
                }`}
              >
                {webrtc.micEnabled ? (
                  <Mic className="h-4 w-4" />
                ) : (
                  <MicOff className="h-4 w-4" />
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Slide-Up Chat Drawer */}
      {mobileChatOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm lg:hidden">
          <div className="relative flex max-h-[82dvh] flex-col rounded-t-3xl border-t border-slate-700 bg-slate-900 pb-safe shadow-2xl">
            <div className="flex items-center justify-between px-4 pt-3 pb-1">
              <div className="w-10" />
              <div className="h-1.5 w-10 rounded-full bg-slate-700" />
              <button
                type="button"
                onClick={() => setMobileChatOpen(false)}
                aria-label="Close chat"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden px-3 pb-2 min-w-0">
              <ChatPanel
                messages={activeRoom.messages}
                myId={effectiveMyId}
                onSend={(text) =>
                  isOfflineMode
                    ? offline.sendOfflineChat(text)
                    : sendWs({type: 'chat:send', text})
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* Match Winner Modal */}
      {activeRoom.status === 'GAME_OVER' && winnerPlayer && showWinnerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="relative overflow-hidden w-full max-w-sm rounded-3xl border-2 border-yellow-400/60 bg-slate-900 p-6 sm:p-7 text-center shadow-2xl">
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {['#FDE047', '#FB7185', '#34D399', '#38BDF8', '#E879F9', '#FB923C'].map((c, idx) => (
                <span
                  key={idx}
                  style={
                    {
                      top: '25%',
                      left: '50%',
                      backgroundColor: c,
                      '--tx': `${Math.round(Math.cos((idx / 6) * Math.PI * 2) * 140)}px`,
                      '--ty': `${Math.round(Math.sin((idx / 6) * Math.PI * 2) * 110)}px`,
                      '--rot': `${idx * 65 + 180}deg`,
                      '--dur': '1.6s',
                    } as React.CSSProperties
                  }
                  className="absolute h-2.5 w-2.5 rounded-full animate-confetti-pop"
                />
              ))}
            </div>
            <div
              className={`relative mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${
                COLOR_THEMES[winnerPlayer.color].bg
              } text-white shadow-lg ring-4 ring-yellow-300/60 animate-bounce`}
            >
              <Trophy className="h-8 w-8" />
            </div>
            <h2 className="font-display text-2xl font-extrabold text-white">
              {!isPassAndPlay && winnerPlayer.id === effectiveMyId
                ? 'You Won!'
                : `${winnerPlayer.name} Won!`}
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              All 4 tokens reached Home safely.
            </p>

            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                onClick={() =>
                  isOfflineMode
                    ? offline.rematchOffline()
                    : sendWs({type: 'game:rematch'})
                }
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-500 transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Play Again</span>
              </button>

              <button
                type="button"
                onClick={handleLeaveRoom}
                className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-5 text-sm font-semibold text-slate-200 hover:bg-slate-700 transition-colors"
              >
                Back to Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
