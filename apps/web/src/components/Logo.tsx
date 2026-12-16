/** Three podium steps; the top step carries a tick: the payout went through. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="1" y="13" width="7" height="9" fill="#15171C" />
      <rect x="8.5" y="8" width="7" height="14" fill="#15171C" />
      <rect x="16" y="16" width="7" height="6" fill="#15171C" />
      <path
        d="M9.6 4.4l1.9 1.9 3.6-4"
        fill="none"
        stroke="#1F3FB8"
        strokeWidth="2"
        strokeLinecap="square"
      />
    </svg>
  );
}
