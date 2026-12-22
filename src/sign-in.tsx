import {
  createContext,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from "react";
import { Check } from "lucide-react";
import { useLocation } from "react-router-dom";
import "./auth-motion.css";

type Phase = "pending" | "opening" | "success";
const labels = {
  connecting: "Opening BizPilot…",
  pending: "Signing in…",
  opening: "Opening your workspace…",
  success: "Signed in",
};

function Flight({ phase }: { phase: keyof typeof labels }) {
  return (
    <div
      className="signin-arrival"
      data-phase={phase}
      role="status"
      aria-live="polite"
    >
      <div className="arrival-mark" aria-hidden="true">
        <img src="/pilot.svg" alt="" width="56" height="56" />
        {phase === "success" && (
          <span>
            <Check size={20} strokeWidth={3} />
          </span>
        )}
      </div>
      {labels[phase]}
    </div>
  );
}

const Transition = createContext<{
  phase: Phase | null;
  runSignIn: (authenticate: () => Promise<unknown>) => Promise<void>;
  finish: (failed: boolean) => void;
} | null>(null);

export function useSignIn() {
  const transition = useContext(Transition);
  if (!transition) throw new Error("Missing sign-in provider");
  return transition;
}

// A restored session and a cold route load can also need the branded screen.
export function OpeningScreen({
  connecting = false,
}: {
  connecting?: boolean;
}) {
  const { phase } = useSignIn();
  return phase ? null : (
    <Flight phase={connecting ? "connecting" : "opening"} />
  );
}

// Mount inside the destination's Suspense boundary so a pending chunk or
// workspace request cannot reveal an intermediate spinner.
export function WorkspaceReady({ failed = false }: { failed?: boolean }) {
  const { phase, finish } = useSignIn();
  useEffect(() => {
    if (phase === "opening") finish(failed);
  }, [phase, finish, failed]);
  return null;
}

export function SignInTransition({ children }: PropsWithChildren) {
  const [phase, setPhase] = useState<Phase | null>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    if (!["/connected", "/login", "/app/overview"].includes(pathname))
      setPhase(null);
  }, [pathname]);

  async function runSignIn(authenticate: () => Promise<unknown>) {
    setPhase("pending");
    try {
      await authenticate();
      setPhase((current) => (current === "pending" ? "opening" : current));
    } catch (error) {
      setPhase(null);
      throw error;
    }
  }
  function finish(failed: boolean) {
    setPhase(
      failed || window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? null
        : "success",
    );
  }
  useEffect(() => {
    if (!phase) return;
    // Only the final checkmark has a fixed duration. Leave an escape hatch
    // for a stalled request without reporting a successful login.
    const timer = window.setTimeout(
      () => setPhase(null),
      phase === "success" ? 1150 : 100000,
    );
    return () => window.clearTimeout(timer);
  }, [phase]);
  return (
    <Transition.Provider value={{ phase, runSignIn, finish }}>
      <div style={{ display: "contents" }} inert={phase !== null}>
        {children}
      </div>
      {phase && <Flight phase={phase} />}
    </Transition.Provider>
  );
}
