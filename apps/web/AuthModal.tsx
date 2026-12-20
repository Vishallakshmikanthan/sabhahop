import { useState } from "react";
import { api, setSession } from "./client";
import { Sheet } from "./Concert";

export function AuthModal({
  close,
  onSuccess,
}: {
  close: () => void;
  onSuccess?: () => void;
}) {
  const [mode, setMode] = useState<"login" | "signup" | "confirm">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "login") {
        const res = await api("/auth/login", { email, password });
        setSession({
          idToken: res.idToken,
          refreshToken: res.refreshToken,
          user: res.user,
        });
        onSuccess?.();
        close();
      } else if (mode === "signup") {
        const res = await api("/auth/signup", { email, password, name });
        if (res.confirmed) {
          const login = await api("/auth/login", { email, password });
          setSession({
            idToken: login.idToken,
            refreshToken: login.refreshToken,
            user: login.user,
          });
          onSuccess?.();
          close();
        } else {
          setMode("confirm");
          setMessage(
            `Verification code sent to ${res.destination}. Enter the 6-digit code below.`,
          );
        }
      } else {
        await api("/auth/confirm", { email, code });
        if (password) {
          const login = await api("/auth/login", { email, password });
          setSession({
            idToken: login.idToken,
            refreshToken: login.refreshToken,
            user: login.user,
          });
          onSuccess?.();
          close();
        } else {
          setMode("login");
          setMessage("Email verified! Sign in with your password.");
        }
      }
    } catch (e) {
      const text = e instanceof Error ? e.message : "Authentication failed";
      setMessage(text);
      if (text.includes("verify your email")) setMode("confirm");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      title={
        mode === "login"
          ? "Sign in"
          : mode === "signup"
            ? "Create account"
            : "Verify email"
      }
      close={close}
    >
      <h2>
        {mode === "login"
          ? "Welcome back"
          : mode === "signup"
            ? "Join SabhaHop"
            : "Check your email"}
      </h2>
      <p>
        {mode === "login"
          ? "Sign in to book concerts, view your QR passes, or manage a sabha."
          : mode === "signup"
            ? "Create an account with AWS Cognito for live bookings and organizer tools."
            : "Enter the 6-digit confirmation code sent to your inbox."}
      </p>
      <form className="stack" onSubmit={submit}>
        {mode === "signup" && (
          <label>
            Full name
            <input
              required
              autoComplete="name"
              placeholder="Vishal"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
        <label>
          Email
          <input
            required
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {mode !== "confirm" && (
          <label>
            Password
            <input
              required
              type="password"
              minLength={8}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder="At least 8 chars, upper, lower & number"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        {mode === "confirm" && (
          <label>
            6-digit code
            <input
              required
              inputMode="numeric"
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        )}
        {message && <p role="status">{message}</p>}
        <button className="cta" disabled={busy}>
          {busy
            ? "Please wait…"
            : mode === "login"
              ? "Sign in"
              : mode === "signup"
                ? "Create account"
                : "Verify & sign in"}
        </button>
      </form>
      <div className="row">
        {mode === "login" ? (
          <button
            className="outline"
            onClick={() => {
              setMode("signup");
              setMessage("");
            }}
          >
            Create an account
          </button>
        ) : (
          <button
            className="outline"
            onClick={() => {
              setMode("login");
              setMessage("");
            }}
          >
            Back to sign in
          </button>
        )}
        {mode === "confirm" && (
          <button
            onClick={async () => {
              try {
                await api("/auth/resend", { email });
                setMessage("New verification code sent.");
              } catch (e) {
                setMessage(e instanceof Error ? e.message : "Could not resend");
              }
            }}
          >
            Resend code
          </button>
        )}
      </div>
    </Sheet>
  );
}
