# PiPCove 0.1.13

[**Try the interactive demo**](https://astr02430.github.io/pipcove/) · [Download 0.1.13](https://github.com/Astr02430/pipcove/releases/tag/v0.1.13) · [Privacy](https://astr02430.github.io/pipcove/Privacy-Policy.html)

PiPCove opens Netflix in a floating window from Chrome’s media controls. Hover or press Tab to reach playback controls, seek by dragging the timeline, or skip ten seconds either way. Text subtitles stay centered and the window follows the next episode when Netflix changes episodes in the same tab.

The [demo](https://astr02430.github.io/pipcove/) runs inside the page with two silent landscape clips. You can try the controls, resize the player, and watch it stay in place through the next episode without installing anything or signing in.

## Install

1. Use desktop Chrome 121 or later. Download [PiPCove-0.1.13.zip](https://github.com/Astr02430/pipcove/releases/download/v0.1.13/PiPCove-0.1.13.zip) and extract it. Alternatively, download the repository with **Code → Download ZIP**, extract it, and use its `extension` folder.
2. Go to `chrome://extensions`, turn on **Developer mode**, and click **Load unpacked**. Choose the folder containing `manifest.json`. Disable any other copy of PiPCove.
3. Refresh Netflix and play a title with your own account. Choose a subtitle track in Netflix.
4. Open **Control your music, videos and more** on Chrome’s toolbar. Choose **Enter picture-in-picture** on the Netflix card. If the button is missing, pause and resume playback and reopen the menu.

To update an unpacked copy, close PiP, replace the extension files in the same folder, click **Reload** in Chrome’s extensions page, and refresh Netflix.

### Optional frameless window on Windows

The standard player works without a helper. For the frameless preview on Windows 10 or 11, use the [Windows preview ZIP](https://github.com/Astr02430/pipcove/releases/download/v0.1.13/PiPCove-0.1.13-Windows-preview.zip) and follow the [setup and removal instructions](windows/README.md). This optional mode requires native messaging permission. Drag the site label to move the window and drag its right edge, bottom edge, or lower-right corner to resize.

## Controls

| Action | Shortcut |
| --- | --- |
| Play or pause | Space or K |
| Jump ten seconds | ← or → |
| Adjust volume | ↑ or ↓ |
| Mute or unmute | M |
| Focus controls | Tab |

Hover over the speaker or focus it to show the vertical volume slider. On the demo page, **C** toggles captions and **N** moves to the second clip.

Netflix may change its player interface. If the page reloads completely, reopen PiP from Chrome’s media controls.

## Development

Load `extension/` unpacked. Edit `extension/player.js` for the player or `extension/controls/` for the SVG artwork. Reload the extension in Chrome and refresh Netflix to test changes.

GitHub Pages serves `index.html` from the root of `main`. Open it locally to test the demo. The demo shares the extension’s SVGs and keeps a copy of its player CSS in `player-controls.css`. The two local clips use photographs credited on the demo page.

PiPCove is an independent project for Netflix viewers. The code is available under the [MIT License](LICENSE).
