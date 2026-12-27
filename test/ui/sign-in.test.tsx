import type { Session } from "@/auth";
import { cleanup, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import SignIn from "@/components/sign-in";

interface SignedInState {
  session: Session | null;
}

const state = vi.hoisted((): SignedInState => ({ session: null }));

// oxlint-disable-next-line anti-slop/no-module-mocking -- Better Auth reads sessions from Next.js request scope, which a component test cannot create.
vi.mock("@/auth", () => ({ auth: () => Promise.resolve(state.session) }));

test("someone turned away at sign-in is told why, and can try again", async () => {
  state.session = null;
  render(await SignIn({ failed: true }));

  expect(screen.getByRole("alert").textContent).toContain("belongs to this group");
  expect(screen.getByRole("button", { name: "Sign in with shared Auth" })).toBeDefined();
});

test("a first visit and a signed-in member see no failure", async () => {
  state.session = null;
  render(await SignIn({ failed: false }));
  expect(screen.queryByRole("alert")).toBeNull();
  cleanup();

  state.session = { user: { id: "1001" }, expires: "2099-01-01T00:00:00.000Z" };
  render(await SignIn({ failed: true }));
  expect(screen.getByRole("link", { name: "Register Device" }).getAttribute("href")).toBe(
    "/account/register",
  );
  expect(screen.queryByRole("alert")).toBeNull();
});
