import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { Boundary } from "./ui/common";
const HeroScene = lazy(() => import("./scene"));
export type OrbState = "idle" | "thinking" | "streaming" | "success" | "error";
export function ParticleBackground() {
  return (
    <div className="stardust" aria-hidden>
      {Array.from({ length: 112 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 73.73) % 100) + "%",
            top: ((i * i * 11.19) % 100) + "%",
            opacity: 0.17 + (i % 6) / 10,
            width: i % 11 ? 1 : 3,
            animationDelay: (-i % 9) + "s",
          }}
        />
      ))}
    </div>
  );
}
// The static layer is also visible during module loading and after context loss.
export function AIOrb({
  state = "idle",
  hero = false,
}: {
  state?: OrbState;
  hero?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [webgl, enable] = useState(false),
    [visible, set] = useState(false),
    reduce = useReducedMotion();
  useEffect(() => {
    if (!hero || reduce) return;
    try {
      const gl = document
        .createElement("canvas")
        .getContext("webgl2", { failIfMajorPerformanceCaveat: true });
      if (!gl) return;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      enable(true);
    } catch {
      return;
    }
    const observer = new IntersectionObserver(([entry]) =>
      set(entry.isIntersecting),
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [reduce, hero]);
  return (
    <div
      ref={ref}
      className={"ai-orb " + state + (hero ? " hero-orb" : "")}
      data-state={state}
      aria-hidden
    >
      <div className="orb-base">
        <svg viewBox="-200 -200 400 400">
          <defs>
            <linearGradient id="silk">
              <stop stopColor="#68fbff" />
              <stop offset=".4" stopColor="#9c93ff" />
              <stop offset=".74" stopColor="#faacff" />
              <stop offset="1" stopColor="#e0daff" />
            </linearGradient>
          </defs>
          {[0, 1, 2].map((k) => (
            <g
              key={k}
              transform={"rotate(" + [-24, 30, -85][k] + ")"}
              fill="none"
              stroke="url(#silk)"
              opacity={[0.76, 0.48, 0.28][k]}
            >
              {Array.from({ length: hero ? 86 : 24 }, (_, i) => {
                const v = i / (hero ? 85 : 23);
                return (
                  <path
                    key={i}
                    strokeWidth={hero ? 0.9 : 2}
                    d={
                      "M-210 " +
                      (80 - v * 135) +
                      " C-90 " +
                      (-310 + 290 * v) +
                      " 95 " +
                      (260 - 165 * v) +
                      " 213 " +
                      (-136 + v * 182)
                    }
                  />
                );
              })}
            </g>
          ))}
        </svg>
      </div>
      {hero && webgl && !reduce && (
        <Boundary fallback={<span />}>
          <Suspense fallback={null}>
            <HeroScene active={visible} lost={() => enable(false)} />
          </Suspense>
        </Boundary>
      )}
    </div>
  );
}
