'use client';

/**
 * CapabilityMatrixModal — the demoted "what exactly do I get" comparison
 * table (merchant-comm pivot, Phase 1). Driven entirely by
 * CAPABILITY_MATRIX + MERCHANT_PACKAGES + PACKAGE_SLOT_COUNTS — every ✓ /
 * add-on cell is witness-verified against prd tier bags.
 */
import { Check, Minus, Plus } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import {
  CAPABILITY_MATRIX,
  PACKAGE_SLOT_COUNTS,
  MERCHANT_PACKAGES,
  type MatrixCell,
} from '@/lib/tiers/public-pricing';

interface CapabilityMatrixModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function Cell({ value }: { value: MatrixCell }) {
  if (value === 'yes') {
    return <Check className="mx-auto h-4 w-4 text-teal-600" aria-label="Included" />;
  }
  if (value === 'addon') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
        <Plus className="h-3 w-3" aria-hidden="true" />
        add-on
      </span>
    );
  }
  return <Minus className="mx-auto h-4 w-4 text-slate-300" aria-label="Not included" />;
}

export default function CapabilityMatrixModal({ isOpen, onClose }: CapabilityMatrixModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Compare packages"
      description="Every capability, every package — included features, add-ons, and what's not available."
      size="xl"
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="py-2 pr-3 font-semibold text-slate-900">Capability</th>
              {MERCHANT_PACKAGES.map((p) => (
                <th key={p.key} className="px-2 py-2 text-center font-semibold text-slate-900">
                  <div>{p.displayName}</div>
                  <div className="text-xs font-normal text-slate-500">{p.priceLabel}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CAPABILITY_MATRIX.map((row) => (
              <tr key={row.label} className="border-b border-slate-100 transition-colors hover:bg-slate-50">
                <td className="py-2.5 pr-3 text-slate-700">
                  {row.label}
                  {row.label === 'Product slots' && (
                    <div className="text-xs text-slate-400">per package below</div>
                  )}
                </td>
                {MERCHANT_PACKAGES.map((p) => (
                  <td key={p.key} className="px-2 py-2.5 text-center">
                    {row.label === 'Product slots' ? (
                      <span className="text-sm font-medium text-slate-800">
                        {PACKAGE_SLOT_COUNTS[p.key].toLocaleString()}
                      </span>
                    ) : (
                      <Cell value={row.cells[p.key]} />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Add-ons are purchased à-la-carte on top of your package — no plan change needed.
      </p>
    </Modal>
  );
}
