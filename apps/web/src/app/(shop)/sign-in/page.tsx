import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { Route } from "next";
import { safePath } from "@/lib/words";
import { getActor } from "@/server/context";
import { env } from "@/server/env";
import { mailMode } from "@/server/mail";
import { SignIn } from "@/shop/SignIn";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const query = await searchParams;
  const to = safePath(query.to);
  if ((await getActor()).userId) redirect(to as Route);
  const e = env();
  return (
    <SignIn
      to={to}
      google={Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET)}
      mail={mailMode()}
      problem={typeof query.error === "string"}
    />
  );
}
