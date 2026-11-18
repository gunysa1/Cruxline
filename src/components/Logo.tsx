import { useId } from 'react';

/** Cruxline mark: a route line climbing through three holds; the orange one is the crux. */
export function Logo({ className = 'w-6 h-6' }: { className?: string }) {
  const gid = `crux-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gid} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#1e3a8a" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${gid})`} />
      <path
        d="M15 52 L30 41 L23 28 L40 19 L50 11"
        fill="none"
        stroke="#fff"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="30" cy="41" r="3.6" fill="#fff" />
      <circle cx="23" cy="28" r="5.2" fill="#f97316" stroke="#fff" strokeWidth="2" />
      <circle cx="40" cy="19" r="3.6" fill="#fff" />
    </svg>
  );
}
