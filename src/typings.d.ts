// !! IMPORTANT !!
// do NOT add any top-level 'import' or 'export'
// to this file, or it will stop being a global declaration file.

interface Window {
  attachedWasmApp: {
    wasmModule: WebAssembly.Module
  }
}

declare const window: Window;
