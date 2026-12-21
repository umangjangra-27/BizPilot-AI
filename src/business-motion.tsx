import { BriefcaseBusiness, UsersRound, Target } from "lucide-react";
import "./business-motion.css";

// Illustration only. No account details or real metrics appear before sign-in.
const trend =
  "M-8 248 C45 248 59 169 110 174 S164 217 213 158 S269 63 321 96 S395 61 471 26";
const growth = "M-8 187 Q92 182 150 119 T258 90 Q308 116 381 22";

export function BusinessMotion() {
  return (
    <div className="business-motion" aria-hidden="true">
      <div className="business-wing wing-left">
        <div className="business-symbol symbol-case">
          <BriefcaseBusiness />
        </div>
        <svg
          className="business-chart"
          viewBox="0 0 460 320"
          preserveAspectRatio="none"
          fill="none"
        >
          <defs>
            <linearGradient id="bp-area" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--chart-purple)" stopOpacity=".32" />
              <stop offset="1" stopColor="var(--chart-blue)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="bp-line">
              <stop stopColor="var(--chart-blue)" />
              <stop offset="1" stopColor="var(--chart-purple)" />
            </linearGradient>
          </defs>
          <path d={trend + " V320 H-8 Z"} fill="url(#bp-area)" />
          <path
            d={trend}
            stroke="url(#bp-line)"
            strokeWidth="3"
            opacity=".64"
          />
          <path
            className="chart-trace"
            pathLength="100"
            d={trend}
            stroke="var(--chart-purple)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          {[
            [110, 174],
            [213, 158],
            [321, 96],
          ].map(([x, y], i) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <path
                d="M0 7 V100"
                stroke="currentColor"
                strokeDasharray="3 6"
                opacity=".28"
              />
              <circle
                className="chart-pulse"
                r="13"
                fill="currentColor"
                opacity=".14"
                style={{ animationDelay: i * 1.1 + "s" }}
              />
              <circle
                r="5"
                fill="var(--surface)"
                stroke="currentColor"
                strokeWidth="3"
              />
            </g>
          ))}
        </svg>
        <div className="business-symbol symbol-team">
          <UsersRound />
        </div>
      </div>
      <div className="business-wing wing-right">
        <svg
          className="business-donut"
          viewBox="0 0 100 100"
          fill="none"
          strokeWidth="16"
        >
          <circle
            cx="50"
            cy="50"
            r="37"
            pathLength="100"
            stroke="var(--chart-purple)"
            strokeDasharray="48 52"
          />
          <circle
            cx="50"
            cy="50"
            r="37"
            pathLength="100"
            stroke="var(--chart-blue)"
            strokeDasharray="31 69"
            strokeDashoffset="-50"
          />
          <circle
            cx="50"
            cy="50"
            r="37"
            pathLength="100"
            stroke="var(--chart-mint)"
            strokeDasharray="15 85"
            strokeDashoffset="-83"
          />
        </svg>
        <svg
          className="business-chart"
          viewBox="0 0 460 320"
          preserveAspectRatio="none"
          fill="none"
        >
          <defs>
            <linearGradient id="bp-columns" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--chart-purple)" stopOpacity=".65" />
              <stop
                offset="1"
                stopColor="var(--chart-blue)"
                stopOpacity=".13"
              />
            </linearGradient>
          </defs>
          {[46, 72, 93, 127, 110, 141, 179, 214].map((height, i) => (
            <rect
              className="chart-column"
              key={i}
              x={24 + i * 49}
              y={290 - height}
              width="30"
              height={height}
              rx="7"
              fill="url(#bp-columns)"
              style={{ animationDelay: i * 0.36 - 3 + "s" }}
            />
          ))}
          <path
            d={growth}
            stroke="currentColor"
            strokeWidth="3.5"
            opacity=".58"
          />
          <path
            d={growth}
            className="chart-trace"
            stroke="currentColor"
            pathLength="100"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M356 23 L382 21 L381 47"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        <div className="business-symbol symbol-goal">
          <Target />
        </div>
      </div>
    </div>
  );
}
