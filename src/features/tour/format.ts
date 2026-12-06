/** 18_500_000 -> "KES 18.5M", 950_000 -> "KES 950K" */
export function formatKes(amount: number): string {
  if (amount >= 1_000_000) {
    const millions = amount / 1_000_000;
    const text = Number.isInteger(millions)
      ? millions.toFixed(0)
      : millions.toFixed(1);
    return `KES ${text}M`;
  }
  if (amount >= 1_000) {
    return `KES ${Math.round(amount / 1_000)}K`;
  }
  return `KES ${amount}`;
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/*
 * Capture times are local times without a time zone
 * ("2026-12-06T16:10:00"), so they are formatted by hand: the same
 * text on the server and in every buyer's browser.
 */

/** "2026-12-05" -> "5 Dec 2026" */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-12-06T16:10:00" -> "4:10 pm" */
export function formatTime(iso: string): string {
  const match = /T(\d{2}):(\d{2})/.exec(iso);
  if (!match) return "";
  const hours = Number(match[1]);
  const suffix = hours >= 12 ? "pm" : "am";
  return `${hours % 12 || 12}:${match[2]} ${suffix}`;
}

/** "2026-12-06T16:10:00" -> "6 Dec 2026, 4:10 pm" */
export function formatTakenAt(iso: string | null): string | null {
  if (!iso) return null;
  const time = formatTime(iso);
  return time ? `${formatDate(iso)}, ${time}` : formatDate(iso);
}

/** True when the number is still the placeholder. */
export function isPlaceholderPhone(phone: string): boolean {
  return !/^\d{9,15}$/.test(phone);
}
