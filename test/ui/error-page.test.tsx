import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { ErrorBoundary, type ErrorInfo } from "next/dist/client/components/error-boundary";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import ErrorPage from "@/app/error";

const failure = Object.assign(new Error("Private error details"), { digest: "reference-123" });

function FailedPage({ retry }: Pick<ErrorInfo, "retry">) {
  return <ErrorPage error={failure} retry={retry} />;
}

test("the error page exposes a safe reference and trying again loads fresh server data", async () => {
  vi.spyOn(console, "error").mockReturnValue();
  let serverFailed = true;

  // A failed server render stays failed in the browser until the router fetches the page again.
  const router: AppRouterInstance = {
    bfcacheId: "error-page-test",
    back: vi.fn(),
    forward: vi.fn(),
    refresh: () => {
      serverFailed = false;
    },
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  };

  function Page() {
    if (serverFailed) {
      throw failure;
    }

    return <h1>Friend Locations</h1>;
  }

  render(
    <AppRouterContext.Provider value={router}>
      <ErrorBoundary errorComponent={FailedPage}>
        <Page />
      </ErrorBoundary>
    </AppRouterContext.Provider>,
  );

  expect(screen.getByText("Error reference: reference-123")).toBeDefined();
  expect(screen.queryByText("Private error details")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { name: "Friend Locations" })).toBeDefined();
});
