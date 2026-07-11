"use client";

import { useId } from "react";

/** Small shared controls styled after the reference panels + DESIGN.md. */

export function Section(props: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}): JSX.Element {
  return (
    <section className="border-b border-white/10 px-4 py-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-white/60">{props.title}</h3>
        {props.right}
      </div>
      {props.children}
    </section>
  );
}

export function SliderRow(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: string;
  onChange: (v: number) => void;
}): JSX.Element {
  const id = useId();
  return (
    <div className="flex items-center gap-2 py-1">
      <label htmlFor={id} className="w-14 shrink-0 text-[11px] text-white/55">
        {props.label}
      </label>
      <input
        id={id}
        type="range"
        className="min-w-0 flex-1"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-white/45">
        {props.display ?? props.value}
      </span>
    </div>
  );
}

export function ColorRow(props: {
  label: string;
  enabled?: boolean;
  onToggle?: (on: boolean) => void;
  color: string;
  onColor: (hex: string) => void;
  children?: React.ReactNode;
}): JSX.Element {
  return (
    <div className="flex items-center gap-2 py-1">
      {props.onToggle ? (
        <button
          type="button"
          onClick={() => props.onToggle?.(!(props.enabled ?? false))}
          className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border text-[11px] leading-none ${
            props.enabled ? "border-white bg-white text-black" : "border-white/30 text-transparent"
          }`}
          aria-pressed={props.enabled}
          aria-label={`${props.label} 사용`}
        >
          ✓
        </button>
      ) : null}
      <span className="w-12 shrink-0 text-[11px] text-white/55">{props.label}</span>
      <input
        type="color"
        value={props.color.slice(0, 7)}
        onChange={(e) => props.onColor(e.target.value)}
        aria-label={`${props.label} 색상`}
      />
      {props.children}
    </div>
  );
}

export function SegButtons<T extends string>(props: {
  value: T;
  options: Array<{ value: T; label: React.ReactNode; title?: string }>;
  onChange: (v: T) => void;
  size?: "sm" | "md";
}): JSX.Element {
  return (
    <div className="inline-flex overflow-hidden rounded-lg border border-white/15">
      {props.options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          title={opt.title}
          onClick={() => props.onChange(opt.value)}
          className={`${props.size === "md" ? "px-3 py-1.5 text-[13px]" : "px-2.5 py-1 text-[11px]"} ${
            props.value === opt.value ? "bg-white text-black" : "bg-transparent text-white/70 hover:bg-white/10"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function PillButton(props: {
  onClick?: () => void;
  children: React.ReactNode;
  variant?: "primary" | "outline" | "dark";
  disabled?: boolean;
  className?: string;
}): JSX.Element {
  const variant = props.variant ?? "outline";
  const styles =
    variant === "primary"
      ? "bg-accent text-white hover:brightness-110"
      : variant === "dark"
        ? "bg-white/10 text-white hover:bg-white/15"
        : "border border-white/25 text-white hover:bg-white/10";
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className={`rounded-pill px-4 py-1.5 text-[13px] transition disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${props.className ?? ""}`}
    >
      {props.children}
    </button>
  );
}

export function IconButton(props: {
  title: string;
  onClick?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <button
      type="button"
      title={props.title}
      aria-label={props.title}
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex h-6 w-6 items-center justify-center rounded text-[12px] text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-30"
    >
      {props.children}
    </button>
  );
}

export function CheckboxRow(props: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}): JSX.Element {
  return (
    <label className="flex cursor-pointer items-center gap-2 py-1 text-[12px] text-white/75">
      <span
        className={`flex h-[16px] w-[16px] items-center justify-center rounded border text-[10px] leading-none ${
          props.checked ? "border-white bg-white text-black" : "border-white/30 text-transparent"
        }`}
      >
        ✓
      </span>
      <input
        type="checkbox"
        className="sr-only"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      {props.label}
    </label>
  );
}
