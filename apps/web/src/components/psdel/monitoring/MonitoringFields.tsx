"use client";

import { useId, type ChangeEvent } from "react";
import { FormField } from "@/components/ui/FormField";
import type { Option } from "@/lib/psdel-monitoring-api";

export function Choice({ label, value, options, onChange, placeholder = "Todos", required, disabled }: {
  label: string; value: string; options: Option[]; onChange: (value: string) => void;
  placeholder?: string; required?: boolean; disabled?: boolean;
}) {
  const id = useId();
  return <div className="field">
    <label className="field-label" htmlFor={id}>{label}{required ? " *" : ""}</label>
    <select id={id} className="field-control" value={value} onChange={(event) => onChange(event.target.value)} required={required} disabled={disabled}>
      <option value="">{placeholder}</option>
      {options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
    </select>
  </div>;
}

function groupedMoney(value: string) {
  const [whole, fraction] = value.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : grouped + "." + fraction;
}

export function MoneyField({ label, name, value, onChange, required }: {
  label: string; name: string; value: string; onChange: (value: string) => void; required?: boolean;
}) {
  function update(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const raw = input.value.replaceAll(",", "");
    if (!/^\d{0,14}(?:\.\d{0,2})?$/.test(raw)) return;
    const meaningful = input.value.slice(0, input.selectionStart ?? input.value.length).replaceAll(",", "").length;
    const formatted = groupedMoney(raw);
    let caret = 0;
    let digits = 0;
    while (caret < formatted.length && digits < meaningful) {
      if (formatted[caret] !== ",") digits++;
      caret++;
    }
    // Reposition after React restores the formatted controlled value.
    requestAnimationFrame(() => {
      if (document.activeElement === input) input.setSelectionRange(caret, caret);
    });
    onChange(raw.startsWith(".") ? "0" + raw : raw);
  }

  return <FormField name={name} label={label} type="text" inputMode="decimal" required={required}
    pattern="[0-9]{1,3}(,[0-9]{3})*(\.[0-9]{1,2})?" value={groupedMoney(value)} onChange={update} />;
}

export function FilterField({ label, value, onChange, type = "search", options }: {
  label: string; value: string; onChange: (value: string) => void; type?: "search" | "date"; options?: string[];
}) {
  const id = useId();
  return <div className="field">
    <label className="field-label" htmlFor={id}>{label}</label>
    <input className="field-control" id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} list={options ? `${id}-options` : undefined} />
    {options ? <datalist id={`${id}-options`}>{options.map((option) => <option key={option} value={option} />)}</datalist> : null}
  </div>;
}
