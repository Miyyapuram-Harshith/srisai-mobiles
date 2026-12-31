import { useEffect, useState, type FormEvent } from 'react';
import { LockKeyhole, Plus, RefreshCw, TicketPercent } from 'lucide-react';
import { api, ApiClientError, timeoutSignal } from '../lib/api-client';
import type { Coupon, CouponKind } from '../coupons';
import './CouponManager.css';

const endpoint = '/api/admin/coupons';
const money = (n: number) => '₹' + n.toLocaleString('en-IN');
const expiry = (seconds: number) => new Date(seconds * 1000).toLocaleString('en-IN', {
  dateStyle: 'medium', timeStyle: 'short'
});

function offer(c: Coupon) {
  if (c.kind === 'shipping') return 'Free shipping';
  if (c.kind === 'fixed') return money(c.value) + ' off';
  return c.value + '% off' + (c.cap ? ' up to ' + money(c.cap) : '');
}

export function CouponManager() {
  const [rows, setRows] = useState<Coupon[] | null>(null);
  const [busy, setBusy] = useState(true);
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<CouponKind>('percent');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now() / 1000);

  async function refresh(change?: object) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (change) {
        const {code} = await api.post<{code:string}>(endpoint, change, {signal:timeoutSignal(15000)});
        setEditing(false);
        setMessage(code + ' saved.');
      }
      const list = await api.get<Coupon[]>(endpoint, {signal:timeoutSignal(15000)});
      setRows(list);
      setNow(Date.now() / 1000);
    } catch (err) {
      if (err instanceof ApiClientError && [400,409].includes(err.status)) {
        setError(err.message);
      } else {
        setRows(null);
        setError('Could not load coupons. Verify your super admin access, then retry.');
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => setNow(Date.now() / 1000), 15000);
    return () => clearInterval(timer);
  }, []);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const expires_at = Math.floor(new Date(String(fields.get('expiry'))).getTime() / 1000);
    const seconds = expires_at - Date.now() / 1000;
    if (!(seconds > 0 && seconds <= 366 * 86400)) {
      setError('Choose a future expiry within 366 days.');
      return;
    }
    void refresh({ action: 'create', code: fields.get('code'), kind, expires_at,
      value: Number(fields.get('amount')), minimum: Number(fields.get('minimum')),
      cap: Number(fields.get('cap')), max_uses: Number(fields.get('uses')) });
  }

  if (!rows) return <section className="coupon-panel coupon-lock">
    <LockKeyhole size={24} />
    <h2>Super admin verification</h2>
    <p role="status">{busy ? 'Checking access…' : error}</p>
    {!busy && <div className="coupon-actions">
      <a className="premium-btn btn-primary" href={endpoint + '?verify=1'} target="_blank" rel="noopener noreferrer">Verify access</a>
      <button className="premium-btn btn-secondary" onClick={() => refresh()}>Retry</button>
    </div>}
  </section>;

  return <section className="coupon-panel">
    <header className="coupon-heading">
      <div><h2>Coupon codes</h2><p>Manage discounts for in-stock purchases. One code per order.</p></div>
      <div className="coupon-actions">
        <button className="premium-btn btn-secondary" disabled={busy} onClick={() => refresh()}><RefreshCw size={16}/> Refresh</button>
        {!editing && <button className="premium-btn btn-primary" disabled={busy} onClick={() => {
          setEditing(true); setKind('percent'); setError(''); setMessage('');
        }}><Plus size={17}/> New coupon</button>}
      </div>
    </header>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {editing && <form onSubmit={create} className="coupon-box">
      <h3><TicketPercent size={20}/> Create a coupon</h3>
      <div className="coupon-fields">
        <label>Coupon code<input name="code" required minLength={4} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_\-]{3,31}"
          title="4–32 letters, digits, underscores or hyphens, starting with a letter or digit" autoCapitalize="characters" placeholder="e.g. SAVE250" /></label>
        <label>Discount type<select value={kind} onChange={e => setKind(e.target.value as CouponKind)}>
          <option value="percent">Percentage</option><option value="fixed">Fixed amount</option><option value="shipping">Free shipping</option>
        </select></label>
        {kind !== 'shipping' && <label key={kind}>{kind === 'percent' ? 'Discount (%)' : 'Discount (₹)'}
          <input type="number" name="amount" required min={1} max={kind === 'percent' ? 99 : 1000000} inputMode="numeric"/></label>}
        {kind === 'percent' && <label>Maximum discount (₹)<input type="number" name="cap" min={1} max={1000000} placeholder="No cap" inputMode="numeric"/></label>}
        <label>Minimum cart (₹)<input type="number" name="minimum" min={0} max={10000000} defaultValue={0} required inputMode="numeric"/></label>
        <label>Total uses<input type="number" name="uses" required min={1} max={100000} inputMode="numeric"/></label>
        <label>Expires (local time)<input type="datetime-local" required name="expiry"/></label>
      </div>
      <p>Starts immediately. You can pause a code, but its terms are permanent. Usage limits apply across all customers.</p>
      <div className="coupon-actions">
        <button disabled={busy} className="premium-btn btn-primary">Create coupon</button>
        <button type="button" disabled={busy} className="premium-btn btn-secondary" onClick={() => {setEditing(false); setError('');}}>Cancel</button>
      </div>
    </form>}
    <div className="coupon-box" aria-busy={busy}>
      <h3>All coupons ({rows.length})</h3>
      {!rows.length && <p>No codes issued yet.</p>}
      {rows.map(c => {
        const status = c.expires_at <= now ? 'Expired' : c.used >= c.max_uses ? 'Used up' : c.enabled ? 'Active' : 'Paused';
        const action = c.enabled ? 'Pause' : 'Resume';
        return <article key={c.code} className="coupon-row">
          <div><strong>{c.code}</strong><p>{offer(c)}</p></div>
          <div>{c.minimum ? 'Min. ' + money(c.minimum) : 'No minimum'}<p>Expires {expiry(c.expires_at)}</p></div>
          <div>{c.used} / {c.max_uses} used<progress aria-label={c.code + ' uses'} value={c.used} max={c.max_uses}/></div>
          <div className="coupon-actions">
            <span className="coupon-status" data-active={status === 'Active'}>{status}</span>
            {(status === 'Active' || status === 'Paused') &&
              <button className="premium-btn btn-secondary" disabled={busy} aria-label={action + ' ' + c.code}
                onClick={() => refresh({action:'setEnabled',code:c.code,enabled:!c.enabled,revision:c.revision})}>{action}</button>}
          </div>
        </article>;
      })}
    </div>
  </section>;
}
