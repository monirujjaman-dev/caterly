import type { Allowance, PaymentModel, ServiceAgreement } from '../../api/types';
import { parseMoney } from '../../lib/format';

/* Form model for commercial terms; the server validates and decides. */

export interface TermsDraft {
  paymentModel: PaymentModel;
  allowanceKind: 'fixed' | 'percent';
  allowance: string;
  billingFrequency: ServiceAgreement['billingFrequency'];
  billingBasis: ServiceAgreement['billingBasis'];
}

export const emptyTerms: TermsDraft = { paymentModel: 'SharedAllowance', allowanceKind: 'fixed', allowance: '', billingFrequency: 'Monthly', billingBasis: 'FinalizedQuantity' };

export function termsPayload(t: TermsDraft): { paymentModel: PaymentModel; allowance?: Allowance | undefined; billingFrequency: TermsDraft['billingFrequency']; billingBasis: TermsDraft['billingBasis'] } {
  let allowance: Allowance | undefined;
  if (t.paymentModel === 'SharedAllowance') {
    allowance = t.allowanceKind === 'fixed' ? { kind: 'fixed', amount: parseMoney(t.allowance) ?? -1 } : { kind: 'percent', percent: Number(t.allowance) || -1 };
  }
  return { paymentModel: t.paymentModel, allowance, billingFrequency: t.billingFrequency, billingBasis: t.billingBasis };
}
