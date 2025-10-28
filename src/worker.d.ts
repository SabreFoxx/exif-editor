// This tells TypeScript: "Trust me, this module exists.
// When I import from '/pkg/egui_webgl.js',
// it will have these exports."

declare module '/pkg/egui_webgl.js' {
  // Get the *real* types from the wasm-pack .d.ts file.
  // Adjust this path to point to your actual .d.ts file
  // in your public/assets folder.
  export * from '../public/pkg/egui_webgl';

  // We also need to export the 'default' function (which is 'init')
  // (The path above must also be adjusted)
  import init from '../public/pkg/egui_webgl';
  export default init;
}
