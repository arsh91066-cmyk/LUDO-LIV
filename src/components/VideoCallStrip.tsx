import React, {useEffect, useRef, useState} from 'react';
import {
  Eye,
  EyeOff,
  GripHorizontal,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  PhoneCall,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {COLOR_THEMES, type RoomPlayer} from '../shared/ludo';

interface VideoTileProps {
  player: RoomPlayer;
  isMe: boolean;
  stream: MediaStream | null;
  isPeerMuted: boolean;
  isPeerCamHidden: boolean;
  compact?: boolean;
  onToggleMutePeer: (peerId: string) => void;
  onToggleHidePeerCam: (peerId: string) => void;
}

const VideoTile: React.FC<VideoTileProps> = ({
  player,
  isMe,
  stream,
  isPeerMuted,
  isPeerCamHidden,
  compact = false,
  onToggleMutePeer,
  onToggleHidePeerCam,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const theme = COLOR_THEMES[player.color];
  const hasLiveVideo =
    player.inCall &&
    player.camEnabled &&
    !isPeerCamHidden &&
    stream &&
    stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = isMe || isPeerMuted;
    if (stream && player.inCall) {
      el.srcObject = stream;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [stream, player.inCall, player.camEnabled, isMe, isPeerMuted]);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border-2 ${theme.border} bg-slate-950 ${
        compact ? 'aspect-[4/3]' : 'aspect-[4/3]'
      } flex items-center justify-center shadow-md`}
    >
      {player.inCall && stream && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isMe || isPeerMuted}
          className={`h-full w-full object-contain object-center ${isMe ? 'scale-x-[-1]' : ''} ${
            hasLiveVideo ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'
          }`}
        />
      )}

      {!hasLiveVideo && (
        <div className="flex flex-col items-center justify-center gap-1 p-1.5 text-center">
          <div
            className={`flex ${
              compact ? 'h-8 w-8 text-xs' : 'h-10 w-10 sm:h-11 sm:w-11 text-sm sm:text-base'
            } items-center justify-center rounded-full ${theme.bg} font-extrabold text-white shadow-md`}
          >
            {player.name.charAt(0).toUpperCase()}
          </div>
          {!compact && (
            <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
              {isPeerCamHidden ? (
                <>
                  <EyeOff className="h-3 w-3 text-amber-400" />
                  <span>Cam hidden</span>
                </>
              ) : player.inCall ? (
                <>
                  <VideoOff className="h-3 w-3 text-slate-400" />
                  <span>Camera off</span>
                </>
              ) : (
                <span>Not in call</span>
              )}
            </span>
          )}
        </div>
      )}

      {/* Per-player local moderation controls (Mute & Hide Camera) for remote players */}
      {!isMe && (
        <div className="absolute top-1 right-1 z-10 flex items-center gap-1">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onToggleMutePeer(player.id);
            }}
            title={isPeerMuted ? `Unmute ${player.name}` : `Mute ${player.name}`}
            aria-label={isPeerMuted ? `Unmute ${player.name}` : `Mute ${player.name}`}
            className={`flex ${
              compact ? 'h-7 w-7' : 'h-8 w-8'
            } items-center justify-center rounded-lg backdrop-blur-md transition-colors ${
              isPeerMuted
                ? 'bg-rose-600/90 text-white'
                : 'bg-slate-950/75 text-slate-200 hover:bg-slate-900'
            }`}
          >
            {isPeerMuted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onToggleHidePeerCam(player.id);
            }}
            title={isPeerCamHidden ? `Show ${player.name}'s camera` : `Hide ${player.name}'s camera`}
            aria-label={
              isPeerCamHidden ? `Show ${player.name}'s camera` : `Hide ${player.name}'s camera`
            }
            className={`flex ${
              compact ? 'h-7 w-7' : 'h-8 w-8'
            } items-center justify-center rounded-lg backdrop-blur-md transition-colors ${
              isPeerCamHidden
                ? 'bg-amber-600/90 text-white'
                : 'bg-slate-950/75 text-slate-200 hover:bg-slate-900'
            }`}
          >
            {isPeerCamHidden ? (
              <EyeOff className="h-3.5 w-3.5" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      )}

      {/* Contrast scrim + Name / Mic state */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 py-1 flex items-center justify-between gap-1">
        <span className="truncate text-[10px] sm:text-[11px] font-semibold text-white">
          {player.name}
          {isMe ? ' (You)' : ''}
        </span>
        {player.inCall && (
          <span
            className={`shrink-0 flex items-center justify-center rounded-md p-0.5 ${
              isPeerMuted || !player.micEnabled ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {isPeerMuted || !player.micEnabled ? (
              <MicOff className="h-3 w-3" />
            ) : (
              <Mic className="h-3 w-3" />
            )}
          </span>
        )}
      </div>
    </div>
  );
};

interface VideoCallStripProps {
  players: RoomPlayer[];
  myId: string | null;
  inCall: boolean;
  camEnabled: boolean;
  micEnabled: boolean;
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  mediaNotice: string | null;
  mutedPeerIds: Record<string, boolean>;
  hiddenCamPeerIds: Record<string, boolean>;
  isFloating: boolean;
  allowMinimize?: boolean;
  onToggleFloating: () => void;
  onToggleMutePeer: (peerId: string) => void;
  onToggleHidePeerCam: (peerId: string) => void;
  onJoinCall: () => void;
  onLeaveCall: () => void;
  onToggleCam: () => void;
  onToggleMic: () => void;
}

export const VideoCallStrip: React.FC<VideoCallStripProps> = ({
  players,
  myId,
  inCall,
  camEnabled,
  micEnabled,
  localStream,
  remoteStreams,
  mediaNotice,
  mutedPeerIds,
  hiddenCamPeerIds,
  isFloating,
  allowMinimize = true,
  onToggleFloating,
  onToggleMutePeer,
  onToggleHidePeerCam,
  onJoinCall,
  onLeaveCall,
  onToggleCam,
  onToggleMic,
}) => {
  const humanPlayers = players.filter((p) => !p.isBot);

  // Draggable position for floating Picture-in-Picture widget
  const [floatPos, setFloatPos] = useState<{x: number; y: number}>(() => ({
    x: typeof window !== 'undefined' ? Math.max(12, window.innerWidth - 276) : 16,
    y: 68,
  }));
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({active: false, startX: 0, startY: 0, origX: 0, origY: 0});
  const widgetRef = useRef<HTMLDivElement | null>(null);

  const handleDragStart = (e: React.PointerEvent) => {
    if (!isFloating) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: floatPos.x,
      origY: floatPos.y,
    };
  };

  const handleDragMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const w = widgetRef.current?.offsetWidth ?? 260;
    const h = widgetRef.current?.offsetHeight ?? 200;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    setFloatPos({
      x: Math.min(maxX, Math.max(8, dragRef.current.origX + dx)),
      y: Math.min(maxY, Math.max(8, dragRef.current.origY + dy)),
    });
  };

  const handleDragEnd = () => {
    dragRef.current.active = false;
  };

  if (isFloating && allowMinimize) {
    return (
      <div
        ref={widgetRef}
        style={{left: floatPos.x, top: floatPos.y}}
        className="fixed z-40 w-[264px] rounded-2xl border-2 border-fuchsia-500/60 bg-slate-950/95 p-2.5 shadow-[0_16px_42px_rgba(0,0,0,0.75)] backdrop-blur-md"
      >
        {/* Drag Handle Header */}
        <div
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          className="flex items-center justify-between gap-2 pb-2 cursor-grab active:cursor-grabbing touch-none select-none"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <GripHorizontal className="h-4 w-4 text-fuchsia-400" />
            <span>Video Call</span>
          </div>

          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onToggleFloating}
            aria-label="Expand video call"
            title="Expand video call"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Compact Tiles Grid */}
        <div
          className={`grid gap-1.5 ${
            humanPlayers.length <= 2 ? 'grid-cols-2' : 'grid-cols-2'
          }`}
        >
          {humanPlayers.map((p) => {
            const isMe = p.id === myId;
            return (
              <VideoTile
                key={p.id}
                player={p}
                isMe={isMe}
                compact
                stream={isMe ? localStream : remoteStreams[p.id] ?? null}
                isPeerMuted={Boolean(mutedPeerIds[p.id])}
                isPeerCamHidden={Boolean(hiddenCamPeerIds[p.id])}
                onToggleMutePeer={onToggleMutePeer}
                onToggleHidePeerCam={onToggleHidePeerCam}
              />
            );
          })}
        </div>

        {/* Quick Mini Call Controls */}
        <div className="mt-2 flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={onToggleCam}
            aria-label={camEnabled ? 'Turn Camera Off' : 'Turn Camera On'}
            className={`flex h-9 flex-1 items-center justify-center rounded-xl border text-xs font-semibold ${
              camEnabled
                ? 'border-slate-700 bg-slate-800 text-slate-100'
                : 'border-amber-500/40 bg-amber-500/20 text-amber-300'
            }`}
          >
            {camEnabled ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onToggleMic}
            aria-label={micEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
            className={`flex h-9 flex-1 items-center justify-center rounded-xl border text-xs font-semibold ${
              micEnabled
                ? 'border-slate-700 bg-slate-800 text-slate-100'
                : 'border-rose-500/40 bg-rose-500/20 text-rose-300'
            }`}
          >
            {micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
          </button>
          {inCall ? (
            <button
              type="button"
              onClick={onLeaveCall}
              aria-label="Leave call"
              className="flex h-9 flex-1 items-center justify-center rounded-xl bg-rose-600 text-xs font-bold text-white"
            >
              <PhoneOff className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onJoinCall}
              aria-label="Join call"
              className="flex h-9 flex-1 items-center justify-center rounded-xl bg-emerald-600 text-xs font-bold text-white"
            >
              <PhoneCall className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 rounded-2xl border-2 border-slate-800 bg-slate-900/95 p-3 sm:p-4 shadow-xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-white">Live Video Call</h3>
          <p className="text-xs text-slate-400">
            {inCall
              ? camEnabled
                ? 'Camera & call active'
                : 'Connected with camera off'
              : 'Join anytime — mute or hide anyone'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {allowMinimize && (
            <button
              type="button"
              onClick={onToggleFloating}
              title="Minimize & Float Video Call"
              aria-label="Minimize & Float Video Call"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors shrink-0"
            >
              <Minimize2 className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleCam}
            title={camEnabled ? 'Turn Camera Off' : 'Turn Camera On'}
            aria-label={camEnabled ? 'Turn Camera Off' : 'Turn Camera On'}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              camEnabled
                ? 'bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
            }`}
          >
            {camEnabled ? (
              <>
                <Video className="h-4 w-4" />
                <span className="hidden sm:inline">Cam On</span>
              </>
            ) : (
              <>
                <VideoOff className="h-4 w-4" />
                <span className="hidden sm:inline">Cam Off</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleMic}
            title={micEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
            aria-label={micEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              micEnabled
                ? 'bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700'
                : 'bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30'
            }`}
          >
            {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </button>

          {inCall ? (
            <button
              type="button"
              onClick={onLeaveCall}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-bold text-white hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0"
            >
              <PhoneOff className="h-4 w-4" />
              <span>Leave</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onJoinCall}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
            >
              <PhoneCall className="h-4 w-4" />
              <span>Join Call</span>
            </button>
          )}
        </div>
      </div>

      {mediaNotice && (
        <p className="mb-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          {mediaNotice}
        </p>
      )}

      <div
        className={`grid gap-2 ${
          humanPlayers.length <= 2
            ? 'grid-cols-2'
            : humanPlayers.length === 3
            ? 'grid-cols-3 lg:grid-cols-2'
            : 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-2'
        }`}
      >
        {humanPlayers.map((p) => {
          const isMe = p.id === myId;
          return (
            <VideoTile
              key={p.id}
              player={p}
              isMe={isMe}
              stream={isMe ? localStream : remoteStreams[p.id] ?? null}
              isPeerMuted={Boolean(mutedPeerIds[p.id])}
              isPeerCamHidden={Boolean(hiddenCamPeerIds[p.id])}
              onToggleMutePeer={onToggleMutePeer}
              onToggleHidePeerCam={onToggleHidePeerCam}
            />
          );
        })}
      </div>
    </div>
  );
};
