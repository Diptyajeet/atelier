import type { ReactNode } from "react";

export interface Bar {
  label: string;
  /** Shown under the bar, for some bars only. */
  tick?: string;
  value: number;
  text: string;
}

/** Bars over time. Each one can be reached by pointer and keyboard, and the same numbers are in a table. */
export function Columns({ title, note, bars }: { title: string; note: ReactNode; bars: Bar[] }) {
  const top = Math.max(...bars.map((b) => b.value), 1);
  return (
    <figure>
      <figcaption>
        <h2 className="font-medium">{title}</h2>
        <p className="text-[0.9375rem] text-soft">{note}</p>
      </figcaption>
      <div className="mt-12 flex h-44 items-stretch gap-0.5 border-b border-line" role="group" aria-label={title}>
        {bars.map((b, i) => (
          <div
            key={b.label}
            tabIndex={0}
            role="img"
            aria-label={`${b.label}: ${b.text}`}
            className="group relative flex flex-1 items-end justify-center outline-offset-0"
          >
            <span
              className="w-full max-w-7 rounded-t-[4px] bg-accent transition-colors group-hover:bg-ink group-focus-visible:bg-ink"
              style={{ height: `${(b.value / top) * 100}%` }}
            />
            <span
              aria-hidden
              className={`pointer-events-none absolute -top-10 z-10 hidden bg-ink px-2 py-1 text-sm whitespace-nowrap text-ground group-hover:block group-focus-visible:block ${i < 2 ? "left-0" : i > bars.length - 3 ? "right-0" : ""}`}
            >
              {b.label}: <span className="tabular font-medium">{b.text}</span>
            </span>
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1.5 flex gap-0.5 text-sm text-soft">
        {bars.map((b) => (
          <span key={b.label} className="flex flex-1 justify-center whitespace-nowrap">
            {b.tick}
          </span>
        ))}
      </div>
      <Numbers title={title} bars={bars} />
    </figure>
  );
}

/** Bars side by side with their names and values written out, so no table is needed. */
export function Rows({ bars, label }: { bars: Bar[]; label: string }) {
  const top = Math.max(...bars.map((b) => b.value), 1e-9);
  return (
    <ul aria-label={label}>
      {bars.map((b) => (
        <li key={b.label} className="grid grid-cols-[8.5rem_1fr_3.5rem] items-center gap-3 py-1.5 text-[0.9375rem]">
          <span>{b.label}</span>
          <span aria-hidden className="h-3">
            <span
              className="block h-full rounded-r-[4px] bg-accent"
              style={{ width: `${(b.value / top) * 100}%`, minWidth: 2 }}
            />
          </span>
          <span className="tabular text-right">{b.text}</span>
        </li>
      ))}
    </ul>
  );
}

function Numbers({ title, bars }: { title: string; bars: Bar[] }) {
  return (
    <details className="mt-3 text-[0.9375rem]">
      <summary className="inline-flex min-h-9 cursor-pointer items-center text-soft hover:text-ink">As a table</summary>
      <table className="mt-1 w-full max-w-sm">
        <caption className="sr-only">{title}</caption>
        <tbody>
          {bars.map((b) => (
            <tr key={b.label} className="border-t border-line">
              <th scope="row" className="py-1 text-left font-normal text-soft">
                {b.label}
              </th>
              <td className="tabular py-1 text-right">{b.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
