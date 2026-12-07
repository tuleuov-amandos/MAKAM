import type { Metadata } from "next";
import Link from "next/link";
import { PASSWORD_MIN_LENGTH } from "@/lib/password";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Регистрация компании — MAKAM Kitchen Studio" };

export default function RegisterPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-6 py-12">
      <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
        ← MAKAM Kitchen Studio
      </Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Регистрация компании</h1>
      <RegisterForm minPassword={PASSWORD_MIN_LENGTH} />
    </main>
  );
}
