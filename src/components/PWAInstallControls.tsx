import React, { useEffect, useState } from 'react';
import { LanguageCode } from '../types';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export const PWAInstallButton: React.FC<{ lang: LanguageCode; compact?: boolean }> = ({
  lang,
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const label =
    lang === 'om'
      ? 'Iskiriinii Manaatti Dabali'
      : lang === 'am'
      ? 'ወደ ስልክ ጫን'
      : 'Add to Home screen';

  const shortLabel = lang === 'om' ? 'App Buusi' : lang === 'am' ? 'ጫን' : 'Install App';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#006B3F] bg-[#FAF8F2] hover:bg-[#F0EAD6] border border-[#D4AF37] rounded-xl transition-colors whitespace-nowrap min-h-[44px]"
        title={label}
      >
        <Download className="w-3.5 h-3.5 text-[#006B3F] shrink-0" />
        <span>{compact ? shortLabel : label}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1C211E] bg-[#FAF8F2] hover:bg-[#EFECE1] border border-[#DFD9CA] rounded-xl transition-colors whitespace-nowrap min-h-[44px]"
        title={label}
      >
        <Smartphone className="w-3.5 h-3.5 text-[#006B3F] shrink-0" />
        <span>{compact ? shortLabel : label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl border border-[#DFD9CA] p-5 shadow-xl space-y-3 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold font-display text-[#006B3F]">{label}</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-2 rounded-lg text-[#4B5750] hover:bg-[#FAF8F2] min-h-[40px] min-w-[40px] flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <p className="text-xs text-[#4B5750] leading-relaxed">
                {lang === 'om'
                  ? '1. Mallattoo "Share" Safari jala jiru tuqi. 2. Gara gadii bu\'ii "Add to Home Screen" filadhu.'
                  : lang === 'am'
                  ? '1. በSafari ውስጥ የ"Share" ቁልፍን ይንኩ። 2. ወደ ታች ወርደው "Add to Home Screen" ይምረጡ።'
                  : '1. Tap the Share button in Safari. 2. Scroll down and tap "Add to Home Screen".'}
              </p>
            ) : (
              <p className="text-xs text-[#4B5750] leading-relaxed">
                {lang === 'om'
                  ? '1. Menu Chrome (⋮) gubbaa mirgaa tuqi. 2. "Add to Home screen" ykn "Install app" filadhu.'
                  : lang === 'am'
                  ? '1. በChrome ከላይ በስተቀኝ ያለውን (⋮) ይንኩ። 2. "Add to Home screen" ወይም "Install app" ይምረጡ።'
                  : '1. Tap the browser menu (⋮) in Android Chrome. 2. Select "Add to Home screen" or "Install app".'}
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 bg-[#006B3F] text-white text-xs font-bold rounded-xl min-h-[44px]"
            >
              {lang === 'om' ? 'Cufi' : lang === 'am' ? 'ዝጋ' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ lang: LanguageCode }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-3 right-3 sm:left-auto sm:right-4 z-50 flex items-center justify-center gap-2 rounded-xl bg-[#1C211E] border border-[#D4AF37] px-3.5 py-2.5 text-xs font-semibold text-[#FAF8F2] shadow-lg"
    >
      <WifiOff className="w-4 h-4 text-[#D4AF37] shrink-0" />
      <span>
        {lang === 'om'
          ? 'Intarneetiin hin jiru — Daataan kuufame mul’ata.'
          : lang === 'am'
          ? 'ከመስመር ውጭ — የተቀመጠ መረጃ እየታየ ነው።'
          : 'Offline — Viewing cached app shell.'}
      </span>
    </div>
  );
};
