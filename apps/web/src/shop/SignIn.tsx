"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SignIn({
  to,
  google,
  mail,
  problem,
}: {
  to: string;
  google: boolean;
  mail: "sent" | "local" | "none";
  problem: boolean;
}) {
  const links = mail !== "none";
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ busy?: boolean; sent?: boolean; error?: string }>(
    problem ? { error: "That link was already used or is older than ten minutes. Ask for a new one." } : {},
  );

  const send = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email))
      return setState({ error: "Enter your email address, such as name@example.com." });
    setState({ busy: true });
    const { error } = await authClient.signIn.magicLink({ email, callbackURL: to });
    if (!error) return setState({ sent: true });
    setState({
      error:
        error.status === 429
          ? "Too many tries. Wait a minute and try again."
          : "The link could not be sent. Try again in a moment.",
    });
  };
  const withPasskey = async () => {
    setState({ busy: true });
    const result = await authClient.signIn.passkey();
    if (result?.error) return setState({ error: "No passkey was used." });
    window.location.assign(to);
  };

  if (state.sent)
    return (
      <div role="status">
        <h1 className="display text-6xl md:text-7xl">Check your mail</h1>
        <p className="mt-5 max-w-[46ch] text-soft">
          We sent a sign-in link to <span className="text-ink">{email}</span>. It works once, for ten minutes.
        </p>
        {mail === "local" ? (
          <p className="mt-4 max-w-[52ch] border-l border-line pl-4 text-[0.9375rem] text-soft">
            This copy runs on your own computer, so no mail is sent. The link is printed in the terminal and kept in the
            folder .data/mail.
          </p>
        ) : null}
        <button type="button" className="btn mt-8" onClick={() => setState({})}>
          Use another address
        </button>
      </div>
    );
  return (
    <div className="max-w-[26rem]">
      <h1 className="display text-6xl md:text-7xl">Sign in</h1>
      <p className="mt-5 text-soft">
        {links
          ? "There is no password. We send you a link, and a new address gets a new account."
          : "This demo sends no mail, so sign-in links are off. You need no account to design, save, share or order: your work is kept in this browser."}
      </p>
      {links ? (
        <form
          className="mt-8"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label htmlFor="email" className="font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="username webauthn"
            className="field mt-1.5"
            value={email}
            aria-invalid={state.error ? true : undefined}
            aria-describedby="sign-in-error"
            onChange={(e) => setEmail(e.target.value)}
          />
          <p id="sign-in-error" role="alert" className="mt-2 text-[0.9375rem] text-alert empty:hidden">
            {state.error}
          </p>
          <button className="btn btn-solid mt-4 w-full" disabled={state.busy}>
            {state.busy ? "One moment…" : "Send me a link"}
          </button>
        </form>
      ) : (
        <p role="alert" className="mt-4 text-[0.9375rem] text-alert empty:hidden">
          {state.error}
        </p>
      )}
      {links || google ? (
        <div className="mt-8 grid gap-2 border-t border-line pt-6">
          <button type="button" className="btn" disabled={state.busy} onClick={() => void withPasskey()}>
            Use a passkey
          </button>
          {google ? (
            <button
              type="button"
              className="btn"
              disabled={state.busy}
              onClick={() =>
                void authClient.signIn.social({ provider: "google", callbackURL: to, errorCallbackURL: "/sign-in" })
              }
            >
              Continue with Google
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
