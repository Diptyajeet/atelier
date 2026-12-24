import type { ReactNode } from "react";

const icon = (children: ReactNode) =>
  function Icon({ className = "size-5" }: { className?: string }) {
    return (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden>
        {children}
      </svg>
    );
  };

export const UndoIcon = icon(<path d="M7.5 4 3.8 7.7l3.7 3.7M4 7.7h7.6a4.4 4.4 0 0 1 0 8.8H8" />);
export const RedoIcon = icon(<path d="m12.5 4 3.7 3.7-3.7 3.7M16 7.7H8.4a4.4 4.4 0 0 0 0 8.8H12" />);
export const CompareIcon = icon(<path d="M3 4h5.5v12H3zM11.5 4H17v12h-5.5z" />);
export const LightIcon = icon(<path d="M10 2.5v3M3.6 5.2l2 2M16.4 5.2l-2 2M4 13a6 6 0 0 1 12 0zM2.5 16.5h15" />);
export const ClockIcon = icon(<path d="M10 2.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4zM10 6v4.2l2.7 1.7" />);
export const CentreIcon = icon(<path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4M10 8v4M8 10h4" />);
export const MenuIcon = icon(<path d="M3 6.5h14M3 13.5h14" />);
export const CloseIcon = icon(<path d="m4.5 4.5 11 11M15.5 4.5l-11 11" />);
export const PeopleIcon = icon(
  <path d="M7.5 9.5a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6zM2.5 16.5c0-3 2-4.8 5-4.8s5 1.8 5 4.8M12.8 4.2a2.8 2.8 0 0 1 0 5M14.5 12c1.9.6 3 2.2 3 4.5" />,
);
