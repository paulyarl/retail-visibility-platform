import type { Metadata } from 'next';
import Link from 'next/link';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import WhySections from '@/components/features/why/WhySections';

export const metadata: Metadata = {
  title: 'Why VisibleShelf',
  description:
    'Why local retail visibility is hard, why the position is difficult to copy, and what guides the platform: the four barriers, network effects, and the middle-market gap.',
  openGraph: {
    title: 'Why VisibleShelf',
    description:
      'Why local retail visibility is hard, why the position is difficult to copy, and what guides the platform.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Why VisibleShelf',
    description:
      'Why local retail visibility is hard, why the position is difficult to copy, and what guides the platform.',
    images: ['/opengraph-image'],
  },
};

export default function WhyVisibleShelfPage() {
  return (
    <div className="vs-why-page min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicChromeHeader />
      <main className="flex-1">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
              <Link href="/features" className="font-medium text-blue-700 hover:text-blue-800 hover:underline">
                Features
              </Link>
              <span aria-hidden="true" className="mx-2">/</span>
              <span className="text-neutral-900">Why VisibleShelf</span>
            </nav>
          </div>
        </div>

        <section className="border-b-2 border-neutral-900 bg-white py-16">
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <h1 className="text-balance text-5xl font-bold tracking-tight text-neutral-900 sm:text-6xl">
                Why local retail visibility is hard
              </h1>
              <p className="mt-5 text-xl text-neutral-600">
                The barriers local stores face, why this position is difficult to copy, and what guides the platform.
              </p>
            </div>
          </div>
        </section>

        <WhySections />

        <section className="py-12 bg-neutral-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-xl font-bold text-neutral-900 mb-4">Keep exploring</h2>
            <ul className="space-y-2 text-blue-700">
              <li><Link className="hover:underline" href="/place/about">How the platform works</Link></li>
              <li><Link className="hover:underline" href="/directory">Browse the directory</Link></li>
              <li><Link className="hover:underline" href="/features">Features overview</Link></li>
            </ul>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
