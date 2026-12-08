/**
 * A deliberately small, typed facade over the extension runtime.
 *
 * Chrome exposes `chrome.*` with promises in MV3; Firefox exposes `browser.*`.
 * Only the handful of APIs this extension uses are described here, which keeps
 * the rest of the codebase free of `any` and makes the modules testable in Node
 * where no extension runtime exists.
 */

type RawCall = (...args: unknown[]) => unknown;

export interface RawStorageArea {
  get?: RawCall;
  set?: RawCall;
  remove?: RawCall;
  clear?: RawCall;
}

export interface RawRuntime {
  id?: string;
  getURL?: (path: string) => string;
  getManifest?: () => { version?: string };
  openOptionsPage?: () => void;
  onInstalled?: { addListener: (listener: (details: { reason?: string }) => void) => void };
  onMessage?: { addListener: (listener: (message: unknown, sender: unknown, respond: (value: unknown) => void) => boolean | void) => void };
  sendMessage?: RawCall;
  lastError?: { message?: string };
}

export interface RawTabs {
  create?: (options: { url: string; active?: boolean }) => unknown;
  query?: RawCall;
}

export interface RawChromeApi {
  storage?: { local?: RawStorageArea; sync?: RawStorageArea };
  runtime?: RawRuntime;
  tabs?: RawTabs;
}

type GlobalWithExtensions = typeof globalThis & {
  chrome?: RawChromeApi;
  browser?: RawChromeApi;
};

/** The extension API for the current browser, or null outside an extension. */
export function extensionApi(): RawChromeApi | null {
  const scope = globalThis as GlobalWithExtensions;
  return scope.chrome ?? scope.browser ?? null;
}

export function storageArea(): RawStorageArea | null {
  return extensionApi()?.storage?.local ?? null;
}

export function isExtensionContext(): boolean {
  return Boolean(extensionApi()?.runtime?.getURL);
}

/** Resolve an extension-relative path to a runtime URL. */
export function runtimeUrl(path: string): string {
  const getURL = extensionApi()?.runtime?.getURL;
  return getURL ? getURL(path) : path;
}

/**
 * Invoke a callback-or-promise style API and always return a promise.
 * Older Firefox builds expose callback storage APIs, Chrome returns promises.
 */
export function invoke<T>(fn: RawCall | undefined, thisArg: unknown, ...args: unknown[]): Promise<T | null> {
  if (typeof fn !== "function") return Promise.resolve(null);
  return new Promise<T | null>((resolve, reject) => {
    let settled = false;
    const done = (value: T | null): void => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    try {
      const result = fn.apply(thisArg, args);
      if (result && typeof (result as PromiseLike<T>).then === "function") {
        (result as PromiseLike<T>).then(done, (error: unknown) => {
          if (settled) return;
          settled = true;
          reject(error);
        });
        return;
      }
      // Callback style: the caller passed the callback as the last argument.
      done(null);
    } catch (error) {
      settled = true;
      reject(error);
    }
  });
}

/** Open a URL in a new tab, falling back to a window when tabs are unavailable. */
export function openTab(url: string): void {
  const tabs = extensionApi()?.tabs;
  try {
    if (tabs?.create) {
      tabs.create({ url, active: true });
      return;
    }
    globalThis.open?.(url, "_blank", "noopener");
  } catch {
    globalThis.open?.(url, "_blank", "noopener");
  }
}
