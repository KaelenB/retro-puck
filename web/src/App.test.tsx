import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

test("renders the app title", () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => undefined)),
  );
  render(<App />);
  expect(screen.getByRole("heading", { name: "retro-puck" })).toBeInTheDocument();
});

test("asks for the admin key before showing any data", async () => {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    // Only the key check answers; the data requests after sign-in stay pending.
    if (url !== "/api/auth") return new Promise<Response>(() => undefined);
    const ok = new Headers(init?.headers).get("Authorization") === "Bearer right";
    return Promise.resolve(new Response("{}", { status: ok ? 200 : 401 }));
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<App />);
  expect(screen.queryByText("Data coverage")).not.toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText("Admin key"), { target: { value: "wrong" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByText("That admin key was not accepted.")).toBeInTheDocument();
  expect(localStorage.getItem("retropuck.adminKey")).toBeNull();

  fireEvent.change(screen.getByLabelText("Admin key"), { target: { value: "right" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await vi.waitFor(() => {
    expect(localStorage.getItem("retropuck.adminKey")).toBe("right");
  });
  expect(screen.queryByLabelText("Admin key")).not.toBeInTheDocument();
});
