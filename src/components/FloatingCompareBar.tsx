import React from 'react';
import { useApp } from '../context/AppContext';
import { GitCompare, X, ArrowRight, Trash2 } from 'lucide-react';

export const FloatingCompareBar: React.FC = () => {
  const {
    comparisonList,
    devices,
    removeFromCompare,
    clearCompare,
    navigateTo,
    currentRoute,
    whatsAppSettings,
  } = useApp();

  // Hide on compare page itself, admin portal, or when no devices are selected
  if (
    comparisonList.length === 0 ||
    currentRoute === 'compare' ||
    currentRoute.startsWith('compare?') ||
    currentRoute.startsWith('admin')
  ) {
    return null;
  }

  const compareDevices = comparisonList
    .map(id => devices.find(d => d.id === id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));

  if (compareDevices.length === 0) return null;

  const isWhatsAppRight = !whatsAppSettings || whatsAppSettings.position === 'bottom-right';

  return (
    <aside
      aria-label="Active Device Comparison Bar"
      className={`floating-compare-bar glass animate-slide ${isWhatsAppRight ? 'wa-right' : 'wa-left'}`}
    >
      <div className="floating-compare-thumbs">
        {compareDevices.map(d => (
          <div key={d.id} className="floating-compare-thumb" title={`${d.brand} ${d.modelName}`}>
            <img src={d.images?.[0] || '/logo.jpg'} alt={d.modelName} />
            <button
              type="button"
              onClick={() => removeFromCompare(d.id)}
              aria-label={`Remove ${d.modelName} from compare`}
              className="floating-thumb-remove btn-compact"
            >
              <X size={10} />
            </button>
          </div>
        ))}
        {Array.from({ length: Math.max(0, 2 - compareDevices.length) }).map((_, i) => (
          <div key={`empty-${i}`} className="floating-compare-slot-hint" title="Select another phone">
            <span>+1</span>
          </div>
        ))}
      </div>

      <div className="floating-compare-actions">
        <button
          type="button"
          onClick={clearCompare}
          aria-label="Clear compare list"
          title="Clear comparison"
          className="floating-compare-clear btn-compact"
        >
          <Trash2 size={14} />
        </button>

        <button
          type="button"
          onClick={() => navigateTo('compare')}
          className="premium-btn btn-primary floating-compare-go btn-compact"
        >
          <GitCompare size={15} />
          <span>Compare ({compareDevices.length}/4)</span>
          <ArrowRight size={14} />
        </button>
      </div>
    </aside>
  );
};
