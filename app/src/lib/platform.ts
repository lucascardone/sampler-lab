// Which system the desktop app runs on. Only for wording and for controls that exist on one
// system: call it from the desktop UI, not the phone's (an iPad also says "Macintosh").

export function isMacUA(ua: string): boolean {
  return ua.includes("Macintosh");
}

export const isMac = typeof navigator !== "undefined" && isMacUA(navigator.userAgent ?? "");
