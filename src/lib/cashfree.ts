import { api } from './api-client';

type Factory = (options: {mode:'sandbox'}) => {
  checkout(options: {paymentSessionId:string; redirectTarget:'_modal'}): Promise<unknown>
};

let attempt: {key:string; id:string} | undefined;
export async function testCheckout(input: object, verification = '') {
  const key = JSON.stringify(input);
  if (attempt?.key !== key) attempt = {key, id:crypto.randomUUID()};
  const {id} = attempt;
  const sdk = window as Window & {Cashfree?:Factory};
  if (!sdk.Cashfree) await new Promise<void>((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Cashfree could not load.'));
    document.head.append(script);
  });
  if (!sdk.Cashfree) throw new Error('Cashfree unavailable.');
  const {session} = await api.post<{session:string}>('/api/payments/create',{id,...input},
    { headers: verification ? { 'X-Turnstile-Token':verification } : {} });
  await sdk.Cashfree({mode:'sandbox'}).checkout({paymentSessionId:session,redirectTarget:'_modal'});
  const {paid} = await api.post<{paid:boolean}>('/api/payments/verify',{id});
  if (paid) attempt = undefined;
  return paid;
}
