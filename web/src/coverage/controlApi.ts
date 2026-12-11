import type { AcquisitionControl, ControlUpdate } from "@retro-puck/api/control";
import { apiFetch } from "../auth";

export type { AcquisitionControl, ControlUpdate } from "@retro-puck/api/control";

export async function fetchControl(signal?: AbortSignal): Promise<AcquisitionControl> {
  const res = await apiFetch("/api/acquisition/control", { signal });
  if (!res.ok) throw new Error(`controls request failed: ${String(res.status)}`);
  return (await res.json()) as AcquisitionControl;
}

export async function updateControl(update: ControlUpdate): Promise<AcquisitionControl> {
  const res = await apiFetch("/api/acquisition/control", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(update),
  });
  if (!res.ok) throw new Error(`saving controls failed: ${String(res.status)}`);
  return (await res.json()) as AcquisitionControl;
}
