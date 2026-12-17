import React, {memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Star} from 'lucide-react';
import {
  COLOR_THEMES,
  getTokenBoardCoord,
  HOME_STRETCH_COORDS,
  OUTER_TRACK_COORDS,
  type PlayerColor,
  type RoomPlayer,
  STAR_TRACK_INDICES,
  START_TRACK_INDICES,
} from '../shared/ludo';
import {DiceCube3D, FACE_TARGET_ROTATION} from './DiceCube3D';

interface LudoBoardProps {
  players: RoomPlayer[];
  myColor: PlayerColor | null;
  currentTurnColor: PlayerColor | null;
  winnerColor?: PlayerColor | null;
  legalTokenIds: number[];
  canMove: boolean;
  diceValue: number | null;
  rollSeq: number;
  onTokenClick: (tokenId: number) => void;
}

const CELL_BG: Record<PlayerColor, string> = {
  red: 'bg-gradient-to-br from-rose-300 to-rose-400 text-rose-950',
  green: 'bg-gradient-to-br from-emerald-300 to-emerald-400 text-emerald-950',
  yellow: 'bg-gradient-to-br from-amber-200 to-yellow-300 text-amber-950',
  blue: 'bg-gradient-to-br from-sky-300 to-blue-400 text-sky-950',
};

const YARD_BG: Record<PlayerColor, string> = {
  red: 'bg-gradient-to-br from-rose-300 via-rose-400 to-rose-500',
  green: 'bg-gradient-to-br from-emerald-300 via-emerald-400 to-emerald-500',
  yellow: 'bg-gradient-to-br from-amber-200 via-yellow-300 to-amber-400',
  blue: 'bg-gradient-to-br from-sky-300 via-blue-400 to-blue-500',
};

const YARD_SLOT_BG: Record<PlayerColor, string> = {
  red: 'bg-rose-50 border-rose-400',
  green: 'bg-emerald-50 border-emerald-400',
  yellow: 'bg-amber-50 border-amber-400',
  blue: 'bg-sky-50 border-sky-400',
};

const YARD_SLOT_PCT: [number, number][] = [
  [30.8333, 30.8333],
  [30.8333, 69.1667],
  [69.1667, 30.8333],
  [69.1667, 69.1667],
];

interface PositionedToken {
  key: string;
  playerColor: PlayerColor;
  tokenId: number;
  progress: number;
  row: number;
  col: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  isLegal: boolean;
}

const STEP_DURATION_MS = 185;

const YARD_CORNER_POS: Record<PlayerColor, string> = {
  red: 'top-1.5 left-1.5 sm:top-2 sm:left-2',
  green: 'top-1.5 right-1.5 sm:top-2 sm:right-2',
  blue: 'bottom-1.5 left-1.5 sm:bottom-2 sm:left-2',
  yellow: 'bottom-1.5 right-1.5 sm:bottom-2 sm:right-2',
};

const CONFETTI_COLORS = [
  '#FDE047',
  '#FB7185',
  '#34D399',
  '#38BDF8',
  '#E879F9',
  '#FB923C',
];

const CartoonFigurine3D = memo<{color: PlayerColor; isLegal: boolean}>(({
  color,
  isLegal,
}) => {
  const uid = useId().replace(/:/g, '');

  const pedestalColors: Record<PlayerColor, {top: string; side: string; rim: string}> = {
    red: {top: '#FB7185', side: '#9F1239', rim: '#FFE4E6'},
    green: {top: '#34D399', side: '#065F46', rim: '#D1FAE5'},
    yellow: {top: '#FDE047', side: '#B45309', rim: '#FEF9C3'},
    blue: {top: '#60A5FA', side: '#1E3A8A', rim: '#DBEAFE'},
  };
  const ped = pedestalColors[color];

  const basePedestal = (
    <g>
      {/* Ground Contact Shadow */}
      <ellipse cx="36" cy="67" rx="22" ry="6" fill="rgba(2,6,23,0.55)" />
      {/* 3D Extruded Pedestal Side */}
      <path
        d={`M16,60 L16,64 A20,5.5 0 0,0 56,64 L56,60 Z`}
        fill={ped.side}
        stroke="#0F172A"
        strokeWidth="1.6"
      />
      {/* 3D Top Disc */}
      <ellipse
        cx="36"
        cy="60"
        rx="20"
        ry="5.5"
        fill={ped.top}
        stroke={ped.rim}
        strokeWidth="1.8"
      />
      {isLegal && (
        <ellipse
          cx="36"
          cy="60"
          rx="25"
          ry="7.5"
          fill="none"
          stroke="#FEF08A"
          strokeWidth="2.5"
          strokeDasharray="5 3"
        />
      )}
    </g>
  );

  switch (color) {
    // Red: 3D Chibi Power-Girl Figurine
    case 'red':
      return (
        <svg viewBox="0 0 72 76" className="h-full w-full">
          <defs>
            <radialGradient id={`skin-${uid}`} cx="35%" cy="30%" r="65%">
              <stop offset="0%" stopColor="#FFFBEB" />
              <stop offset="65%" stopColor="#FDE68A" />
              <stop offset="100%" stopColor="#F59E0B" />
            </radialGradient>
            <linearGradient id={`dress-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FB7185" />
              <stop offset="55%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
            <radialGradient id={`hair-${uid}`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#FDBA74" />
              <stop offset="60%" stopColor="#EA580C" />
              <stop offset="100%" stopColor="#9A3412" />
            </radialGradient>
          </defs>
          {basePedestal}
          {/* Flowing 3D Cape */}
          <path d="M22,36 L12,56 Q36,61 60,56 L50,36 Z" fill="#9F1239" stroke="#FFE4E6" strokeWidth="1.8" strokeLinejoin="round" />
          {/* 3D Pigtails */}
          <ellipse cx="15" cy="23" rx="7" ry="9" transform="rotate(-22 15 23)" fill={`url(#hair-${uid})`} stroke="#0F172A" strokeWidth="2" />
          <ellipse cx="57" cy="23" rx="7" ry="9" transform="rotate(22 57 23)" fill={`url(#hair-${uid})`} stroke="#0F172A" strokeWidth="2" />
          {/* Boots */}
          <ellipse cx="29" cy="59" rx="5.5" ry="3.8" fill="#0F172A" stroke="#FFFFFF" strokeWidth="1.4" />
          <ellipse cx="43" cy="59" rx="5.5" ry="3.8" fill="#0F172A" stroke="#FFFFFF" strokeWidth="1.4" />
          {/* Arms */}
          <ellipse cx="19" cy="44" rx="5" ry="3.5" transform="rotate(-30 19 44)" fill={`url(#skin-${uid})`} stroke="#0F172A" strokeWidth="1.8" />
          <ellipse cx="53" cy="42" rx="5" ry="3.5" transform="rotate(30 53 42)" fill={`url(#skin-${uid})`} stroke="#0F172A" strokeWidth="1.8" />
          {/* Dress */}
          <path d="M24,38 L48,38 L52,57 L20,57 Z" fill={`url(#dress-${uid})`} stroke="#0F172A" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M26,40 L34,40 L31,55 L23,55 Z" fill="#FFFFFF" opacity="0.18" />
          <rect x="22.5" y="45.5" width="27" height="4.2" fill="#0F172A" />
          {/* 3D Head */}
          <circle cx="36" cy="24" r="15.5" fill={`url(#skin-${uid})`} stroke="#0F172A" strokeWidth="2.2" />
          {/* Bangs + Specular Hair Highlight */}
          <path d="M20.5,22 Q24,9 36,9 Q48,9 51.5,22 Q44,15.5 36,19.5 Q28,15.5 20.5,22 Z" fill={`url(#hair-${uid})`} stroke="#0F172A" strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="30" cy="13.5" rx="5" ry="1.8" fill="#FFFFFF" opacity="0.45" />
          {/* Bow */}
          <polygon points="36,10 27,3 29,13" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="1.5" strokeLinejoin="round" />
          <polygon points="36,10 45,3 43,13" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="36" cy="10" r="2.8" fill="#FDA4AF" stroke="#0F172A" strokeWidth="1.4" />
          {/* Big Glossy Eyes */}
          <ellipse cx="29" cy="25.5" rx="5" ry="5.8" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
          <ellipse cx="43" cy="25.5" rx="5" ry="5.8" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
          <circle cx="30" cy="26" r="3.3" fill="#E11D48" />
          <circle cx="42" cy="26" r="3.3" fill="#E11D48" />
          <circle cx="31.2" cy="24.3" r="1.4" fill="#FFFFFF" />
          <circle cx="43.2" cy="24.3" r="1.4" fill="#FFFFFF" />
          <path d="M32,33.5 Q36,36.8 40,33.5" fill="none" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    // Green: 3D Chibi Viking Figurine
    case 'green':
      return (
        <svg viewBox="0 0 72 76" className="h-full w-full">
          <defs>
            <radialGradient id={`skin-${uid}`} cx="35%" cy="30%" r="65%">
              <stop offset="0%" stopColor="#FFFBEB" />
              <stop offset="65%" stopColor="#FDE68A" />
              <stop offset="100%" stopColor="#D97706" />
            </radialGradient>
            <linearGradient id={`tunic-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="55%" stopColor="#059669" />
              <stop offset="100%" stopColor="#064E3B" />
            </linearGradient>
            <linearGradient id={`helm-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#E2E8F0" />
              <stop offset="55%" stopColor="#64748B" />
              <stop offset="100%" stopColor="#334155" />
            </linearGradient>
          </defs>
          {basePedestal}
          {/* Boots */}
          <rect x="24" y="54" width="9" height="7" rx="3" fill="#78350F" stroke="#FFFFFF" strokeWidth="1.4" />
          <rect x="39" y="54" width="9" height="7" rx="3" fill="#78350F" stroke="#FFFFFF" strokeWidth="1.4" />
          {/* 3D Tunic */}
          <path d="M22,38 L50,38 L52,56 L20,56 Z" fill={`url(#tunic-${uid})`} stroke="#0F172A" strokeWidth="2.2" strokeLinejoin="round" />
          <rect x="21" y="46.5" width="30" height="4.2" fill="#78350F" stroke="#0F172A" strokeWidth="1.3" />
          <rect x="33" y="46" width="6" height="5.2" rx="1" fill="#FACC15" />
          {/* 3D Axe */}
          <line x1="55" y1="30" x2="55" y2="52" stroke="#92400E" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M55,29 L65,25 Q67,33 64,39 L55,36 Z" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.8" strokeLinejoin="round" />
          {/* 3D Round Shield */}
          <circle cx="17" cy="46" r="9.5" fill="#B45309" stroke="#FEF3C7" strokeWidth="2" />
          <circle cx="16" cy="45" r="4" fill="#CBD5E1" stroke="#0F172A" strokeWidth="1.4" />
          {/* Head */}
          <circle cx="36" cy="25.5" r="14" fill={`url(#skin-${uid})`} stroke="#0F172A" strokeWidth="2.2" />
          {/* Beard */}
          <path d="M23,30 Q36,44 49,30 Q46,40 36,42 Q26,40 23,30 Z" fill="#EA580C" stroke="#0F172A" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Horns */}
          <path d="M22,18 Q10,11 14,3 Q19,11 27,14 Z" fill="#FFFBEB" stroke="#0F172A" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M50,18 Q62,11 58,3 Q53,11 45,14 Z" fill="#FFFBEB" stroke="#0F172A" strokeWidth="1.8" strokeLinejoin="round" />
          {/* 3D Helmet */}
          <path d="M20,23 Q22,9 36,9 Q50,9 52,23 Z" fill={`url(#helm-${uid})`} stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="30" cy="14" rx="5" ry="2" fill="#FFFFFF" opacity="0.55" />
          <rect x="20" y="20" width="32" height="4.2" rx="2" fill="#FBBF24" stroke="#0F172A" strokeWidth="1.4" />
          {/* Eyes & Smile */}
          <circle cx="30" cy="27.5" r="3.4" fill="#0F172A" />
          <circle cx="42" cy="27.5" r="3.4" fill="#0F172A" />
          <circle cx="31" cy="26.3" r="1.2" fill="#FFFFFF" />
          <circle cx="43" cy="26.3" r="1.2" fill="#FFFFFF" />
          <path d="M32,33.5 Q36,36.5 40,33.5" fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    // Yellow: 3D Chibi Princess Doll Figurine
    case 'yellow':
      return (
        <svg viewBox="0 0 72 76" className="h-full w-full">
          <defs>
            <radialGradient id={`skin-${uid}`} cx="35%" cy="30%" r="65%">
              <stop offset="0%" stopColor="#FFFBEB" />
              <stop offset="70%" stopColor="#FEF3C7" />
              <stop offset="100%" stopColor="#F59E0B" />
            </radialGradient>
            <linearGradient id={`gown-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="50%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
            <radialGradient id={`hair-${uid}`} cx="35%" cy="25%" r="70%">
              <stop offset="0%" stopColor="#D97706" />
              <stop offset="65%" stopColor="#92400E" />
              <stop offset="100%" stopColor="#451A03" />
            </radialGradient>
          </defs>
          {basePedestal}
          {/* Back Wavy Hair */}
          <ellipse cx="36" cy="27" rx="19.5" ry="17.5" fill={`url(#hair-${uid})`} stroke="#0F172A" strokeWidth="2.2" />
          {/* Princess Shoes */}
          <ellipse cx="29" cy="59" rx="5" ry="3.5" fill="#EC4899" stroke="#FFFFFF" strokeWidth="1.4" />
          <ellipse cx="43" cy="59" rx="5" ry="3.5" fill="#EC4899" stroke="#FFFFFF" strokeWidth="1.4" />
          {/* Arms */}
          <ellipse cx="20" cy="44" rx="5" ry="3.5" transform="rotate(-25 20 44)" fill={`url(#skin-${uid})`} stroke="#0F172A" strokeWidth="1.8" />
          <ellipse cx="52" cy="44" rx="5" ry="3.5" transform="rotate(25 52 44)" fill={`url(#skin-${uid})`} stroke="#0F172A" strokeWidth="1.8" />
          {/* 3D Gown */}
          <path d="M25,38 L47,38 L55,58 Q36,61 17,58 Z" fill={`url(#gown-${uid})`} stroke="#0F172A" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M28,40 L35,40 L31,56 L22,56 Z" fill="#FFFFFF" opacity="0.28" />
          <polygon points="36,42 38,47 43,47 39,50 40,55 36,52 32,55 33,50 29,47 34,47" fill="#EC4899" />
          {/* Head */}
          <circle cx="36" cy="25" r="14.5" fill={`url(#skin-${uid})`} stroke="#0F172A" strokeWidth="2.2" />
          <path d="M21.5,22 Q26,11 36,12 Q46,11 50.5,22 Q43,16.5 36,19.5 Q29,16.5 21.5,22 Z" fill={`url(#hair-${uid})`} stroke="#0F172A" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Tiara */}
          <polygon points="26,13 29,4 33,10 36,2 39,10 43,4 46,13" fill="#FDE047" stroke="#0F172A" strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="36" cy="9" r="2" fill="#EC4899" />
          {/* Glossy Eyes */}
          <ellipse cx="29.5" cy="25.5" rx="4.4" ry="5.1" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.4" />
          <ellipse cx="42.5" cy="25.5" rx="4.4" ry="5.1" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.4" />
          <circle cx="30" cy="26" r="2.9" fill="#0284C7" />
          <circle cx="42" cy="26" r="2.9" fill="#0284C7" />
          <circle cx="31" cy="24.5" r="1.2" fill="#FFFFFF" />
          <circle cx="43" cy="24.5" r="1.2" fill="#FFFFFF" />
          <circle cx="24" cy="30" r="2.4" fill="#FB7185" opacity="0.65" />
          <circle cx="48" cy="30" r="2.4" fill="#FB7185" opacity="0.65" />
          <path d="M32.5,33.5 Q36,36.8 39.5,33.5" fill="none" stroke="#0F172A" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );

    // Blue: 3D Chibi Royal Knight Figurine
    case 'blue':
      return (
        <svg viewBox="0 0 72 76" className="h-full w-full">
          <defs>
            <linearGradient id={`armor-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F1F5F9" />
              <stop offset="50%" stopColor="#94A3B8" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
            <linearGradient id={`cape-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
          </defs>
          {basePedestal}
          {/* Cape */}
          <path d="M22,37 L13,57 Q36,61 59,57 L50,37 Z" fill={`url(#cape-${uid})`} stroke="#E0F2FE" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Armored Boots */}
          <rect x="24" y="54" width="9" height="7" rx="3" fill="#64748B" stroke="#FFFFFF" strokeWidth="1.4" />
          <rect x="39" y="54" width="9" height="7" rx="3" fill="#64748B" stroke="#FFFFFF" strokeWidth="1.4" />
          {/* 3D Armor Chestplate */}
          <path d="M22,37 L50,37 L52,56 L20,56 Z" fill={`url(#armor-${uid})`} stroke="#0F172A" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M26,40 L46,40 L44,52 L28,52 Z" fill="#2563EB" />
          {/* Sword */}
          <line x1="57" y1="22" x2="57" y2="46" stroke="#F8FAFC" strokeWidth="4" strokeLinecap="round" />
          <line x1="52" y1="43" x2="62" y2="43" stroke="#FACC15" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="57" y1="43" x2="57" y2="51" stroke="#78350F" strokeWidth="3" strokeLinecap="round" />
          {/* Shield */}
          <path d="M9,38 L23,38 L23,49 Q16,56 9,49 Z" fill="#2563EB" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
          <path d="M16,40 L16,51 M12,44 L20,44" stroke="#FACC15" strokeWidth="2" strokeLinecap="round" />
          {/* Plume */}
          <path d="M36,3 Q46,1 48,11 Q40,11 34,11 Z" fill="#38BDF8" stroke="#0F172A" strokeWidth="1.8" strokeLinejoin="round" />
          {/* 3D Helmet */}
          <rect x="21" y="10" width="30" height="28" rx="13" fill={`url(#armor-${uid})`} stroke="#0F172A" strokeWidth="2.2" />
          <ellipse cx="30" cy="15" rx="6" ry="2.2" fill="#FFFFFF" opacity="0.6" />
          {/* Visor */}
          <rect x="25" y="19" width="22" height="12" rx="5" fill="#0F172A" />
          <circle cx="31" cy="25" r="3" fill="#38BDF8" />
          <circle cx="41" cy="25" r="3" fill="#38BDF8" />
          <circle cx="32" cy="23.8" r="1.1" fill="#FFFFFF" />
          <circle cx="42" cy="23.8" r="1.1" fill="#FFFFFF" />
        </svg>
      );
  }
});

const IDLE_CORNER_FACES = [1, 2, 5, 3, 6, 4];

const CornerTurnDice = memo<{
  color: PlayerColor;
  diceValue: number | null;
  playerName?: string;
}>(({color, diceValue, playerName}) => {
  const [spinTick, setSpinTick] = useState(0);

  useEffect(() => {
    if (diceValue !== null) return;
    const id = setInterval(() => {
      setSpinTick((t) => t + 1);
    }, 550);
    return () => clearInterval(id);
  }, [diceValue]);

  const cornerFaceVal =
    diceValue ?? IDLE_CORNER_FACES[spinTick % IDLE_CORNER_FACES.length];
  const cornerRot = FACE_TARGET_ROTATION[cornerFaceVal];
  const cornerTransform = `rotateX(${cornerRot.x + (diceValue ? 0 : spinTick * 90)}deg) rotateY(${cornerRot.y + (diceValue ? 0 : spinTick * 90)}deg)`;

  return (
    <div
      aria-label={`${playerName ?? color}'s turn dice`}
      className={`pointer-events-none absolute ${YARD_CORNER_POS[color]} z-20 flex items-center justify-center rounded-xl border border-yellow-300 bg-slate-900/90 p-1 sm:p-1.5 shadow-[0_4px_14px_rgba(250,204,21,0.55)] animate-corner-dice`}
    >
      <DiceCube3D
        size={22}
        transform={cornerTransform}
        transitionMs={420}
        highlight
      />
    </div>
  );
});

const YardArtwork = memo<{color: PlayerColor}>(({color}) => {
  switch (color) {
    case 'red':
      return (
        <svg
          viewBox="0 0 120 120"
          aria-hidden="true"
          className="pointer-events-none h-full w-full opacity-85"
        >
          <circle cx="60" cy="60" r="54" fill="#FFF1F2" />
          <path
            d="M60,6 L66,42 L100,20 L74,50 L114,60 L74,70 L100,100 L66,78 L60,114 L54,78 L20,100 L46,70 L6,60 L46,50 L20,20 L54,42 Z"
            fill="#FFE4E6"
          />
          <circle cx="14" cy="14" r="3" fill="#FDA4AF" />
          <circle cx="106" cy="14" r="3" fill="#FDA4AF" />
          <circle cx="14" cy="106" r="3" fill="#FDA4AF" />
          <circle cx="106" cy="106" r="3" fill="#FDA4AF" />
          <polygon
            points="60,41 65,52 77,53 68,61 70,73 60,67 50,73 52,61 43,53 55,52"
            fill="#FB7185"
            stroke="#E11D48"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="56.5" cy="56.5" r="1.5" fill="#0F172A" />
          <circle cx="63.5" cy="56.5" r="1.5" fill="#0F172A" />
          <path d="M56.5,61 Q60,64.5 63.5,61" fill="none" stroke="#0F172A" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M58,12 L54,20 L59,20 L56,28 L65,18 L60,18 Z" fill="#F43F5E" opacity="0.65" />
          <text x="60" y="96" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="#E11D48" opacity="0.7">
            POW!
          </text>
        </svg>
      );
    case 'green':
      return (
        <svg
          viewBox="0 0 120 120"
          aria-hidden="true"
          className="pointer-events-none h-full w-full opacity-85"
        >
          <rect x="0" y="0" width="120" height="120" fill="#ECFDF5" />
          <path d="M0,24 Q30,14 60,24 T120,24" fill="none" stroke="#A7F3D0" strokeWidth="3" strokeDasharray="4 4" />
          <path d="M0,96 Q30,86 60,96 T120,96" fill="none" stroke="#A7F3D0" strokeWidth="3" strokeDasharray="4 4" />
          <circle cx="16" cy="60" r="5" fill="#6EE7B7" />
          <circle cx="104" cy="60" r="5" fill="#6EE7B7" />
          <path d="M44,54 Q36,46 40,39 Q46,45 49,49 Z" fill="#FDE68A" stroke="#059669" strokeWidth="1.4" />
          <path d="M76,54 Q84,46 80,39 Q74,45 71,49 Z" fill="#FDE68A" stroke="#059669" strokeWidth="1.4" />
          <circle cx="60" cy="59" r="13" fill="#34D399" stroke="#047857" strokeWidth="1.6" />
          <path d="M47,56 Q60,46 73,56 Z" fill="#A7F3D0" stroke="#047857" strokeWidth="1.4" />
          <circle cx="55.5" cy="59.5" r="1.6" fill="#0F172A" />
          <circle cx="64.5" cy="59.5" r="1.6" fill="#0F172A" />
          <path d="M55,64 Q60,68 65,64" fill="none" stroke="#0F172A" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M58,66 Q60,71 62,66 Z" fill="#FB7185" />
          <text x="60" y="19" textAnchor="middle" fontSize="7" fontWeight="900" fill="#059669" opacity="0.75">
            VIKING CLUB
          </text>
        </svg>
      );
    case 'yellow':
      return (
        <svg
          viewBox="0 0 120 120"
          aria-hidden="true"
          className="pointer-events-none h-full w-full opacity-90"
        >
          <rect x="0" y="0" width="120" height="120" fill="#FFFBEB" />
          <circle cx="16" cy="18" r="3.5" fill="#FCD34D" />
          <circle cx="104" cy="20" r="3.5" fill="#F472B6" />
          <circle cx="18" cy="102" r="3.5" fill="#38BDF8" />
          <circle cx="102" cy="102" r="3.5" fill="#34D399" />
          <polygon points="60,10 62,15 67,15 63,18 65,23 60,20 55,23 57,18 53,15 58,15" fill="#F59E0B" opacity="0.6" />
          <circle cx="60" cy="60" r="16" fill="#FDE047" stroke="#D97706" strokeWidth="1.6" />
          <polygon points="51,45 53,38 57,43 60,36 63,43 67,38 69,45" fill="#F59E0B" stroke="#B45309" strokeWidth="1.2" />
          <rect x="49" y="54" width="9.5" height="6" rx="2" fill="#0F172A" />
          <rect x="61.5" y="54" width="9.5" height="6" rx="2" fill="#0F172A" />
          <line x1="58.5" y1="56" x2="61.5" y2="56" stroke="#0F172A" strokeWidth="1.6" />
          <path d="M53,66 Q60,72 67,66" fill="none" stroke="#0F172A" strokeWidth="1.7" strokeLinecap="round" />
          <text x="60" y="96" textAnchor="middle" fontSize="7" fontWeight="900" fill="#D97706" opacity="0.75">
            ROYAL VIP
          </text>
        </svg>
      );
    case 'blue':
      return (
        <svg
          viewBox="0 0 120 120"
          aria-hidden="true"
          className="pointer-events-none h-full w-full opacity-85"
        >
          <rect x="0" y="0" width="120" height="120" fill="#EFF6FF" />
          <path
            d="M0,12 H16 V4 H28 V12 H44 V4 H56 V12 H64 V4 H76 V12 H92 V4 H104 V12 H120 V0 H0 Z"
            fill="#BFDBFE"
          />
          <path d="M12,62 Q16,56 22,60 Q28,58 28,64 Q20,66 12,62 Z" fill="#93C5FD" />
          <path d="M92,62 Q96,56 102,60 Q108,58 108,64 Q100,66 92,62 Z" fill="#93C5FD" />
          <path
            d="M46,45 H74 V61 Q60,76 46,61 Z"
            fill="#60A5FA"
            stroke="#1D4ED8"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="55" cy="54" r="1.8" fill="#0F172A" />
          <circle cx="65" cy="54" r="1.8" fill="#0F172A" />
          <path d="M54,60 Q60,65 66,60" fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="60" cy="24" r="3" fill="#FB7185" opacity="0.7" />
          <text x="60" y="96" textAnchor="middle" fontSize="7" fontWeight="900" fill="#2563EB" opacity="0.7">
            KNIGHT FORT
          </text>
        </svg>
      );
  }
});

export const LudoBoard: React.FC<LudoBoardProps> = ({
  players,
  myColor,
  currentTurnColor,
  winnerColor = null,
  legalTokenIds,
  canMove,
  diceValue,
  rollSeq,
  onTokenClick,
}) => {
  // Real-life 3D dice throw state on board
  const [boardDice, setBoardDice] = useState<{
    key: number;
    value: number;
    stage: 'airborne' | 'sliding' | 'settled' | 'fading';
  } | null>(null);

  // Smooth zero-rerender 60fps rAF token stepping state & DOM refs
  const [settledProgressMap, setSettledProgressMap] = useState<Record<string, number>>({});
  const settledProgressRef = useRef<Record<string, number>>({});
  const [hoveredLegalTokenId, setHoveredLegalTokenId] = useState<number | null>(null);
  const prevTargetMapRef = useRef<Record<string, number>>({});

  const animMapRef = useRef<
    Map<
      string,
      {
        color: PlayerColor;
        tokenId: number;
        fromProg: number;
        toProg: number;
        queue: number[];
        stepStart: number;
      }
    >
  >(new Map());
  const rafIdRef = useRef<number | null>(null);
  const tokenBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tokenHopRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const stepSquareRef = useRef<HTMLDivElement | null>(null);

  // Home / Winner celebration burst state
  const [celebration, setCelebration] = useState<{
    key: number;
    type: 'home' | 'win';
    color: PlayerColor;
  } | null>(null);
  const celebrationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevWinnerRef = useRef<PlayerColor | null>(null);

  const triggerCelebration = useCallback((type: 'home' | 'win', color: PlayerColor) => {
    if (celebrationTimerRef.current) {
      clearTimeout(celebrationTimerRef.current);
    }
    setCelebration({key: Date.now() + Math.random(), type, color});
    celebrationTimerRef.current = setTimeout(
      () => setCelebration(null),
      type === 'win' ? 3200 : 1750
    );
  }, []);
  const triggerCelebrationRef = useRef(triggerCelebration);
  triggerCelebrationRef.current = triggerCelebration;

  // Clear hover preview when move phase ends
  useEffect(() => {
    if (!canMove) {
      setHoveredLegalTokenId(null);
    }
  }, [canMove]);

  // Clean up all timers & animation frames on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
    };
  }, []);

  const ensureRafRunning = useCallback(() => {
    if (rafIdRef.current !== null) return;

    const tick = (now: number) => {
      const finishedUpdates: Record<string, number> = {};
      let activeSqRow: number | null = null;
      let activeSqCol: number | null = null;

      for (const [key, anim] of Array.from(animMapRef.current.entries())) {
        let finished = false;
        while (now - anim.stepStart >= STEP_DURATION_MS) {
          const completed = anim.toProg;
          if (completed === 56) {
            triggerCelebrationRef.current('home', anim.color);
          }
          if (anim.queue.length > 0) {
            anim.fromProg = completed;
            anim.toProg = anim.queue.shift()!;
            anim.stepStart = Math.max(
              now - STEP_DURATION_MS * 0.25,
              anim.stepStart + STEP_DURATION_MS
            );
          } else {
            finished = true;
            finishedUpdates[key] = completed;
            settledProgressRef.current[key] = completed;
            animMapRef.current.delete(key);

            const btn = tokenBtnRefs.current[key];
            if (btn) {
              btn.style.zIndex = '';
            }
            const hopEl = tokenHopRefs.current[key];
            if (hopEl) {
              hopEl.style.transform = '';
            }
            break;
          }
        }

        if (finished) continue;

        const rawT = Math.min(1, Math.max(0, (now - anim.stepStart) / STEP_DURATION_MS));
        const slideT = anim.queue.length > 0 ? rawT : rawT * (2 - rawT);
        const [r1, c1] = getTokenBoardCoord(anim.color, anim.tokenId, anim.fromProg);
        const [r2, c2] = getTokenBoardCoord(anim.color, anim.tokenId, anim.toProg);
        const row = r1 + (r2 - r1) * slideT;
        const col = c1 + (c2 - c1) * slideT;

        const btn = tokenBtnRefs.current[key];
        if (btn) {
          btn.style.transform = `translate3d(${(col * 100).toFixed(2)}%, ${(row * 100).toFixed(2)}%, 0) scale(1.06)`;
          btn.style.zIndex = '25';
        }

        const hopEl = tokenHopRefs.current[key];
        if (hopEl) {
          const arc = Math.sin(rawT * Math.PI);
          const liftPct = (-arc * 30).toFixed(2);
          const sx = (1 + arc * 0.08).toFixed(3);
          const sy = (1 - arc * 0.05).toFixed(3);
          hopEl.style.transform = `translate3d(0, ${liftPct}%, 0) scale(${sx}, ${sy})`;
        }

        if (anim.toProg >= 0 && anim.toProg <= 55) {
          activeSqRow = Math.round(row);
          activeSqCol = Math.round(col);
        }
      }

      if (stepSquareRef.current) {
        if (activeSqRow !== null && activeSqCol !== null) {
          stepSquareRef.current.style.opacity = '1';
          stepSquareRef.current.style.transform = `translate3d(${activeSqCol * 100}%, ${activeSqRow * 100}%, 0)`;
        } else {
          stepSquareRef.current.style.opacity = '0';
        }
      }

      if (Object.keys(finishedUpdates).length > 0) {
        setSettledProgressMap((prev) => ({...prev, ...finishedUpdates}));
      }

      if (animMapRef.current.size > 0) {
        rafIdRef.current = requestAnimationFrame(tick);
      } else {
        rafIdRef.current = null;
      }
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, []);

  // Detect token progress changes and feed the 60fps rAF queue (zero per-step React re-renders)
  useEffect(() => {
    const immediateUpdates: Record<string, number> = {};
    let hasImmediate = false;
    let shouldStartRaf = false;

    for (const player of players) {
      for (const token of player.tokens) {
        const key = `${player.color}-${token.id}`;
        const serverProg = token.progress;
        const prevProg = prevTargetMapRef.current[key];

        if (prevProg === undefined) {
          prevTargetMapRef.current[key] = serverProg;
          settledProgressRef.current[key] = serverProg;
          immediateUpdates[key] = serverProg;
          hasImmediate = true;
          continue;
        }

        if (serverProg === prevProg) continue;
        prevTargetMapRef.current[key] = serverProg;

        if (prevProg === -1 && serverProg === 0) {
          animMapRef.current.set(key, {
            color: player.color,
            tokenId: token.id,
            fromProg: -1,
            toProg: 0,
            queue: [],
            stepStart: performance.now(),
          });
          shouldStartRaf = true;
        } else if (prevProg >= 0 && serverProg > prevProg && serverProg - prevProg <= 12) {
          const steps: number[] = [];
          for (let p = prevProg + 1; p <= serverProg; p++) {
            steps.push(p);
          }
          const existing = animMapRef.current.get(key);
          if (existing) {
            existing.queue.push(...steps);
          } else {
            const startProg = settledProgressRef.current[key] ?? prevProg;
            animMapRef.current.set(key, {
              color: player.color,
              tokenId: token.id,
              fromProg: startProg,
              toProg: steps[0],
              queue: steps.slice(1),
              stepStart: performance.now(),
            });
          }
          shouldStartRaf = true;
        } else {
          // Captured back to yard or rematch reset
          animMapRef.current.delete(key);
          const btn = tokenBtnRefs.current[key];
          if (btn) btn.style.zIndex = '';
          const hopEl = tokenHopRefs.current[key];
          if (hopEl) hopEl.style.transform = '';

          settledProgressRef.current[key] = serverProg;
          immediateUpdates[key] = serverProg;
          hasImmediate = true;
          if (serverProg === 56) {
            triggerCelebration('home', player.color);
          }
        }
      }
    }

    if (hasImmediate) {
      setSettledProgressMap((prev) => ({...prev, ...immediateUpdates}));
    }
    if (shouldStartRaf) {
      ensureRafRunning();
    }
  }, [players, ensureRafRunning, triggerCelebration]);

  // Trigger grand celebration on match win
  useEffect(() => {
    if (winnerColor && winnerColor !== prevWinnerRef.current) {
      triggerCelebration('win', winnerColor);
    }
    prevWinnerRef.current = winnerColor;
  }, [winnerColor]);

  useEffect(() => {
    if (rollSeq <= 0 || diceValue === null) return;

    const seq = rollSeq;
    setBoardDice({key: seq, value: diceValue, stage: 'airborne'});

    const rafId = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setBoardDice((prev) =>
          prev && prev.key === seq ? {...prev, stage: 'sliding'} : prev
        );
      });
    });

    const settleTimer = setTimeout(() => {
      setBoardDice((prev) =>
        prev && prev.key === seq ? {...prev, stage: 'settled'} : prev
      );
    }, 560);

    const fadeTimer = setTimeout(() => {
      setBoardDice((prev) =>
        prev && prev.key === seq ? {...prev, stage: 'fading'} : prev
      );
    }, 1450);

    const clearTimer = setTimeout(() => {
      setBoardDice((prev) => (prev && prev.key === seq ? null : prev));
    }, 1720);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(settleTimer);
      clearTimeout(fadeTimer);
      clearTimeout(clearTimer);
    };
  }, [rollSeq, diceValue]);

  const trackMap = useMemo(() => {
    const map = new Map<string, {idx: number; startColor?: PlayerColor; isStar: boolean}>();
    OUTER_TRACK_COORDS.forEach(([r, c], idx) => {
      map.set(`${r},${c}`, {
        idx,
        startColor: START_TRACK_INDICES[idx],
        isStar: STAR_TRACK_INDICES.has(idx),
      });
    });
    return map;
  }, []);

  const homeStretchMap = useMemo(() => {
    const map = new Map<string, PlayerColor>();
    (['red', 'green', 'yellow', 'blue'] as PlayerColor[]).forEach((color) => {
      HOME_STRETCH_COORDS[color].forEach(([r, c]) => {
        map.set(`${r},${c}`, color);
      });
    });
    return map;
  }, []);

  const positionedTokens = useMemo<PositionedToken[]>(() => {
    const raw: {
      playerColor: PlayerColor;
      tokenId: number;
      progress: number;
      row: number;
      col: number;
      isLegal: boolean;
    }[] = [];

    for (const player of players) {
      for (const token of player.tokens) {
        const key = `${player.color}-${token.id}`;
        const shownProgress =
          settledProgressMap[key] !== undefined ? settledProgressMap[key] : token.progress;
        const [row, col] = getTokenBoardCoord(player.color, token.id, shownProgress);
        const isLegal =
          canMove &&
          player.color === myColor &&
          player.color === currentTurnColor &&
          legalTokenIds.includes(token.id);
        raw.push({
          playerColor: player.color,
          tokenId: token.id,
          progress: shownProgress,
          row,
          col,
          isLegal,
        });
      }
    }

    const groups = new Map<string, typeof raw>();
    for (const item of raw) {
      const bucketKey = `${item.row.toFixed(2)},${item.col.toFixed(2)}`;
      const list = groups.get(bucketKey) ?? [];
      list.push(item);
      groups.set(bucketKey, list);
    }

    const result: PositionedToken[] = [];
    for (const group of groups.values()) {
      const count = group.length;
      group.forEach((item, idx) => {
        let offsetX = 0;
        let offsetY = 0;
        let scale = 1;
        if (count === 2) {
          offsetX = idx === 0 ? -18 : 18;
          scale = 0.85;
        } else if (count === 3) {
          const offsets = [
            [-18, -12],
            [18, -12],
            [0, 16],
          ];
          offsetX = offsets[idx][0];
          offsetY = offsets[idx][1];
          scale = 0.78;
        } else if (count >= 4) {
          const angle = (idx / count) * Math.PI * 2;
          offsetX = Math.cos(angle) * 20;
          offsetY = Math.sin(angle) * 20;
          scale = 0.72;
        }
        result.push({
          key: `${item.playerColor}-${item.tokenId}`,
          ...item,
          offsetX,
          offsetY,
          scale,
        });
      });
    }

    result.sort((a, b) => Number(a.isLegal) - Number(b.isLegal));
    return result;
  }, [players, myColor, currentTurnColor, legalTokenIds, canMove, settledProgressMap]);

  // Apply static/settled positions before paint without touching tokens actively driven by rAF
  useLayoutEffect(() => {
    for (const t of positionedTokens) {
      if (animMapRef.current.has(t.key)) continue;
      const btn = tokenBtnRefs.current[t.key];
      if (btn) {
        btn.style.transform = `translate3d(${(t.col * 100 + t.offsetX).toFixed(2)}%, ${(t.row * 100 + t.offsetY).toFixed(2)}%, 0) scale(${t.scale})`;
      }
    }
  }, [positionedTokens]);

  const renderYard = (color: PlayerColor, gridAreaClass: string) => {
    const player = players.find((p) => p.color === color);
    const isTurn = Boolean(player && currentTurnColor === color && !winnerColor);
    const isMe = myColor === color;

    return (
      <div
        className={`${gridAreaClass} relative ${YARD_BG[color]} transition-all duration-200 ${
          isTurn ? 'ring-4 ring-inset ring-white shadow-inner' : ''
        }`}
      >
        {/* Bright light inner yard tray with eye-catching funny cartoon painting */}
        <div className="absolute inset-2 sm:inset-3 rounded-2xl bg-white/95 border-2 border-white shadow-sm overflow-hidden">
          <YardArtwork color={color} />
        </div>

        {YARD_SLOT_PCT.map(([topPct, leftPct], slot) => {
          const isYardSlotLegal = Boolean(
            canMove &&
              isTurn &&
              isMe &&
              legalTokenIds.includes(slot) &&
              player?.tokens[slot]?.progress === -1
          );
          return (
            <div
              key={slot}
              style={{top: `${topPct}%`, left: `${leftPct}%`}}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-[23%] aspect-square rounded-full border-2 shadow-inner transition-all ${
                isYardSlotLegal
                  ? 'border-amber-500 bg-amber-100 ring-4 ring-amber-400/80 animate-square-ring'
                  : YARD_SLOT_BG[color]
              }`}
            />
          );
        })}

        {/* Small Moving 3D Turn Dice at the Corner of Active Player's Token House */}
        {isTurn && (
          <CornerTurnDice
            color={color}
            diceValue={diceValue}
            playerName={player?.name}
          />
        )}

        {player && (
          <div className="absolute bottom-2.5 sm:bottom-3.5 inset-x-3 flex items-center justify-center pointer-events-none">
            <span
              className={`truncate rounded-md px-2 py-0.5 text-[10px] sm:text-xs font-bold tracking-tight shadow-sm ${
                isTurn
                  ? 'bg-amber-100 text-slate-950 border border-amber-400'
                  : 'bg-white/95 text-slate-800 border border-slate-200'
              }`}
            >
              {player.name}
              {isMe ? ' (You)' : ''}
            </span>
          </div>
        )}
      </div>
    );
  };

  const trackCells = useMemo(() => {
    const cells: React.ReactNode[] = [];
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        if ((r < 6 && c < 6) || (r < 6 && c > 8) || (r > 8 && c < 6) || (r > 8 && c > 8)) {
          continue;
        }
        if (r >= 6 && r <= 8 && c >= 6 && c <= 8) {
          continue;
        }
        const key = `${r},${c}`;
        const outer = trackMap.get(key);
        const stretchColor = homeStretchMap.get(key);

        let bgClass = 'bg-white text-slate-500';
        if (stretchColor) {
          bgClass = CELL_BG[stretchColor];
        } else if (outer?.startColor) {
          bgClass = CELL_BG[outer.startColor];
        } else if (outer?.isStar) {
          bgClass = 'bg-amber-50 text-amber-500';
        }

        cells.push(
          <div
            key={key}
            style={{gridRowStart: r + 1, gridColumnStart: c + 1}}
            className={`border-[0.5px] border-slate-300/90 flex items-center justify-center ${bgClass}`}
          >
            {(outer?.isStar || outer?.startColor) && (
              <Star
                className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${
                  outer?.startColor
                    ? 'fill-current opacity-85'
                    : 'fill-amber-300 text-amber-500'
                }`}
              />
            )}
          </div>
        );
      }
    }
    return cells;
  }, [trackMap, homeStretchMap]);

  // Compute real-life landing dice transforms
  const renderThrownBoardDice = () => {
    if (!boardDice) return null;
    const face = FACE_TARGET_ROTATION[boardDice.value];

    let wrapperStyle: React.CSSProperties;
    let cubeTransform: string;
    let shadowStyle: React.CSSProperties;

    if (boardDice.stage === 'airborne') {
      wrapperStyle = {
        transform: 'translate3d(-38px, -74px, 0) scale(1.22)',
        opacity: 0.9,
      };
      cubeTransform = `rotateX(${face.x - 360}deg) rotateY(${face.y - 360}deg) rotateZ(-26deg)`;
      shadowStyle = {
        transform: 'translate3d(-18px, 12px, 0) scale(0.75)',
        opacity: 0.35,
      };
    } else if (boardDice.stage === 'sliding') {
      wrapperStyle = {
        transform: 'translate3d(14px, 10px, 0) scale(1.04)',
        opacity: 1,
      };
      cubeTransform = `rotateX(${face.x + 360}deg) rotateY(${face.y + 360}deg) rotateZ(11deg)`;
      shadowStyle = {
        transform: 'translate3d(14px, 18px, 0) scale(1.05)',
        opacity: 0.6,
      };
    } else if (boardDice.stage === 'settled') {
      wrapperStyle = {
        transform: 'translate3d(0px, 0px, 0) scale(1)',
        opacity: 1,
      };
      cubeTransform = `rotateX(${face.x + 360}deg) rotateY(${face.y + 360}deg) rotateZ(0deg)`;
      shadowStyle = {
        transform: 'translate3d(0px, 10px, 0) scale(1)',
        opacity: 0.55,
      };
    } else {
      wrapperStyle = {
        transform: 'translate3d(0px, -6px, 0) scale(0.85)',
        opacity: 0,
      };
      cubeTransform = `rotateX(${face.x + 360}deg) rotateY(${face.y + 360}deg) rotateZ(0deg)`;
      shadowStyle = {
        transform: 'translate3d(0px, 8px, 0) scale(0.8)',
        opacity: 0,
      };
    }

    return (
      <div
        key={boardDice.key}
        className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center"
      >
        <div className="relative flex flex-col items-center justify-center">
          {/* Dynamic ground shadow on board (soft radial gradient, zero blur repaint cost) */}
          <div
            style={{
              ...shadowStyle,
              transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
            }}
            className="absolute h-10 w-12 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(2,6,23,0.65)_0%,transparent_72%)]"
          />

          {/* Thrown 3D Cube */}
          <div
            style={{
              ...wrapperStyle,
              transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
            }}
            className="relative flex flex-col items-center"
          >
            <DiceCube3D
              size={60}
              transform={cubeTransform}
              transitionMs={boardDice.stage === 'sliding' ? 540 : 220}
              highlight={boardDice.stage === 'settled'}
            />
            {(boardDice.stage === 'settled' || boardDice.stage === 'fading') && (
              <span className="mt-2 rounded-lg bg-slate-950/90 px-2.5 py-0.5 font-mono text-xs font-extrabold text-yellow-300 shadow-lg border border-yellow-400/50">
                {boardDice.value}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Celebration confetti particles & badge on Housing a token or Winning
  const renderCelebration = () => {
    if (!celebration) return null;
    const count = celebration.type === 'win' ? 32 : 20;
    const spread = celebration.type === 'win' ? 190 : 120;
    const theme = COLOR_THEMES[celebration.color];

    return (
      <div
        key={celebration.key}
        className="pointer-events-none absolute inset-0 z-50 overflow-hidden"
      >
        {Array.from({length: count}).map((_, i) => {
          const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.15;
          const dist = spread * (0.55 + ((i * 19) % 10) / 16);
          const tx = Math.round(Math.cos(angle) * dist);
          const ty = Math.round(Math.sin(angle) * dist);
          const rot = ((i * 73) % 360) + 180;
          const dur = celebration.type === 'win' ? '1.8s' : '1.25s';
          const bg = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
          return (
            <span
              key={i}
              style={
                {
                  top: '50%',
                  left: '50%',
                  backgroundColor: bg,
                  '--tx': `${tx}px`,
                  '--ty': `${ty}px`,
                  '--rot': `${rot}deg`,
                  '--dur': dur,
                } as React.CSSProperties
              }
              className={`absolute ${
                i % 2 === 0 ? 'h-2.5 w-2.5 rounded-full' : 'h-3 w-1.5 rounded-sm'
              } shadow animate-confetti-pop`}
            />
          );
        })}

        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className={`animate-celebrate-banner rounded-2xl border-2 border-yellow-300 ${theme.bg} px-4 py-2 text-center shadow-[0_10px_30px_rgba(0,0,0,0.75)]`}
          >
            <p className="font-display text-sm sm:text-base font-extrabold tracking-wide text-white drop-shadow">
              {celebration.type === 'win' ? 'WINNER!' : 'TOKEN HOME!'}
            </p>
            <p className="text-[10px] sm:text-xs font-bold text-yellow-200">
              {celebration.type === 'win' ? 'Victory Celebration' : '+Bonus Roll'}
            </p>
          </div>
        </div>
      </div>
    );
  };

  // Exact square-placement highlight for movable & actively stepping tokens + destination preview
  const renderSquareIndicators = () => {
    const indicators: React.ReactNode[] = [];
    const seenCells = new Set<string>();

    for (const t of positionedTokens) {
      if (t.isLegal && t.progress >= 0 && t.progress <= 55) {
        const cellR = Math.round(t.row);
        const cellC = Math.round(t.col);
        const cellKey = `${cellR},${cellC}`;
        if (!seenCells.has(cellKey)) {
          seenCells.add(cellKey);
          const isFocus = hoveredLegalTokenId === t.tokenId;
          indicators.push(
            <div
              key={`sq-${cellKey}`}
              style={{
                top: `${(cellR / 15) * 100}%`,
                left: `${(cellC / 15) * 100}%`,
                width: '6.6667%',
                height: '6.6667%',
              }}
              className="pointer-events-none absolute z-[5] flex items-center justify-center p-[2px]"
            >
              <div
                className={`h-full w-full rounded-[5px] border-2 ${
                  isFocus
                    ? 'border-amber-600 bg-amber-300/55 ring-2 ring-amber-400'
                    : 'border-amber-500 bg-amber-300/40 animate-square-ring'
                }`}
              />
              <span className="absolute h-2 w-2 rounded-full bg-amber-600 ring-2 ring-white" />
            </div>
          );
        }
      }
    }

    // Destination square preview when hovering or focusing a movable token
    if (canMove && myColor && diceValue !== null && hoveredLegalTokenId !== null) {
      const myPlayer = players.find((p) => p.color === myColor);
      const tok = myPlayer?.tokens.find((tk) => tk.id === hoveredLegalTokenId);
      if (tok) {
        const destProg = tok.progress === -1 ? 0 : tok.progress + diceValue;
        if (destProg <= 55) {
          const [destR, destC] = getTokenBoardCoord(myColor, tok.id, destProg);
          indicators.push(
            <div
              key={`dest-${destR}-${destC}`}
              style={{
                top: `${(destR / 15) * 100}%`,
                left: `${(destC / 15) * 100}%`,
                width: '6.6667%',
                height: '6.6667%',
              }}
              className="pointer-events-none absolute z-[6] flex items-center justify-center p-[2px]"
            >
              <div className="h-full w-full rounded-[5px] border-2 border-dashed border-emerald-600 bg-emerald-300/40 animate-square-ring" />
              <span className="absolute h-2 w-2 rounded-full bg-emerald-600 ring-2 ring-white" />
            </div>
          );
        }
      }
    }

    return indicators;
  };

  return (
    <div className="relative aspect-square w-full max-w-[min(94vw,520px)] lg:max-w-[560px] mx-auto select-none rounded-[26px] sm:rounded-[32px] p-1.5 sm:p-2 bg-gradient-to-br from-amber-200 via-rose-200 to-sky-200 shadow-[0_14px_40px_rgba(0,0,0,0.5)]">
      <div className="relative h-full w-full rounded-[20px] sm:rounded-[26px] overflow-hidden border-2 border-slate-300 bg-white">
        {/* 15x15 Grid */}
        <div className="grid h-full w-full grid-cols-15 grid-rows-15">
          {renderYard('red', 'col-start-1 col-end-7 row-start-1 row-end-7')}
          {renderYard('green', 'col-start-10 col-end-16 row-start-1 row-end-7')}
          {renderYard('blue', 'col-start-1 col-end-7 row-start-10 row-end-16')}
          {renderYard('yellow', 'col-start-10 col-end-16 row-start-10 row-end-16')}

          {trackCells}

          {/* Center 3x3 Home Goal */}
          <div className="col-start-7 col-end-10 row-start-7 row-end-10 relative border border-slate-300 overflow-hidden bg-white">
            <svg viewBox="0 0 100 100" className="h-full w-full block">
              <polygon points="0,0 50,50 0,100" fill="#FB7185" stroke="#FFFFFF" strokeWidth="1.8" />
              <polygon points="0,0 100,0 50,50" fill="#34D399" stroke="#FFFFFF" strokeWidth="1.8" />
              <polygon points="100,0 100,100 50,50" fill="#FCD34D" stroke="#FFFFFF" strokeWidth="1.8" />
              <polygon points="0,100 100,100 50,50" fill="#60A5FA" stroke="#FFFFFF" strokeWidth="1.8" />
              <circle cx="50" cy="50" r="16" fill="#FFFBEB" stroke="#F59E0B" strokeWidth="2.5" />
              <text
                x="50"
                y="53.5"
                textAnchor="middle"
                fill="#0F172A"
                fontSize="9.5"
                fontWeight="800"
              >
                WIN!
              </text>
            </svg>
          </div>
        </div>

        {/* Exact Square Placement & rAF-driven Stepping Indicator */}
        <div className="pointer-events-none absolute inset-0">
          {renderSquareIndicators()}
          <div
            ref={stepSquareRef}
            style={{
              top: 0,
              left: 0,
              width: '6.666667%',
              height: '6.666667%',
              opacity: 0,
              willChange: 'transform, opacity',
            }}
            className="pointer-events-none absolute z-[6] flex items-center justify-center p-[2px]"
          >
            <div className="h-full w-full rounded-[5px] border-2 border-sky-500 bg-sky-300/40" />
            <span className="absolute h-2 w-2 rounded-full bg-sky-600 ring-2 ring-white" />
          </div>
        </div>

        {/* 3D Sculpted Character Figurines Layer (rAF direct GPU transforms, zero React rerenders per step) */}
        <div className="pointer-events-none absolute inset-0">
          {positionedTokens.map((t) => (
            <button
              key={t.key}
              ref={(el) => {
                tokenBtnRefs.current[t.key] = el;
              }}
              type="button"
              disabled={!t.isLegal}
              onClick={() => t.isLegal && onTokenClick(t.tokenId)}
              onMouseEnter={() => t.isLegal && setHoveredLegalTokenId(t.tokenId)}
              onMouseLeave={() => setHoveredLegalTokenId((prev) => (prev === t.tokenId ? null : prev))}
              onFocus={() => t.isLegal && setHoveredLegalTokenId(t.tokenId)}
              onBlur={() => setHoveredLegalTokenId((prev) => (prev === t.tokenId ? null : prev))}
              aria-label={`${t.playerColor} character token ${t.tokenId + 1}`}
              style={{
                top: 0,
                left: 0,
                width: '6.666667%',
                height: '6.666667%',
                willChange: 'transform',
              }}
              className={`absolute flex items-center justify-center ${
                t.isLegal
                  ? 'pointer-events-auto z-30 cursor-pointer after:content-[""] after:absolute after:-inset-2'
                  : 'pointer-events-none z-10'
              }`}
            >
              <span
                ref={(el) => {
                  tokenHopRefs.current[t.key] = el;
                }}
                style={{willChange: 'transform'}}
                className={`relative flex h-[112%] w-[112%] shrink-0 items-center justify-center ${
                  t.isLegal ? 'animate-legal-ready' : ''
                }`}
              >
                <CartoonFigurine3D color={t.playerColor} isLegal={t.isLegal} />
              </span>
            </button>
          ))}
        </div>

        {/* Real-Life 3D Thrown Dice Landing on Board */}
        {renderThrownBoardDice()}

        {/* Home & Winner Celebration Overlay */}
        {renderCelebration()}
      </div>
    </div>
  );
};
