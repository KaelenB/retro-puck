import { vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { App } from "./App";

test("renders the app title", () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => undefined)),
  );
  render(<App />);
  expect(screen.getByRole("heading", { name: "retro-puck" })).toBeInTheDocument();
});
