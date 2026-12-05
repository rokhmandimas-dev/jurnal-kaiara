import { useId, type ReactNode } from 'react';

interface BaseProps {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
}

function Wrap({ label, error, hint, required, className = '', id, children }: BaseProps & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
        {required && <span className="text-clay-500"> *</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && (
        <p className="mt-1 text-xs font-semibold text-clay-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({
  value,
  onChange,
  placeholder,
  type = 'text',
  list,
  maxLength = 200,
  ...base
}: BaseProps & {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: 'text' | 'date' | 'time' | 'month' | 'datetime-local';
  list?: string;
  maxLength?: number;
}) {
  const id = useId();
  return (
    <Wrap {...base} id={id}>
      <input
        id={id}
        type={type}
        className={`input ${base.error ? 'border-bordo-300' : ''}`}
        value={value}
        placeholder={placeholder}
        list={list}
        maxLength={type === 'text' ? maxLength : undefined}
        aria-invalid={!!base.error}
        onChange={(e) => onChange(e.target.value)}
      />
    </Wrap>
  );
}

/** Input angka desimal yang menerima koma atau titik (keyboard Android Indonesia). */
export function DecimalField({
  value,
  onChange,
  unit,
  placeholder,
  ...base
}: BaseProps & { value: string; onChange: (v: string) => void; unit?: string; placeholder?: string }) {
  const id = useId();
  return (
    <Wrap {...base} id={id}>
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className={`input ${unit ? 'pr-12' : ''} ${base.error ? 'border-bordo-300' : ''}`}
          value={value}
          placeholder={placeholder}
          aria-invalid={!!base.error}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
        />
        {unit && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">{unit}</span>}
      </div>
    </Wrap>
  );
}

export function SelectField({
  value,
  onChange,
  options,
  placeholder,
  ...base
}: BaseProps & {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[] | string[];
  placeholder?: string;
}) {
  const id = useId();
  const opts = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  return (
    <Wrap {...base} id={id}>
      <select id={id} className="input appearance-none" value={value} onChange={(e) => onChange(e.target.value)}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {opts.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Wrap>
  );
}

export function TextAreaField({
  value,
  onChange,
  placeholder,
  rows = 3,
  maxLength = 2000,
  ...base
}: BaseProps & { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; maxLength?: number }) {
  const id = useId();
  return (
    <Wrap {...base} id={id}>
      <textarea
        id={id}
        className={`input resize-y ${base.error ? 'border-bordo-300' : ''}`}
        rows={rows}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </Wrap>
  );
}

/** Pilihan cepat berbentuk chip (mis. respons anak). */
export function ChipSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const active = value === o;
          return (
            <button
              key={o}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(active ? '' : o)}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors ${
                active ? 'border-gold-400 bg-gold-400 text-on-gold' : 'border-sand-200 bg-paper text-ink/80 hover:border-gold-300'
              }`}
            >
              {o}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
