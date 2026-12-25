import { useState } from 'react';
import { Download, Smartphone, X, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({ compact = false, className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide when already launched as an installed phone app
  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        onClick={handleClick}
        className={`btn-tactile flex items-center justify-center gap-2 rounded-xl font-bold cursor-pointer whitespace-nowrap ${
          compact
            ? 'w-full py-2.5 bg-sky-600/80 hover:bg-sky-500 text-white text-sm'
            : 'px-4 py-2 bg-[#0b192c]/90 hover:bg-[#152d4d] border border-sky-400/35 text-sky-200 text-xs sm:text-sm shadow'
        } ${className}`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>फ़ोन में इंस्टॉल करें</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07111e]/80 pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label="फ़ोन में इंस्टॉल करने का तरीका"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#0e1f36] border border-white/15 p-6 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-amber-400" />
                <h3 className="font-display text-xl font-bold">फ़ोन में इंस्टॉल करें</h3>
              </div>
              <button
                onClick={() => setShowGuide(false)}
                className="btn-tactile w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                aria-label="बंद करें"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-slate-200 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-num font-bold text-amber-300 shrink-0">1.</span>
                  <span>इस पेज को अपने iPhone पर <strong>Safari</strong> में खोलें।</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-num font-bold text-amber-300 shrink-0">2.</span>
                  <span className="inline-flex items-center flex-wrap gap-1">
                    नीचे <strong>Share</strong> <Share className="w-4 h-4 text-sky-300 inline" /> बटन दबाएँ।
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-num font-bold text-amber-300 shrink-0">3.</span>
                  <span><strong>Add to Home Screen</strong> चुनें — गेम ऐप की तरह सेव हो जाएगा और ऑफ़लाइन भी चलेगा!</span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-slate-200 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-num font-bold text-amber-300 shrink-0">1.</span>
                  <span>इस गेम का लिंक अपने Android फ़ोन के <strong>Chrome</strong> ब्राउज़र में खोलें।</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-num font-bold text-amber-300 shrink-0">2.</span>
                  <span>ऊपर दाएँ कोने में <strong>⋮</strong> (मेनू) पर टैप करें।</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-num font-bold text-amber-300 shrink-0">3.</span>
                  <span><strong>Install app</strong> या <strong>Add to Home screen</strong> चुनें — गेम फ़ोन में ऐप की तरह आ जाएगा और ऑफ़लाइन भी चलेगा!</span>
                </li>
              </ol>
            )}

            <button
              onClick={() => setShowGuide(false)}
              className="btn-tactile mt-5 w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm cursor-pointer"
            >
              समझ गया
            </button>
          </div>
        </div>
      )}
    </>
  );
}
