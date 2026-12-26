import 'server-only';

/**
 * Resolves the Google Maps Platform API key on the server so environment
 * variables provisioned by the platform (such as VITE_GOOGLE_MAPS_API_KEY)
 * or Next.js public keys can be supplied cleanly to map components and
 * server-side Geocoding REST calls without hardcoding credentials.
 */
export function getGoogleMapsApiKey(): string {
  return (
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    ''
  );
}
