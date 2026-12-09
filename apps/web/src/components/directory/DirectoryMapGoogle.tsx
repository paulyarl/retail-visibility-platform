"use client";

import { useEffect, useRef, useState } from 'react';
import { geocodeAddress, validateCoordinates } from '@/lib/geocoding';
import { directorySingletonService } from '@/services/DirectorySingletonService';
import { clientLogger } from '@/lib/client-logger';
import { getDirectoryListingUrl } from '@/utils/slug';

// Google Maps type declarations
declare global {
  namespace google {
    namespace maps {
      class Map {
        constructor(mapDiv: HTMLElement, opts?: any);
        fitBounds(bounds: any): void;
        getZoom(): number;
        setZoom(zoom: number): void;
        setCenter(center: any): void;
      }
      class Marker {
        constructor(opts?: any);
        setMap(map: Map | null): void;
        setIcon(icon: any): void;
        addListener(event: string, callback: () => void): void;
      }
      class Size {
        constructor(width: number, height: number);
      }
      class Point {
        constructor(x: number, y: number);
      }
      class LatLngBounds {
        extend(point: any): void;
      }
      class InfoWindow {
        setContent(content: string): void;
        open(map: Map, marker: Marker): void;
      }
      namespace event {
        function addListener(instance: any, event: string, callback: () => void): any;
        function removeListener(listener: any): void;
      }
      namespace Animation {
        const DROP: any;
      }
    }
  }
}

export interface MapProductPreview {
  id: string;
  name: string;
  priceCents: number;
  salePriceCents?: number | null;
  currency?: string;
  imageUrl?: string | null;
  inStock?: boolean;
  brand?: string | null;
  productSlug?: string | null;
}

export interface DirectoryMapListing {
  id: string;
  businessName: string;
  slug: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  latitude?: number;
  longitude?: number;
  logoUrl?: string;
  primaryCategory?: string;
  ratingAvg: number;
  productCount: number | string; // API may return string
  isPromoted?: boolean;
  promotionTier?: string;
  subscriptionTier?: string;
  products?: MapProductPreview[];
  isUnclaimedSeed?: boolean;
  claimUrl?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMapPrice(priceCents: number, currency = 'USD'): string {
  const amount = (priceCents || 0) / 100;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.trim() || 'USD',
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export function buildMapInfoWindowHtml(listing: DirectoryMapListing, entryHref: string): string {
  const isPromoted = Boolean(listing.isPromoted && listing.promotionTier);
  const products = Array.isArray(listing.products) ? listing.products.slice(0, 3) : [];
  const safeName = escapeHtml(listing.businessName);
  const safeHref = escapeHtml(entryHref);
  const cityState = [listing.city, listing.state].filter(Boolean).join(', ');

  const productsHtml = products.length > 0
    ? `
      <div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid #e5e7eb;">
        <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #059669; margin-bottom: 6px;">
          On the shelf
        </div>
        <div style="display: flex; flex-direction: column; gap: 6px;">
          ${products.map((product) => {
            const effectiveCents = product.salePriceCents != null && product.salePriceCents > 0
              ? product.salePriceCents
              : product.priceCents;
            const priceLabel = formatMapPrice(effectiveCents, product.currency || 'USD');
            const safeProductName = escapeHtml(product.name);
            const safeImage = product.imageUrl ? escapeHtml(product.imageUrl) : '';
            return `
              <div style="display: flex; align-items: center; gap: 8px; padding: 4px 6px; background: #f9fafb; border-radius: 6px; border: 1px solid #f3f4f6;">
                ${safeImage ? `<img src="${safeImage}" alt="${safeProductName}" style="width: 32px; height: 32px; object-fit: cover; border-radius: 4px; flex-shrink: 0;" />` : ''}
                <div style="min-width: 0; flex: 1;">
                  <div style="font-size: 12px; font-weight: 600; color: #111827; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${safeProductName}
                  </div>
                  <div style="font-size: 11px; color: #4b5563;">
                    <span style="font-weight: 600; color: #111827;">${escapeHtml(priceLabel)}</span>
                    ${product.inStock ? ' · <span style="color: #059669;">In stock</span>' : ''}
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `
    : listing.isUnclaimedSeed
      ? `
        <div style="margin-top: 8px; padding: 8px; background: #f5f3ff; border: 1px solid #ddd6fe; border-radius: 6px; font-size: 12px; color: #4c1d95;">
          Unclaimed listing — connect Clover POS or catalog to project products here.
        </div>
      `
      : '';

  const ctaLabel = listing.isUnclaimedSeed ? 'View Listing' : 'View Store';
  const claimLinkHtml = listing.isUnclaimedSeed && listing.claimUrl
    ? `<a href="${escapeHtml(listing.claimUrl)}" style="display: inline-block; margin-top: 8px; margin-left: 6px; padding: 6px 10px; background: #7c3aed; color: white; text-decoration: none; border-radius: 6px; font-size: 13px; font-weight: 500;">Claim</a>`
    : '';

  return `
    <div style="padding: 12px; max-width: 280px; ${isPromoted ? 'border-left: 4px solid #f59e0b;' : ''}">
      ${isPromoted ? `
        <div style="display: inline-block; padding: 2px 8px; background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); color: white; font-size: 11px; font-weight: 700; border-radius: 12px; margin-bottom: 8px;">
          Sponsored
        </div>
      ` : ''}
      <h3 style="margin: 0 0 6px 0; font-size: 15px; font-weight: 600; color: #111;">
        ${safeName}
      </h3>
      ${listing.address ? `
        <p style="margin: 2px 0; font-size: 13px; color: #666;">
          ${escapeHtml(listing.address)}
        </p>
      ` : ''}
      ${cityState ? `
        <p style="margin: 2px 0; font-size: 13px; color: #666;">
          ${escapeHtml(cityState)}
        </p>
      ` : ''}
      ${listing.ratingAvg > 0 ? `
        <p style="margin: 6px 0 2px 0; font-size: 13px; color: #666;">
          ${listing.ratingAvg.toFixed(1)} rating
        </p>
      ` : ''}
      ${Number(listing.productCount) > 0 ? `
        <p style="margin: 4px 0 0 0; font-size: 12px; color: #4b5563;">
          ${escapeHtml(String(listing.productCount))} products listed
        </p>
      ` : ''}
      ${productsHtml}
      <div>
        <a 
          href="${safeHref}" 
          style="display: inline-block; margin-top: 8px; padding: 6px 12px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px; font-size: 13px; font-weight: 500;"
        >
          ${ctaLabel}
        </a>
        ${claimLinkHtml}
      </div>
    </div>
  `;
}

type DirectoryListing = DirectoryMapListing;

interface DirectoryMapGoogleProps {
  listings: DirectoryListing[];
  center?: { lat: number; lng: number };
  zoom?: number;
  useMapEndpoint?: boolean; // Use unified map endpoint instead of passed listings
  /** Shelf→entry attribution ref — appended as `?shelf=` to the InfoWindow
   *  entry link (the map is a shelf surface, so its click-through is
   *  attributable on the entry view). */
  shelfRef?: string;
  filters?: {
    category?: string;
    storeType?: string;
    city?: string;
    state?: string;
    q?: string; // Search query
  };
}

// Global flag to track if script is loading or loaded
let isScriptLoading = false;
let isScriptLoaded = false;



export default function DirectoryMapGoogle({ 
  listings, 
  center = { lat: 39.8283, lng: -98.5795 }, // Center of USA
  zoom = 4,
  useMapEndpoint = false,
  filters = {},
  shelfRef,
}: DirectoryMapGoogleProps) {
  const mapRef = useRef<any>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const markersRef = useRef<any[]>([]);
  const infoWindowRef = useRef<any>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mapListings, setMapListings] = useState<DirectoryListing[]>(listings);
  const [isGeocoding, setIsGeocoding] = useState(false);

  // Geocode listings missing coordinates
  useEffect(() => {
    const geocodeMissingCoordinates = async () => {
      const listingsNeedingGeocoding = mapListings.filter(
        listing => !listing.latitude || !listing.longitude
      );

      if (listingsNeedingGeocoding.length === 0) return;

      setIsGeocoding(true);
      console.log(`[DirectoryMap] Geocoding ${listingsNeedingGeocoding.length} addresses...`);

      const updatedListings = [...mapListings];

      for (const listing of listingsNeedingGeocoding) {
        const geocodeResult = await geocodeAddress(
          listing.address || '',
          listing.city,
          listing.state,
          listing.zipCode
        );

        if (geocodeResult && validateCoordinates(geocodeResult.latitude, geocodeResult.longitude)) {
          const index = updatedListings.findIndex(l => l.id === listing.id);
          if (index !== -1) {
            updatedListings[index] = {
              ...updatedListings[index],
              latitude: geocodeResult.latitude,
              longitude: geocodeResult.longitude,
            };
            console.log(`[DirectoryMap] Geocoded "${listing.businessName}": ${geocodeResult.latitude}, ${geocodeResult.longitude}`);
          }
        } else {
          clientLogger.warn(`[DirectoryMap] Failed to geocode "${listing.businessName}"`);
        }

        // Rate limiting: 10 requests per second
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      setMapListings(updatedListings);
      setIsGeocoding(false);
      console.log(`[DirectoryMap] Geocoding complete`);
    };

    geocodeMissingCoordinates();
  }, [mapListings.length]); // Only run when listings first load

  // Fetch from map endpoint if enabled
  useEffect(() => {
    if (!useMapEndpoint) {
      setMapListings(listings);
      return;
    }

    const fetchMapData = async () => {
      try {
        const result = await directorySingletonService.getDirectoryMapLocations({
          category: filters.category,
          storeType: filters.storeType,
          city: filters.city,
          state: filters.state,
          q: filters.q,
          limit: 100
        });
        
        setMapListings(result.listings);
      } catch (err) {
        clientLogger.error('[DirectoryMapGoogle] Error fetching map data:', { detail: err });
      }
    };

    fetchMapData();
  }, [useMapEndpoint, filters.category, filters.storeType, filters.city, filters.state, filters.q, listings]);

  // Filter listings with valid coordinates
  const validListings = mapListings.filter(l => l.latitude && l.longitude);

  useEffect(() => {
    // Check if Google Maps is already loaded
    if ((window as any).google && (window as any).google.maps) {
      isScriptLoaded = true;
      setIsLoaded(true);
      return;
    }

    // If script is already loading, wait for it
    if (isScriptLoading) {
      const checkInterval = setInterval(() => {
        if ((window as any).google && (window as any).google.maps) {
          isScriptLoaded = true;
          setIsLoaded(true);
          clearInterval(checkInterval);
        }
      }, 100);
      return () => clearInterval(checkInterval);
    }

    // Check if script already exists in DOM
    const existingScript = document.querySelector('script[src*="maps.googleapis.com"]');
    if (existingScript) {
      isScriptLoading = true;
      existingScript.addEventListener('load', () => {
        isScriptLoaded = true;
        setIsLoaded(true);
      });
      return;
    }

    // Load Google Maps script
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      setError('Google Maps API key not configured');
      clientLogger.error('[DirectoryMapGoogle] NEXT_PUBLIC_GOOGLE_MAPS_API_KEY not set');
      return;
    }

    isScriptLoading = true;
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=marker`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      isScriptLoaded = true;
      isScriptLoading = false;
      setIsLoaded(true);
    };
    script.onerror = () => {
      isScriptLoading = false;
      setError('Failed to load Google Maps');
    };
    document.head.appendChild(script);
  }, []);

  useEffect(() => {
    if (!isLoaded || !mapContainerRef.current || !(window as any).google) return;

    const google = (window as any).google;

    // Initialize map
    if (!mapRef.current) {
      mapRef.current = new google.maps.Map(mapContainerRef.current, {
        center,
        zoom,
        mapTypeControl: true,
        streetViewControl: true,
        fullscreenControl: true,
        zoomControl: true,
      });

      // Create single info window for all markers
      infoWindowRef.current = new google.maps.InfoWindow();
    }

    // Clear existing markers
    markersRef.current.forEach(marker => marker.setMap(null));
    markersRef.current = [];

    // Add markers for each listing
    validListings.forEach((listing) => {
      if (!listing.latitude || !listing.longitude || !mapRef.current) return;

      // Determine marker style based on promotion status
      const isPromoted = listing.isPromoted && listing.promotionTier;
      const markerSize = isPromoted ? 48 : 40;

      // Create custom marker with store logo
      let markerOptions: any = {
        position: { lat: listing.latitude, lng: listing.longitude },
        map: mapRef.current,
        title: listing.businessName,
        animation: google.maps.Animation.DROP,
        zIndex: isPromoted ? 1000 : undefined,
      };

      // Use store logo as marker icon if available, or gold pin for promoted
      let marker: google.maps.Marker;
      if (isPromoted) {
        // Gold pin SVG for promoted stores
        const goldPinSvg = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${markerSize}" height="${markerSize}" viewBox="0 0 48 48">
            <path d="M24 0C14.6 0 7 7.6 7 17c0 13 17 31 17 31s17-18 17-31c0-9.4-7.6-17-17-17z" fill="#f59e0b" stroke="#d97706" stroke-width="2"/>
            <circle cx="24" cy="17" r="12" fill="white"/>
            <path d="M24 8l2.2 4.7 5 .6-3.7 3.5 1 5L24 19.4l-4.5 2.4 1-5-3.7-3.5 5-.6z" fill="#f59e0b"/>
          </svg>`
        )}`;
        markerOptions.icon = {
          url: goldPinSvg,
          scaledSize: new google.maps.Size(markerSize, markerSize),
          origin: new google.maps.Point(0, 0),
          anchor: new google.maps.Point(markerSize / 2, markerSize),
        };
      } else if (listing.logoUrl) {
        // Set initial icon with logo URL - Google Maps will handle loading
        markerOptions.icon = {
          url: listing.logoUrl,
          scaledSize: new google.maps.Size(40, 40),
          origin: new google.maps.Point(0, 0),
          anchor: new google.maps.Point(20, 40),
        };
      }

      marker = new google.maps.Marker(markerOptions);

      // Add error handling for logo loading after marker creation
      if (listing.logoUrl) {
        const img = new Image();
        img.onload = () => {
          // Logo loaded successfully - marker is already using it
        };
        img.onerror = () => {
          // Logo failed to load, reset to default marker
          clientLogger.warn(`[DirectoryMap] Logo failed to load for ${listing.businessName}: ${listing.logoUrl}`);
          marker.setIcon(null); // Reset to default red marker
        };
        img.src = listing.logoUrl;
      }

      // Create info window content
      const listingUrl = getDirectoryListingUrl(listing);
      const entryHref = shelfRef
        ? `${listingUrl}${listingUrl.includes('?') ? '&' : '?'}shelf=${encodeURIComponent(shelfRef)}`
        : listingUrl;
      const infoContent = buildMapInfoWindowHtml(listing, entryHref);

      // Add click listener to show info window
      marker.addListener('click', () => {
        if (infoWindowRef.current && mapRef.current) {
          infoWindowRef.current.setContent(infoContent);
          infoWindowRef.current.open(mapRef.current, marker);
        }
      });

      markersRef.current.push(marker);
    });

    // Fit bounds to show all markers
    if (validListings.length > 0 && mapRef.current) {
      const bounds = new google.maps.LatLngBounds();
      validListings.forEach(listing => {
        if (listing.latitude && listing.longitude) {
          bounds.extend({ lat: listing.latitude, lng: listing.longitude });
        }
      });
      mapRef.current.fitBounds(bounds);
      
      // Prevent too much zoom for single marker
      const listener = google.maps.event.addListener(mapRef.current, 'idle', () => {
        if (mapRef.current && mapRef.current.getZoom()! > 15) {
          mapRef.current.setZoom(15);
        }
        google.maps.event.removeListener(listener);
      });
    }
  }, [isLoaded, validListings, center, zoom]);

  if (error) {
    return (
      <div className="w-full h-[600px] bg-gray-100 rounded-lg flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 font-medium mb-2">Map Error</p>
          <p className="text-gray-600 text-sm">{error}</p>
        </div>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="w-full h-[600px] bg-gray-100 rounded-lg flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading map...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[600px] rounded-lg overflow-hidden shadow-lg">
      <div ref={mapContainerRef} className="w-full h-full" />
      {validListings.length === 0 && (
        <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center pointer-events-none">
          <div className="bg-white rounded-lg p-6 text-center">
            <p className="text-gray-900 font-medium">No stores with locations to display</p>
            <p className="text-gray-600 text-sm mt-2">Stores need coordinates to appear on the map</p>
          </div>
        </div>
      )}
    </div>
  );
}
