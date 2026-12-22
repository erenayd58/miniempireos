/** MiniEmpireOS mark. Same artwork as branding/logo.svg (paths and colors are unchanged). */
export function Logo({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 380 380" className={className}>
      <path fill="#FAAC32" d="M36 171V92Q36 71 55 85L119 137 180 30Q190 13 200 30L261 137 325 85Q344 71 344 92V171L190 255Z" />
      <path fill="#ED9112" d="M36 187L183 271V361L42 279Q36 276 36 269Z" />
      <path fill="#DF6211" d="M344 187L197 271V361L338 279Q344 276 344 269Z" />
    </svg>
  );
}
