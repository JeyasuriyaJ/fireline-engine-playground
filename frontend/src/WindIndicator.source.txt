import React from 'react';
import { Wind } from 'lucide-react';
import { formatCompassDirection } from '../../utils/comparison';

interface WindIndicatorProps {
  /** Meteorological convention: degrees FROM which wind originates (0=N, 90=E, 180=S, 270=W). */
  windDirectionDeg: number;
  windSpeedMps: number;
  compact?: boolean;
}

export const WindIndicator: React.FC<WindIndicatorProps> = ({
  windDirectionDeg,
  windSpeedMps,
  compact = false,
}) => {
  const fromDeg = ((windDirectionDeg % 360) + 360) % 360;
  // Arrow points in the direction wind is BLOWING TOWARDS (opposite of FROM)
  const toDeg = (fromDeg + 180) % 360;
  const fromCompass = formatCompassDirection(fromDeg);
  const toCompass = formatCompassDirection(toDeg);

  if (compact) {
    return (
      <div
        className="flex items-center gap-2 rounded-lg border border-fireline-border-strong bg-fireline-bg/90 px-2.5 py-1.5 backdrop-blur-sm"
        title={`Wind FROM ${Math.round(fromDeg)}° (${fromCompass}) blowing TOWARDS ${Math.round(toDeg)}° (${toCompass})`}
      >
        <svg viewBox="0 0 36 36" className="h-7 w-7 shrink-0" aria-hidden="true">
          <circle cx="18" cy="18" r="15" fill="#111C18" stroke="#2D4D3F" strokeWidth="1.5" />
          <text x="18" y="8" textAnchor="middle" fill="#94A39A" fontSize="6" fontFamily="monospace">
            N
          </text>
          <g transform={`rotate(${toDeg} 18 18)`}>
            <line x1="18" y1="27" x2="18" y2="10" stroke="#22D3EE" strokeWidth="2.2" strokeLinecap="round" />
            <polygon points="18,7 14,14 22,14" fill="#22D3EE" />
          </g>
        </svg>
        <div className="leading-tight">
          <div className="font-mono text-[11px] font-semibold text-fireline-text tabular-nums">
            {windSpeedMps.toFixed(1)} m/s
          </div>
          <div className="font-mono text-[10px] text-fireline-risk tabular-nums">
            From {fromCompass} ({Math.round(fromDeg)}°)
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-lg border border-fireline-border bg-fireline-bg/90 p-3 backdrop-blur-sm">
      <div className="relative h-14 w-14 shrink-0">
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-label={`Wind blowing towards ${toCompass}`}>
          <circle cx="32" cy="32" r="28" fill="#0B1210" stroke="#2D4D3F" strokeWidth="1.5" />
          <circle cx="32" cy="32" r="21" fill="none" stroke="#23382F" strokeDasharray="2 3" strokeWidth="1" />
          <text x="32" y="11" textAnchor="middle" fill="#94A39A" fontSize="8" fontFamily="monospace">
            N
          </text>
          <text x="32" y="59" textAnchor="middle" fill="#94A39A" fontSize="8" fontFamily="monospace">
            S
          </text>
          <text x="56" y="35" textAnchor="middle" fill="#94A39A" fontSize="8" fontFamily="monospace">
            E
          </text>
          <text x="8" y="35" textAnchor="middle" fill="#94A39A" fontSize="8" fontFamily="monospace">
            W
          </text>
          <g transform={`rotate(${toDeg} 32 32)`}>
            <line x1="32" y1="48" x2="32" y2="18" stroke="#22D3EE" strokeWidth="3" strokeLinecap="round" />
            <polygon points="32,12 26,23 38,23" fill="#22D3EE" />
            <circle cx="32" cy="48" r="2.8" fill="#FF6B35" />
          </g>
        </svg>
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fireline-muted">
          <Wind className="h-3.5 w-3.5 text-fireline-risk" />
          Wind Vector
        </div>
        <div className="mt-0.5 font-mono text-base font-bold text-fireline-text tabular-nums">
          {windSpeedMps.toFixed(1)} <span className="text-xs font-normal text-fireline-muted">m/s</span>
        </div>
        <div className="text-[11px] text-fireline-muted">
          From <span className="font-mono text-fireline-risk">{Math.round(fromDeg)}° {fromCompass}</span>
          {' · '}to <span className="font-mono text-fireline-text">{toCompass}</span>
        </div>
        <div className="mt-0.5 text-[10px] text-fireline-muted/75">
          Meteorological origin convention
        </div>
      </div>
    </div>
  );
};
