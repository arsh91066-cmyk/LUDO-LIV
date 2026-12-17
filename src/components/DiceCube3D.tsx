import React from 'react';

interface DiceCube3DProps {
  size?: number;
  transform: string;
  transitionMs?: number;
  highlight?: boolean;
}

const FACE_PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [26, 26],
    [74, 26],
    [50, 50],
    [26, 74],
    [74, 74],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

export const FACE_TARGET_ROTATION: Record<number, {x: number; y: number}> = {
  1: {x: 0, y: 0},
  2: {x: 0, y: -90},
  3: {x: -90, y: 0},
  4: {x: 90, y: 0},
  5: {x: 0, y: 90},
  6: {x: 0, y: 180},
};

export const DiceCube3D: React.FC<DiceCube3DProps> = ({
  size = 56,
  transform,
  transitionMs = 550,
  highlight = false,
}) => {
  const half = size / 2;

  const faces: {num: number; faceTransform: string}[] = [
    {num: 1, faceTransform: `rotateY(0deg) translateZ(${half}px)`},
    {num: 2, faceTransform: `rotateY(90deg) translateZ(${half}px)`},
    {num: 3, faceTransform: `rotateX(90deg) translateZ(${half}px)`},
    {num: 4, faceTransform: `rotateX(-90deg) translateZ(${half}px)`},
    {num: 5, faceTransform: `rotateY(-90deg) translateZ(${half}px)`},
    {num: 6, faceTransform: `rotateY(180deg) translateZ(${half}px)`},
  ];

  return (
    <div
      style={{
        width: size,
        height: size,
        perspective: size * 6,
      }}
      className="relative select-none"
    >
      <div
        style={{
          width: size,
          height: size,
          transformStyle: 'preserve-3d',
          transform,
          transition: `transform ${transitionMs}ms cubic-bezier(0.2, 0.9, 0.25, 1)`,
        }}
        className="relative"
      >
        {faces.map(({num, faceTransform}) => (
          <div
            key={num}
            style={{
              width: size,
              height: size,
              transform: faceTransform,
              backfaceVisibility: 'hidden',
            }}
            className={`absolute inset-0 rounded-[22%] border ${
              highlight
                ? 'border-emerald-300 bg-gradient-to-br from-white via-amber-50 to-slate-200'
                : 'border-slate-300 bg-gradient-to-br from-white via-slate-50 to-slate-200'
            } shadow-[inset_0_2px_6px_rgba(255,255,255,0.95),inset_0_-3px_6px_rgba(15,23,42,0.18)] flex items-center justify-center`}
          >
            <svg viewBox="0 0 100 100" className="h-[82%] w-[82%]">
              {FACE_PIPS[num].map(([cx, cy], idx) => (
                <circle
                  key={idx}
                  cx={cx}
                  cy={cy}
                  r={num === 1 ? 13 : 9.5}
                  fill={num === 6 || num === 1 ? '#E11D48' : '#0F172A'}
                />
              ))}
            </svg>
          </div>
        ))}
      </div>
    </div>
  );
};
