"use server";

import { lucia } from "@/auth";
import { consumeAuthAttempt } from "@/lib/auth-rate-limit";
import prisma from "@/lib/prisma";
import { signUpSchema, SignUpValues } from "@/lib/validation";
import { hash } from "@node-rs/argon2";
import { generateIdFromEntropySize } from "lucia";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sendWelcomeEmail } from "@/lib/mail"; 

export async function signUp(
  credentials: SignUpValues,
): Promise<{ error: string }> {
  let stage = "validation";
  try {
    const { username, email, password } = signUpSchema.parse(credentials);

    stage = "rate-limit";
    if (!(await consumeAuthAttempt("signup", email, 5, 60 * 60 * 1000))) {
      return { error: "Trop de tentatives. Veuillez réessayer plus tard." };
    }

    const userId = generateIdFromEntropySize(10);

    stage = "existing-account";
    const existingUsername = await prisma.user.findFirst({
      where: {
        username: {
          equals: username,
          mode: "insensitive",
        },
      },
    });

    if (existingUsername) {
      return {
        error: "Ce nom d'utilisateur est déjà pris",
      };
    }

    const existingEmail = await prisma.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: "insensitive",
        },
      },
    });

    if (existingEmail) {
      return {
        error: "Cet email est déjà utilisé",
      };
    }

    stage = "password-hash";
    const passwordHash = await hash(password, { memoryCost: 19456, timeCost: 2, outputLen: 32, parallelism: 1 });
    stage = "create-user";
    await prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id: userId,
          username,
          displayName: username,
          email,
          passwordHash,
        },
      });
    });

    stage = "create-session";
    const session = await lucia.createSession(userId, {});
    stage = "session-cookie";
    const sessionCookie = lucia.createSessionCookie(session.id);
    (await cookies()).set(
      sessionCookie.name,
      sessionCookie.value,
      sessionCookie.attributes,
    );

    // Email delivery is best-effort and must never block registration.
    void Promise.resolve().then(() => sendWelcomeEmail(email, username)).catch(() => console.warn("Signup welcome email failed"));

    // ✅ Redirection vers /onboarding pour les nouveaux inscrits
    return redirect("/onboarding");
  } catch (error) {
    if (isRedirectError(error)) throw error;
    const e = error as {code?: unknown; meta?: {code?: unknown}} | null;
    const code = typeof e?.code === "string" && /^(P\d{4}|[A-Z0-9_]{2,40})$/.test(e.code) ? e.code : "unknown";
    const sqlState = typeof e?.meta?.code === "string" && /^[A-Z0-9]{5}$/.test(e.meta.code) ? e.meta.code : undefined;
    console.warn("Signup failed", { stage, code, sqlState });
    if (code === "P2002" && stage === "create-user") {
      return { error: "Ce nom d'utilisateur ou cet email est déjà utilisé." };
    }
    return {
      error: "Une erreur est survenue. Veuillez réessayer.",
    };
  }
}
