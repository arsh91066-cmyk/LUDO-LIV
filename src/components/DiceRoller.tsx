import React, {useEffect, useState} from 'react';
import {COLOR_THEMES, type PlayerColor, type TurnPhase} from '../shared/ludo';
import {DiceCube3D, FACE_TARGET_ROTATION} from './DiceCube3D';

interface DiceRollerProps {
  value: number | null;
  rollSeq: number;
  phase: TurnPhase;
  isMyTurn: boolean;
  isPassAndPlay?: boolean;
  turnColor: PlayerColor | null;
  turnPlayerName: string;
  turnDeadline: number | null;
  onRoll: () => void;
}

export const DiceRoller: React.FC<DiceRollerProps> = ({
  value,
  rollSeq,
  phase,
  isMyTurn,
  isPassAndPlay = false,
  turnColor,
  turnPlayerName,
  turnDeadline,
  onRoll,
}) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(25);
  const [spinCount, setSpinCount] = useState(0);

  useEffect(() => {
    if (rollSeq > 0) {
      setSpinCount((c) => c + 1);
    }
  }, [rollSeq]);

  useEffect(() => {
    if (!turnDeadline) return;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((turnDeadline - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [turnDeadline]);

  const canRoll = isMyTurn && phase === 'ROLL';
  const colorTheme = turnColor ? COLOR_THEMES[turnColor] : COLOR_THEMES.red;
  const targetFace = FACE_TARGET_ROTATION[value ?? 6];
  const cubeTransform =
    value === null && canRoll
      ? `rotateX(-22deg) rotateY(28deg)`
      : `rotateX(${targetFace.x + spinCount * 360}deg) rotateY(${targetFace.y + spinCount * 360}deg)`;

  return (
    <div className="flex items-center gap-3.5 w-full min-w-0">
      <button
        type="button"
        disabled={!canRoll}
        onClick={onRoll}
        aria-label={canRoll ? 'Roll 3D dice' : '3D Dice'}
        className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl transition-transform duration-150 ${
          canRoll
            ? 'bg-emerald-500/20 ring-2 ring-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.4)] hover:scale-105 active:scale-95 cursor-pointer'
            : 'bg-slate-800/70 ring-1 ring-slate-700 cursor-default'
        }`}
      >
        <DiceCube3D
          size={38}
          transform={cubeTransform}
          transitionMs={520}
          highlight={canRoll}
        />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${colorTheme.bg}`} />
          <p className="truncate text-sm font-semibold text-white">
            {isMyTurn
              ? phase === 'ROLL'
                ? isPassAndPlay
                  ? `${turnPlayerName} — Tap 3D Dice`
                  : 'Your Turn — Tap 3D Dice'
                : phase === 'MOVE'
                ? isPassAndPlay
                  ? `${turnPlayerName} — Tap a glowing token`
                  : 'Tap a glowing character'
                : 'No legal moves'
              : `${turnPlayerName}'s turn`}
          </p>
        </div>
        <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
          <span>{turnDeadline ? `${secondsLeft}s` : 'Offline'}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">
            {value !== null ? `Rolled ${value}` : 'Waiting for roll'}
          </span>
        </div>
      </div>
    </div>
  );
};
