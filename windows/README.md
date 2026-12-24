# PiPCove 0.1.13 preview

Frameless mode is optional and uses a small local helper on Windows 10 or 11. When the helper hides Chrome’s title bar, PiPCove shows the Netflix domain directly over the video. Hover or use Tab to reveal the Back to Netflix and Close buttons.

The helper hides the system outline around the video. Drag the right edge, bottom edge, or lower-right corner to resize. The new size applies when you release the pointer.

Drag the Netflix label to move the frameless player. Its new position applies on release. With the player focused, use **Space** or **K** for play and pause, **←** and **→** to skip 10 seconds, **↑** and **↓** for volume, and **M** to mute.

If you already use the Windows preview, turn Frameless window off, close PiP, and replace the `extension` and `windows` files in your existing installation folder. Keep the folder path and `windows/native-host.json` so Chrome retains the extension ID and helper registration. Reload PiPCove in `chrome://extensions`, refresh Netflix, and re-enable Frameless window.

## Set up frameless mode

1. Extract the ZIP to a folder you can keep. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**. Select the `extension` folder. If you already have PiPCove loaded from another folder, disable that copy before using the preview.
2. Copy the new PiPCove extension ID from its card. In PowerShell, open the extracted `windows` folder and run `.\PiPCoveFrameless.exe install YOUR_EXTENSION_ID | Out-Host`. This registers the helper for your Windows account and gives access to that extension ID only.
3. Open the PiPCove toolbar menu, enable **Frameless window**, and approve Chrome’s prompt to communicate with the helper.
4. Open Netflix PiP from Chrome’s media controls. PiPCove remembers the option when you close and reopen PiP or restart Chrome.

**Alt+F4** also closes the focused PiP window. To resize with the keyboard, use **Tab** to focus **Resize picture-in-picture with the arrow keys**, then use the arrow keys. The preview requires Chrome 121 or later.

Turn off **Frameless window** in the toolbar menu to restore the title bar. To unregister the helper, turn off the option first, then run `.\PiPCoveFrameless.exe uninstall | Out-Host` from the `windows` folder. Keep the extracted folder in place while the helper is registered.

## Build the optional helper from source

In Windows PowerShell with .NET Framework 4.8 installed, run the following from this folder.

```powershell
$framework = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
& "$framework\csc.exe" /nologo /target:exe /optimize+ /out:PiPCoveFrameless.exe /r:System.Web.Extensions.dll "/r:$framework\WPF\UIAutomationClient.dll" "/r:$framework\WPF\UIAutomationTypes.dll" "/r:$framework\WPF\WindowsBase.dll" PiPCoveFrameless.cs
```

Keep the native host manifest generated during installation local to your machine.
