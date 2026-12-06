# PiPCove

PiPCove adds a **Picture-in-Picture** button to Netflix in desktop Chrome. Watch in a floating window with play/pause, volume, a seek slider, ±10-second jumps, and centered text subtitles. When Netflix starts the next episode in the same tab, the floating player follows it.

## Install

1. Download `PiPCove-<version>.zip` from [Releases](https://github.com/Astr02430/pipcove/releases) and extract it.
2. Open `chrome://extensions`, turn on **Developer mode**, and choose **Load unpacked**.
3. Select the extracted folder that contains `manifest.json`.
4. Refresh Netflix, start playing a title, and click **PiP** near the top-right of the player. Use Netflix’s own subtitle menu to choose a track.

PiPCove requires Chrome 116 or later and access to Netflix through your usual account. If Netflix reloads the full page, use the PiP button again. Netflix’s player interface can change, which may affect the seek slider or episode handoff.

## Change or build it locally

Load the repository’s `extension/` directory as an unpacked extension. Edit `button.css` for the page button, `player.js` for the floating player, or `manifest.json` for extension metadata. Reload the extension and refresh Netflix after an edit.

For a release, increment the version in `extension/manifest.json` and create a ZIP of the contents of `extension/` so that `manifest.json` is at the archive root. Upload that ZIP to the GitHub Release and to the same Chrome Web Store item when publishing an update.

## Privacy

Playback details and visible captions are used locally to keep the floating player in sync. Read the [privacy policy](https://astr02430.github.io/pipcove/Privacy-Policy.html).

PiPCove is an independent project for Netflix viewers.

## License

PiPCove is available under the [MIT License](LICENSE).
