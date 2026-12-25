import { fireEvent, render, screen } from "@testing-library/react";

import { afterEach, expect, test, vi } from "vitest";
import { MainNav } from "@/components/main-nav";

// The auth client keeps the fetch it finds when it loads, so the stub must precede the import.
const fetchRequest = vi.hoisted(() => {
  const stub = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", stub);

  return stub;
});

afterEach(() => vi.unstubAllGlobals());

test("sign-out failure stays visible after the menu closes and permits another attempt", async () => {
  fetchRequest.mockRejectedValue(new Error("Connection lost"));
  render(<MainNav user={{ id: "a", name: "Trail friend" }} />);
  fireEvent.click(screen.getByRole("button", { name: "User menu" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));

  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Unable to sign out. Please try again.",
  );
  expect(fetchRequest).toHaveBeenCalled();
  const attempts = fetchRequest.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "User menu" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));

  expect(await screen.findByRole("alert")).toBeDefined();
  expect(fetchRequest.mock.calls.length).toBeGreaterThan(attempts);
});
