"use client";

import { useState } from "react";
import type { Tour } from "@/features/tour/model";
import { formatDate, formatKes } from "@/features/tour/format";
import { SourceTag } from "./SourceTag";

/** Price and key facts up front, details one tap away. */
export function FactsPanel({ tour }: { tour: Tour }) {
  const [open, setOpen] = useState(false);

  // Nothing to show: no price and no facts.
  if (tour.priceKes === null && tour.facts.length === 0) return null;

  return (
    <aside className={open ? "facts is-open" : "facts"}>
      <button
        type="button"
        className="facts__chip"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="facts__price">
          {tour.priceKes === null ? "Details" : formatKes(tour.priceKes)}
        </span>
        <span className="facts__area">{tour.area}</span>
        <span className="facts__more" aria-hidden="true">
          {open ? "−" : "+"}
        </span>
      </button>

      {open && (
        <div className="facts__body">
          <dl>
            {tour.facts.map((fact) => (
              <div key={fact.label} className="facts__row">
                <dt>{fact.label}</dt>
                <dd>
                  {fact.value}
                  <SourceTag source={fact.source} />
                </dd>
              </div>
            ))}
          </dl>
          <p className="facts__proof">
            {tour.capturedOn
              ? `Photographed on site on ${formatDate(tour.capturedOn)}`
              : "Photographed on site"}
            {tour.agentName ? ` for ${tour.agentName}.` : "."} Each fact
            says where it came from.
          </p>
        </div>
      )}
    </aside>
  );
}
