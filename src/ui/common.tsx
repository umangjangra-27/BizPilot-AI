import React, { useEffect, useState, useRef } from "react";
import { Sun, Moon, LoaderCircle } from "lucide-react";
import { motion, useInView, useReducedMotion, animate } from "framer-motion";
export function Theme() {
  const [dark, set] = useState(
    document.documentElement.dataset.theme === "dark",
  );
  function toggle() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
    set(!dark);
  }
  return (
    <button
      className="theme"
      aria-label={dark ? "Use light theme" : "Use dark theme"}
      onClick={toggle}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
export function GlassCard({
  children,
  className = "",
}: React.PropsWithChildren<{ className?: string }>) {
  return (
    <motion.div
      className={"glass " + className}
      whileHover={{ y: -4 }}
      transition={{ duration: 0.23 }}
    >
      {children}
    </motion.div>
  );
}
export function AnimatedCounter({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null),
    show = useInView(ref, { once: true }),
    reduce = useReducedMotion();
  useEffect(() => {
    if (show && !reduce) {
      const a = animate(0, value, {
        duration: 1.2,
        onUpdate: (n) => {
          if (ref.current) ref.current.textContent = n.toFixed(1);
        },
      });
      return () => a.stop();
    }
  }, [show, reduce, value]);
  return <span ref={ref}>{value.toFixed(1)}</span>;
}
export function Loading() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      role="status"
      className="loading"
    >
      <LoaderCircle className="animate-spin" /> Loading…
    </motion.div>
  );
}
export class Boundary extends React.Component<
  React.PropsWithChildren<{ fallback?: React.ReactNode }>
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed
      ? (this.props.fallback ?? (
          <div role="alert" className="loading">
            This view couldn’t load.
            <button className="soft" onClick={() => location.reload()}>
              Reload
            </button>
          </div>
        ))
      : this.props.children;
  }
}
