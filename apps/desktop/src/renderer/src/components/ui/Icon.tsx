import type { ReactNode } from "react";

const drawings = {
  arrowDown: <path d="M12 4v15M5.5 12.5L12 19l6.5-6.5" />,
  attention: <path d="M12 4v10M12 19.5v.01" />,
  check: <path d="M4 12.5l5.5 5.5L20 6.5" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  dispositivos: (
    <>
      <rect x="2" y="5" width="13" height="10" rx="2" />
      <path d="M6 19h6" />
      <rect x="17" y="9" width="5" height="10" rx="1.5" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <path d="M10.6 5.1A10 10 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-2.7 3.6M6.5 6.6A17 17 0 0 0 2.5 12s3.5 7 9.5 7a9.5 9.5 0 0 0 5.3-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
  ),
  flag: <path d="M6 21V4M6 4h12l-3 4.5L18 13H6" />,
  external: (
    <path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
  ),
  filter: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  minus: <path d="M5 12h14" />,
  pause: <path d="M8 5v14M16 5v14" />,
  settings: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
  signOut: <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h9" />,
  sort: <path d="M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3" />,
  validar: (
    <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8.5 12l2.5 2.5 4.5-5" />
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof drawings;

interface IconProps {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  /** Para que su tamaño y su trazo los ponga el CSS de quien lo lleva. */
  className?: string | undefined;
}

/** Un dibujo del color del texto. No dice nada a un lector de pantalla: el nombre lo pone quien lo lleva. */
export const Icon = ({ name, size = 18, strokeWidth = 2, className }: IconProps) => (
  <svg
    className={className}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {drawings[name]}
  </svg>
);
