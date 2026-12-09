'use client';

import Link from 'next/link';
import { Zap, RefreshCw, Globe, Store, Package, ArrowRight, CheckCircle } from 'lucide-react';
import { PoweredByFooter } from '@/components/PoweredByFooter';




export default function AboutDirectoryClient() {
  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900">
      {/* Hero Section */}
      <div className="bg-white dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700">
        <div className="container mx-auto px-4 py-12 md:py-16">
          <div className="max-w-4xl mx-auto text-center">
            <h1 className="text-4xl md:text-5xl font-bold text-neutral-900 dark:text-white mb-6">
              How this directory stays useful and current
            </h1>
            
            <p className="text-xl text-neutral-600 dark:text-neutral-400 mb-8">
              Listings begin with public business information and improve as owners claim,
              correct, and enrich them.
            </p>

            <Link
              href="/directory"
              className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-semibold"
            >
              Browse Directory
              <ArrowRight className="w-5 h-5" />
            </Link>
          </div>
        </div>
      </div>

      {/* How the directory works */}
      <div className="container mx-auto px-4 py-16">
        <div className="max-w-6xl mx-auto">
          {/* One listing, three surfaces */}
          <div className="mb-20">
            <div className="text-center mb-12">
              <h2 className="text-3xl font-bold text-neutral-900 dark:text-white mb-4">
                One listing, three surfaces
              </h2>
              <p className="text-lg text-neutral-600 dark:text-neutral-400">
                Your business information stays connected across the places shoppers look
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-8">
              {/* Directory */}
              <div className="bg-white dark:bg-neutral-800 rounded-xl p-6 border border-neutral-200 dark:border-neutral-700">
                <div className="w-12 h-12 bg-green-100 dark:bg-green-900/30 rounded-lg flex items-center justify-center mb-4">
                  <Globe className="w-6 h-6 text-green-600 dark:text-green-400" />
                </div>
                <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">
                  1. This Directory
                </h3>
                <p className="text-neutral-600 dark:text-neutral-400">
                  Your business appears in category, location, and store-type listings — free, and discoverable to new customers
                </p>
              </div>

              {/* Google */}
              <div className="bg-white dark:bg-neutral-800 rounded-xl p-6 border border-neutral-200 dark:border-neutral-700">
                <div className="w-12 h-12 bg-purple-100 dark:bg-purple-900/30 rounded-lg flex items-center justify-center mb-4">
                  <Package className="w-6 h-6 text-purple-600 dark:text-purple-400" />
                </div>
                <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">
                  2. Google
                </h3>
                <p className="text-neutral-600 dark:text-neutral-400">
                  Add Google visibility and your products show up in local Search, Shopping, and Maps
                </p>
              </div>

              {/* Storefront */}
              <div className="bg-white dark:bg-neutral-800 rounded-xl p-6 border border-neutral-200 dark:border-neutral-700">
                <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/30 rounded-lg flex items-center justify-center mb-4">
                  <Store className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                </div>
                <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">
                  3. Your Storefront
                </h3>
                <p className="text-neutral-600 dark:text-neutral-400">
                  Add a branded storefront and shoppers can browse your full catalog on VisibleShelf
                </p>
              </div>
            </div>
          </div>

          {/* How It Works */}
          <div className="mb-20">
            <div className="text-center mb-12">
              <h2 className="text-3xl font-bold text-neutral-900 dark:text-white mb-4">
                How It Works
              </h2>
              <p className="text-lg text-neutral-600 dark:text-neutral-400">
                A clear path from public record to accurate local listing
              </p>
            </div>

            <div className="space-y-6">
              {/* Step 1 */}
              <div className="flex gap-4 items-start bg-white dark:bg-neutral-800 rounded-xl p-6 border border-neutral-200 dark:border-neutral-700">
                <div className="flex-shrink-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold">
                  1
                </div>
                <div>
                  <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">
                    We seed the directory
                  </h3>
                  <p className="text-neutral-600 dark:text-neutral-400">
                    We list local businesses from public information. No signup, no data entry, no action required.
                  </p>
                </div>
              </div>

              {/* Step 2 */}
              <div className="flex gap-4 items-start bg-white dark:bg-neutral-800 rounded-xl p-6 border border-neutral-200 dark:border-neutral-700">
                <div className="flex-shrink-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold">
                  2
                </div>
                <div>
                  <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">
                    You claim your listing
                  </h3>
                  <p className="text-neutral-600 dark:text-neutral-400">
                    Claiming is free and usually takes only a few minutes. Confirm your name, address, and phone — then showcase up to five products.
                  </p>
                </div>
              </div>

              {/* Step 3 */}
              <div className="flex gap-4 items-start bg-white dark:bg-neutral-800 rounded-xl p-6 border border-neutral-200 dark:border-neutral-700">
                <div className="flex-shrink-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold">
                  3
                </div>
                <div>
                  <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">
                    The platform enriches it
                  </h3>
                  <p className="text-neutral-600 dark:text-neutral-400">
                    The platform fills gaps, assigns categories, and prepares your discovery surfaces — directory, Google, and storefront.
                  </p>
                </div>
              </div>

              {/* Step 4 */}
              <div className="flex gap-4 items-start bg-white dark:bg-neutral-800 rounded-xl p-6 border border-neutral-200 dark:border-neutral-700">
                <div className="flex-shrink-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold">
                  4
                </div>
                <div>
                  <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">
                    Shoppers discover you
                  </h3>
                  <p className="text-neutral-600 dark:text-neutral-400">
                    Customers browse by category, location, or store type — and find businesses they didn't know existed.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Why it stays useful */}
          <div className="mb-20">
            <div className="text-center mb-12">
              <h2 className="text-3xl font-bold text-neutral-900 dark:text-white mb-4">
                Why it stays useful
              </h2>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="flex gap-3 items-start">
                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-400 flex-shrink-0 mt-1" />
                <div>
                  <h3 className="font-semibold text-neutral-900 dark:text-white mb-1">
                    Less manual upkeep
                  </h3>
                  <p className="text-neutral-600 dark:text-neutral-400 text-sm">
                    Listings start from public information, then improve as owners claim and update them.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-400 flex-shrink-0 mt-1" />
                <div>
                  <h3 className="font-semibold text-neutral-900 dark:text-white mb-1">
                    Always Current
                  </h3>
                  <p className="text-neutral-600 dark:text-neutral-400 text-sm">
                    Connected updates help keep business and product information current.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-400 flex-shrink-0 mt-1" />
                <div>
                  <h3 className="font-semibold text-neutral-900 dark:text-white mb-1">
                    Built for maintenance
                  </h3>
                  <p className="text-neutral-600 dark:text-neutral-400 text-sm">
                    The platform helps organize categories and keep listing information easier to maintain.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-400 flex-shrink-0 mt-1" />
                <div>
                  <h3 className="font-semibold text-neutral-900 dark:text-white mb-1">
                    Grows Organically
                  </h3>
                  <p className="text-neutral-600 dark:text-neutral-400 text-sm">
                    More stores = more products = richer directory. Network effects built-in.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-400 flex-shrink-0 mt-1" />
                <div>
                  <h3 className="font-semibold text-neutral-900 dark:text-white mb-1">
                    Multiple ways to discover
                  </h3>
                  <p className="text-neutral-600 dark:text-neutral-400 text-sm">
                    Browse by product category, location, or store type. Several ways to find what you need.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-400 flex-shrink-0 mt-1" />
                <div>
                  <h3 className="font-semibold text-neutral-900 dark:text-white mb-1">
                    A consistent experience
                  </h3>
                  <p className="text-neutral-600 dark:text-neutral-400 text-sm">
                    Categories stay consistent across the directory, storefront, and dashboard.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* The Result */}
          <div className="bg-blue-50 dark:bg-blue-900/20 rounded-2xl p-8 md:p-12 text-center border border-blue-200 dark:border-blue-800">
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-800 rounded-full text-sm font-semibold mb-6">
              <Zap className="w-4 h-4 text-yellow-500" />
              The Result
            </div>
            
            <h2 className="text-3xl font-bold text-neutral-900 dark:text-white mb-4">
              A directory that keeps improving
            </h2>
            
            <p className="text-lg text-neutral-600 dark:text-neutral-400 mb-8 max-w-2xl mx-auto">
              This is not a static list. It becomes more accurate and more useful as merchants claim listings, update details, and connect their catalogs.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link
                href="/directory"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-semibold"
              >
                Explore the Directory
                <ArrowRight className="w-5 h-5" />
              </Link>
              
              <Link
                href="/"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors font-semibold border border-neutral-200 dark:border-neutral-700"
              >
                Learn More
              </Link>
            </div>
          </div>
        </div>
      </div>

      
                        {/* Platform Branding Footer */}
                        <PoweredByFooter />
    </div>
  );
}
