import { Monitor, Smartphone, Tablet } from 'lucide-react';

/** The device's shape, from its system: phones and tablets read differently from computers. */
const ICON_BY_SYSTEM: Readonly<Record<string, typeof Monitor>> = {
  Android: Smartphone,
  iOS: Smartphone,
  iPadOS: Tablet,
};

export function DeviceIcon({ system }: { system: string | null }) {
  const Icon = ICON_BY_SYSTEM[system ?? ''] ?? Monitor;
  return <Icon aria-hidden="true" size={20} className="mt-0.5 shrink-0 text-brand" />;
}
