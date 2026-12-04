import React from 'react';

interface ParkEmblemLogoProps {
  size?: number;
  className?: string;
}

/**
 * Contemporary Gold & Emerald Thai Royal Crest (ตราประทับลายไทยร่วมสมัยโทนทองและมรกต)
 * Renders with true transparency so it sits cleanly over dark glass HUDs, hero art, and archival cards.
 */
export const ParkEmblemLogo: React.FC<ParkEmblemLogoProps> = ({
  size = 48,
  className = '',
}) => {
  const uid = React.useId().replace(/:/g, '');
  const goldGradId = `parkGold_${uid}`;
  const goldRimId = `parkGoldRim_${uid}`;
  const emeraldGradId = `parkEmerald_${uid}`;
  const gemGradId = `parkGem_${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 drop-shadow-[0_4px_12px_rgba(6,78,59,0.45)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={goldGradId} x1="16" y1="10" x2="80" y2="86" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="45%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id={goldRimId} x1="8" y1="8" x2="88" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="50%" stopColor="#D97706" />
          <stop offset="100%" stopColor="#FBBF24" />
        </linearGradient>
        <radialGradient id={emeraldGradId} cx="50%" cy="42%" r="58%">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="55%" stopColor="#047857" />
          <stop offset="100%" stopColor="#022C22" />
        </radialGradient>
        <linearGradient id={gemGradId} x1="48" y1="22" x2="48" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="55%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#065F46" />
        </linearGradient>
      </defs>

      {/* Outer Octagonal Lotus Seal Petals */}
      <g fill={`url(#${goldRimId})`}>
        <path d="M48 3 L52.5 11.5 L48 14 L43.5 11.5 Z" />
        <path d="M48 93 L52.5 84.5 L48 82 L43.5 84.5 Z" />
        <path d="M3 48 L11.5 43.5 L14 48 L11.5 52.5 Z" />
        <path d="M93 48 L84.5 43.5 L82 48 L84.5 52.5 Z" />
        <path d="M16.2 16.2 L25 19.5 L24 24 L19.5 25 Z" />
        <path d="M79.8 16.2 L71 19.5 L72 24 L76.5 25 Z" />
        <path d="M16.2 79.8 L25 76.5 L24 72 L19.5 71 Z" />
        <path d="M79.8 79.8 L71 76.5 L72 72 L76.5 71 Z" />
      </g>

      {/* Deep Emerald Seal Medallion */}
      <circle
        cx="48"
        cy="48"
        r="36"
        fill={`url(#${emeraldGradId})`}
        stroke={`url(#${goldRimId})`}
        strokeWidth="3"
      />

      {/* Inner Filigree Ring */}
      <circle
        cx="48"
        cy="48"
        r="31"
        stroke="#FDE68A"
        strokeOpacity="0.45"
        strokeWidth="1"
        strokeDasharray="2.5 2.5"
      />

      {/* Thai Kranok Crown & Lotus Crest */}
      <path
        d="M48 16 C51.5 22 55 26 53.5 32.5 C57.5 30 62 32 61.5 37 C57.5 38.5 54 38 48 36 C42 38 38.5 38.5 34.5 37 C34 32 38.5 30 42.5 32.5 C41 26 44.5 22 48 16 Z"
        fill={`url(#${goldGradId})`}
      />

      {/* Center Faceted Emerald Jewel */}
      <path
        d="M48 25 L52.5 31.5 L48 37.5 L43.5 31.5 Z"
        fill={`url(#${gemGradId})`}
        stroke="#FEF08A"
        strokeWidth="1.2"
      />

      {/* Open Thai Palm-Leaf Manuscript / Literary Book */}
      <path
        d="M25 46 C33 43.5 41.5 44.5 48 49.5 C54.5 44.5 63 43.5 71 46 L68.5 63 C61 60.5 54 61.5 48 66 C42 61.5 35 60.5 27.5 63 Z"
        fill="#FFFBEB"
        stroke={`url(#${goldGradId})`}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Spine & Manuscript Lines */}
      <path d="M48 49.5 V65.5" stroke="#B45309" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M31 51.5 C36 50.2 40.5 50.8 44 52.8" stroke="#047857" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M31.5 56.5 C36.5 55.2 40.8 55.8 44 57.6" stroke="#047857" strokeOpacity="0.7" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M65 51.5 C60 50.2 55.5 50.8 52 52.8" stroke="#047857" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M64.5 56.5 C59.5 55.2 55.2 55.8 52 57.6" stroke="#047857" strokeOpacity="0.7" strokeWidth="1.3" strokeLinecap="round" />

      {/* Base Royal Lotus Pedestal */}
      <path
        d="M33 69 C39 73 57 73 63 69 C58.5 74.5 52.5 76.5 48 76.5 C43.5 76.5 37.5 74.5 33 69 Z"
        fill={`url(#${goldGradId})`}
      />
    </svg>
  );
};
