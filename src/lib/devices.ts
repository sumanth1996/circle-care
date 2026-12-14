// Sprint 49, CC-431: a rough, privacy-friendly description of the device behind a session: the browser's name and
// whether it's a phone, a tablet or a computer. It reads the user-agent header once when the session starts; the
// header itself is never stored, and neither is an IP address or a location.

export type DeviceClass = "phone" | "tablet" | "computer";
export interface DeviceInfo { browser: string; device: DeviceClass }

const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/CriOS\/|Chrome\//, "Chrome"],
  [/Safari\//, "Safari"],
];

/** The browser and device class for a user-agent string. Anything unknown is "Browser" on a "computer". */
export function describeDevice(ua?: string | null): DeviceInfo {
  const s = (ua ?? "").slice(0, 512);
  const browser = BROWSERS.find(([re]) => re.test(s))?.[1] ?? "Browser";
  const device: DeviceClass = /iPad|Tablet|Android(?!.*Mobile)/i.test(s) ? "tablet" : /Mobi|iPhone|iPod|Android/i.test(s) ? "phone" : "computer";
  return { browser, device };
}

export const DEVICE_LABEL: Record<DeviceClass, string> = { phone: "Phone", tablet: "Tablet", computer: "Computer" };
