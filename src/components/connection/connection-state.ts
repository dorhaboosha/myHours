"use client";

import { useSyncExternalStore } from "react";

// Whether the app can reach the server (spec 12): the device is
// offline, or a request to the server failed and none has worked since. Not
// navigator.onLine alone, which only says a network is connected (Wi-Fi without internet
// counts as online).

export type ConnectionState = "connected" | "offline" | "serverUnreachable";

// Set when a request failed or the device went offline; cleared only by a load from the
// server that worked (the notice stays until then).
let unconfirmed = false;
const listeners = new Set<() => void>();

/** Called after a request: whether it reached the server. */
export function reportRequest(ok: boolean) {
  if (unconfirmed === !ok) return;
  unconfirmed = !ok;
  for (const listener of listeners) listener();
}

/** For useSyncExternalStore. */
export function subscribeToConnection(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function connectionState(): ConnectionState {
  if (!navigator.onLine) return "offline";
  return unconfirmed ? "serverUnreachable" : "connected";
}

/** The server render assumes a connection; the browser corrects it after hydration. */
const connectedOnServer = (): ConnectionState => "connected";

export function useConnectionState(): ConnectionState {
  return useSyncExternalStore(subscribeToConnection, connectionState, connectedOnServer);
}

/** Whether changes can be saved now: buttons that add, edit or delete are off otherwise. */
export function useCanSave(): boolean {
  return useConnectionState() === "connected";
}
