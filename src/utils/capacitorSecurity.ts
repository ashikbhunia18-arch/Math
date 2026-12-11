// Capacitor Android FLAG_SECURE bridge for protected video lessons & live classrooms
// On Android native builds (via capacitor.config.ts + MainActivity.kt), this invokes
// WindowManager.LayoutParams.FLAG_SECURE. Web browsers cannot enforce OS-level capture prevention.

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      ScreenProtection?: {
        enableSecure: () => Promise<void>;
        disableSecure: () => Promise<void>;
      };
    };
  };
}

export function isNativeAndroid(): boolean {
  const win = window as CapacitorWindow;
  return Boolean(win.Capacitor?.isNativePlatform?.());
}

export async function enableProtectedScreen(): Promise<boolean> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.ScreenProtection;
  if (plugin) {
    try {
      await plugin.enableSecure();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function disableProtectedScreen(): Promise<void> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.ScreenProtection;
  if (plugin) {
    try {
      await plugin.disableSecure();
    } catch {
      // Ignore if running in browser
    }
  }
}
