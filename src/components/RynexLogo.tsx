import React from 'react';

interface RynexLogoProps {
  className?: string;
  size?: number;
  showText?: boolean;
}

export const RynexLogo: React.FC<RynexLogoProps> = ({
  className = '',
  size = 40,
  showText = false,
}) => {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {/* Unique SVG Emblem */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_0_12px_rgba(59,130,246,0.35)]"
      >
        <defs>
          <linearGradient id="rynexBgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0B132B" />
            <stop offset="50%" stopColor="#070D1F" />
            <stop offset="100%" stopColor="#030712" />
          </linearGradient>

          <linearGradient id="rynexBorderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#1E3A8A" />
          </linearGradient>

          <linearGradient id="rynexCandleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>

          <linearGradient id="rynexAccentGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="50%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>

          <linearGradient id="rynexGlowSpark" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>

          <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Outer Hexagonal Shield with Chamfered Corners */}
        <path
          d="M32 4L56 16V48L32 60L8 48V16L32 4Z"
          fill="url(#rynexBgGrad)"
          stroke="url(#rynexBorderGrad)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {/* Subtle grid telemetry background pattern */}
        <line x1="16" y1="24" x2="48" y2="24" stroke="#1E293B" strokeWidth="1" strokeDasharray="2 2" />
        <line x1="16" y1="36" x2="48" y2="36" stroke="#1E293B" strokeWidth="1" strokeDasharray="2 2" />
        <line x1="16" y1="48" x2="48" y2="48" stroke="#1E293B" strokeWidth="1" strokeDasharray="2 2" />
        <line x1="32" y1="12" x2="32" y2="52" stroke="#1E293B" strokeWidth="1" strokeDasharray="2 2" />

        {/* Dynamic 'R' Motif fused with Candlestick Stem & Momentum Arrow */}
        {/* Vertical Candle Stem (R's backbone) */}
        <rect x="20" y="20" width="5.5" height="24" rx="2" fill="url(#rynexCandleGrad)" />
        <line x1="22.75" y1="16" x2="22.75" y2="20" stroke="#38BDF8" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="22.75" y1="44" x2="22.75" y2="48" stroke="#38BDF8" strokeWidth="1.5" strokeLinecap="round" />

        {/* Upper Loop of 'R' (Fibonacci Arch) */}
        <path
          d="M25.5 22H36C40.4183 22 44 25.5817 44 30C44 34.4183 40.4183 38 36 38H25.5"
          stroke="url(#rynexAccentGrad)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Forward Surge Leg of 'R' with Candlestick Surge Arrow */}
        <path
          d="M33 36L44.5 48"
          stroke="url(#rynexGlowSpark)"
          strokeWidth="5"
          strokeLinecap="round"
          filter="url(#glow)"
        />

        {/* Rising Institutional Trend Pulse Vector */}
        <path
          d="M14 44L24 35L33 41L49 20"
          stroke="#10B981"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="1.5 2"
          opacity="0.8"
        />

        {/* Diamond Node at High Point */}
        <polygon points="49,17 52,20 49,23 46,20" fill="#38BDF8" filter="url(#glow)" />
      </svg>

      {showText && (
        <div>
          <div className="flex items-center gap-2">
            <span className="font-black text-xl tracking-tight bg-gradient-to-r from-white via-slate-100 to-slate-300 bg-clip-text text-transparent">
              RYNEX<span className="text-cyan-400">TRADER</span>
            </span>
            <span className="text-[10px] uppercase font-extrabold tracking-widest px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
              AI VISION
            </span>
          </div>
          <p className="text-[11px] text-slate-400 -mt-0.5 font-medium tracking-wide">
            Institutional Chart Intelligence & SMC Analytics
          </p>
        </div>
      )}
    </div>
  );
};
