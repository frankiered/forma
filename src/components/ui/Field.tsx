import type { ComponentProps, ReactNode } from 'react';

interface Base { label: string; hint?: ReactNode; full?: boolean }
const Wrap = ({ label, hint, full, children }: Base & { children: ReactNode }) => (
  <label className={`field${full ? ' full' : ''}`}><span className="name">{label}</span>{hint && <span className="hint">{hint}</span>}{children}</label>
);
export const Field = ({ label, hint, full, ...rest }: Base & ComponentProps<'input'>) => <Wrap {...{ label, hint, full }}><input {...rest} /></Wrap>;
export const Area = ({ label, hint, full = true, ...rest }: Base & ComponentProps<'textarea'>) => <Wrap {...{ label, hint, full }}><textarea {...rest} /></Wrap>;
export const Select = ({ label, hint, full, options, ...rest }: Base & ComponentProps<'select'> & { options: readonly (readonly [string, string])[] }) => (
  <Wrap {...{ label, hint, full }}><select {...rest}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></Wrap>
);
export const Check = ({ children, ...rest }: ComponentProps<'input'>) => <label className="check"><input type="checkbox" {...rest} /><span>{children}</span></label>;

interface ChoiceProps<T extends string> { legend: string; hideLegend?: boolean; name: string; value: T; onChange: (value: T) => void; options: { value: T; label: string; spoken?: string; gone?: boolean }[] }
/** Pick one, shown as words in a line. */
export function Choice<T extends string>({ legend, hideLegend, name, value, onChange, options }: ChoiceProps<T>) {
  return (
    <fieldset>
      <legend className={hideLegend ? 'hidden' : 'small'}>{legend}</legend>
      <div className="choices">{options.map((o) => (
        <label key={o.value} className="choice">
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} aria-label={o.spoken} />
          <span className={o.gone ? 'gone' : undefined}>{o.label}</span>
        </label>
      ))}</div>
    </fieldset>
  );
}

/** The form's fields as text. */
export const readForm = (form: HTMLFormElement): Record<string, string> =>
  Object.fromEntries([...new FormData(form)].filter((pair): pair is [string, string] => typeof pair[1] === 'string').map(([k, v]) => [k, v.trim()]));
