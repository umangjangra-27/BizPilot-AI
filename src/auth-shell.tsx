import type { PropsWithChildren } from "react";
import { Link } from "react-router-dom";
import { Logo } from "./dashboard";
import { Theme } from "./ui/common";
import "./auth-motion.css";

type Mode = "login" | "signup";

export function AuthShell({
  children,
  mode,
}: PropsWithChildren<{ mode?: Mode }>) {
  return (
    <main className="auth" data-auth-view={mode}>
      {mode && (
        <div className="flight-map" aria-hidden="true">
          <svg
            viewBox="0 0 1440 820"
            preserveAspectRatio="xMidYMid slice"
            fill="none"
          >
            <g stroke="currentColor">
              {[0, 55, 110].map((r) => (
                <ellipse
                  key={r}
                  cx="720"
                  cy="425"
                  rx={650 + r}
                  ry={238 + r}
                  transform="rotate(-20 720 425)"
                  opacity=".10"
                />
              ))}
              <path
                d="M-25 592 C218 607 184 314 363 371 S672 672 938 447 S1160 170 1470 257"
                strokeDasharray="4 8"
                opacity=".38"
              />
              {[
                [232, 412],
                [363, 371],
                [1112, 290],
                [1294, 218],
              ].map(([x, y]) => (
                <g key={x} transform={`translate(${x} ${y})`}>
                  <circle r="11" opacity=".25" />
                  <circle r="4" fill="currentColor" stroke="none" />
                </g>
              ))}
            </g>
          </svg>
        </div>
      )}
      <div className="auth-top">
        <Link to="/">
          <Logo />
        </Link>
        <Theme />
      </div>
      {children}
    </main>
  );
}

// Only the decorative artwork restarts on a mode change. Keep inputs in place.
export function FlightMark() {
  return (
    <div className="flight-mark" aria-hidden="true">
      <svg viewBox="0 0 140 60" fill="none">
        <path
          className="flight-trail"
          pathLength="1"
          d="M3 43 C23 29 34 50 51 43 L68 36"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M104 16v10m-5-5h10M115 34v6m-3-3h6"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
      <img src="/pilot.svg" alt="" width="40" height="40" />
    </div>
  );
}
