# PiPCove

PiPCove opens Netflix in a floating window from Chrome’s **Control your music, videos and more** menu. The floating player has play/pause, volume, a seek slider, ±10-second jumps, and centered text subtitles. When Netflix starts the next episode in the same tab, the floating player follows it.

## Install

1. Download `PiPCove-<version>.zip` from [Releases](https://github.com/Astr02430/pipcove/releases) and extract it.
2. Open `chrome://extensions`, turn on **Developer mode**, and choose **Load unpacked**.
3. Select the extracted folder that contains `manifest.json`.
4. Refresh Netflix and start playing a title. In Chrome’s toolbar, open **Control your music, videos and more**, then choose **Enter picture-in-picture** on the Netflix card. If the button is missing, pause and resume playback, then reopen the menu. Use Netflix’s subtitle menu to choose a track.
5. Hover over the speaker or focus it with **Tab** to open the vertical volume slider. Click the speaker to mute or unmute. Use the arrow keys on the focused slider to adjust volume and **Escape** to close it.

PiPCove requires Chrome 116 or later and access to Netflix through your usual account. If Netflix reloads the full page, use the PiP button again. Netflix’s player interface can change, which may affect the seek slider or episode handoff.

## Change or build it locally

Load the repository’s `extension/` directory as an unpacked extension. Edit `player.js` for the Chrome media action and floating player, `controls/` for the control artwork, or `manifest.json` for extension metadata. Reload the extension and refresh Netflix after an edit.

For a release, increment the version in `extension/manifest.json` and create a ZIP of the contents of `extension/` plus the repository’s `LICENSE` file. Keep `manifest.json` at the archive root. Attach the ZIP to the GitHub Release and use the same Chrome Web Store item when publishing a store update.

## Privacy

Playback details and visible captions are used locally to keep the floating player in sync. Read the [privacy policy](https://astr02430.github.io/pipcove/Privacy-Policy.html).

PiPCove is an independent project for Netflix viewers.

## License

PiPCove is available under the [MIT License](LICENSE).
