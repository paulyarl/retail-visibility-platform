"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { ShelfShader } from "./ShelfShader";
import { usePlatformSettings } from "@/contexts/PlatformSettingsContext";
import Image from "next/image";

// The H1 sets the subject — products. Every beat below is a predicate on that
// same subject, carried by pronouns ("they", "them"), so the rotation reads as
// one sentence unfolding rather than five unrelated headlines. The earlier
// version switched subjects on beats 1–3 (page, "it", inventory), which is
// what made it feel jumpy against a governing subject.
const CAPABILITIES = [
  "Find the page that shows them.",
  "Claim it, and they're yours.",
  "Connect them in minutes.",
  "Put them on the map.",
  "On your own website.",
  "On Google.",
];

const BASE_TEXT = "Make your products visible.";

export function LandingHero({ businessCount }: { businessCount?: number }) {
  const { settings } = usePlatformSettings();
  const logoUrl = settings?.logoUrl || null;
  const [animatedSuffix, setAnimatedSuffix] = useState<string>("");
  const typingStateRef = useRef({
    suggestionIndex: 0,
    charIndex: 0,
    deleting: false,
    running: true,
  });
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    typingStateRef.current.running = true;
    const typeSpeed = 70;
    const deleteSpeed = 40;
    const pauseAtEnd = 1400;
    const pauseBetween = 500;

    function schedule(fn: () => void, delay: number) {
      const id = window.setTimeout(fn, delay);
      timersRef.current.push(id);
    }

    function clearTimers() {
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
    }

    function step() {
      if (!typingStateRef.current.running) return;

      const state = typingStateRef.current;
      const current = CAPABILITIES[state.suggestionIndex % CAPABILITIES.length] || "";

      if (!state.deleting) {
        const nextIndex = state.charIndex + 1;
        const next = current.slice(0, nextIndex);
        setAnimatedSuffix(next);
        state.charIndex = nextIndex;
        if (nextIndex >= current.length) {
          schedule(() => {
            state.deleting = true;
            step();
          }, pauseAtEnd);
        } else {
          schedule(step, typeSpeed);
        }
      } else {
        const nextIndex = Math.max(0, state.charIndex - 1);
        const next = current.slice(0, nextIndex);
        setAnimatedSuffix(next);
        state.charIndex = nextIndex;
        if (nextIndex <= 0) {
          state.deleting = false;
          state.suggestionIndex = (state.suggestionIndex + 1) % CAPABILITIES.length;
          schedule(step, pauseBetween);
        } else {
          schedule(step, deleteSpeed);
        }
      }
    }

    clearTimers();
    schedule(step, 600);
    return () => {
      typingStateRef.current.running = false;
      clearTimers();
    };
  }, []);

  const scrollToContent = () => {
    const el = document.getElementById("landing-content");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <section
      className="relative w-full"
      style={{ height: "100vh", minHeight: "600px", background: "var(--vs-paper)" }}
      aria-label="VisibleShelf landing hero"
    >
      {/* Shader background */}
      <ShelfShader
        className="absolute inset-0"
        style={{ zIndex: 1 }}
      />

      {/* Dark overlay gradient for text readability */}
      <div
        className="absolute inset-0"
        style={{
          zIndex: 2,
          background:
            "radial-gradient(ellipse at center, rgba(10,10,15,0.2) 0%, rgba(10,10,15,0.55) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Rounded transparent navbar */}
      <nav
        className="absolute top-4 z-20"
        style={{ width: "calc(100% - 2rem)", maxWidth: "900px" }}
      >
        <div
          className="flex items-center justify-between rounded-2xl border border-white/10 shadow-lg"
          style={{
            background: "rgba(15,15,20,0.45)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            padding: "0.5rem 1rem",
          }}
        >
          {/* Brand */}
          <Link href="/" className="flex items-center gap-2 flex-shrink-0">
            {logoUrl ? (
              <span className="w-8 h-8 bg-white border-2 border-neutral-900 flex items-center justify-center overflow-hidden flex-shrink-0">
                <Image src={logoUrl} alt="VisibleShelf" width={22} height={22} className="h-5 w-auto object-contain" priority />
              </span>
            ) : null}
            <span className="text-white font-bold text-base sm:text-lg tracking-tight">
              VisibleShelf
            </span>
          </Link>

          {/* Nav links - hidden on mobile */}
          <div className="hidden md:flex items-center gap-1">
            <button
              onClick={scrollToContent}
              className="text-white/70 hover:text-white px-3 py-1.5 rounded-lg text-sm transition-colors"
            >
              Welcome
            </button>
            <Link
              href="/features"
              className="text-white/70 hover:text-white px-3 py-1.5 rounded-lg text-sm transition-colors"
            >
              Features
            </Link>
            <Link
              href="/directory"
              className="text-white/70 hover:text-white px-3 py-1.5 rounded-lg text-sm transition-colors"
            >
              Directory
            </Link>
            <Link
              href="/tenant/tid-25we5qgj"
              className="text-white/70 hover:text-white px-3 py-1.5 rounded-lg text-sm transition-colors"
            >
              Demo
            </Link>
            <Link
              href="/support"
              className="text-white/70 hover:text-white px-3 py-1.5 rounded-lg text-sm transition-colors"
            >
              Support
            </Link>
          </div>

          {/* Auth buttons */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <Link
              href="/auth/login"
              className="text-white text-sm font-medium px-4 py-2 rounded-xl border border-white/15 hover:border-white/30 transition-colors"
              style={{ background: "rgba(15,15,20,0.6)" }}
            >
              Login
            </Link>
            <Link
              href="/auth/signup"
              className="text-black text-sm font-semibold px-4 py-2 rounded-xl hover:bg-gray-100 transition-colors"
              style={{ background: "rgba(255,255,255,0.95)" }}
            >
              Sign Up
            </Link>
          </div>
        </div>
      </nav>

      {/* Content overlay */}
      <div
        className="vs-hero-content relative z-10 flex justify-center"
        style={{ pointerEvents: "none", padding: "24px" }}
      >
        <div className="max-w-3xl w-full text-center" style={{ pointerEvents: "auto" }}>
          <p className="text-white/70 text-xs sm:text-sm font-medium mb-3 sm:mb-4">
            Your shelf, made visible.
          </p>
          <h1 className="text-white text-3xl sm:text-5xl md:text-6xl font-semibold tracking-tight">
            {BASE_TEXT}
          </h1>
          <div className="mt-2 sm:mt-3 text-lg sm:text-2xl md:text-3xl font-medium text-white/80 min-h-[1.5em]">
            {animatedSuffix}
            <span className="inline-block w-[3px] h-[0.9em] ml-1 align-middle bg-white/70 animate-pulse" />
          </div>
          <p className="text-gray-300/90 mt-4 sm:mt-6 text-sm sm:text-base md:text-lg max-w-xl mx-auto">
            Claim your free listing, connect your inventory, and put your products on the map—so
            nearby shoppers find what is already on your shelves.
          </p>

          {/* CTA buttons — claim is the primary top-of-funnel action */}
          <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
            <Link
              href="/directory"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto px-6 py-3 rounded-xl text-black font-semibold hover:bg-gray-100 transition-colors"
              style={{ background: "rgba(255,255,255,0.95)" }}
            >
              Find your page
            </Link>
            <a
              href="https://visibleshelf.com/tenant/tid-25we5qgj"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto px-6 py-3 rounded-xl text-white font-semibold border border-white/20 hover:border-white/40 transition-colors"
              style={{ background: "rgba(15,15,20,0.5)", backdropFilter: "blur(8px)" }}
            >
              See a live storefront
            </a>
          </div>

          {/* Trust strip */}
          <div className="mt-6 sm:mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs sm:text-sm text-white/70">
            {typeof businessCount === "number" && businessCount > 0 && (
              <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5" aria-hidden="true" />{businessCount.toLocaleString()} retailers on the platform</span>
            )}
            <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5" aria-hidden="true" />Built by retailers, for retailers</span>
          </div>

          {/* Discoverability */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs sm:text-sm text-white/60">
            <Link href="/directory/about" className="hover:text-white transition-colors">How it works</Link>
            <Link href="/features" className="hover:text-white transition-colors">Features</Link>
            <Link href="/directory" className="hover:text-white transition-colors">Browse the directory</Link>
            <Link href="/features#pricing" className="hover:text-white transition-colors">Pricing</Link>
          </div>

          {/* Three-doors awareness — same store on every surface. */}
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-white/50">
            <span>Use your catalog on the platform, your subdomain, or your own domain.</span>
            <Link href="/tenant/tid-25we5qgj" className="hover:text-white transition-colors">platform</Link>
            <a href="https://place-shelf.visibleshelf.com" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">subdomain</a>
            <a href="https://placeshelf.store" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">your own address</a>
          </div>
        </div>
      </div>

      {/* Scroll indicator */}
      <button
        onClick={scrollToContent}
        className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 text-white/50 hover:text-white/80 transition-colors"
        style={{ pointerEvents: "auto" }}
        aria-label="Scroll to content"
      >
        <svg
          className="w-6 h-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
        </svg>
      </button>
    </section>
  );
}
