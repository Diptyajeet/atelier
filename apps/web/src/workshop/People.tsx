"use client";

import { ACTIONS, can, ROLES, type Action, type Role } from "@atelier/domain";
import { api } from "@/lib/api";
import { useAct } from "./act";

interface Person {
  id: string;
  name: string;
  email: string;
  role: string;
  twoFactor: boolean | null;
}
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function People({ people, me }: { people: Person[]; me: string }) {
  const { act, busy, news } = useAct();
  const set = (email: string, role: Role) =>
    act(
      () => api.workshop.setRole({ email, role }),
      role === "customer" ? `${email} no longer works here.` : `${email} is now ${role}.`,
    );
  return (
    <>
      <h1 className="display text-5xl md:text-6xl">People</h1>
      {news}
      <ul className="mt-8 max-w-4xl">
        {people.map((p) => (
          <li
            key={p.id}
            className="grid items-center gap-x-6 gap-y-2 border-t border-line py-3 sm:grid-cols-[1fr_12rem]"
          >
            <div>
              {p.name || p.email}
              {p.id === me ? <span className="text-soft"> (you)</span> : null}
              <p className="text-[0.9375rem] text-soft">
                {p.email}. {p.twoFactor ? "Second step is set up." : "Second step not set up yet."}
              </p>
            </div>
            <select
              // The server has the last word, so a refused change falls back to the real role.
              key={p.role}
              aria-label={`Role of ${p.name || p.email}`}
              className="field"
              defaultValue={p.role}
              disabled={busy}
              onChange={(e) => {
                const select = e.currentTarget;
                void set(p.email, select.value as Role).then((ok) => {
                  if (!ok) select.value = p.role;
                });
              }}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r === "customer" ? "No role" : title(r)}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <form
        className="mt-8 grid max-w-4xl gap-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void set(String(f.get("email")), f.get("role") as Role);
        }}
      >
        <label className="font-medium">
          Add someone who has signed in before
          <input name="email" type="email" required className="field mt-1.5" placeholder="name@example.com" />
        </label>
        <label className="font-medium">
          Role
          <select name="role" className="field mt-1.5" defaultValue="viewer">
            {ROLES.filter((r) => r !== "customer").map((r) => (
              <option key={r} value={r}>
                {title(r)}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" disabled={busy}>
          Add
        </button>
      </form>

      <h2 className="mt-14 font-medium">What each role may do</h2>
      <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="What each role may do">
        <table className="w-full max-w-4xl min-w-[36rem] text-left text-[0.9375rem]">
          <thead className="text-soft">
            <tr>
              <th className="py-2 font-normal" scope="col">
                Action
              </th>
              {ROLES.slice(1).map((r) => (
                <th key={r} scope="col" className="w-24 py-2 text-center font-normal">
                  {title(r)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(Object.keys(ACTIONS) as Action[]).map((a) => (
              <tr key={a} className="border-t border-line">
                <th scope="row" className="py-2 font-normal">
                  {ACTIONS[a]}
                </th>
                {ROLES.slice(1).map((r) => (
                  <td key={r} className={`text-center ${can(r, a) ? "" : "text-soft"}`}>
                    {can(r, a) ? "Yes" : "No"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
