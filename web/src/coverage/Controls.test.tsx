import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { UNAUTHORIZED_EVENT } from "../auth";
import type { AcquisitionControl } from "./controlApi";
import { Controls } from "./Controls";

const base: AcquisitionControl = {
  paused: false,
  nhlCallsPerHour: 600,
  nstBudgetPct: 100,
  updatedAt: "2026-12-11T00:00:00.000Z",
  limits: { nhlMaxCallsPerHour: 3600, nstMaxPct: 100 },
};

interface Call {
  method: string;
  auth: string | null;
  body: unknown;
}

function mockApi(control: AcquisitionControl, putStatus = 200): Call[] {
  const calls: Call[] = [];
  let state = control;
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const headers = new Headers(init?.headers);
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      calls.push({ method, auth: headers.get("Authorization"), body });
      if (method === "PUT") {
        if (putStatus !== 200) return Promise.resolve(new Response("{}", { status: putStatus }));
        state = { ...state, ...(body as Partial<AcquisitionControl>) };
      }
      return Promise.resolve(new Response(JSON.stringify(state), { status: 200 }));
    }),
  );
  return calls;
}

beforeEach(() => {
  localStorage.setItem("retropuck.adminKey", "s3cret");
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

test("pause sends the admin key and flips the button", async () => {
  const calls = mockApi(base);
  const onChange = vi.fn();
  render(<Controls onChange={onChange} />);
  fireEvent.click(await screen.findByRole("button", { name: "Pause" }));
  expect(await screen.findByRole("button", { name: "Resume" })).toBeInTheDocument();
  expect(calls.find((c) => c.method === "PUT")).toMatchObject({
    auth: "Bearer s3cret",
    body: { paused: true },
  });
  expect(onChange).toHaveBeenCalled();
});

test("apply speed sends both sliders", async () => {
  const calls = mockApi(base);
  render(<Controls />);
  fireEvent.change(await screen.findByRole("slider", { name: "NHL calls per hour" }), {
    target: { value: "3600" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Apply speed" }));
  expect(await screen.findByText(/Saved/)).toBeInTheDocument();
  expect(calls.find((c) => c.method === "PUT")?.body).toEqual({
    nhlCallsPerHour: 3600,
    nstBudgetPct: 100,
  });
});

test("a rejected key is forgotten and the app is told to sign in again", async () => {
  mockApi(base, 401);
  const signedOut = vi.fn();
  window.addEventListener(UNAUTHORIZED_EVENT, signedOut);
  render(<Controls />);
  fireEvent.click(await screen.findByRole("button", { name: "Pause" }));
  await vi.waitFor(() => {
    expect(signedOut).toHaveBeenCalled();
  });
  expect(localStorage.getItem("retropuck.adminKey")).toBeNull();
  window.removeEventListener(UNAUTHORIZED_EVENT, signedOut);
});
