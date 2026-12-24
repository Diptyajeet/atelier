export function NotYours({ role, what }: { role: string; what: string }) {
  return (
    <>
      <h1 className="display text-5xl md:text-6xl">Not part of your role</h1>
      <p className="mt-4 max-w-[52ch] text-soft">
        You are a {role}, and only some roles can {what}. An owner can change your role.
      </p>
    </>
  );
}
