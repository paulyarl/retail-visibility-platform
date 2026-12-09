'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card } from '@mantine/core';
import { Button } from '@mantine/core';
import PublicFooter from '@/components/PublicFooter';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';
import Image from 'next/image';


const faqs = [
  {
    category: "About the Platform",
    questions: [
      {
        question: "What is VisibleShelf?",
        answer:
          "VisibleShelf helps physical retailers make the products already on their shelves easier to find online. You can start with a free listing, connect inventory when you are ready, and use one catalog across your storefront, the directory, and eligible Google surfaces — all pointing shoppers back to pickup or purchase at your store."
      },
      {
        question: "I'm a small retailer with no tech team. How can VisibleShelf help me compete?",
        answer:
          "The platform is designed for owners and small teams, not IT departments. Quick Start can create a starter catalog in minutes, scanning helps fill product details, and POS integrations can reduce repetitive inventory updates. You can begin small, correct details as you go, and add richer product visibility when you are ready."
      },
      {
        question: "How is VisibleShelf different from having a website or using my POS?",
        answer:
          "A website often goes stale, and a POS is built primarily for ringing up sales. VisibleShelf sits between them: it helps keep product information current, publishes it in shopper-friendly places, and connects discovery back to your physical store. Your website and POS still matter — this helps them work together."
      },
      {
        question: "Who is VisibleShelf designed for?",
        answer:
          "It is designed for independent retailers and small chains with real shelves, local customers, and limited time for manual web work. It is especially useful when shoppers would visit your store if only they could see what you carry before making the trip."
      },
      {
        question: "Why now, and what makes VisibleShelf different?",
        answer:
          "Modern POS integrations, structured product data, and local search have made this kind of connection practical for smaller retailers. VisibleShelf focuses on that specific job: turning in-store inventory into accurate online visibility without asking a small team to maintain several disconnected systems."
      },
      {
        question: "Why do I only see big chains when I search for products on Google Maps?",
        answer:
          "Large chains often have dedicated inventory feeds, while independent stores usually do not. When local inventory is not structured and connected, search engines have little information to show. VisibleShelf helps close that gap by preparing and syncing your product information where Google supports it, although final visibility always depends on Google eligibility and review."
      }
    ]
  },
  {
    category: "Subscription & Billing",
    questions: [
      {
        question: "What happens when my trial expires?",
        answer: "During your 14-day free trial, you can use the features included with the plan you chose at signup, within that plan's location and SKU limits. When the trial ends, choose a paid plan to keep editing and syncing. If you do not upgrade, the account moves into a limited read-only mode: your data and public pages stay online for at least 90 days, but adding or editing products and locations is paused until you subscribe."
      },
      {
        question: "What happens if my payment fails or my subscription expires?",
        answer: "If a payment fails, the account enters Past Due status and you will be prompted to update billing. Public pages and sync continue during a short grace period. If billing is not resolved, the account becomes read-only: your information is preserved, but editing and new sync work pause until payment is fixed."
      },
      {
        question: "What happens to my data if I cancel my subscription?",
        answer: "Your inventory, photos, and settings are preserved for at least 90 days after cancellation so you can reactivate without starting over. After that retention window, data may be permanently deleted according to the retention policy. You can contact support if you need help reactivating or exporting first."
      },
      {
        question: "Does Google sync stop if my subscription is past due?",
        answer: "Google sync continues during the short Past Due grace period. If the account later becomes frozen or canceled, new syncs pause. Existing public listings may remain online, and sync can resume when the subscription is active again."
      },
      {
        question: "Can I change my subscription plan?",
        answer: "Yes. You can upgrade or downgrade from the Subscription page. Upgrades take effect right away. Downgrades keep the current plan features until the next billing cycle."
      },
      {
        question: "What's included in the free trial?",
        answer: "The 14-day trial lets you try the feature set of the plan selected at signup with one location. You can import products, connect supported integrations, and prepare your storefront before choosing a paid plan. No credit card is required to start."
      }
    ]
  },
  {
    category: "Data & Privacy",
    questions: [
      {
        question: "Is my data safe during subscription issues?",
        answer: "Yes. Billing problems do not cause immediate deletion. Inventory, photos, and settings remain intact during Past Due or Canceled status, and data is preserved for at least 90 days after cancellation. You can reactivate without re-entering everything during that period."
      },
      {
        question: "What happens to my product landing pages if I can't pay?",
        answer: "Public pages remain live during the initial grace period. If billing remains unresolved and the account becomes read-only, pages can remain visible for a period of time, but product editing and new updates pause until the account is reactivated."
      },
      {
        question: "Can I export my data before canceling?",
        answer: "Yes. You can export inventory data as CSV and download photos in bulk from Settings. We recommend exporting a copy before canceling so you have your own backup."
      }
    ]
  },
  {
    category: "Features & Functionality",
    questions: [
      {
        question: "How do Google Sync, Storefront, and POS integration work together?",
        answer: "POS integration helps keep product information current, the storefront gives shoppers a browsable catalog, and Google sync shares eligible product information with Google surfaces. Together they reduce duplicate entry and help customers move from search to a confident store visit."
      },
      {
        question: "Is Clover and Square integration really included, or is it another paid app?",
        answer: "Clover and Square support is built into the platform rather than installed as a separate marketplace app. Availability depends on the plan you choose, but the connection flow is part of VisibleShelf and does not require another vendor just to link the systems."
      },
      {
        question: "What happens when I connect my POS?",
        answer: "After you authorize the connection, VisibleShelf imports supported product information and keeps the fields covered by that integration in sync. That reduces manual copying between your POS, storefront, and Google-connected catalog."
      },
      {
        question: "What is Quick Start and when should I use it?",
        answer: "Quick Start helps you create a starter catalog in minutes instead of entering every product by hand. The generated items are editable drafts, so you can correct details, remove what does not fit, and enrich important products before relying on the catalog publicly."
      },
      {
        question: "How does product scanning help day to day?",
        answer: "Scanning a barcode can pull in useful product details such as photos, descriptions, specifications, nutrition facts, and allergens when they are available. It is most helpful for the products you sell often or those that need richer detail."
      },
      {
        question: "How much time can Quick Start and scanning save?",
        answer: "The biggest savings come from avoiding one-by-one manual entry. Quick Start creates the first draft quickly, and scanning helps enrich priority products without building every description from scratch. The exact savings depend on catalog size and how much review you want to do."
      },
      {
        question: "Should I use Quick Start or scanning first?",
        answer: "Usually start with Quick Start to establish names, categories, and prices. Then scan the products that matter most so their photos and details are stronger. Quick Start gets the catalog started; scanning improves the parts shoppers are most likely to inspect."
      },
      {
        question: "What do I get with the storefront?",
        answer: "You get a mobile-friendly storefront with search, categories, product pages, maps, and shareable links. Customers can browse what you carry before visiting, and you can use the link in email, social posts, QR codes, or your own website."
      },
      {
        question: "What is the directory and how is it different from my storefront?",
        answer: "Your storefront is your own branded catalog. The directory is a shared local browsing surface where shoppers can compare nearby businesses by place and category. The two work together: the directory helps people discover you, and the storefront helps them understand what you offer."
      },
      {
        question: "How does multi-location propagation work for chains?",
        answer: "Multi-location tools let you prepare changes in one place and push approved updates to selected locations. Depending on the plan, that can include products, categories, hours, branding, and Google Business Profile settings while still leaving room for local differences."
      },
      {
        question: "What are Smart Business Hours and why do they matter?",
        answer: "Smart Business Hours support split shifts, multiple periods per day, special events, and temporary changes. Accurate hours help customers avoid wasted trips and help your public pages show the right open or closed state."
      },
      {
        question: "How do Smart Categories keep me in sync with Google?",
        answer: "VisibleShelf maps products and business categories toward Google-supported taxonomy where possible. If something drifts or needs attention, the platform surfaces the issue so you can correct it without manually studying Google's category system."
      },
      {
        question: "Can I manage inventory for multiple locations from one place?",
        answer: "Yes. Centralized inventory tools let you review stock across locations, make bulk updates, and spot low-stock issues without signing into separate systems for every store."
      },
      {
        question: "How does photo management work? Do I have to think about image sizes?",
        answer: "Upload the best photo you have and VisibleShelf handles web-ready storage, optimization, and reuse across supported surfaces. You do not need to manually create separate sizes for every placement."
      },
      {
        question: "What kind of analytics do I get?",
        answer: "Analytics focus on useful operating signals: which products and categories receive attention, which locations are active, and where shopper interest is coming from. The goal is to help you decide what to improve next, not bury you in charts."
      },
      {
        question: "Is this secure enough for my business data?",
        answer: "Yes. Access is role-based, sensitive data is encrypted in transit and at rest, and important changes can be logged for accountability. Staff access can be limited to the tools they need."
      },
      {
        question: "What are QR codes and how do they work?",
        answer: "QR codes link directly to product or storefront pages. You can print them for packaging, signs, flyers, or the store window; when customers scan one, they land on the relevant page with current product information. Higher tiers can provide higher-resolution codes for print."
      },
      {
        question: "What is Google SWIS (See What's In Store)?",
        answer: "See What's In Store is a Google surface that can show local product availability in Search and Maps. When eligible inventory is connected, shoppers searching nearby may see that your store carries the item before they visit."
      },
      {
        question: "How does Google Merchant Center integration work?",
        answer: "VisibleShelf can generate and sync a product feed to Google Merchant Center with product photos, prices, and availability where supported. Google still controls review, eligibility, and final display."
      },
      {
        question: "What's the difference between individual and chain pricing?",
        answer: "Individual-store plans are intended for single retailers and smaller groups of locations. Organization and chain arrangements are designed for larger multi-location operations and may use volume pricing, shared SKU pools, centralized controls, and organization-wide reporting."
      },
      {
        question: "Can I use my own branding?",
        answer: "Yes. Branding options depend on the plan. These can include logo display, custom colors, reduced platform branding, custom domains, and white-label storefront treatment for higher-tier or organization accounts."
      }
    ]
  },
  {
    category: "Technical",
    questions: [
      {
        question: "What image formats are supported?",
        answer: "JPG, PNG, WebP, and HEIC are supported. Images are optimized for web and mobile after upload. The maximum file size is 10MB per image, and high-quality source photos produce the best results."
      },
      {
        question: "How do I connect Google Merchant Center?",
        answer: "Open Settings, add your Google Merchant Center ID, and start the connection. VisibleShelf prepares the product feed and sync status is reported back in the platform. Google review and approval timing are controlled by Google."
      },
      {
        question: "Can I bulk upload inventory?",
        answer: "Yes. Use the CSV import tool on the Items page. You can download the template, fill in products, upload the file, and use ZIP upload for bulk photos. Large imports may take additional processing time."
      },
      {
        question: "Is there an API for custom integrations?",
        answer: "API access is available on plans that include advanced integrations. It can support custom inventory, accounting, or operational workflows, with webhooks for selected real-time events. Contact the team for current API documentation and access details."
      }
    ]
  },
  {
    category: "Support",
    questions: [
      {
        question: "How do I get help?",
        answer: "Use the support form for account, sync, billing, or technical questions. Most support messages receive a reply within 24 hours. Higher-touch plans may include priority support or a dedicated contact."
      },
      {
        question: "Can I get help setting up my account?",
        answer: "Yes. Managed setup can help with data entry, photos, descriptions, and ongoing catalog updates if you would rather focus on running the store. Contact the team to discuss scope and current pricing."
      },
      {
        question: "What if I need a custom solution?",
        answer: "Custom integrations, specialized workflows, and white-label needs can be discussed for advanced or organization accounts. Contact the team with the problem you are trying to solve, and we will help scope the right approach."
      }
    ]
  }
];

export default function FAQPage() {
  const { settings } = usePlatformSettings();
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);

  const toggleQuestion = (questionId: string) => {
    setOpenQuestion(openQuestion === questionId ? null : questionId);
  };

  return (
    <div className="vs-faq-page min-h-screen bg-white flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            {settings?.logoUrl ? (
              <Link href="/">
                <Image
                  src={settings.logoUrl}
                  alt={settings.platformName || 'Platform Logo'}
                  width={150}
                  height={40}
                  className="h-10 w-auto object-contain cursor-pointer"
                />
              </Link>
            ) : (
              <Link href="/">
                <div className="text-2xl font-bold text-neutral-900 cursor-pointer hover:text-primary-600 transition-colors">
                  {settings?.platformName || 'VisibleShelf'}
                </div>
              </Link>
            )}
            <div className="flex items-center gap-3">
              <Link href="/features">
                <button className="text-neutral-600 hover:text-neutral-900 text-sm font-medium">
                  Features
                </button>
              </Link>
              <a href="/auth/login">
                <button className="text-neutral-600 hover:text-neutral-900 text-sm font-medium">
                  Sign In
                </button>
              </a>
            </div>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="py-16 bg-gradient-to-br from-primary-50 via-white to-neutral-50">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="text-5xl font-bold text-neutral-900 mb-4">
            Frequently Asked Questions
          </h1>
          <p className="text-xl text-neutral-600">
            Clear answers about listings, inventory sync, plans, data, and support
          </p>
        </div>
      </section>

      {/* FAQ Content */}
      <section className="py-16 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          {faqs.map((category, categoryIndex) => (
            <div key={category.category} className="mb-12">
              <h2 className="text-2xl font-bold text-neutral-900 mb-6 pb-3 border-b-2 border-primary-600">
                {category.category}
              </h2>
              <div className="space-y-4">
                {category.questions.map((faq, questionIndex) => {
                  const questionId = `${categoryIndex}-${questionIndex}`;
                  const isOpen = openQuestion === questionId;

                  return (
                    <Card key={questionId} withBorder padding="lg" radius="md" className="border-2 border-neutral-200 hover:border-primary-300 transition-colors">
                      <button
                        onClick={() => toggleQuestion(questionId)}
                        className="w-full text-left"
                      >
                        <div className="cursor-pointer pb-4">
                          <div className="flex items-start justify-between gap-4">
                            <h3 className="text-lg font-semibold text-neutral-900 pr-8">
                              {faq.question}
                            </h3>
                            <div className={`flex-shrink-0 transform transition-transform ${isOpen ? 'rotate-180' : ''}`}>
                              <svg aria-hidden="true" className="w-6 h-6 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                              </svg>
                            </div>
                          </div>
                        </div>
                      </button>
                      {isOpen && (
                        <div className="pt-4 border-t border-neutral-200">
                          <p className="text-neutral-700 leading-relaxed">
                            {faq.answer}
                          </p>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-16 bg-primary-600">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl font-bold text-white mb-4">
            Still have questions?
          </h2>
          <p className="text-xl text-primary-100 mb-8">
            Tell us what you are trying to solve, and we will help you find the right next step.
          </p>
          <div className="flex items-center justify-center gap-4">
            <Link href="/contact">
              <button className="bg-white text-primary-600 px-8 py-3 rounded-lg font-semibold hover:bg-neutral-100 transition-colors">
                Contact support
              </button>
            </Link>
            <a href="/auth/signup">
              <button className="bg-transparent text-white border-2 border-white px-8 py-3 rounded-lg font-semibold hover:bg-white hover:text-primary-600 transition-colors">
                Start free trial
              </button>
            </a>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
