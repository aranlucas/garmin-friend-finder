import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import ErrorPage from "@/app/error";

test("the error page exposes a safe reference and lets the user retry", () => {
  const error = Object.assign(new Error("Private error details"), { digest: "reference-123" });
  const reset = vi.fn();
  render(<ErrorPage error={error} reset={reset} />);

  expect(screen.getByText("Error reference: reference-123")).toBeDefined();
  expect(screen.queryByText("Private error details")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(reset).toHaveBeenCalledOnce();
});
