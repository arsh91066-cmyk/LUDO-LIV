import {useCallback, useRef, useState} from 'react';
import type {GameSoundEvent} from '../shared/ludo';

export function useSoundFX() {
  const [muted, setMuted] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);

  const getContext = useCallback((): AudioContext | null => {
    if (muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    if (ctxRef.current.state === 'suspended') {
      ctxRef.current.resume().catch(() => {});
    }
    return ctxRef.current;
  }, [muted]);

  const playTone = useCallback(
    (
      freq: number,
      duration: number,
      type: OscillatorType = 'sine',
      gainLevel = 0.08,
      delay = 0
    ) => {
      const ctx = getContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(gainLevel, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    },
    [getContext]
  );

  // Synthesized crowd applause + celebratory pop when capturing an opponent token
  const playApplause = useCallback(() => {
    const ctx = getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 1.45;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // 1. Warm continuous crowd applause bed
    const crowdSrc = ctx.createBufferSource();
    crowdSrc.buffer = noiseBuffer;
    const crowdFilter = ctx.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.setValueAtTime(1150, now);
    crowdFilter.Q.setValueAtTime(0.75, now);
    const crowdGain = ctx.createGain();
    crowdGain.gain.setValueAtTime(0.001, now);
    crowdGain.gain.linearRampToValueAtTime(0.095, now + 0.14);
    crowdGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    crowdSrc.connect(crowdFilter);
    crowdFilter.connect(crowdGain);
    crowdGain.connect(ctx.destination);
    crowdSrc.start(now);
    crowdSrc.stop(now + duration);

    // 2. Layered individual hand claps across 1.15s
    const clapCount = 16;
    for (let i = 0; i < clapCount; i++) {
      const t = now + 0.03 + i * 0.068 + (Math.random() * 0.025 - 0.01);
      const clapSrc = ctx.createBufferSource();
      clapSrc.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950 + Math.random() * 1400, t);
      filter.Q.setValueAtTime(1.6, t);

      const gain = ctx.createGain();
      const peak = 0.14 * (1 - i / (clapCount * 1.4));
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.085);

      clapSrc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      clapSrc.start(t);
      clapSrc.stop(t + 0.1);
    }

    // 3. Upbeat victory chime accent at start of capture
    playTone(587.33, 0.11, 'triangle', 0.08, 0);
    playTone(880, 0.18, 'triangle', 0.09, 0.07);
  }, [getContext, playTone]);

  const playEvent = useCallback(
    (event: GameSoundEvent | 'chat') => {
      switch (event) {
        case 'roll':
          playTone(260, 0.06, 'triangle', 0.07, 0);
          playTone(340, 0.06, 'triangle', 0.07, 0.06);
          playTone(420, 0.08, 'triangle', 0.08, 0.12);
          break;
        case 'move':
          playTone(520, 0.08, 'sine', 0.07, 0);
          playTone(660, 0.08, 'sine', 0.05, 0.06);
          break;
        case 'capture':
          playApplause();
          break;
        case 'home':
          playTone(523.25, 0.12, 'triangle', 0.09, 0);
          playTone(659.25, 0.12, 'triangle', 0.09, 0.08);
          playTone(783.99, 0.16, 'triangle', 0.1, 0.16);
          playTone(1046.5, 0.25, 'triangle', 0.11, 0.24);
          break;
        case 'win':
          playApplause();
          playTone(523.25, 0.14, 'triangle', 0.1, 0);
          playTone(659.25, 0.14, 'triangle', 0.1, 0.12);
          playTone(783.99, 0.14, 'triangle', 0.1, 0.24);
          playTone(1046.5, 0.4, 'triangle', 0.12, 0.36);
          break;
        case 'turn':
          playTone(440, 0.07, 'sine', 0.05, 0);
          break;
        case 'chat':
          playTone(720, 0.06, 'sine', 0.04, 0);
          break;
      }
    },
    [playApplause, playTone]
  );

  return {
    muted,
    toggleMute: () => setMuted((m) => !m),
    playEvent,
  };
}
