// Desktop and embedded native clients never enter the artwork path.
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('nativeControls') === '1' || params.get('embeddedClient') || !matchMedia('(any-pointer: coarse)').matches) return;
  import('/emuhub-touch-controls.js?v=2').then(module => module.startMobileArtwork()).catch(() => {});
})();
