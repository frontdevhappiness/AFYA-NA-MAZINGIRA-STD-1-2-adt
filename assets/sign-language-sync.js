(function () {
  "use strict";

  if (window.__adtSignLanguageSyncInstalled) return;
  window.__adtSignLanguageSyncInstalled = true;

  function muteSignVideo(video) {
    if (!(video instanceof HTMLVideoElement) ||
        !/\/content\/i18n\/[^/]+\/video\//.test(String(video.currentSrc || video.src || ""))) return;
    video.defaultMuted = true;
    video.muted = true;
    video.volume = 0;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
  }

  // Session starts are handled by the reader. These media events only keep
  // the companion video silent; they never control either player's transport.
  ["play", "loadedmetadata", "volumechange"].forEach(function (type) {
    window.addEventListener(type, function (event) {
      muteSignVideo(event.target);
    }, true);
  });
})();
