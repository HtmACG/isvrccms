import { UnreadProvider } from '@/components/use-message-unread';
import { Header } from '@/components/site/header';
import { Footer } from '@/components/site/footer';
import { MobileNav } from '@/components/site/mobile-nav';
import { AgreementDialog } from '@/components/site/agreement-dialog';
import { MaintenanceGate } from '@/components/site/maintenance-gate';
import { PageGate } from '@/components/site/page-gate';
import { SettingsDialogProvider } from '@/components/site/settings-dialog';
import { LoginDialogProvider } from '@/components/site/login-dialog';
import { ShareSheetProvider } from '@/components/site/share-sheet';
import { MessageDialogProvider } from '@/components/site/message-dialog';
import { EdgeTools } from '@/components/site/edge-tools';
import { ExternalLinkGuard } from '@/components/site/external-link-guard';
import { OpenInNewTab } from '@/components/site/open-in-new-tab';

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <UnreadProvider>
    <SettingsDialogProvider>
      <LoginDialogProvider>
        <MessageDialogProvider>
        <ShareSheetProvider>
        <div className="site-shell flex min-h-dvh flex-col">
          <Header />
          <main className="flex flex-1 flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-8"><MaintenanceGate><PageGate>{children}</PageGate></MaintenanceGate></main>
          <Footer />
          <MobileNav />
          <EdgeTools />
          <AgreementDialog />
          <ExternalLinkGuard />
          <OpenInNewTab />
        </div>
        </ShareSheetProvider>
        </MessageDialogProvider>
      </LoginDialogProvider>
    </SettingsDialogProvider>
    </UnreadProvider>
  );
}