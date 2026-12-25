import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const LAN_PORT = 7911;

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function lanLocalIp(): Promise<string> {
  if (!isTauri()) return "127.0.0.1";
  return invoke<string>("lan_local_ip");
}

export async function lanHostStart(port = LAN_PORT): Promise<void> {
  await invoke("lan_host_start", { port });
}

export async function lanJoin(ip: string, port = LAN_PORT): Promise<void> {
  await invoke("lan_join", { ip, port });
}

export async function lanSend(payload: unknown): Promise<void> {
  await invoke("lan_send", { payload: JSON.stringify(payload) });
}

export async function lanDisconnect(): Promise<void> {
  if (!isTauri()) return;
  await invoke("lan_disconnect");
}

export async function onLanMessage(handler: (payload: string) => void): Promise<UnlistenFn> {
  return listen<string>("lan-message", (event) => handler(event.payload));
}

export async function onLanStatus(handler: (payload: string) => void): Promise<UnlistenFn> {
  return listen<string>("lan-status", (event) => handler(event.payload));
}
