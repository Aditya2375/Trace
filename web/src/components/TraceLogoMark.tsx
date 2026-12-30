export function TraceLogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path
        d="M12 24C19 24 22 30 16 37C10 44 17 51 24 46C31 41 28 24 38 16C48 8 56 18 48 27C40 36 28 34 32 45C35 53 45 50 49 44"
        stroke="#F26422"
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      <circle cx="11" cy="24" r="5" fill="#F26422" />
      <polygon points="54,39 43,43 50,51" fill="#F26422" />
    </svg>
  );
}
