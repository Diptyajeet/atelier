import Link from "next/link";

export function SessionOver({ full = false }: { full?: boolean }) {
  return (
    <div className="grid min-h-svh content-center bg-ground px-5 md:px-10">
      <h1 className="display max-w-[14ch] text-6xl md:text-8xl">
        {full ? "There is no room for you here" : "This session is over"}
      </h1>
      <p className="mt-6 max-w-[46ch] text-soft">
        {full
          ? "The session is full, or it closed your connection. Load the page again in a moment."
          : "The owner ended it, or the link is not complete. Your own design is still in the studio."}
      </p>
      <p className="mt-8">
        <Link href="/studio" className="btn btn-solid">
          Open the studio
        </Link>
      </p>
    </div>
  );
}
