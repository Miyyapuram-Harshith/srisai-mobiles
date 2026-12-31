export interface PaymentConfig {
  CASHFREE_MODE?: string;
  CASHFREE_TEST_ENABLED?: string;
  CASHFREE_APP_ID?: string;
  CASHFREE_SECRET_KEY?: string;
}

export function sandboxEnabled(env: PaymentConfig): boolean {
  return env.CASHFREE_MODE === 'sandbox' && env.CASHFREE_TEST_ENABLED === 'true'
    && Boolean(env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY);
}
