export type CouponKind = 'percent' | 'fixed' | 'shipping';

export interface Coupon {
  code: string;
  kind: CouponKind;
  value: number;
  minimum: number;
  cap: number;
  max_uses: number;
  starts_at: number;
  expires_at: number;
  enabled: number;
  used: number;
  revision: number;
}

export interface CouponQuote {
  code: string;
  subtotal: number;
  discount: number;
  freeShipping: boolean;
}
