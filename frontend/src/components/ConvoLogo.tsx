import { useId } from "react";

type Props = {
  size?: number;
  showWordmark?: boolean;
  className?: string;
};

export default function ConvoLogo({
  size = 30,
  showWordmark = true,
  className = "",
}: Props) {
  const uid = useId().replace(/:/g, "");
  const bgId = `convo-bg-${uid}`;
  const dotId = `convo-dot-${uid}`;

  return (
    <span className={`inline-flex items-center gap-2 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="flex-none drop-shadow-sm"
      >
        <defs>
          <linearGradient
            id={bgId}
            x1="4"
            y1="4"
            x2="36"
            y2="36"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="52%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#4F46E5" />
          </linearGradient>
          <linearGradient
            id={dotId}
            x1="14"
            y1="19"
            x2="26"
            y2="19"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#4F46E5" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="36" height="36" rx="11" fill={`url(#${bgId})`} />
        <path
          d="M20 9.5C13.925 9.5 9 13.753 9 19c0 2.38 1.01 4.557 2.68 6.224-.22 1.662-.98 3.21-1.91 4.21-.24.258-.075.68.276.68 2.138 0 4.18-.79 5.654-1.823A12.1 12.1 0 0 0 20 28.5c6.075 0 11-4.253 11-9.5S26.075 9.5 20 9.5Z"
          fill="#FFFFFF"
        />
        <circle cx="15.2" cy="19" r="1.65" fill={`url(#${dotId})`} />
        <circle cx="20" cy="19" r="1.65" fill={`url(#${dotId})`} />
        <circle cx="24.8" cy="19" r="1.65" fill={`url(#${dotId})`} />
      </svg>
      {showWordmark && (
        <span className="text-lg font-bold tracking-tight bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 bg-clip-text text-transparent">
          Convo
        </span>
      )}
    </span>
  );
}
