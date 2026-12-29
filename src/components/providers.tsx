'use client';
import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/components/auth-provider';
import { SiteProvider } from '@/components/site-provider';
import { LazyMediaProvider } from '@/components/lazy-media-provider';
import { CustomCode } from '@/components/custom-code';
import { FontSettings } from '@/components/font-settings';
import { ClientGeoCollector } from '@/components/client-geo';
import { SiteTitleSync } from '@/components/site-title-sync';
import type { SiteInit } from '@/lib/types';

export function Providers({ children, initialSite }: { children: React.ReactNode; initialSite?: SiteInit | null }) {
  const [client] = React.useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: 60_000 } },
  }));
  return (
    <QueryClientProvider client={client}>
      <LazyMediaProvider>
        <AuthProvider>
          <SiteProvider initial={initialSite}>
            <FontSettings />
            <CustomCode />
            <ClientGeoCollector />
            <SiteTitleSync />
            {children}
            <Toaster position="top-center" richColors closeButton />
          </SiteProvider>
        </AuthProvider>
      </LazyMediaProvider>
    </QueryClientProvider>
  );
}