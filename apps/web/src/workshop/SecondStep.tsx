"use client";

import { useState } from "react";
import { renderSVG } from "uqr";
import { authClient } from "@/lib/auth-client";

/** Staff confirm a code from an authenticator app. The first time, they set the app up here. */
export function SecondStep({ to, enrolled }: { to: string; enrolled: boolean }) {
  const [setup, setSetup] = useState<{ uri: string; codes: string[] } | null>(null);
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");

  const begin = async () => {
    setBusy(true);
    const { data, error } = await authClient.twoFactor.enable({});
    setBusy(false);
    if (error || data.method !== "totp") return setTrouble("The setup could not start. Reload the page and try again.");
    setTrouble("");
    setSetup({ uri: data.totpURI, codes: data.backupCodes });
  };
  const confirm = async () => {
    setBusy(true);
    const typed = code.replace(/\s/g, "");
    const { error } = backup
      ? await authClient.twoFactor.verifyBackupCode({ code: typed })
      : await authClient.twoFactor.verifyTotp({ code: typed });
    if (!error) return window.location.assign(to);
    setBusy(false);
    setTrouble(
      error.status === 429
        ? "Too many tries. Wait a minute and try again."
        : "This code is not right. Use the newest one, and check that the clock on your phone is correct.",
    );
  };
  const key = setup ? new URL(setup.uri).searchParams.get("secret")! : "";

  return (
    <div className="max-w-[60rem]">
      <h1 className="display text-6xl md:text-7xl">{enrolled ? "One more step" : "Set up a second step"}</h1>
      <p className="mt-5 max-w-[52ch] text-soft">
        {enrolled
          ? "The workshop can change orders and prices, so it asks for a code as well. It stays open for 12 hours."
          : "The workshop can change orders and prices, so a mail link alone is not enough. You need an authenticator app on your phone, once."}
      </p>
      {!enrolled && !setup ? (
        <button type="button" className="btn btn-solid mt-8" disabled={busy} onClick={() => void begin()}>
          Start
        </button>
      ) : null}
      {setup ? (
        <div className="mt-10 grid gap-10 md:grid-cols-[13rem_1fr]">
          <div>
            <h2 className="font-medium">1. Scan this with the app</h2>
            <div
              role="img"
              aria-label="QR code with the setup key. The key is also written below."
              className="mt-3 w-52 bg-white p-2"
              dangerouslySetInnerHTML={{ __html: renderSVG(setup.uri, { border: 1 }) }}
            />
            <p className="mt-3 text-[0.9375rem] text-soft">Or type this key:</p>
            <code data-testid="setup-key" className="mt-1 block text-[0.9375rem] break-all">
              {key.match(/.{1,4}/g)!.join(" ")}
            </code>
          </div>
          <div>
            <h2 className="font-medium">2. Keep these codes somewhere safe</h2>
            <p className="mt-2 max-w-[46ch] text-[0.9375rem] text-soft">
              Each one works once, if you lose the phone. They are not shown again.
            </p>
            <ul className="tabular mt-3 grid max-w-80 grid-cols-2 gap-x-6 gap-y-1">
              {setup.codes.map((c) => (
                <li key={c}>
                  <code>{c}</code>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      {enrolled || setup ? (
        <form
          className="mt-10 max-w-[22rem]"
          onSubmit={(e) => {
            e.preventDefault();
            void confirm();
          }}
        >
          <label htmlFor="code" className="font-medium">
            {setup ? "3. Enter the code the app shows" : backup ? "Backup code" : "Code from your authenticator app"}
          </label>
          <input
            id="code"
            className="field tabular mt-1.5 text-xl"
            autoComplete="one-time-code"
            inputMode={backup ? "text" : "numeric"}
            autoFocus={enrolled}
            value={code}
            aria-invalid={trouble ? true : undefined}
            aria-describedby="code-trouble"
            onChange={(e) => setCode(e.target.value)}
          />
          <button className="btn btn-solid mt-4 w-full" disabled={busy || !code.trim()}>
            Open the workshop
          </button>
          {enrolled ? (
            <button type="button" className="link mt-4 min-h-11" onClick={() => setBackup(!backup)}>
              {backup ? "Use the app instead" : "I do not have my phone"}
            </button>
          ) : null}
        </form>
      ) : null}
      <p id="code-trouble" role="alert" className="mt-3 max-w-[46ch] text-alert empty:hidden">
        {trouble}
      </p>
    </div>
  );
}
