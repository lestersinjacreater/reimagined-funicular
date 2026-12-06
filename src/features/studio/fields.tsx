"use client";

import { useEffect, useRef, useState } from "react";

type NumProps = {
  label: string;
  value: number;
  onChange: (value: number) => void;
  name?: string;
  step?: number;
  min?: number;
  max?: number;
  hideLabel?: boolean;
};

/**
 * A number box that lets you type freely ("-", "3.") and only
 * reports real numbers, without fighting the cursor.
 */
export function Num({ label, value, onChange, name, step = 0.1, min, max, hideLabel }: NumProps) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(String(value));
  }, [value]);

  const input = (
    <input
      type="number"
      name={name}
      aria-label={hideLabel ? label : undefined}
      step={step}
      min={min}
      max={max}
      value={text}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        setText(String(value));
      }}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v)) onChange(v);
      }}
    />
  );
  if (hideLabel) return input;
  return (
    <label className="field">
      <span>{label}</span>
      {input}
    </label>
  );
}

type TextProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  name?: string;
  maxLength?: number;
  placeholder?: string;
  multiline?: boolean;
  type?: "text" | "tel";
};

export function TextField({ label, value, onChange, name, maxLength, placeholder, multiline, type = "text" }: TextProps) {
  return (
    <label className="field">
      <span>{label}</span>
      {multiline ? (
        <textarea name={name} value={value} maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input type={type} name={name} value={value} maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}
