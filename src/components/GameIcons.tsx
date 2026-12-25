import React from 'react';

export function TitleLockupSvg({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-col items-center select-none ${className}`}>
      <svg
        width="82"
        height="58"
        viewBox="0 0 82 58"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="mb-1 drop-shadow-md"
      >
        {/* Crossed brass swords/gate frame emblem */}
        <path
          d="M12 48V18C12 14.6863 14.6863 12 18 12H64C67.3137 12 70 14.6863 70 18V48"
          stroke="#FBBF24"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <rect x="16" y="16" width="50" height="32" rx="4" fill="#1D4ED8" fillOpacity="0.88" />
        {/* 3 stylized blue warrior silhouettes inside the gate */}
        <circle cx="41" cy="27" r="6" fill="#FFFFFF" />
        <path d="M31 45C31 39 35.5 35 41 35C46.5 35 51 39 51 45" fill="#93C5FD" />
        <circle cx="26" cy="31" r="4.5" fill="#DBEAFE" />
        <path d="M19 45C19 40.5 22 37.5 26 37.5C28.5 37.5 30.5 39 31.5 41" fill="#60A5FA" />
        <circle cx="56" cy="31" r="4.5" fill="#DBEAFE" />
        <path d="M63 45C63 40.5 60 37.5 56 37.5C53.5 37.5 51.5 39 50.5 41" fill="#60A5FA" />
        {/* Top crown jewel */}
        <path d="M41 2L48 11H34L41 2Z" fill="#FDE047" stroke="#92400E" strokeWidth="1.5" />
      </svg>
      <h1
        className="font-display text-5xl sm:text-6xl font-extrabold tracking-tight text-white leading-none"
        style={{ textShadow: '0 4px 18px rgba(15, 23, 42, 0.55), 0 2px 0 rgba(15, 45, 92, 0.95)' }}
      >
        भीड़ युद्ध
      </h1>
      <div
        className="mt-1.5 flex items-center gap-2 text-xs sm:text-sm font-bold tracking-widest text-amber-200 uppercase"
        style={{ textShadow: '0 2px 8px rgba(15, 23, 42, 0.7)' }}
      >
        <span>×2</span>
        <span aria-hidden="true">·</span>
        <span>×3</span>
        <span aria-hidden="true">·</span>
        <span>×5</span>
        <span aria-hidden="true">·</span>
        <span>3D क्राउड रन</span>
      </div>
    </div>
  );
}

export function CoinIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#F59E0B" stroke="#FEF08A" strokeWidth="2" />
      <circle cx="12" cy="12" r="6.5" fill="#FBBF24" />
      <path d="M12 8V16M9.5 10.5C9.5 9.5 10.6 9 12 9C13.4 9 14.5 9.5 14.5 10.5C14.5 11.5 13.4 12 12 12C10.6 12 9.5 12.5 9.5 13.5C9.5 14.5 10.6 15 12 15C13.4 15 14.5 14.5 14.5 13.5" stroke="#92400E" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function CrowdIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="7.5" r="3.5" fill="#60A5FA" />
      <path d="M5.5 19.5C5.5 15.8 8.4 13 12 13C15.6 13 18.5 15.8 18.5 19.5" fill="#2563EB" stroke="#BFDBFE" strokeWidth="1.2" />
      <circle cx="5.5" cy="10.5" r="2.2" fill="#93C5FD" />
      <circle cx="18.5" cy="10.5" r="2.2" fill="#93C5FD" />
    </svg>
  );
}

export function CastleIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M3 20V9H6V6H9V9H15V6H18V9H21V20H14V15C14 13.9 13.1 13 12 13C10.9 13 10 13.9 10 15V20H3Z" fill="#EF4444" stroke="#FEE2E2" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}
