import { stderr } from "node:process";

type ServerErrorEvent =
  | "registration_failed"
  | "friends_failed"
  | "account_failed"
  | "sign_in_failed";

export function reportServerError(event: ServerErrorEvent, cause: unknown): void {
  const error = cause instanceof Error ? cause : new Error("Non-error value thrown");

  // Request values and raw exception messages may contain private location or account data.
  const errorType = ["TypeError", "RangeError", "SyntaxError", "ReferenceError"].includes(
    error.name,
  )
    ? error.name
    : "Error";

  stderr.write(`${JSON.stringify({ level: "error", event, error: errorType })}\n`);
}
