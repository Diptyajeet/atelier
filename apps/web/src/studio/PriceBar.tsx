"use client";

import Link from "next/link";
import { useMemo } from "react";
import { formatPaise, quote } from "@atelier/domain";
import { SaveDialog } from "./SaveDialog";
import { StudioActor } from "./StudioProvider";

export function PriceBar() {
  const { design, catalog } = StudioActor.useSelector((s) => s.context);
  const room = StudioActor.useSelector((s) => s.context.room);
  const price = useMemo(() => quote(design, catalog), [design, catalog]);
  return (
    <div className="shrink-0 border-t border-line px-5 py-3 md:px-8 md:py-5">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-end justify-between gap-4">
          <span>
            <span className="display tabular block text-[1.75rem] leading-none md:text-4xl">
              {formatPaise(price.total)}
            </span>
            <span className="mt-1.5 block text-sm text-soft">With GST. About {price.days} working days.</span>
          </span>
          <span className="link shrink-0 text-[0.9375rem]">
            <span className="group-open:hidden">Breakdown</span>
            <span className="hidden group-open:inline">Close</span>
          </span>
        </summary>
        <table className="tabular mt-4 block max-h-[32svh] w-full overflow-y-auto text-[0.9375rem]">
          <caption className="sr-only">Price breakdown</caption>
          <tbody className="table w-full">
            {price.lines.map((line) => (
              <tr key={line.id} className="border-t border-line">
                <th scope="row" className="py-1.5 pr-4 text-left font-normal">
                  {line.label}
                  {line.detail ? <span className="text-soft"> {line.detail}</span> : null}
                </th>
                <td className="py-1.5 text-right align-top">{formatPaise(line.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <SaveDialog />
        {room === "joining" ? null : room && room !== "owner" ? (
          <p className="grid place-items-center text-center text-sm text-balance text-soft">
            Only the owner can order.
          </p>
        ) : (
          <Link href="/checkout" className="btn btn-solid">
            Order
          </Link>
        )}
      </div>
    </div>
  );
}
