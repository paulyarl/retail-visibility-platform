'use client';

/**
 * CommerceFAQ — objection-handling FAQ for the commerce surfaces
 * (merchant-comm pivot, Phase 1). Every answer is claim-verified against
 * implemented behavior — unsourced stats and invented adoption numbers stay
 * out until sourced (0.9 audit).
 */
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/Accordion';

const FAQ_ITEMS = [
  {
    question: 'Do I need a separate e-commerce site?',
    answer:
      'No. Get Sales adds checkout to the VisibleShelf storefront and product catalog you already control, so shoppers can act where they find your products.',
  },
  {
    question: 'Does VisibleShelf take a commission on my sales?',
    answer:
      'No marketplace commission on in-store sales. If a deposit order is abandoned and forfeited, the current split is 80% retailer compensation and 20% platform fee.',
  },
  {
    question: 'Can shoppers reserve with a deposit instead of paying in full?',
    answer:
      'Yes. Get Sales supports deposits, full online payment, or both. You choose which options to offer, and deposit terms such as percentage, minimum, and maximum are yours to set.',
  },
  {
    question: 'Can I offer delivery or shipping?',
    answer:
      'Yes, when you enable them. Pickup is the core local flow; delivery and shipping can be configured with your own instructions, fees, and availability.',
  },
  {
    question: 'Where do I see and fulfill orders?',
    answer:
      'Orders appear in your merchant dashboard with customer details, items, payment state, fulfillment method, and status together. Staff can review, fulfill, refund, or archive orders there.',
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
