/* ==========================================================================
   TotalRCA Native Bridge (Capacitor Preferences, Filesystem/Share, App, RevenueCat)
   Safe no-op fallback when running on Web.
   ========================================================================== */

(function () {
  const RC_ENTITLEMENT = 'totalrca_pro';
  const IS_PAID_IOS = true;
  const RC_API_KEYS = {
    ios: '',
    android: 'goog_uDdJOTBZUNmhlcWfhRoMqtZAqqj',
  };

  const cap = () => window.Capacitor || null;
  const isNative = () => !!(cap() && typeof cap().isNativePlatform === 'function' && cap().isNativePlatform());
  const platform = () => (cap() && typeof cap().getPlatform === 'function' ? cap().getPlatform() : 'web');
  const isPaidUpfront = () => isNative() && platform() === 'ios' && IS_PAID_IOS;
  const plugin = (name) => (cap() && cap().Plugins ? cap().Plugins[name] : null);

  if (isNative() && document.documentElement) {
    document.documentElement.classList.add('native-app', `native-${platform()}`);
  }

  let rcConfigured = false;
  let proActive = false;
  let cachedPrices = { lifetime: '£34.99', annual: '£29.99', monthly: '£4.99' };

  function loadLocalProFallback() {
    try {
      return localStorage.getItem('totalrca_pro_v1') === '1';
    } catch (_) {
      return false;
    }
  }

  function saveLocalProFallback(val) {
    proActive = !!val;
    try {
      localStorage.setItem('totalrca_pro_v1', proActive ? '1' : '0');
    } catch (_) {}
    window.dispatchEvent(new CustomEvent('totalrca:pro-changed', { detail: { isPro: proActive } }));
  }

  async function initStorageMirror(storeKey, onHydrated, hadLocalBeforeBoot = false) {
    const Prefs = plugin('Preferences');
    if (!isNative() || !Prefs) return;
    try {
      const [{ value }, { value: prefTsRaw }] = await Promise.all([
        Prefs.get({ key: storeKey }),
        Prefs.get({ key: `${storeKey}:ts` }),
      ]);
      if (!value || typeof value !== 'string') return;
      const localTs = Number(localStorage.getItem(`${storeKey}:ts`) || '0');
      const prefTs = Number(prefTsRaw || '0');
      if (!hadLocalBeforeBoot || prefTs > localTs) {
        localStorage.setItem(storeKey, value);
        if (prefTs) localStorage.setItem(`${storeKey}:ts`, String(prefTs));
        if (typeof onHydrated === 'function') onHydrated();
      }
    } catch (_) {}
  }

  async function mirrorSave(storeKey, jsonStr) {
    const ts = String(Date.now());
    try { localStorage.setItem(`${storeKey}:ts`, ts); } catch (_) {}
    const Prefs = plugin('Preferences');
    if (!isNative() || !Prefs) return;
    try {
      await Promise.all([
        Prefs.set({ key: storeKey, value: jsonStr }),
        Prefs.set({ key: `${storeKey}:ts`, value: ts }),
      ]);
    } catch (_) {}
  }

  function updateCachedPrices(offerings) {
    const pkgs = offerings && offerings.current && offerings.current.availablePackages;
    if (!Array.isArray(pkgs)) return;
    for (const key of ['lifetime', 'annual', 'monthly']) {
      const match = pkgs.find(p =>
        p.identifier === `$rc_${key}` ||
        p.identifier === key ||
        (p.packageType && p.packageType.toLowerCase() === key)
      );
      if (match && match.product && match.product.priceString) {
        cachedPrices[key] = match.product.priceString;
      }
    }
  }

  async function initPurchases() {
    if (isPaidUpfront()) {
      proActive = true;
      return true;
    }
    proActive = loadLocalProFallback();
    const Purchases = plugin('Purchases');
    if (!isNative() || !Purchases) return proActive;

    const plat = platform();
    const apiKey = RC_API_KEYS[plat] || '';
    if (!apiKey) return proActive;

    try {
      if (!rcConfigured) {
        await Purchases.configure({ apiKey });
        rcConfigured = true;
      }
      const [info, offerings] = await Promise.all([
        Purchases.getCustomerInfo(),
        Purchases.getOfferings().catch(() => null),
      ]);
      updateCachedPrices(offerings);
      const active = !!(info && info.customerInfo && info.customerInfo.entitlements && info.customerInfo.entitlements.active && info.customerInfo.entitlements.active[RC_ENTITLEMENT]);
      saveLocalProFallback(active);
    } catch (_) {}
    return proActive;
  }

  async function ensurePurchasesReady() {
    const Purchases = plugin('Purchases');
    if (!isNative() || !Purchases) {
      throw new Error('In-app purchases are only available in the iOS & Android store apps.');
    }
    if (!rcConfigured) {
      await initPurchases();
    }
    if (!rcConfigured) {
      throw new Error('Store billing is currently unavailable — check your internet connection and try again.');
    }
    return Purchases;
  }

  async function purchasePlan(planId) {
    const Purchases = await ensurePurchasesReady();
    const offerings = await Purchases.getOfferings();
    updateCachedPrices(offerings);
    const current = offerings && offerings.current;
    if (!current || !Array.isArray(current.availablePackages) || !current.availablePackages.length) {
      throw new Error('No store packages available right now.');
    }
    const want = String(planId || '').toLowerCase();
    const rcKey = `$rc_${want}`;
    const pkg = current.availablePackages.find(p =>
      p.identifier === rcKey ||
      p.identifier === want ||
      (p.packageType && p.packageType.toLowerCase() === want) ||
      (p.product && p.product.identifier && p.product.identifier.toLowerCase().includes(want))
    );
    if (!pkg) {
      throw new Error(`Requested plan (${want}) is not configured in the current offering.`);
    }

    try {
      const res = await Purchases.purchasePackage({ aPackage: pkg });
      const active = !!(res && res.customerInfo && res.customerInfo.entitlements && res.customerInfo.entitlements.active && res.customerInfo.entitlements.active[RC_ENTITLEMENT]);
      saveLocalProFallback(active);
      return active;
    } catch (err) {
      if (err && (err.userCancelled || err.code === 1 || String(err.message || '').toLowerCase().includes('cancel'))) {
        const ce = new Error('Purchase cancelled');
        ce.userCancelled = true;
        throw ce;
      }
      throw err;
    }
  }

  async function restorePurchases() {
    const Purchases = plugin('Purchases');
    if (!isNative() || !Purchases) return proActive;
    if (!rcConfigured) await initPurchases();
    if (!rcConfigured) throw new Error('Store billing is unavailable offline.');
    const res = await Purchases.restorePurchases();
    const active = !!(res && res.customerInfo && res.customerInfo.entitlements && res.customerInfo.entitlements.active && res.customerInfo.entitlements.active[RC_ENTITLEMENT]);
    saveLocalProFallback(active);
    return active;
  }

  async function shareFile(filename, base64OrText, isBase64 = false) {
    const Filesystem = plugin('Filesystem');
    const Share = plugin('Share');
    if (!isNative() || !Filesystem || !Share) return false;
    try {
      const safeName = String(filename || 'export').replace(/[^a-zA-Z0-9._-]+/g, '_');
      const writeOpts = {
        path: safeName,
        data: base64OrText,
        directory: 'CACHE',
      };
      if (!isBase64) writeOpts.encoding = 'utf8';
      const saved = await Filesystem.writeFile(writeOpts);
      await Share.share({
        title: safeName,
        url: saved.uri,
        dialogTitle: `Share ${safeName}`,
      });
      return true;
    } catch (err) {
      if (String((err && err.message) || err || '').toLowerCase().includes('cancel')) {
        return 'cancelled';
      }
      return false;
    }
  }

  async function shareReportHtml(filename, title, bodyHtml) {
    const html = `<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${String(title || 'TotalRCA Report').replace(/[<>&"]/g, '')}</title>
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#1b1a19;margin:24px;line-height:1.5;font-size:14px}
  h1,h2,h3{color:#0f172a;margin:16px 0 8px} h1{font-size:22px} h2{font-size:17px;border-bottom:1px solid #d1d5db;padding-bottom:4px}
  table{width:100%;border-collapse:collapse;margin:10px 0 18px;font-size:12.5px}
  th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left;vertical-align:top} th{background:#f3f4f6}
  .chip{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:#e5e7eb;color:#111827}
  svg{max-width:100%;height:auto;display:block}
  .no-print,.btn,button{display:none!important}
  .card,.report-cover,.report-toc,.report-why,.report-signoff,.tl-card{border:1px solid #d1d5db;border-radius:8px;padding:14px;margin-bottom:12px}
  .tl-item{margin-bottom:10px} .tl-head{display:flex;gap:8px;align-items:center;font-size:12px;color:#4b5563;margin-bottom:4px} .tl-title{font-weight:600}
</style></head><body>${bodyHtml}</body></html>`;
    return shareFile(filename, html, false);
  }

  function initBackButton(handlers) {
    const App = plugin('App');
    if (!isNative() || !App || typeof App.addListener !== 'function') return;
    App.addListener('backButton', ({ canGoBack }) => {
      if (handlers && typeof handlers.onBack === 'function' && handlers.onBack()) {
        return;
      }
      if (canGoBack && location.hash && location.hash !== '#/' && location.hash !== '#') {
        history.back();
      } else if (typeof App.minimizeApp === 'function') {
        App.minimizeApp();
      }
    });
  }

  window.addEventListener('online', () => {
    if (isNative() && !isPaidUpfront() && !(proActive || loadLocalProFallback())) {
      initPurchases();
    }
  });

  window.TotalRCANative = {
    isNative,
    platform,
    isPaidUpfront,
    isPro: () => !isNative() || isPaidUpfront() || proActive || loadLocalProFallback(),
    getPrices: () => Object.assign({}, cachedPrices),
    setProDev: (v) => saveLocalProFallback(v),
    initStorageMirror,
    mirrorSave,
    initPurchases,
    purchasePlan,
    restorePurchases,
    shareFile,
    shareReportHtml,
    initBackButton,
  };
})();
