import { useState, type PropsWithChildren } from "react";
import { Pause, Play } from "lucide-react";
import { BusinessMotion } from "./business-motion";
import { Link } from "react-router-dom";
import { Logo } from "./dashboard";
import { Theme } from "./ui/common";
import "./auth-motion.css";

export type SignInProps = {
  runSignIn: (authenticate: () => Promise<unknown>) => Promise<void>;
};

type Mode = "login" | "signup";

export function AuthShell({
  children,
  mode,
}: PropsWithChildren<{ mode?: Mode }>) {
  const [paused, setPaused] = useState(
    () => localStorage.getItem("bizpilot.pauseBackground") === "1",
  );
  const motionLabel = paused
    ? "Play background animation"
    : "Pause background animation";
  return (
    <main className="auth" data-auth-view={mode} data-motion-paused={paused}>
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
            </g>
          </svg>
          <BusinessMotion />
        </div>
      )}
      <div className="auth-top">
        <Link to="/">
          <Logo />
        </Link>
        <div className="flex">
          {mode && (
            <button
              type="button"
              aria-label={motionLabel}
              title={motionLabel}
              className="motion-toggle"
              onClick={() => {
                localStorage.setItem(
                  "bizpilot.pauseBackground",
                  paused ? "0" : "1",
                );
                setPaused(!paused);
              }}
            >
              {paused ? <Play /> : <Pause />}
            </button>
          )}
          <Theme />
        </div>
      </div>
      {children}
    </main>
  );
}

// Only the decorative artwork restarts on a mode change. Keep inputs in place.
export function FlightMark() {
  return (
    <div className="flight-scene" aria-hidden="true">
      <div className="flight-mark">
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
    </div>
  );
}
