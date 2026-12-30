export function TraceLogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path
        d="M12 24C19 24 22 30 16 37C10 44 17 51 24 46C31 41 28 24 38 16C48 8 56 18 48 27C40 36 28 34 32 45C35 53 45 50 49 44"
        stroke="#E0522B"
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      <circle cx="11" cy="24" r="5" fill="#142538" />
      <polygon points="54,39 43,43 50,51" fill="#E0522B" />
    </svg>
  );
}
