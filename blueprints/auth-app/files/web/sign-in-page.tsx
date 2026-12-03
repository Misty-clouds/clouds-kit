"use client";
// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned and unbranded:
// restyle it with your design system. It is never upgraded.
import { useState, type FormEvent } from "react";
import { AuthRequestError } from "{{profile.web.importAlias}}{{profile.paths.webLib}}/auth/client";
import { useSignIn, useSignUp } from "{{profile.web.importAlias}}{{profile.paths.webLib}}/auth/hooks";

type Mode = "sign-in" | "sign-up";

export default function SignInPage() {
  const [mode, setMode] = useState<Mode>("sign-in");
  const signIn = useSignIn();
  const signUp = useSignUp();
  const active = mode === "sign-in" ? signIn : signUp;
  const error = active.error;
  const fieldErrors = error instanceof AuthRequestError ? error.fieldErrors : {};
  const message = error && Object.keys(fieldErrors).length === 0 ? error.message : null;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    if (mode === "sign-in") signIn.mutate({ email, password });
    else signUp.mutate({ email, password, name: String(form.get("name") ?? "") });
  }

  function switchTo(next: Mode) {
    signIn.reset();
    signUp.reset();
    setMode(next);
  }

  return (
    <div className="center">
      <form className="card auth-card" onSubmit={onSubmit} noValidate>
        <h1>{mode === "sign-in" ? "Sign in" : "Create your account"}</h1>
        <p className="muted">{mode === "sign-in" ? "Welcome back to {{project.name}}." : "It takes ten seconds."}</p>

        {message ? <p role="alert">{message}</p> : null}

        {mode === "sign-up" ? (
          <label>
            Name
            <input name="name" autoComplete="name" required aria-invalid={!!fieldErrors.name} />
            {fieldErrors.name ? <span className="field-error">{fieldErrors.name[0]}</span> : null}
          </label>
        ) : null}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required aria-invalid={!!fieldErrors.email} />
          {fieldErrors.email ? <span className="field-error">{fieldErrors.email[0]}</span> : null}
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            required
            minLength={8}
            aria-invalid={!!fieldErrors.password}
          />
          {fieldErrors.password ? <span className="field-error">{fieldErrors.password[0]}</span> : null}
        </label>

        <button type="submit" disabled={active.isPending}>
          {active.isPending ? "One moment…" : mode === "sign-in" ? "Sign in" : "Create account"}
        </button>

        <p className="muted switch">
          {mode === "sign-in" ? "New here?" : "Already have an account?"}{" "}
          <button type="button" className="link" onClick={() => switchTo(mode === "sign-in" ? "sign-up" : "sign-in")}>
            {mode === "sign-in" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </form>
    </div>
  );
}
