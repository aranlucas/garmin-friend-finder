import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import RegisterPage from "@/app/account/register/page";

afterEach(() => vi.restoreAllMocks());

function renderRegistration() {
  const push = vi.fn();

  const router: AppRouterInstance = {
    bfcacheId: "registration-test",
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    push,
    replace: vi.fn(),
    prefetch: vi.fn(),
  };

  render(
    <AppRouterContext.Provider value={router}>
      <RegisterPage />
    </AppRouterContext.Provider>,
  );
  fireEvent.change(screen.getByLabelText("Code"), { target: { value: "valid-code" } });
  fireEvent.change(screen.getByLabelText("Short Name"), { target: { value: "Trail friend" } });

  return push;
}

test("registration displays network failure and restores the submit button", async () => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network unavailable"));
  const push = renderRegistration();
  fireEvent.click(screen.getByRole("button", { name: "Register" }));

  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "We couldn’t confirm registration. Check your connection and try again.",
  );
  expect(screen.getByRole("button", { name: "Register" })).toHaveProperty("disabled", false);
  expect(push).not.toHaveBeenCalled();
});

test("registration disables repeat clicks while its request is pending", async () => {
  const pending = Promise.withResolvers<Response>();
  const fetchRequest = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const push = renderRegistration();
  fireEvent.click(screen.getByRole("button", { name: "Register" }));
  const submitting = screen.getByRole("button", { name: "Registering…" });

  expect(submitting).toHaveProperty("disabled", true);
  fireEvent.click(submitting);
  expect(fetchRequest).toHaveBeenCalledOnce();
  pending.resolve(new Response(null, { status: 400 }));
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Registration failed. Check your code and try again.",
  );
  expect(push).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Register" })).toHaveProperty("disabled", false);
});

test("a used code after a lost response does not imply the first attempt failed", async () => {
  const fetchRequest = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new Error("Response lost"))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));

  const push = renderRegistration();
  fireEvent.click(screen.getByRole("button", { name: "Register" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Register" }));

  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "This code is invalid or already used. Your earlier attempt may have succeeded. Check your device before requesting a new code.",
  );
  expect(fetchRequest).toHaveBeenCalledTimes(2);
  expect(fetchRequest.mock.calls[1]?.[1]?.body).toEqual(fetchRequest.mock.calls[0]?.[1]?.body);
  expect(push).not.toHaveBeenCalled();
});

test("a different invalid code after a lost response gets the usual validation error", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new Error("Response lost"))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  renderRegistration();
  fireEvent.click(screen.getByRole("button", { name: "Register" }));
  await screen.findByRole("alert");
  fireEvent.change(screen.getByLabelText("Code"), { target: { value: "another-code" } });
  fireEvent.click(screen.getByRole("button", { name: "Register" }));

  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Registration failed. Check your code and try again.",
  );
});
