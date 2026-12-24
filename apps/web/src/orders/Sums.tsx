import { formatPaise, type Totals } from "@atelier/domain";

type Line = { id: string; label: string; detail?: string; amount: number };

export function Sums({
  lines,
  sums,
  coupon,
  taxKnown = true,
}: {
  lines: Line[];
  sums: Totals;
  coupon: string | null;
  taxKnown?: boolean;
}) {
  const { cgst, sgst, igst } = sums.tax;
  const row = (id: string, label: string, amount: number, detail?: string) => (
    <tr key={id} className="border-t border-line align-top">
      <th scope="row" className="py-1.5 pr-4 text-left font-normal">
        {label}
        {detail ? <span className="text-soft"> {detail}</span> : null}
      </th>
      <td className="py-1.5 text-right">{formatPaise(amount)}</td>
    </tr>
  );
  return (
    <table className="tabular mt-5 w-full text-[0.9375rem]">
      <caption className="sr-only">Price</caption>
      <tbody>{lines.map((l) => row(l.id, l.label, l.amount, l.detail))}</tbody>
      <tbody>
        {sums.discount ? row("discount", "Coupon", -sums.discount, coupon ?? undefined) : null}
        {sums.delivery ? row("delivery", "Delivery", sums.delivery) : null}
      </tbody>
      <tfoot>
        <tr className="border-t border-ink">
          <th scope="row" className="pt-3 text-left font-normal">
            Total
          </th>
          <td className="display pt-2 text-right text-3xl">{formatPaise(sums.total)}</td>
        </tr>
        <tr className="text-sm text-soft">
          <td colSpan={2} className="pt-1 text-right">
            {!taxKnown
              ? "GST of 18% is included"
              : igst
                ? `Includes IGST 18%: ${formatPaise(igst)}`
                : `Includes CGST 9%: ${formatPaise(cgst)} and SGST 9%: ${formatPaise(sgst)}`}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
