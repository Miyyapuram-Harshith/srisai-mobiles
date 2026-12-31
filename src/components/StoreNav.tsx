import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, GitCompare, Headphones, Heart, MapPin, Package, Repeat2, Smartphone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import './StoreNav.css';

type Link = [label: string, destination: string];
type Group = [title: string, links: Link[]];

function choices(values: string[], prefix: string): Link[] {
  return [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b)).map(value => [
    value.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()), prefix + encodeURIComponent(value)
  ]);
}

export function StoreNav({ closeDrawer }: { closeDrawer?: () => void }) {
  const { devices, accessories, comparisonList, wishlist, currentRoute, storeSettings } = useApp();
  const [open, setOpen] = useState<number | null>(null);
  const nav = useRef<HTMLElement>(null);
  const id = useId();
  const mobile = !!closeDrawer;
  const page = currentRoute.split('?')[0];
  const exchange = new URLSearchParams(currentRoute.split('?')[1]).get('offers')?.toLowerCase() === 'exchange';
  const phones = devices.map(d => d.brand);
  const picked = (ids: string[]): Link[] => devices.filter(d => ids.includes(d.id))
    .map(d => [d.brand + ' ' + d.modelName, 'product/' + d.id]);
  const saved: Link[] = [...picked(wishlist)];
  accessories.filter(a => wishlist.includes(a.id)).forEach(a => saved.push([a.name, 'accessories?id=' + encodeURIComponent(a.id)]));
  const items: { label: string; icon: typeof Heart; active: boolean; groups: Group[]; count?: number }[] = [
    { label: 'Mobiles Store', icon: Smartphone, active: ['home','filter'].includes(page) && !exchange, groups: [
      ['Shop mobiles', [['All mobiles','filter?all=1'], ['Brand new','filter?type=brand_new'], ['Pre-owned','filter?type=used'], ['Open box','filter?type=open_box']]],
      ['By brand', choices(phones, 'filter?brand=')]
    ] },
    { label: 'Accessories Store', icon: Headphones, active: page.startsWith('accessories'), groups: [
      ['Shop accessories', [['All accessories','accessories?all=1'], ...choices(accessories.map(a => a.category), 'accessories?category=')]],
      ['By brand', choices(accessories.map(a => a.brand), 'accessories?brand=')]
    ] },
    { label: 'Compare Devices', icon: GitCompare, active: page === 'compare', count: comparisonList.length, groups: [
      ['Compare', [['Compare devices','compare'], ['Browse phones','filter?all=1']]],
      ['Selected phones', picked(comparisonList)]
    ] },
    { label: 'Exchange Offers', icon: Repeat2, active: exchange, groups: [
      ['Exchange', [['View exchange offers','filter?offers=Exchange'], ['Ask about a trade-in','contact']]],
      ['By brand', choices(phones.filter(b => ['Apple','Samsung'].includes(b)), 'filter?offers=Exchange&brand=')]
    ] },
    { label: 'Wishlist', icon: Heart, active: page === 'wishlist', count: wishlist.length, groups: [
      ['Wishlist', [['View wishlist','wishlist'], ['Explore mobiles','filter?all=1']]],
      ['Saved items', saved.slice(0,6)]
    ] },
    { label: 'My Orders & Tracking', icon: Package, active: ['orders','my-orders'].includes(page), groups: [
      ['Orders', [['My orders','orders'], ['Track an order','orders?track=1'], ['Order support','contact']]]
    ] },
    { label: 'Contact Us', icon: MapPin, active: page === 'contact', groups: [
      ['Visit or call', [['Store details & hours','contact'], ['Call the store','tel:' + storeSettings.storePhone], ['Open directions','https://maps.app.goo.gl/oXeGVnZbnvHN6pNV6']]]
    ] }
  ];

  useEffect(() => {
    if (open === null) return;
    const outside = (event: Event) => {
      if (!nav.current?.contains(event.target as Node)) setOpen(null);
    };
    // Safari can leave keyboard focus outside a clicked button.
    const escape = (event: KeyboardEvent) => {
      if (mobile || event.key !== 'Escape') return;
      document.getElementById(id + '-button-' + open)?.focus();
      setOpen(null);
    };
    document.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open, mobile, id]);

  useEffect(() => setOpen(null), [currentRoute]);

  return <nav ref={nav} className={mobile ? 'store-nav store-nav-mobile' : 'store-nav sub-header-nav'}
    aria-label="Store sections">
    {items.map(({ label, groups, active, count, icon: Icon }, index) => {
      const expanded = open === index;
      const panel = id + '-panel-' + index;
      const visible = groups.filter(([, links]) => links.length);
      return <div className="store-section" key={label}>
        <button type="button" id={id + '-button-' + index} aria-expanded={expanded}
          aria-controls={expanded ? panel : undefined} aria-current={active ? 'page' : undefined}
          onClick={() => setOpen(expanded ? null : index)}>
          {mobile && <Icon size={18} />}
          {label}
          {!!count && <small>{count}</small>}
          <ChevronDown size={15} className="store-chevron" />
        </button>
        {expanded && <div id={panel} className="store-links">
          {visible.map(([title, links]) => <section key={title}>
            <h3>{title}</h3>
            {links.map(([text, to]) => <a key={to} href={/^(https:|tel:)/.test(to) ? to : '#' + to}
              onClick={event => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                if (!/^(https:|tel:)/.test(to)) window.scrollTo(0,0);
                if (location.hash === '#' + to) window.dispatchEvent(new HashChangeEvent('hashchange'));
                setOpen(null);
                closeDrawer?.();
              }}>{text}<ArrowUpRight size={15} /></a>)}
          </section>)}
        </div>}
      </div>;
    })}
  </nav>;
}
