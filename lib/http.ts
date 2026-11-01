import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError } from "@/lib/auth/session";
import { RateLimitError } from "@/lib/security/rate-limit";

/** Uniform JSON error handling: never leak internal error messages to clients. */
export function handleApiError(error: unknown) {
  if (error instanceof HttpError) {
    return NextResponse.json({ ok: false, message: error.message }, { status: error.status });
  }
  if (error instanceof RateLimitError) {
    return NextResponse.json({ ok: false, message: error.message }, { status: 429 });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { ok: false, message: error.issues[0]?.message ?? "Invalid input.", issues: error.issues },
      { status: 400 }
    );
  }
  console.error(error);
  return NextResponse.json({ ok: false, message: "Something went wrong. Please try again." }, { status: 500 });
}
