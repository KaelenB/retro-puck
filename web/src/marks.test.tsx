import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { invalidateAssets, nhlHeadshot, setImageSource } from "./images";
import { PlayerPhoto, TeamMark } from "./marks";
import { SettingsPage } from "./settings/SettingsPage";

beforeEach(() => {
  localStorage.setItem("retropuck.adminKey", "k");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:logo" }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  invalidateAssets();
});

const mark = (c: HTMLElement) => c.querySelector(".mark");

test("original art is the default and makes no requests", () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const { container } = render(<TeamMark id={22} abbrev="EDM" name="Edmonton Oilers" />);
  expect(mark(container)).toHaveTextContent("EDM");
  expect(container.querySelector("img")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("NHL source hotlinks the CDN logo and falls back on error", () => {
  setImageSource("nhl");
  const { container } = render(<TeamMark id={22} abbrev="EDM" name="Edmonton Oilers" />);
  const img = container.querySelector("img");
  expect(img).toHaveAttribute("src", "https://assets.nhle.com/logos/nhl/svg/EDM_light.svg");
  expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
  fireEvent.error(img as HTMLImageElement);
  expect(container.querySelector("img")).toBeNull();
  expect(mark(container)).toHaveTextContent("EDM");
});

test("NHL headshot URL uses the season and team", () => {
  setImageSource("nhl");
  const { container } = render(
    <PlayerPhoto
      id={8478402}
      name="Connor McDavid"
      position="C"
      seasonId={20232024}
      team="EDM"
      variant="card"
    />,
  );
  expect(container.querySelector("img")).toHaveAttribute(
    "src",
    nhlHeadshot(8478402, 20232024, "EDM"),
  );
});

test("custom source shows stored images and keeps original art for the rest", async () => {
  setImageSource("custom");
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      calls.push(url);
      if (url === "/api/assets")
        return Promise.resolve(
          new Response(
            JSON.stringify({
              team: [22],
              player: [],
              versions: { team: { "22": "png-1-2" }, player: {} },
            }),
          ),
        );
      return Promise.resolve(new Response("png", { status: 200 }));
    }),
  );
  const { container } = render(
    <>
      <TeamMark id={22} abbrev="EDM" name="Edmonton Oilers" />
      <TeamMark id={10} abbrev="TOR" name="Toronto Maple Leafs" />
    </>,
  );
  await vi.waitFor(() => {
    expect(container.querySelector("img")).toHaveAttribute("src", "blob:logo");
  });
  expect(screen.getByText("TOR")).toBeInTheDocument();
  // The version pins the URL, so the browser can keep the image across reloads.
  expect(calls).toEqual(["/api/assets", "/api/assets/team/22?v=png-1-2"]);
});

test("a missing NHL logo is asked for once per tab, not once per row", () => {
  setImageSource("nhl");
  const first = render(<TeamMark id={99} abbrev="HAM" name="Hamilton Tigers" />);
  fireEvent.error(first.container.querySelector("img") as HTMLImageElement);
  first.unmount();
  const { container } = render(
    <>
      <TeamMark id={99} abbrev="HAM" name="Hamilton Tigers" />
      <TeamMark id={99} abbrev="HAM" name="Hamilton Tigers" size="sm" />
    </>,
  );
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getAllByText("HAM")).toHaveLength(2);
});

test("settings switch persists the choice", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url === "/api/assets"
              ? { team: [], player: [], versions: { team: {}, player: {} } }
              : [],
          ),
        ),
      ),
    ),
  );
  render(<SettingsPage />);
  expect(screen.getByRole("radio", { name: "Original" })).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "Custom" }));
  expect(localStorage.getItem("retropuck.imageSource")).toBe("custom");
  expect(screen.getByRole("radio", { name: "Custom" })).toBeChecked();
  await act(async () => {
    await Promise.resolve();
  });
});
