import { useState } from "react";

interface WineBottleArtProps {
  src?: string | null;
  alt: string;
  vintage?: number | string;
  appellation?: string;
  className?: string;
}

export function WineBottleArt({
  src,
  alt,
  vintage,
  appellation,
  className = "aspect-[3/4]",
}: WineBottleArtProps) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = src ? (src.startsWith("/") ? src : `/metadata/${src}`) : null;

  if (resolvedSrc && !failed) {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl border border-stone-200/80 bg-cream ${className}`}
      >
        <img
          src={resolvedSrc}
          alt={alt}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-stone-200/80 bg-gradient-to-b from-wine-50 via-cream to-cream-dark p-6 text-center ${className}`}
    >
      <svg
        viewBox="0 0 80 180"
        className="h-36 w-auto text-wine-900/85 drop-shadow-sm"
        fill="none"
        aria-hidden="true"
      >
        <rect x="33" y="8" width="14" height="36" rx="3" fill="currentColor" />
        <rect x="31" y="8" width="18" height="10" rx="2" fill="#b89146" />
        <path
          d="M33 44C33 56 20 62 20 80V164C20 169 24 172 29 172H51C56 172 60 169 60 164V80C60 62 47 56 47 44H33Z"
          fill="currentColor"
        />
        <rect x="24" y="92" width="32" height="44" rx="2" fill="#faf7f2" />
        <line x1="29" y1="106" x2="51" y2="106" stroke="#b89146" strokeWidth="1.5" />
        <line x1="31" y1="116" x2="49" y2="116" stroke="#722434" strokeWidth="1.5" />
        <line x1="34" y1="124" x2="46" y2="124" stroke="#a8a29e" strokeWidth="1.2" />
      </svg>
      {vintage && (
        <span className="mt-3 rounded-full bg-gold-100 px-3 py-0.5 text-xs font-semibold tracking-wider text-gold-600">
          VINTAGE {vintage}
        </span>
      )}
      {appellation && (
        <span className="mt-1 line-clamp-1 text-xs text-stone-500">{appellation}</span>
      )}
    </div>
  );
}
