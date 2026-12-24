using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using Microsoft.Win32;

internal static class PiPCoveFrameless
{
    private const int BorderColor = 34; // DWMWA_BORDER_COLOR
    private const int FrameRenderingEnabled = 1; // DWMWA_NCRENDERING_ENABLED
    private const int FrameRenderingPolicy = 2; // DWMWA_NCRENDERING_POLICY
    private const uint NoBorder = 0xFFFFFFFE;
    private const uint DefaultBorder = 0xFFFFFFFF;
    private const uint UseWindowStyle = 0;
    private const uint DisableFrameRendering = 1;
    private const int Style = -16; // GWL_STYLE
    private const int ExtendedStyle = -20; // GWL_EXSTYLE
    private const int ClassicFrame = 0x00C40000; // WS_CAPTION | WS_THICKFRAME
    private const int ClassicEdges = 0x00020300; // WS_EX_STATICEDGE | WS_EX_CLIENTEDGE | WS_EX_WINDOWEDGE
    private const uint RefreshFrame = 0x0037; // SWP_FRAMECHANGED without moving, sizing, reordering or activating

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowRect { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowPoint { public int X, Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct MonitorInfo
    {
        public int Size;
        public WindowRect Bounds, WorkArea;
        public uint Flags;
    }

    private delegate bool EnumWindow(IntPtr window, IntPtr unused);
    [DllImport("user32.dll")] private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr awareness);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindow callback, IntPtr unused);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out WindowRect rect);
    [DllImport("user32.dll")] private static extern bool GetClientRect(IntPtr window, out WindowRect rect);
    [DllImport("user32.dll")] private static extern bool ClientToScreen(IntPtr window, ref WindowPoint point);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out int processId);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] private static extern int GetWindowStyle(IntPtr window, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongW")] private static extern int SetWindowStyle(IntPtr window, int index, int value);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern IntPtr MonitorFromRect(ref WindowRect rect, uint flags);
    [DllImport("user32.dll", EntryPoint = "GetMonitorInfoW")] private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder name, int length);
    [DllImport("user32.dll")] private static extern int GetWindowRgn(IntPtr window, IntPtr region);
    [DllImport("user32.dll")] private static extern int SetWindowRgn(IntPtr window, IntPtr region, bool redraw);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out uint value, int size);
    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref uint value, int size);
    [DllImport("gdi32.dll")] private static extern IntPtr CreateRectRgn(int left, int top, int right, int bottom);
    [DllImport("gdi32.dll")] private static extern bool DeleteObject(IntPtr region);
    [DllImport("gdi32.dll")] private static extern bool EqualRgn(IntPtr first, IntPtr second);
    [DllImport("gdi32.dll")] private static extern int CombineRgn(IntPtr destination, IntPtr first, IntPtr second, int mode);

    private static readonly Condition Player = new AndCondition(
        new PropertyCondition(AutomationElement.AutomationIdProperty, "pipcove-window"),
        new PropertyCondition(AutomationElement.NameProperty, "PiPCove player"));
    private static readonly Condition Netflix = new OrCondition(
        new PropertyCondition(AutomationElement.NameProperty, "netflix.com"),
        new PropertyCondition(AutomationElement.NameProperty, "www.netflix.com"));

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            if (args.Length > 0 && (args[0] == "install" || args[0] == "uninstall")) return Register(args);
            using (var input = new BinaryReader(Console.OpenStandardInput(), Encoding.UTF8))
            using (var output = new BinaryWriter(Console.OpenStandardOutput(), Encoding.UTF8))
            using (var mutex = new Mutex(false, @"Local\PiPCoveFrameless"))
            using (var window = new Clip())
            {
                if (!IsEnabled(ReadRequest(input), true)) return 0;
                bool acquired;
                try { acquired = mutex.WaitOne(0); }
                catch (AbandonedMutexException) { acquired = true; }
                if (!acquired) { SendState(output, "missing"); return 1; }
                try
                {
                    SetThreadDpiAwarenessContext(new IntPtr(-4)); // Per-monitor DPI aware v2
                    SendState(output, "ready");
                    var nextRequest = Task.Run(() => ReadRequest(input));
                    var discovery = Stopwatch.StartNew();
                    bool reportedClipped = false;
                    window.Find();
                    while (true)
                    {
                        if (window.Clipped != reportedClipped)
                        {
                            reportedClipped = window.Clipped;
                            SendState(output, reportedClipped ? "clipped" : "restored");
                        }
                        if (nextRequest.Wait(120))
                        {
                            var request = nextRequest.Result;
                            if (request == null || IsEnabled(request, false))
                            {
                                window.Restore();
                                if (request != null) SendState(output, "off");
                                break;
                            }
                            object x, y;
                            if (request.TryGetValue("dx", out x) && request.TryGetValue("dy", out y) &&
                                x is int && y is int && Math.Abs((long)(int)x) <= 8192 && Math.Abs((long)(int)y) <= 8192)
                                window.Move((int)x, (int)y);
                            nextRequest = Task.Run(() => ReadRequest(input));
                        }
                        if (window.Update()) continue;
                        if (discovery.ElapsedMilliseconds < 750) continue;
                        window.Find();
                        discovery.Restart();
                    }
                }
                finally { mutex.ReleaseMutex(); }
            }
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            return 1;
        }
    }

    private static int Register(string[] args)
    {
        const string name = "com.pipcove.frameless";
        const string registryPath = @"Software\Google\Chrome\NativeMessagingHosts\" + name;
        string executable = typeof(PiPCoveFrameless).Assembly.Location;
        string manifest = Path.Combine(Path.GetDirectoryName(executable), "native-host.json");
        string existingManifest;
        using (var existing = Registry.CurrentUser.OpenSubKey(registryPath))
            existingManifest = existing == null ? null : existing.GetValue("") as string;
        if (!string.IsNullOrEmpty(existingManifest) && !StringComparer.OrdinalIgnoreCase.Equals(existingManifest, manifest))
            throw new InvalidOperationException("A different PiPCove helper is already registered. Unregister it before setting up this copy.");

        if (args[0] == "uninstall")
        {
            if (existingManifest != null) Registry.CurrentUser.DeleteSubKey(registryPath);
            Console.WriteLine("PiPCove Windows helper registration removed.");
            return 0;
        }

        if (args.Length != 2 || !Regex.IsMatch(args[1], "\\A[a-p]{32}\\z"))
            throw new ArgumentException("Run PiPCoveFrameless.exe install with the ID shown on the PiPCove extension card.");

        var definition = new JavaScriptSerializer().Serialize(new {
            name = name,
            description = "PiPCove Windows frameless companion",
            path = executable,
            type = "stdio",
            allowed_origins = new[] { "chrome-extension://" + args[1] + "/" }
        });
        File.WriteAllText(manifest, definition, new UTF8Encoding(false));
        using (var key = Registry.CurrentUser.CreateSubKey(registryPath))
            key.SetValue("", manifest, RegistryValueKind.String);
        Console.WriteLine("PiPCove helper registered. Enable Frameless window from the PiPCove toolbar menu.");
        return 0;
    }

    private static Dictionary<string, object> ReadRequest(BinaryReader input)
    {
        uint length;
        try { length = input.ReadUInt32(); }
        catch (EndOfStreamException) { return null; }
        if (length == 0 || length > 256) throw new InvalidDataException("Invalid PiPCove message length.");
        byte[] bytes = input.ReadBytes((int)length);
        if (bytes.Length != length) return null;
        return new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(bytes));
    }

    private static bool IsEnabled(Dictionary<string, object> message, bool expected)
    {
        object enabled;
        return message != null && message.TryGetValue("enabled", out enabled) && enabled is bool && (bool)enabled == expected;
    }

    private static void SendState(BinaryWriter output, string state)
    {
        byte[] bytes = Encoding.UTF8.GetBytes("{\"state\":\"" + state + "\"}");
        output.Write(bytes.Length);
        output.Write(bytes);
        output.Flush();
    }

    private sealed class Clip : IDisposable
    {
        private IntPtr window, originalRegion, appliedRegion;
        private int ownerProcess, width, height;
        private uint ownerThread, dpi;
        private int outlineAttribute;
        private int removedStyle, removedExtendedStyle;
        private uint originalOutline;
        private AutomationElement player;
        private bool refreshClip;

        public bool Clipped { get { return appliedRegion != IntPtr.Zero; } }

        public void Find()
        {
            EnumWindows((candidate, unused) =>
            {
                if (!IsWindowVisible(candidate) || (GetWindowStyle(candidate, ExtendedStyle) & 0x8) == 0) return true;
                var windowClass = new StringBuilder(64);
                GetClassName(candidate, windowClass, windowClass.Capacity);
                if (windowClass.ToString() != "Chrome_WidgetWin_1") return true;
                int processId;
                uint thread = GetWindowThreadProcessId(candidate, out processId);
                if (thread == 0) return true;
                try
                {
                    using (var process = Process.GetProcessById(processId))
                        if (process.ProcessName != "chrome") return true;
                    var frame = AutomationElement.FromHandle(candidate);
                    var candidatePlayer = frame.FindFirst(TreeScope.Descendants, Player);
                    if (candidatePlayer == null || frame.FindFirst(TreeScope.Descendants, Netflix) == null) return true;
                    WindowRect bounds;
                    if (!GetWindowRect(candidate, out bounds)) return true;
                    uint scale = GetDpiForWindow(candidate);
                    double top = candidatePlayer.Current.BoundingRectangle.Top - bounds.Top;
                    if (scale == 0 || top < 16 * scale / 96.0 || top > 80 * scale / 96.0) return true;

                    window = candidate;
                    ownerThread = thread;
                    ownerProcess = processId;
                    dpi = scale;
                    player = candidatePlayer;
                    return !Update();
                }
                catch (ArgumentException) { return true; }
                catch (ElementNotAvailableException) { return true; }
                catch (COMException) { return true; }
            }, IntPtr.Zero);
        }

        private bool StillOwnsWindow()
        {
            int processId;
            return window != IntPtr.Zero && GetWindowThreadProcessId(window, out processId) == ownerThread && processId == ownerProcess;
        }

        public void Move(int dx, int dy)
        {
            WindowRect bounds;
            if (!Clipped || !StillOwnsWindow() || !GetWindowRect(window, out bounds)) return;
            int moveX = (int)Math.Round(dx * dpi / 96.0);
            int moveY = (int)Math.Round(dy * dpi / 96.0);
            var destination = new WindowRect {
                Left = bounds.Left + moveX, Top = bounds.Top + moveY,
                Right = bounds.Right + moveX, Bottom = bounds.Bottom + moveY
            };
            var monitor = MonitorFromRect(ref destination, 2);
            var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
            if (!GetMonitorInfo(monitor, ref info)) return;
            int left = Math.Max(info.WorkArea.Left, Math.Min(destination.Left, info.WorkArea.Right - (bounds.Right - bounds.Left)));
            int top = Math.Max(info.WorkArea.Top, Math.Min(destination.Top, info.WorkArea.Bottom - (bounds.Bottom - bounds.Top)));
            SetWindowPos(window, IntPtr.Zero, left, top, 0, 0, 0x0015); // Preserve size, stacking and focus.
        }

        public bool Update()
        {
            WindowRect bounds;
            if (!StillOwnsWindow() || !GetWindowRect(window, out bounds) || !IsWindowVisible(window))
            {
                Restore();
                return false;
            }

            uint currentDpi = GetDpiForWindow(window);
            if (currentDpi == 0) return true;
            if (currentDpi != dpi)
            {
                Restore();
                return false;
            }

            int newWidth = bounds.Right - bounds.Left;
            int newHeight = bounds.Bottom - bounds.Top;
            if (newWidth <= 0 || newHeight <= 0) return true;
            IntPtr current = CreateRectRgn(0, 0, 0, 0);
            bool hasRegion = GetWindowRgn(window, current) != 0;
            bool ours = hasRegion && appliedRegion != IntPtr.Zero && EqualRgn(current, appliedRegion);
            bool resized = newWidth != width || newHeight != height;
            if (!ours || resized || refreshClip)
            {
                WindowRect clip;
                if (!TryGetPlayerClip(bounds, out clip))
                {
                    Free(ref current);
                    return true;
                }
                if (!ours)
                {
                    Free(ref originalRegion);
                    if (hasRegion)
                    {
                        originalRegion = current;
                        current = IntPtr.Zero;
                    }
                }

                IntPtr crop = CreateRectRgn(clip.Left, clip.Top, clip.Right, clip.Bottom);
                if (originalRegion != IntPtr.Zero) CombineRgn(crop, crop, originalRegion, 1);
                IntPtr snapshot = CreateRectRgn(0, 0, 0, 0);
                CombineRgn(snapshot, crop, IntPtr.Zero, 5);
                if (SetWindowRgn(window, crop, true) != 0)
                {
                    Free(ref appliedRegion);
                    appliedRegion = snapshot;
                    width = newWidth;
                    height = newHeight;
                    refreshClip = false;
                    if (outlineAttribute == 0)
                    {
                        HideOutline();
                        // The classic Windows frame can change the viewport after DWM is disabled.
                        refreshClip = outlineAttribute == FrameRenderingPolicy;
                    }
                }
                else
                {
                    Free(ref crop);
                    Free(ref snapshot);
                }
            }
            Free(ref current);
            return true;
        }

        private bool TryGetPlayerClip(WindowRect bounds, out WindowRect clip)
        {
            clip = new WindowRect();
            try
            {
                var viewport = player.Current.BoundingRectangle;
                if (viewport.IsEmpty) return false;
                clip.Left = Math.Max(0, (int)Math.Ceiling(viewport.Left - bounds.Left));
                clip.Top = Math.Max(0, (int)Math.Ceiling(viewport.Top - bounds.Top));
                clip.Right = Math.Min(bounds.Right - bounds.Left, (int)Math.Floor(viewport.Right - bounds.Left));
                clip.Bottom = Math.Min(bounds.Bottom - bounds.Top, (int)Math.Floor(viewport.Bottom - bounds.Top));
                WindowRect client;
                var origin = new WindowPoint();
                if (GetClientRect(window, out client) && ClientToScreen(window, ref origin))
                {
                    clip.Left = Math.Max(clip.Left, origin.X - bounds.Left);
                    clip.Top = Math.Max(clip.Top, origin.Y - bounds.Top);
                    int clientRight = origin.X + client.Right - bounds.Left;
                    int clientBottom = origin.Y + client.Bottom - bounds.Top;
                    if (removedStyle != 0 || removedExtendedStyle != 0)
                    {
                        // The accessibility rectangle can lag Chrome's client size during a resize.
                        clip.Right = Math.Min(bounds.Right - bounds.Left, clientRight);
                        clip.Bottom = Math.Min(bounds.Bottom - bounds.Top, clientBottom);
                    }
                    else
                    {
                        clip.Right = Math.Min(clip.Right, clientRight);
                        clip.Bottom = Math.Min(clip.Bottom, clientBottom);
                    }
                }
                return clip.Right > clip.Left && clip.Bottom > clip.Top;
            }
            catch (ElementNotAvailableException) { return false; }
            catch (COMException) { return false; }
        }

        private void HideOutline()
        {
            if (DwmGetWindowAttribute(window, BorderColor, out originalOutline, sizeof(uint)) != 0)
                originalOutline = DefaultBorder;
            uint color = NoBorder;
            if (DwmSetWindowAttribute(window, BorderColor, ref color, sizeof(uint)) == 0)
            {
                outlineAttribute = BorderColor;
                return;
            }

            // Windows 10 has no border color setting. Hide its compositor frame while cropped.
            uint enabled;
            uint policy = DisableFrameRendering;
            if (DwmGetWindowAttribute(window, FrameRenderingEnabled, out enabled, sizeof(uint)) == 0 &&
                enabled != 0 && DwmSetWindowAttribute(window, FrameRenderingPolicy, ref policy, sizeof(uint)) == 0)
            {
                outlineAttribute = FrameRenderingPolicy;
                originalOutline = UseWindowStyle;
                int style = GetWindowStyle(window, Style);
                int extendedStyle = GetWindowStyle(window, ExtendedStyle);
                removedStyle = style & ClassicFrame;
                removedExtendedStyle = extendedStyle & ClassicEdges;
                if (removedStyle != 0) SetWindowStyle(window, Style, style & ~removedStyle);
                if (removedExtendedStyle != 0) SetWindowStyle(window, ExtendedStyle, extendedStyle & ~removedExtendedStyle);
                SetWindowPos(window, IntPtr.Zero, 0, 0, 0, 0, RefreshFrame);
            }
        }

        public void Restore()
        {
            if (StillOwnsWindow())
            {
                if (removedStyle != 0 || removedExtendedStyle != 0)
                {
                    if (removedStyle != 0)
                        SetWindowStyle(window, Style, GetWindowStyle(window, Style) | removedStyle);
                    if (removedExtendedStyle != 0)
                        SetWindowStyle(window, ExtendedStyle, GetWindowStyle(window, ExtendedStyle) | removedExtendedStyle);
                    SetWindowPos(window, IntPtr.Zero, 0, 0, 0, 0, RefreshFrame);
                }
                if (appliedRegion != IntPtr.Zero)
                {
                    IntPtr current = CreateRectRgn(0, 0, 0, 0);
                    if (GetWindowRgn(window, current) != 0 && EqualRgn(current, appliedRegion) &&
                        SetWindowRgn(window, originalRegion, true) != 0) originalRegion = IntPtr.Zero;
                    Free(ref current);
                }
                if (outlineAttribute != 0)
                    DwmSetWindowAttribute(window, outlineAttribute, ref originalOutline, sizeof(uint));
            }
            outlineAttribute = 0;
            removedStyle = removedExtendedStyle = 0;
            player = null;
            refreshClip = false;
            Free(ref originalRegion);
            Free(ref appliedRegion);
            window = IntPtr.Zero;
        }

        private static void Free(ref IntPtr region)
        {
            if (region != IntPtr.Zero) DeleteObject(region);
            region = IntPtr.Zero;
        }

        public void Dispose() { Restore(); }
    }
}
