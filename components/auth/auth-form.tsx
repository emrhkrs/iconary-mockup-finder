"use client";
import { useState } from "react";
import { browserDb } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/feedback";

/** Email magic link (default) or password. Works for sign-in and sign-up. */
export function AuthForm({ mode, next }: { mode: "sign-in" | "sign-up"; next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [state, setState] = useState<{ kind: "idle" | "busy" | "sent" | "error"; message?: string }>({ kind: "idle" });
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/account";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState({ kind: "busy" });
    const callback = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
    const db = browserDb();
    if (usePassword) {
      if (mode === "sign-up") {
        const { data, error } = await db.auth.signUp({ email, password, options: { emailRedirectTo: callback } });
        if (error) return setState({ kind: "error", message: error.message });
        if (!data.session) return setState({ kind: "sent", message: "Check your inbox to confirm your email address." });
      } else {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) return setState({ kind: "error", message: "That email and password don't match." });
      }
      window.location.assign(`/auth/callback?next=${encodeURIComponent(safeNext)}`);
      return;
    }
    const { error } = await db.auth.signInWithOtp({ email, options: { emailRedirectTo: callback, shouldCreateUser: true } });
    if (error) return setState({ kind: "error", message: error.message });
    setState({ kind: "sent", message: `We sent a sign-in link to ${email}. It works once and expires in one hour.` });
  }

  if (state.kind === "sent") return <Notice tone="success" title="Check your inbox">{state.message}</Notice>;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Email" htmlFor="email">
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
      </Field>
      {usePassword && (
        <Field label="Password" htmlFor="password" hint={mode === "sign-up" ? "At least 8 characters." : undefined}>
          <Input id="password" type="password" autoComplete={mode === "sign-up" ? "new-password" : "current-password"} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      )}
      {state.kind === "error" && <Notice tone="danger">{state.message}</Notice>}
      <Button type="submit" size="lg" className="w-full" disabled={state.kind === "busy" || !email || (usePassword && password.length < (mode === "sign-up" ? 8 : 1))}>
        {state.kind === "busy" ? "One moment…" : usePassword ? (mode === "sign-up" ? "Create account" : "Sign in with password") : "Email me a sign-in link"}
      </Button>
      <button type="button" onClick={() => setUsePassword((v) => !v)} className="w-full text-center text-sm text-ink-3 underline-offset-4 hover:text-ink hover:underline">
        {usePassword ? "Use an email link instead" : "Use a password instead"}
      </button>
    </form>
  );
}
