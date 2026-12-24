import { STATES } from "@atelier/domain";

export const ADDRESS_FIELDS = [
  { name: "name", label: "Full name", auto: "name" },
  { name: "phone", label: "Mobile number", auto: "tel", type: "tel" },
  { name: "line1", label: "House and street", auto: "address-line1" },
  { name: "line2", label: "Area or landmark, if any", auto: "address-line2" },
  { name: "city", label: "City", auto: "address-level2", half: true },
  { name: "pin", label: "PIN code", auto: "postal-code", half: true, mode: "numeric" },
] as const;

export type AddressErrors = Partial<Record<(typeof ADDRESS_FIELDS)[number]["name"] | "state", string>>;

export function AddressFields({
  errors,
  prefix = "address",
  only,
}: {
  errors: AddressErrors;
  prefix?: string;
  only?: string[];
}) {
  const problem = (name: keyof AddressErrors) => (
    <span id={`${prefix}-${name}-error`} className="mt-1 block text-sm text-alert empty:hidden">
      {errors[name]}
    </span>
  );
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-4">
      {ADDRESS_FIELDS.filter((f) => !only || only.includes(f.name)).map((f) => (
        <div key={f.name} className={"half" in f ? "" : "col-span-2"}>
          <label htmlFor={`${prefix}-${f.name}`} className="text-[0.9375rem] font-medium">
            {f.label}
          </label>
          <input
            id={`${prefix}-${f.name}`}
            name={f.name}
            type={"type" in f ? f.type : "text"}
            inputMode={"mode" in f ? f.mode : undefined}
            autoComplete={f.auto}
            className="field mt-1"
            aria-invalid={errors[f.name] ? true : undefined}
            aria-describedby={errors[f.name] ? `${prefix}-${f.name}-error` : undefined}
          />
          {problem(f.name)}
        </div>
      ))}
      <div className={only ? "hidden" : "col-span-2"}>
        <label htmlFor={`${prefix}-state`} className="text-[0.9375rem] font-medium">
          State
        </label>
        <select
          id={`${prefix}-state`}
          name="state"
          autoComplete="address-level1"
          defaultValue=""
          className="field mt-1 [&>option]:bg-raised"
          aria-invalid={errors.state ? true : undefined}
          aria-describedby={errors.state ? `${prefix}-state-error` : undefined}
        >
          <option value="">Choose</option>
          {Object.entries(STATES).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
        {problem("state")}
      </div>
    </div>
  );
}
