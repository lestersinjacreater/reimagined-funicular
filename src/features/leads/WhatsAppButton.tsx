"use client";

import type { Stop, Tour } from "@/features/tour/model";
import { isPlaceholderPhone } from "@/features/tour/format";

type Props = { tour: Tour; stop: Stop; onTap?: () => void };

/**
 * Optional: opens WhatsApp with the property and the current room
 * filled in. Only shown when the tour has a real number.
 */
export function WhatsAppButton({ tour, stop, onTap }: Props) {
  if (isPlaceholderPhone(tour.whatsapp)) return null;
  const greeting = tour.agentName ? `Hi ${tour.agentName}, ` : "Hi, ";
  const message =
    `${greeting}I'm viewing the tour of ${tour.title} (ref ${tour.slug}). ` +
    `I have a question about the ${stop.name.toLowerCase()}.`;
  const href = `https://wa.me/${tour.whatsapp}?text=${encodeURIComponent(message)}`;

  return (
    <a className="cta" href={href} target="_blank" rel="noopener noreferrer" onClick={onTap}>
      <ChatIcon />
      Ask about this room
    </a>
  );
}

function ChatIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z" />
    </svg>
  );
}
