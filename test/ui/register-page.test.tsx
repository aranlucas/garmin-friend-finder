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
  fireEvent.change(screen.getByLabelText("Device ID"), { target: { value: "trail-watch" } });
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
  expect(screen.getByLabelText("Device ID")).toHaveProperty("readOnly", true);
  expect(screen.getByLabelText("Short Name")).toHaveProperty("readOnly", true);
  fireEvent.click(submitting);
  expect(fetchRequest).toHaveBeenCalledOnce();
  pending.resolve(new Response(null, { status: 400 }));
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Registration failed. Check the device ID and try again.",
  );
  expect(push).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Register" })).toHaveProperty("disabled", false);
});

test("an already registered device after a lost response does not imply the first attempt failed", async () => {
  const fetchRequest = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new Error("Response lost"))
    .mockResolvedValueOnce(new Response(null, { status: 409 }));

  const push = renderRegistration();
  fireEvent.click(screen.getByRole("button", { name: "Register" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Register" }));

  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "This device is already registered. Your earlier attempt may have succeeded. Check the dashboard before choosing another ID.",
  );
  expect(fetchRequest).toHaveBeenCalledTimes(2);
  expect(fetchRequest.mock.calls[1]?.[1]?.body).toEqual(fetchRequest.mock.calls[0]?.[1]?.body);
  expect(push).not.toHaveBeenCalled();
});

test("a different taken device ID after a lost response gets the usual conflict error", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new Error("Response lost"))
    .mockResolvedValueOnce(new Response(null, { status: 409 }));
  renderRegistration();
  fireEvent.click(screen.getByRole("button", { name: "Register" }));
  await screen.findByRole("alert");
  fireEvent.change(screen.getByLabelText("Device ID"), { target: { value: "another-watch" } });
  fireEvent.click(screen.getByRole("button", { name: "Register" }));

  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "This device ID is already registered.",
  );
});

test("a signed-out registration explains that group sign-in is required", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 401 }));
  const push = renderRegistration();
  fireEvent.click(screen.getByRole("button", { name: "Register" }));

  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Sign in with shared Auth as a group member to register a device.",
  );
  expect(push).not.toHaveBeenCalled();
});

test("editing a conflicting device ID clears the stale error without resubmitting", async () => {
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(null, { status: 409 }));

  renderRegistration();
  fireEvent.click(screen.getByRole("button", { name: "Register" }));
  await screen.findByRole("alert");

  const device = screen.getByLabelText("Device ID");
  expect(device).toHaveProperty("readOnly", false);
  fireEvent.change(device, { target: { value: "other-watch" } });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(request).toHaveBeenCalledOnce();
});
