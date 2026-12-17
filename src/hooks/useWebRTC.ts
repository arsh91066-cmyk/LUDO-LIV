import {useCallback, useEffect, useRef, useState} from 'react';
import type {RoomPlayer} from '../shared/ludo';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    {urls: 'stun:stun.l.google.com:19302'},
    {urls: 'stun:stun1.l.google.com:19302'},
  ],
};

interface UseWebRTCParams {
  myId: string | null;
  players: RoomPlayer[];
  sendSignal: (payload: Record<string, unknown>) => void;
  initialCamEnabled: boolean;
  initialMicEnabled: boolean;
}

export function useWebRTC({
  myId,
  players,
  sendSignal,
  initialCamEnabled,
  initialMicEnabled,
}: UseWebRTCParams) {
  const [inCall, setInCall] = useState(false);
  const [camEnabled, setCamEnabled] = useState(initialCamEnabled);
  const [micEnabled, setMicEnabled] = useState(initialMicEnabled);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());

  const syncCallState = useCallback(
    (nextInCall: boolean, nextCam: boolean, nextMic: boolean) => {
      sendSignal({
        type: 'call:state',
        inCall: nextInCall,
        camEnabled: nextCam,
        micEnabled: nextMic,
      });
    },
    [sendSignal]
  );

  const cleanupPeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peersRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    setRemoteStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = {...prev};
      delete next[peerId];
      return next;
    });
  }, []);

  const createPeerConnection = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peersRef.current.set(peerId, pc);

      // Attach local tracks if available
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({
            type: 'webrtc:ice',
            targetId: peerId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        const incomingStream = stream ?? new MediaStream([event.track]);
        setRemoteStreams((prev) => ({
          ...prev,
          [peerId]: incomingStream,
        }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeer(peerId);
        }
      };

      return pc;
    },
    [cleanupPeer, sendSignal]
  );

  const renegotiateWithPeer = useCallback(
    async (peerId: string) => {
      const pc = peersRef.current.get(peerId);
      if (!pc) return;
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        sendSignal({
          type: 'webrtc:offer',
          targetId: peerId,
          sdp: pc.localDescription,
        });
      } catch {
        // Ignore transient negotiation race
      }
    },
    [sendSignal]
  );

  const acquireMedia = useCallback(
    async (wantCam: boolean, wantMic: boolean): Promise<{
      stream: MediaStream | null;
      actualCam: boolean;
      actualMic: boolean;
    }> => {
      setMediaNotice(null);
      if (!wantCam && !wantMic) {
        return {stream: new MediaStream(), actualCam: false, actualMic: false};
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('Camera/mic unavailable in this browser — joined in listen-only mode.');
        return {stream: new MediaStream(), actualCam: false, actualMic: false};
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: wantCam
            ? {facingMode: 'user', width: {ideal: 640}, height: {ideal: 480}}
            : false,
          audio: wantMic,
        });
        return {
          stream,
          actualCam: wantCam && stream.getVideoTracks().length > 0,
          actualMic: wantMic && stream.getAudioTracks().length > 0,
        };
      } catch {
        // Fallback: if camera failed/denied, try audio-only
        if (wantCam && wantMic) {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              video: false,
              audio: true,
            });
            setMediaNotice('Camera unavailable — joined with audio only.');
            return {stream: audioOnly, actualCam: false, actualMic: true};
          } catch {
            // Fall through to listen-only
          }
        }
        setMediaNotice('Mic/camera permission denied — joined in listen-only mode.');
        return {stream: new MediaStream(), actualCam: false, actualMic: false};
      }
    },
    []
  );

  const joinCall = useCallback(
    async (overrideCam?: boolean, overrideMic?: boolean) => {
      const wantCam = overrideCam ?? camEnabled;
      const wantMic = overrideMic ?? micEnabled;
      const {stream, actualCam, actualMic} = await acquireMedia(wantCam, wantMic);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCamEnabled(actualCam);
      setMicEnabled(actualMic);
      setInCall(true);
      syncCallState(true, actualCam, actualMic);
    },
    [acquireMedia, camEnabled, micEnabled, syncCallState]
  );

  const leaveCall = useCallback(() => {
    for (const peerId of Array.from(peersRef.current.keys())) {
      cleanupPeer(peerId);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setInCall(false);
    setMediaNotice(null);
    syncCallState(false, camEnabled, micEnabled);
  }, [camEnabled, cleanupPeer, micEnabled, syncCallState]);

  const toggleCamera = useCallback(async () => {
    const nextCam = !camEnabled;
    if (!inCall) {
      setCamEnabled(nextCam);
      syncCallState(false, nextCam, micEnabled);
      return;
    }

    const stream = localStreamRef.current ?? new MediaStream();
    if (!nextCam) {
      // Stop camera hardware completely when user chooses Camera Off
      for (const track of stream.getVideoTracks()) {
        track.stop();
        stream.removeTrack(track);
      }
      for (const pc of peersRef.current.values()) {
        for (const sender of pc.getSenders()) {
          if (sender.track?.kind === 'video') {
            pc.removeTrack(sender);
          }
        }
      }
      localStreamRef.current = new MediaStream(stream.getTracks());
      setLocalStream(localStreamRef.current);
      setCamEnabled(false);
      syncCallState(true, false, micEnabled);
      for (const peerId of peersRef.current.keys()) {
        await renegotiateWithPeer(peerId);
      }
    } else {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: {facingMode: 'user', width: {ideal: 640}, height: {ideal: 480}},
        });
        const [videoTrack] = camStream.getVideoTracks();
        if (videoTrack) {
          stream.addTrack(videoTrack);
          const updated = new MediaStream(stream.getTracks());
          localStreamRef.current = updated;
          setLocalStream(updated);
          for (const pc of peersRef.current.values()) {
            pc.addTrack(videoTrack, updated);
          }
          setCamEnabled(true);
          setMediaNotice(null);
          syncCallState(true, true, micEnabled);
          for (const peerId of peersRef.current.keys()) {
            await renegotiateWithPeer(peerId);
          }
        }
      } catch {
        setMediaNotice('Could not access camera. Keeping camera off.');
        setCamEnabled(false);
        syncCallState(true, false, micEnabled);
      }
    }
  }, [camEnabled, inCall, micEnabled, renegotiateWithPeer, syncCallState]);

  const toggleMic = useCallback(async () => {
    const nextMic = !micEnabled;
    if (!inCall) {
      setMicEnabled(nextMic);
      syncCallState(false, camEnabled, nextMic);
      return;
    }

    const stream = localStreamRef.current ?? new MediaStream();
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length > 0) {
      audioTracks.forEach((t) => {
        t.enabled = nextMic;
      });
      setMicEnabled(nextMic);
      syncCallState(true, camEnabled, nextMic);
    } else if (nextMic) {
      try {
        const micStream = await navigator.mediaDevices.getUserMedia({audio: true});
        const [audioTrack] = micStream.getAudioTracks();
        if (audioTrack) {
          stream.addTrack(audioTrack);
          const updated = new MediaStream(stream.getTracks());
          localStreamRef.current = updated;
          setLocalStream(updated);
          for (const pc of peersRef.current.values()) {
            pc.addTrack(audioTrack, updated);
          }
          setMicEnabled(true);
          syncCallState(true, camEnabled, true);
          for (const peerId of peersRef.current.keys()) {
            await renegotiateWithPeer(peerId);
          }
        }
      } catch {
        setMediaNotice('Microphone access denied.');
        setMicEnabled(false);
      }
    } else {
      setMicEnabled(false);
      syncCallState(true, camEnabled, false);
    }
  }, [camEnabled, inCall, micEnabled, renegotiateWithPeer, syncCallState]);

  // Connect to peers who are also inCall
  useEffect(() => {
    if (!inCall || !myId) return;

    const activeCallPeerIds = new Set(
      players
        .filter((p) => !p.isBot && p.connected && p.inCall && p.id !== myId)
        .map((p) => p.id)
    );

    // Clean up peers no longer in call
    for (const existingPeerId of Array.from(peersRef.current.keys())) {
      if (!activeCallPeerIds.has(existingPeerId)) {
        cleanupPeer(existingPeerId);
      }
    }

    // Deterministic offer initiator (myId < peerId)
    for (const peerId of activeCallPeerIds) {
      if (!peersRef.current.has(peerId)) {
        const pc = createPeerConnection(peerId);
        if (myId < peerId) {
          pc.createOffer({offerToReceiveAudio: true, offerToReceiveVideo: true})
            .then(async (offer) => {
              await pc.setLocalDescription(offer);
              sendSignal({
                type: 'webrtc:offer',
                targetId: peerId,
                sdp: pc.localDescription,
              });
            })
            .catch(() => {});
        }
      }
    }
  }, [players, inCall, myId, cleanupPeer, createPeerConnection, sendSignal]);

  const handleSignal = useCallback(
    async (msg: any) => {
      const fromId = msg.fromId as string | undefined;
      if (msg.type === 'webrtc:peer_left' && msg.peerId) {
        cleanupPeer(msg.peerId);
        return;
      }
      if (!fromId || !inCall) return;

      if (msg.type === 'webrtc:offer' && msg.sdp) {
        const pc = createPeerConnection(fromId);
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        const queued = pendingIceRef.current.get(fromId) ?? [];
        pendingIceRef.current.delete(fromId);
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignal({
          type: 'webrtc:answer',
          targetId: fromId,
          sdp: pc.localDescription,
        });
      } else if (msg.type === 'webrtc:answer' && msg.sdp) {
        const pc = peersRef.current.get(fromId);
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          const queued = pendingIceRef.current.get(fromId) ?? [];
          pendingIceRef.current.delete(fromId);
          for (const cand of queued) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
        }
      } else if (msg.type === 'webrtc:ice' && msg.candidate) {
        const pc = peersRef.current.get(fromId);
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        } else {
          const list = pendingIceRef.current.get(fromId) ?? [];
          list.push(msg.candidate);
          pendingIceRef.current.set(fromId, list);
        }
      }
    },
    [cleanupPeer, createPeerConnection, inCall, sendSignal]
  );

  // Full cleanup on unmount
  useEffect(() => {
    return () => {
      for (const peerId of Array.from(peersRef.current.keys())) {
        cleanupPeer(peerId);
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [cleanupPeer]);

  return {
    inCall,
    camEnabled,
    micEnabled,
    localStream,
    remoteStreams,
    mediaNotice,
    joinCall,
    leaveCall,
    toggleCamera,
    toggleMic,
    handleSignal,
  };
}
