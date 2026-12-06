"use client";

import { useState } from "react";
import type { Stop, Tour } from "@/features/tour/model";
import { isPlaceholderPhone } from "@/features/tour/format";
import { track } from "@/features/analytics/track";

type Props = { tour: Tour; stop: Stop };

/** Opens WhatsApp with the property and the current room filled in. */
export function WhatsAppButton({ tour, stop }: Props) {
  const [notice, setNotice] = useState<string | null>(null);
  const placeholder = isPlaceholderPhone(tour.whatsapp);

  const message =
    `Hi ${tour.agentName}, I'm viewing the 360 tour of ` +
    `${tour.title} (ref ${tour.slug}). ` +
    `I have a question about the ${stop.name.toLowerCase()}.`;
  const href =
    `https://wa.me/${tour.whatsapp}` +
    `?text=${encodeURIComponent(message)}`;

  return (
    <>
      <a
        className="cta"
        href={placeholder ? "#" : href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => {
          if (placeholder) {
            event.preventDefault();
            setNotice("Add the agent's WhatsApp number in demo-tour.ts");
            window.setTimeout(() => setNotice(null), 3200);
            return;
          }
          track(tour.slug, "whatsapp_click", { stop: stop.id });
        }}
      >
        <ChatIcon />
        Ask about this room
      </a>
      {notice && (
        <p className="toast" role="status">
          {notice}
        </p>
      )}
    </>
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
