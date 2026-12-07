import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Вход — MAKAM Kitchen Studio" };

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-6 py-12">
      <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
        ← MAKAM Kitchen Studio
      </Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Вход</h1>
      <LoginForm />
    </main>
  );
}
