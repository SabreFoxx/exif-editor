import init, { WasmApp, Digigraph } from './pkg/egui_webgl.js';
const wasmPath = '/pkg/egui_webgl_bg.wasm';

/// @TODO INLINE THE ABOVE IMPORTS IN PROD BUILD

/// we kept this file outside of Angular because our wasm runtime has to be loaded quickly,
/// even before Angular starts up. we cannot afford it to be loaded at a later step

/**
 * A cached, performant check for required web features.
 * This function performs the check only once and caches the result for all subsequent calls.
 * * @returns {boolean} True if Web Worker, WebGL2, and WebAssembly are all supported, false otherwise.
 */
const hasRequiredFeatures = (() => {
  let cachedResult = null;

  return () => {
    if (cachedResult !== null) return cachedResult;
    const hasWorker = (typeof window.Worker === 'function');
    const hasWasm = (typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function');
    const hasProxySupport = ('Proxy' in window); // for comlink
    let hasWebGL2 = false;
    try {
      hasWebGL2 = !!(document.createElement('canvas').getContext('webgl2'));
    } catch (e) {
      hasWebGL2 = false;
    }
    cachedResult = hasWorker && hasWasm && hasProxySupport && hasWebGL2;
    return cachedResult;
  };
})();

async function loadWasm() {
  const loadWithFallback = async () => {
    try {
      const response = await fetch(wasmPath);
      const buffer = await response.arrayBuffer();
      return await WebAssembly.compile(buffer);
    } catch (err) {
      throw err;
    }
  }

  if (window.WebAssembly.compileStreaming) {
    try {
      return await WebAssembly.compileStreaming(fetch(wasmPath));
    } catch (err) {
      return loadWithFallback();
    }
  } else {
    return loadWithFallback();
  }
}

function startApp() {
  if (hasRequiredFeatures()) {
    (async () => {
      const wasmModule = await loadWasm();
      // by default, when we call init() with no arguments, it will fetch and compile our module for us
      // but instead, we want to compile it ourselves so we can hold it
      // WebAssembly.Module is the only transferable object (i.e movable between threads without copying)
      // that is also immutable (read-only) from source object (i.e neither copied nor moved)
      // so we can postMessage() it between threads with neither a copy nor a move occuring
      await init(wasmModule);
      const apps = { wasmModule, WasmApp, Digigraph };
      window.attachedWasmApp = apps;
      window.dispatchEvent(new CustomEvent('AttachedWasmAppReady', { detail: apps }));
    })();
  } else {
    console.error('Your browser does not support all required features. The application cannot start.');
    // @TODO redirect to backwards compatible web app
  }
}

startApp();
