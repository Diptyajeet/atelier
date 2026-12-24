"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ORPCError } from "@orpc/client";
import { api, explain } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { showDay } from "@/lib/words";
import { AddressFields, type AddressErrors } from "./AddressFields";

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2 className="display text-4xl">{title}</h2>
    <div className="mt-4">{children}</div>
  </section>
);
const Trouble = ({ children }: { children?: string }) => (
  <p role="alert" className="mt-3 text-[0.9375rem] text-alert empty:hidden">
    {children}
  </p>
);

export function SignOut() {
  return (
    <button
      type="button"
      className="btn"
      onClick={() => void authClient.signOut().then(() => window.location.assign("/"))}
    >
      Sign out
    </button>
  );
}

export function DesignActions({ slug, name }: { slug: string; name: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const remove = async () => {
    try {
      await api.designs.remove({ slug });
      router.refresh();
    } catch (e) {
      setError(explain(e));
    }
  };
  return (
    <div className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-1">
      {asking ? (
        <>
          <span className="text-[0.9375rem]">Delete for good?</span>
          <button type="button" className="btn" autoFocus onClick={() => void remove()}>
            Delete
          </button>
          <button type="button" className="btn" onClick={() => setAsking(false)}>
            Keep it
          </button>
        </>
      ) : (
        <>
          <a href={`/studio?design=${slug}`} className="btn">
            Edit<span className="sr-only"> {name}</span>
          </a>
          <button type="button" className="btn" onClick={() => setAsking(true)}>
            Delete<span className="sr-only"> {name}</span>
          </button>
        </>
      )}
      <Trouble>{error}</Trouble>
    </div>
  );
}

/** Reads the messages the server gave for each field. */
export function fieldErrors(error: unknown, under = 0): AddressErrors {
  const issues =
    error instanceof ORPCError ? (error.data as { issues?: { path?: string[]; message: string }[] })?.issues : null;
  return Object.fromEntries((issues ?? []).flatMap((i) => (i.path?.[under] ? [[i.path[under], i.message]] : [])));
}

interface Address {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pin: string;
}

export function AddressBook({ addresses }: { addresses: Address[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<AddressErrors>({});
  const [trouble, setTrouble] = useState("");
  const add = async (form: HTMLFormElement) => {
    setTrouble("");
    try {
      await api.account.addAddress(Object.fromEntries(new FormData(form)) as never);
      setOpen(false);
      setErrors({});
      router.refresh();
    } catch (e) {
      const found = fieldErrors(e);
      setErrors(found);
      const first = Object.keys(found)[0];
      if (first) (form.elements.namedItem(first) as HTMLElement | null)?.focus();
      else setTrouble(explain(e));
    }
  };
  return (
    <Part title="Addresses">
      {addresses.length === 0 && !open ? (
        <p className="text-soft">None yet. You can also add one at checkout.</p>
      ) : null}
      <ul>
        {addresses.map((a) => (
          <li key={a.id} className="flex justify-between gap-4 border-t border-line py-3">
            <address className="not-italic">
              {a.name}
              <span className="block text-[0.9375rem] text-soft">
                {[a.line1, a.line2, `${a.city} ${a.pin}`].filter(Boolean).join(", ")}. {a.phone}
              </span>
            </address>
            <button
              type="button"
              className="link min-h-11 text-[0.9375rem]"
              onClick={() =>
                void api.account.removeAddress({ id: a.id }).then(
                  () => router.refresh(),
                  (e) => setTrouble(explain(e)),
                )
              }
            >
              Remove<span className="sr-only"> the address in {a.city}</span>
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <form
          noValidate
          className="mt-3 border-t border-line pt-5"
          onSubmit={(e) => {
            e.preventDefault();
            void add(e.currentTarget);
          }}
        >
          <AddressFields errors={errors} />
          <div className="mt-5 flex gap-2">
            <button className="btn btn-solid">Save address</button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn mt-4" onClick={() => setOpen(true)}>
          Add an address
        </button>
      )}
      <Trouble>{trouble}</Trouble>
    </Part>
  );
}

export function Passkeys({ passkeys }: { passkeys: { id: string; name: string | null; createdAt: Date }[] }) {
  const router = useRouter();
  const [trouble, setTrouble] = useState("");
  const add = async () => {
    setTrouble("");
    const result = await authClient.passkey.addPasskey({ name: `Added ${showDay(new Date())}` });
    if (result?.error)
      setTrouble("No passkey was added. If you signed in a while ago, sign out and in again, then retry.");
    else router.refresh();
  };
  return (
    <Part title="Passkeys">
      <p className="text-soft">Sign in with your fingerprint, face or screen lock instead of a mail.</p>
      <ul className="mt-3">
        {passkeys.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-4 border-t border-line py-2">
            {p.name ?? "Passkey"}
            <button
              type="button"
              className="link min-h-11 text-[0.9375rem]"
              onClick={() => void authClient.passkey.deletePasskey({ id: p.id }).then(() => router.refresh())}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn mt-4" onClick={() => void add()}>
        Add a passkey
      </button>
      <Trouble>{trouble}</Trouble>
    </Part>
  );
}

export function ExportData() {
  const [trouble, setTrouble] = useState("");
  const get = async () => {
    setTrouble("");
    try {
      const data = await api.account.export();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: "atelier-data.json" }).click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setTrouble(explain(e));
    }
  };
  return (
    <Part title="Your data">
      <p className="text-soft">Everything we keep about you, as one JSON file.</p>
      <button type="button" className="btn mt-4" onClick={() => void get()}>
        Download
      </button>
      <Trouble>{trouble}</Trouble>
    </Part>
  );
}

export function DeleteAccount({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [trouble, setTrouble] = useState("");
  const remove = async () => {
    try {
      await api.account.remove({ email: typed });
      window.location.assign("/");
    } catch (e) {
      setTrouble(explain(e));
    }
  };
  return (
    <Part title="Delete account">
      <p className="text-soft">
        Removes your designs, pictures, addresses and sign-in data. Finished orders stay in the books without your name,
        address or engraving. This cannot be undone.
      </p>
      {open ? (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void remove();
          }}
        >
          <label htmlFor="delete-email" className="font-medium">
            Type {email} to confirm
          </label>
          <input
            id="delete-email"
            autoComplete="off"
            autoFocus
            className="field mt-1.5"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <div className="mt-4 flex gap-2">
            <button className="btn btn-solid" disabled={typed.trim().toLowerCase() !== email}>
              Delete my account
            </button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Keep it
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn mt-4" onClick={() => setOpen(true)}>
          Delete account
        </button>
      )}
      <Trouble>{trouble}</Trouble>
    </Part>
  );
}
