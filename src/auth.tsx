import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, MailCheck, LoaderCircle } from "lucide-react";
import { AuthShell, FlightMark } from "./auth-shell";
import { useSignIn } from "./sign-in";
import { account, queries } from "./api/client";
import { Button } from "./ui/button";
export const authTitles: Record<string, string> = {
  login: "Welcome back",
  signup: "Set up your workspace",
  "forgot-password": "Forgot your password?",
  "reset-password": "Reset your password",
  "verify-email": "Verify your email",
};
export default function Auth({ mode }: { mode: string }) {
  const { runSignIn } = useSignIn();
  const go = useNavigate(),
    signup = mode === "signup",
    login = mode === "login",
    reset = mode === "reset-password",
    verify = mode === "verify-email",
    token = location.hash.slice(1);
  const [status, set] = useState(""),
    [error, fail] = useState("");
  const fields: Record<string, z.ZodString> = {};
  if (signup) {
    fields.name = z.string().trim().min(1, "Enter your full name").max(100);
    fields.business = z
      .string()
      .trim()
      .min(1, "Enter your business name")
      .max(100);
  }
  if (!reset && !(verify && token))
    fields.email = z
      .string()
      .trim()
      .email("Enter a valid email address")
      .max(250);
  if (login || signup || reset)
    fields.password = z
      .string()
      .min(10, "Use at least 10 characters")
      .refine(
        (value) => new TextEncoder().encode(value).length <= 72,
        "Password is too long. Use at most 72 UTF-8 bytes.",
      );
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Record<string, string>>({
    resolver: zodResolver(z.object(fields)),
  });
  const names: Record<string, string> = {
    email: "Email address",
    password: reset ? "New password" : "Password",
    name: "Full name",
    business: "Business or project name",
  };
  return (
    <AuthShell mode={signup ? "signup" : login ? "login" : undefined}>
      <form
        className="card"
        noValidate
        onSubmit={handleSubmit(async (data) => {
          fail("");
          try {
            const authenticate = () =>
              account.authenticate(
                verify && !token ? "send-verification" : mode,
                { ...data, token },
              );
            if (login) await runSignIn(authenticate);
            else await authenticate();
            if (signup || login) {
              queries.clear();
              go("/app/overview", { replace: true });
            } else {
              queries.clear();
              set(
                reset
                  ? "Password changed. Sign in with your new password."
                  : verify && token
                    ? "Email verified."
                    : "If your email is eligible, you’ll receive a link that expires in 30 minutes.",
              );
            }
          } catch (e) {
            fail((e as Error).message);
          }
        })}
      >
        <h2>{authTitles[mode]}</h2>
        {signup && (
          <p>Enter your name and business details to create your workspace.</p>
        )}
        {login && (
          <p>Sign in with your email and password to open your workspace.</p>
        )}
        {(login || signup) && <FlightMark />}
        {status ? (
          <div role="status">
            <MailCheck /> {status}
          </div>
        ) : reset && !token ? (
          <Link to="/forgot-password">Request a new reset link</Link>
        ) : (
          <>
            {Object.keys(fields).map((key) => (
              <label key={key}>
                {names[key]}
                <input
                  {...register(key)}
                  placeholder={names[key]}
                  autoComplete={
                    key === "password"
                      ? login
                        ? "current-password"
                        : "new-password"
                      : key === "business"
                        ? "organization"
                        : key
                  }
                  type={["email", "password"].includes(key) ? key : "text"}
                />
                {errors[key] && (
                  <small role="alert">{errors[key]?.message}</small>
                )}
              </label>
            ))}
            {login && <Link to="/forgot-password">Forgot password?</Link>}
            {error && <p role="alert">{error}</p>}
            <Button disabled={isSubmitting}>
              {isSubmitting ? (
                <LoaderCircle className="animate-spin" />
              ) : signup ? (
                "Create account"
              ) : login ? (
                "Log in"
              ) : reset ? (
                "Update password"
              ) : verify && token ? (
                "Verify email"
              ) : (
                "Send link"
              )}
              <ArrowRight className="auth-arrow" aria-hidden="true" />
            </Button>
          </>
        )}
        <Link to={login ? "/signup" : "/login"}>
          {login
            ? "Create an account"
            : signup
              ? "Already registered? Log in"
              : "Back to login"}
        </Link>
        {verify && <Link to="/app/settings">Return to settings</Link>}
      </form>
    </AuthShell>
  );
}
