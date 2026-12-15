import type { AssetIndex, AssetKind } from "@retro-puck/api/views";
import { useEffect, useState, useSyncExternalStore } from "react";
import { apiFetch, UnauthorizedError } from "./auth";

/**
 * Where team logos and player pictures come from:
 * - retro: our own original stamps and monograms (no league or team marks),
 * - nhl: images hotlinked from the NHL's asset CDN, for private use, never copied or stored,
 * - custom: images in our asset store (docs/design/custom-assets.md), else retro.
 */
export const IMAGE_SOURCES = [
  ["retro", "Original"],
  ["nhl", "NHL"],
  ["custom", "Custom"],
] as const;
export type ImageSource = (typeof IMAGE_SOURCES)[number][0];

const STORAGE_KEY = "retropuck.imageSource";
const CHANGE_EVENT = "retropuck:image-source";

function readSource(): ImageSource {
  const v = localStorage.getItem(STORAGE_KEY);
  return v === "nhl" || v === "custom" ? v : "retro";
}

export function setImageSource(source: ImageSource): void {
  localStorage.setItem(STORAGE_KEY, source);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useImageSource(): ImageSource {
  return useSyncExternalStore(subscribe, readSource, () => "retro" as const);
}

const NHL_ASSETS = "https://assets.nhle.com";

// NHL images are cached only by the browser, under the CDN's own cache headers: we never
// proxy, copy or store them. What we add is a per-tab list of URLs that failed (an old
// franchise with no logo, a player with no headshot that season), so a page with fifty rows
// asks for a missing image once, not once per row and again on every remount.

const failed = new Set<string>();

/** Remember that an image URL failed to load, for the rest of this tab's life. */
export function markImageFailed(url: string): void {
  failed.add(url);
}

export function imageFailed(url: string): boolean {
  return failed.has(url);
}

/** Team logo on the NHL CDN by tri-code; light and dark variants. */
export function nhlTeamLogo(abbrev: string, scheme: "light" | "dark"): string {
  return `${NHL_ASSETS}/logos/nhl/svg/${encodeURIComponent(abbrev)}_${scheme}.svg`;
}

/** Player headshot on the NHL CDN; the URL needs a season and a team the player was on. */
export function nhlHeadshot(playerId: number, seasonId: number, abbrev: string): string {
  return `${NHL_ASSETS}/mugs/nhl/${String(seasonId)}/${encodeURIComponent(abbrev)}/${String(playerId)}.png`;
}

/** First tri-code of a "EDM, TOR" list, or null. */
export function firstTeam(teams: string | null | undefined): string | null {
  const t = teams?.split(",")[0]?.trim();
  return t === undefined || t === "" || t === "?" ? null : t;
}

// Custom asset store. The API needs the admin key, so images are fetched as blobs (an <img>
// can't send the header) and shown through object URLs, cached for the session.

let index: Promise<AssetIndex> | null = null;
/** Object URL per subject, with the versioned API URL it was loaded from. */
const blobs = new Map<string, { url: string; blob: Promise<string | null> }>();
const listeners = new Set<() => void>();
let version = 0;

function loadIndex(): Promise<AssetIndex> {
  index ??= apiFetch("/api/assets").then(async (res) => {
    if (!res.ok) throw new Error(`assets request failed: ${String(res.status)}`);
    return (await res.json()) as AssetIndex;
  });
  index.catch(() => {
    index = null;
  });
  return index;
}

function loadBlob(
  kind: AssetKind,
  id: number,
  version: string | undefined,
): Promise<string | null> {
  const key = `${kind}/${String(id)}`;
  const url = `/api/assets/${key}${version === undefined ? "" : `?v=${encodeURIComponent(version)}`}`;
  const cached = blobs.get(key);
  if (cached?.url === url) return cached.blob;
  if (cached !== undefined) revoke(cached.blob);
  // With the version in the URL the API answers `immutable`, so after the first load the
  // browser serves this from its HTTP cache, across reloads, without asking the server.
  const blob = apiFetch(url).then(async (res) =>
    res.ok ? URL.createObjectURL(await res.blob()) : null,
  );
  blobs.set(key, { url, blob });
  return blob;
}

function revoke(blob: Promise<string | null>): void {
  void blob.then((u) => {
    if (u !== null) URL.revokeObjectURL(u);
  });
}

/** Forget cached custom images (after an upload or delete) and redraw everything. */
export function invalidateAssets(kind?: AssetKind, id?: number): void {
  index = null;
  if (kind !== undefined && id !== undefined) {
    const key = `${kind}/${String(id)}`;
    const cached = blobs.get(key);
    if (cached !== undefined) revoke(cached.blob);
    blobs.delete(key);
  }
  version += 1;
  for (const l of listeners) l();
}

function useAssetVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}

/** Object URL of the custom image for this subject, or null when there is none (yet). */
export function useCustomImage(kind: AssetKind, id: number, enabled: boolean): string | null {
  const v = useAssetVersion();
  const [url, setUrl] = useState<{ key: string; url: string | null } | null>(null);
  const key = `${kind}/${String(id)}/${String(v)}`;
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadIndex()
      .then((ix) =>
        ix[kind].includes(id) ? loadBlob(kind, id, ix.versions[kind][String(id)]) : null,
      )
      .then((u) => {
        if (live) setUrl({ key, url: u });
      })
      .catch((e: unknown) => {
        if (!(e instanceof UnauthorizedError) && live) setUrl({ key, url: null });
      });
    return () => {
      live = false;
    };
  }, [kind, id, enabled, key]);
  return enabled && url?.key === key ? url.url : null;
}

/** The asset index, for the settings screen. */
export function useAssetIndex(): AssetIndex | null {
  const v = useAssetVersion();
  const [ix, setIx] = useState<{ v: number; ix: AssetIndex } | null>(null);
  useEffect(() => {
    let live = true;
    loadIndex()
      .then((x) => {
        if (live) setIx({ v, ix: x });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [v]);
  return ix?.ix ?? null;
}
