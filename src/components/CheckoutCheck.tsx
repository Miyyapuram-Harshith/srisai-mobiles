import { useEffect, useRef, useState } from 'react';
import { api, timeoutSignal } from '../lib/api-client';

type Widget = {
  render(el:HTMLElement, options:Record<string,unknown>):string;
  remove(id:string):void;
};
let script:Promise<Widget> | undefined;
function loadWidget() {
  if (!script) script = new Promise<Widget>((resolve,reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    tag.onload = () => {
      const widget = (window as Window & {turnstile?:Widget}).turnstile;
      if (widget) resolve(widget);
      else { script = undefined; reject(new Error('Verification unavailable')); }
    };
    tag.onerror = () => { script = undefined; reject(new Error('Verification unavailable')); };
    document.head.append(tag);
  });
  return script;
}

export function CheckoutCheck({onToken, onSandbox}:{onSandbox:(enabled:boolean)=>void; onToken:(token:string|null)=>void}) {
  const node = useRef<HTMLDivElement>(null);
  const [failed,setFailed] = useState(false);
  const [attempt,retry] = useState(0);
  useEffect(() => {
    let disposed = false;
    let remove: (()=>void) | undefined;
    const fail = () => {
      if (!disposed) { onToken(null); onSandbox(false); setFailed(true); }
    };
    onToken(null);
    api.get<{siteKey:string|null; sandboxEnabled:boolean}>('/api/checkout-config',{signal:timeoutSignal(8000)})
      .then(async ({siteKey, sandboxEnabled}) => {
        if (disposed) return;
        onSandbox(sandboxEnabled === true);
        if (siteKey === null) return onToken('');
        const widget = await loadWidget();
        if (disposed || !node.current) return;
        const id = widget.render(node.current, {
          sitekey:siteKey, action:'checkout', size:'flexible',
          callback:(value:string)=>{if (!disposed) onToken(value);},
          'expired-callback':()=>{if (!disposed) onToken(null);},
          'error-callback':fail
        });
        remove = () => widget.remove(id);
      }).catch(fail);
    return () => { disposed = true; remove?.(); };
  },[onToken,onSandbox,attempt]);
  return failed ? <button type="button" onClick={()=>{setFailed(false);retry(n=>n+1);}}>Retry checkout verification</button>
    : <div ref={node} />;
}
