'use client';

/**
 * CommerceFAQ — objection-handling FAQ for the commerce surfaces
 * (merchant-comm pivot, Phase 1). Every answer is claim-verified:
 * no stats, no fee percentages, no invented adoption numbers — the
 * "85% completion" class of claims stays out until sourced (0.9 audit).
 */
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/Accordion';

const FAQ_ITEMS = [
  {
    question: 'Do I have to replace my register?',
    answer:
      'No. Visible Shelf connects to the register you already run — Clover, Square, and NRS are supported — and syncs your catalog from it. Your register stays the fulfillment point.',
  },
  {
    question: 'Does the platform take a commission on my sales?',
    answer:
      'No commission on in-store sales. Shoppers pay a deposit or pay in full online, then pick up at your counter — the sale is yours.',
  },
  {
    question: 'Can shoppers reserve with a deposit instead of paying in full?',
    answer:
      'Yes. On Get Sales and above, checkout supports deposits or full payment — you choose which options to offer, and deposit terms (percentage, minimums) are yours to set.',
  },
  {
    question: 'What happens to my catalog if I switch POS systems?',
    answer:
      'Your catalog lives on the platform, not inside any one register. Reconnect the new register and re-map items — your storefront, photos, and product pages stay put.',
  },
  {
    question: 'How do shoppers order for pickup?',
    answer:
      'From your storefront — they browse, pay a deposit or pay in full, and get a QR code for counter pickup. You see the order on your dashboard and fulfill from the register as usual.',
  },
];

interface CommerceFAQProps {
  className?: string;
}

export default function CommerceFAQ({ className = '' }: CommerceFAQProps) {
  return (
    <section className={className} aria-label="Commerce questions">
      <h2 className="text-lg font-semibold text-slate-900">Selling online, without the marketplace</h2>
      <div className="mt-3">
        <Accordion type="single" collapsible>
          {FAQ_ITEMS.map((item, i) => (
            <AccordionItem key={item.question} value={`faq-${i}`}>
              <AccordionTrigger className="text-left text-sm text-slate-900">
                {item.question}
              </AccordionTrigger>
              <AccordionContent className="text-slate-600">
                {item.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
