import init, { WasmApp, Digigraph } from './pkg/egui_webgl.js';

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
    if (cachedResult !== null) {
      return cachedResult;
    }

    const hasWorker = (typeof window.Worker === 'function');
    const hasWasm = (typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function');
    let hasWebGL2 = false;
    try {
      hasWebGL2 = !!(document.createElement('canvas').getContext('webgl2'));
    } catch (e) {
      hasWebGL2 = false;
    }
    cachedResult = hasWorker && hasWasm && hasWebGL2;
    return cachedResult;
  };
})();

if (hasRequiredFeatures()) {
  startApp();
} else {
  console.error('Your browser does not support all required features. The application cannot start.');
}

async function startApp() {
  await init();
  const apps = { WasmApp, Digigraph };
  window.attachedWasmApp = apps;
  window.dispatchEvent(new CustomEvent('AttachedWasmAppReady', { detail: apps }));
}
