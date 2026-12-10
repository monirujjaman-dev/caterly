import { Field } from '../../ui/primitives';
import type { TermsDraft } from './termsModel';

/* The commercial-terms fields shared by "New agreement" and "Change terms" (§3.8). */

export function TermsFields({ value, onChange, error }: { value: TermsDraft; onChange: (t: TermsDraft) => void; error?: string | undefined }) {
  const set = (patch: Partial<TermsDraft>) => { onChange({ ...value, ...patch }); };
  return (
    <>
      <fieldset className="segmented segmented--stack">
        <legend className="field__label">Payment model</legend>
        <label><input type="radio" name="model" checked={value.paymentModel === 'CompanyFunded'} onChange={() => { set({ paymentModel: 'CompanyFunded' }); }} /> Company-funded: the company pays the whole meal</label>
        <label><input type="radio" name="model" checked={value.paymentModel === 'SharedAllowance'} onChange={() => { set({ paymentModel: 'SharedAllowance' }); }} /> Shared allowance: the company pays an allowance, the employee the rest</label>
        <label><input type="radio" name="model" checked={value.paymentModel === 'EmployeeFunded'} onChange={() => { set({ paymentModel: 'EmployeeFunded' }); }} /> Employee-funded: the employee pays the whole meal</label>
      </fieldset>
      {value.paymentModel === 'SharedAllowance' && (
        <div className="inline-fields">
          <Field label="Allowance type">
            {(a) => (
              <select {...a} className="input" value={value.allowanceKind} onChange={(e) => { set({ allowanceKind: e.target.value as TermsDraft['allowanceKind'] }); }}>
                <option value="fixed">Fixed amount per meal</option>
                <option value="percent">Percentage of the meal price</option>
              </select>
            )}
          </Field>
          <Field label={value.allowanceKind === 'fixed' ? 'Company allowance per meal (BDT)' : 'Company share (%)'} error={error}>
            {(a) => <input {...a} className="input input--short num" inputMode="decimal" value={value.allowance} onChange={(e) => { set({ allowance: e.target.value }); }} />}
          </Field>
        </div>
      )}
      <div className="inline-fields">
        <Field label="Billing frequency">
          {(a) => (
            <select {...a} className="input" value={value.billingFrequency} onChange={(e) => { set({ billingFrequency: e.target.value as TermsDraft['billingFrequency'] }); }}>
              <option>Monthly</option><option>Weekly</option><option>Daily</option>
            </select>
          )}
        </Field>
        <Field label="Billing basis" hint="Finalized quantity is the recommended default (CMD-045).">
          {(a) => (
            <select {...a} className="input" value={value.billingBasis} onChange={(e) => { set({ billingBasis: e.target.value as TermsDraft['billingBasis'] }); }}>
              <option value="FinalizedQuantity">Finalized quantity</option>
              <option value="DeliveredQuantity">Delivered quantity</option>
            </select>
          )}
        </Field>
      </div>
    </>
  );
}
