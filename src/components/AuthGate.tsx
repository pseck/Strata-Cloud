import React, { useState } from 'react';
import { ArrowRight, HardDrive, Lock, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
}

const HERO_IMAGE_URL = '/src/assets/images/vault_fabric_hero_1797198815648.jpg';

export function AuthGate({ onSignIn, authError }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="w-full bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Strata Cloud
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#architecture"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <a
              href="#retention"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Retention
            </a>
            <a
              href="#cross-device"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Any Device
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {signingIn ? 'Opening Vault...' : 'Open Vault'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-10 lg:pt-16 lg:pb-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-blue-600 mb-3">
                Software-Defined Storage Fabric
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1] text-balance mb-5">
                1,000,000 GB of cloud storage that runs on any device.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
                Retain documents, media, code, and archives in a thin-provisioned 1 petabyte
                software vault. Every file is fingerprinted with SHA-256, compressed in-browser with
                Gzip, and synchronized across desktop, tablet, and mobile sessions.
              </p>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {signingIn ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Connecting to Google...
                    </>
                  ) : (
                    <>
                      Sign in with Google
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
                <span className="text-xs text-slate-500">
                  Zero hardware setup · Encrypted session auth
                </span>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="mt-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 max-w-xl"
                >
                  {authError}
                </div>
              )}
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[260px] lg:min-h-[380px] rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
                {!imgFailed ? (
                  <img
                    src={HERO_IMAGE_URL}
                    alt="Precision-machined aluminum monolithic storage array representing Strata Cloud petabyte capacity"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-slate-800 to-slate-950 text-slate-300">
                    <HardDrive className="w-10 h-10 mb-3 text-slate-400" />
                    <p className="font-display text-base font-semibold">Strata 1 PB Fabric</p>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent p-6">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-200 font-mono tabular-nums">
                    <span>1,000,000 GB Pool</span>
                    <span aria-hidden="true">·</span>
                    <span>SHA-256 Verified</span>
                    <span aria-hidden="true">·</span>
                    <span>Cross-Device Sync</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-Column Quantitative Strip */}
          <div className="mt-10 bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
            <div className="p-5">
              <p className="text-xs text-slate-500 mb-1">Logical Capacity</p>
              <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
                1,000,000 GB
              </p>
              <p className="text-xs text-slate-500 mt-1">1.00 PB thin-provisioned pool</p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 mb-1">Content Integrity</p>
              <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
                SHA-256
              </p>
              <p className="text-xs text-slate-500 mt-1">Deduplication & hash checks</p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 mb-1">Block Codec</p>
              <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
                Gzip Stream
              </p>
              <p className="text-xs text-slate-500 mt-1">Client-side lossless compression</p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 mb-1">Device Runtime</p>
              <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
                Universal Web
              </p>
              <p className="text-xs text-slate-500 mt-1">Phone, tablet, and desktop</p>
            </div>
          </div>
        </section>

        {/* Architecture & Retention Details */}
        <section
          id="architecture"
          className="border-t border-slate-200 bg-white py-14"
        >
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-10">
              <h2 className="font-display text-2xl font-bold text-slate-900 text-balance mb-2">
                Engineered for durable file retention without hardware lock-in
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Strata combines cloud-replicated chunk persistence with a local IndexedDB block
                cache so files open immediately and remain recoverable whenever you return.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div id="retention" className="pt-4 border-t border-slate-200">
                <Lock className="w-5 h-5 text-blue-600 mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  Retention Policies & Legal Hold
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Assign Indefinite, 30-Day, 1-Year, or Legal Hold protection to any file. Files
                  under Legal Hold are protected at the database rule layer against accidental
                  trashing, overwriting, or deletion.
                </p>
              </div>

              <div className="pt-4 border-t border-slate-200">
                <ShieldCheck className="w-5 h-5 text-blue-600 mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  Content-Addressable Blocks
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Uploads are hashed with Web Crypto SHA-256 and compressed using native browser
                  Gzip streams before slicing into immutable cloud blocks, verifying bit-for-bit
                  fidelity on every download.
                </p>
              </div>

              <div id="cross-device" className="pt-4 border-t border-slate-200">
                <Smartphone className="w-5 h-5 text-blue-600 mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  Consistent Across Every Device
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Upload from a workstation, inspect previews on a phone, or edit retained Markdown
                  and code notes on a tablet. Your folder tree, metadata, and synced blocks stay in
                  real-time alignment.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50 py-6">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>Strata Cloud · 1,000,000 GB Software-Defined Vault</span>
          <span>Account-isolated persistence with strict owner access control</span>
        </div>
      </footer>
    </div>
  );
}
