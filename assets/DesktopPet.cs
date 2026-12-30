// XiaoYuJi desktop companion. C# 5, .NET Framework 4.8, Microsoft WebView2 SDK.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Drawing = System.Drawing;
using Forms = System.Windows.Forms;

namespace XiaoYuJi {
    static class Program {
        internal static readonly string Base = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        internal static readonly string State = Directory.GetParent(Base).FullName;
        internal static readonly string Web = Path.Combine(Base, "web");
        internal static readonly string Stop = Path.Combine(State, "pet.stop");
        internal static readonly string Ready = Path.Combine(State, "pet.ready");
        static readonly string ErrorPath = Path.Combine(State, "pet.error");
        static readonly string Pid = Process.GetCurrentProcess().Id.ToString(CultureInfo.InvariantCulture);

        internal static void Error(Exception ex) {
            try { File.WriteAllText(ErrorPath, ex.ToString()); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        }
        internal static void Visible() { File.WriteAllText(Ready, Pid); }

        [STAThread]
        static int Main() {
            try {
                string key;
                using (var hash = SHA256.Create())
                    key = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(State.ToUpperInvariant()))).Replace("-", "");
                bool first;
                using (var mutex = new Mutex(true, @"Local\XiaoYuJi_" + key, out first)) {
                    if (!first) return 0;
                    try {
                        using (var owner = new FileStream(Path.Combine(State, "pet.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.Read)) {
                            byte[] bytes = Encoding.ASCII.GetBytes(Pid);
                            owner.SetLength(0);
                            owner.Write(bytes, 0, bytes.Length);
                            owner.Flush();
                            try {
                                File.Delete(Ready);
                                File.Delete(ErrorPath);
                                if (File.Exists(Stop)) return 0;
                                return Run();
                            }
                            finally {
                                // Clear the pid while we still own the exclusive writer handle.
                                owner.SetLength(0);
                                owner.Flush();
                                if (File.Exists(Ready) && File.ReadAllText(Ready) == Pid)
                                    File.Delete(Ready);
                            }
                        }
                    } finally { mutex.ReleaseMutex(); }
                }
            } catch (Exception ex) { Error(ex); return 1; }
        }

        static int Run() {
            if (!File.Exists(Path.Combine(Web, "index.html"))) throw new FileNotFoundException("缺少小鱼机页面 web/index.html。");
            var app = new Application();
            app.DispatcherUnhandledException += delegate(object sender, DispatcherUnhandledExceptionEventArgs e) {
                Error(e.Exception);
                e.Handled = true;
                app.Shutdown(1);
            };
            return app.Run(new PetWindow());
        }
    }

    sealed class PetWindow : Window {
        const string Origin = "https://xiaoyuji.local/";
        const string PageUrl = Origin + "index.html";
        const int GwlExStyle = -20, Transparent = 0x20, ToolWindow = 0x80;
        const int HitTest = 0x84, DisplayChange = 0x7e, SettingChange = 0x1a, DpiChange = 0x2e0;
        [StructLayout(LayoutKind.Sequential)] struct ScreenPoint { public int X, Y; }
        [DllImport("user32.dll")] static extern bool GetCursorPos(out ScreenPoint cursor);
        [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int ReadStyle(IntPtr handle, int index);
        [DllImport("user32.dll", EntryPoint = "SetWindowLongW")] static extern int WriteStyle(IntPtr handle, int index, int value);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr handle);

        readonly WebView2CompositionControl browser = new WebView2CompositionControl();
        readonly DispatcherTimer poll = new DispatcherTimer(DispatcherPriority.Input);
        readonly DispatcherTimer control = new DispatcherTimer();
        readonly Stopwatch startup = Stopwatch.StartNew();
        readonly Stopwatch releaseDelay = new Stopwatch();
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32768, RecursionLimit = 5 };
        readonly Forms.NotifyIcon tray = new Forms.NotifyIcon();
        readonly Forms.ContextMenuStrip menu = new Forms.ContextMenuStrip();
        readonly Forms.ToolStripMenuItem toggle = new Forms.ToolStripMenuItem("隐藏小鱼机");
        readonly DrawingVisualRegions targets = new DrawingVisualRegions();
        IntPtr hwnd;
        Drawing.Icon icon;
        CoreWebView2 core;
        bool ready, showing, dragging, closing;
        string lastZones;

        public PetWindow() {
            Title = "小鱼机";
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            Topmost = true;
            ShowActivated = false;
            ShowInTaskbar = false;
            WindowStartupLocation = WindowStartupLocation.Manual;
            Opacity = 0;
            FitWorkArea();
            browser.DefaultBackgroundColor = Drawing.Color.FromArgb(0, 0, 0, 0);
            browser.AllowExternalDrop = false;
            var grid = new Grid();
            grid.Children.Add(targets);
            grid.Children.Add(browser);
            Content = grid;
            SourceInitialized += delegate {
                hwnd = new WindowInteropHelper(this).Handle;
                HwndSource.FromHwnd(hwnd).AddHook(WindowMessage);
                PassThrough(true);
            };
            Loaded += Start;
            control.Interval = TimeSpan.FromMilliseconds(200);
            control.Tick += delegate {
                if (File.Exists(Program.Stop)) Exit(null);
                else if (!ready && startup.Elapsed.TotalSeconds > 45) Exit(new TimeoutException("等待小鱼机页面就绪超时。"));
            };
            poll.Interval = TimeSpan.FromMilliseconds(16);
            poll.Tick += delegate { CheckPointer(); };
        }

        void FitWorkArea() {
            Rect area = SystemParameters.WorkArea;
            Left = area.Left;
            Top = area.Top;
            Width = area.Width;
            Height = area.Height;
        }

        IntPtr WindowMessage(IntPtr handle, int message, IntPtr wParam, IntPtr lParam, ref bool handled) {
            if (message == HitTest && !dragging && !Inside()) {
                handled = true;
                return new IntPtr(-1); // HTTRANSPARENT, also cover the interval between cursor polls.
            }
            if (!closing && (message == DisplayChange || message == DpiChange || message == SettingChange))
                Dispatcher.BeginInvoke(new Action(FitWorkArea), DispatcherPriority.Background);
            return IntPtr.Zero;
        }

        void PassThrough(bool pass) {
            if (hwnd == IntPtr.Zero) return;
            int previous = ReadStyle(hwnd, GwlExStyle);
            int next = (previous | ToolWindow) & ~Transparent;
            if (pass) next |= Transparent;
            if (next != previous) WriteStyle(hwnd, GwlExStyle, next);
        }

        bool Inside() {
            ScreenPoint cursor;
            if (!ready || !IsVisible || !targets.Any || !GetCursorPos(out cursor)) return false;
            // Zoom/pinch are disabled. WPF logical units and WebView CSS pixels match.
            return targets.Contains(PointFromScreen(new Point(cursor.X, cursor.Y)));
        }

        static bool PrimaryButtonDown() {
            return GetAsyncKeyState(SystemParameters.SwapButtons ? 2 : 1) < 0;
        }

        void CheckPointer() {
            // WM_LBUTTONUP may still be queued even though the physical button
            // is already up. Let the page finish its drag first, with a bounded
            // fallback for a missing drag-end after focus or capture is lost.
            if (dragging) {
                if (PrimaryButtonDown()) releaseDelay.Reset();
                else if (!releaseDelay.IsRunning) releaseDelay.Start();
                else if (releaseDelay.ElapsedMilliseconds >= 120) EndDrag();
            }
            bool active = ready && IsVisible && (targets.Any || dragging);
            PassThrough(!active || (!dragging && !Inside()));
            poll.IsEnabled = active;
        }

        void EndDrag() {
            if (!dragging) return;
            dragging = false;
            releaseDelay.Reset();
            if (Mouse.Captured == browser) Mouse.Capture(null);
        }

        void SetShown(bool show) {
            if (!ready || closing) return;
            if (show) Show();
            else {
                EndDrag();
                Hide();
            }
            toggle.Text = show ? "隐藏小鱼机" : "显示小鱼机";
            CheckPointer();
        }

        static Drawing.Icon TrayIcon() {
            foreach (string path in new[] { Path.Combine(Program.Web, "assets", "solid-icon.png"), Path.Combine(Program.Web, "solid-icon.png") }) {
                if (!File.Exists(path)) continue;
                try {
                    using (var image = new Drawing.Bitmap(path))
                    using (var small = new Drawing.Bitmap(image, 32, 32)) {
                        IntPtr handle = small.GetHicon();
                        try { return (Drawing.Icon)Drawing.Icon.FromHandle(handle).Clone(); }
                        finally { DestroyIcon(handle); }
                    }
                } catch (ArgumentException) { } catch (IOException) { }
            }
            return (Drawing.Icon)Drawing.SystemIcons.Application.Clone();
        }

        void ShowTray() {
            icon = TrayIcon();
            tray.Icon = icon;
            tray.Text = "小鱼机";
            menu.Items.Add("回到右下角", null, delegate {
                if (!ready || closing) return;
                SetShown(true);
                core.PostWebMessageAsString("home");
            });
            toggle.Click += delegate { SetShown(!IsVisible); };
            menu.Items.Add(toggle);
            menu.Items.Add("退出", null, delegate { Exit(null); });
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += delegate { SetShown(!IsVisible); };
            tray.Visible = true;
        }

        async void Start(object sender, RoutedEventArgs args) {
            Loaded -= Start;
            control.Start();
            try {
                var options = new CoreWebView2EnvironmentOptions();
                options.AdditionalBrowserArguments = "--disable-background-networking --disable-sync --host-resolver-rules=\"MAP * ~NOTFOUND\"";
                var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.State, "profile"), options);
                if (closing) return;
                var controller = environment.CreateCoreWebView2ControllerOptions();
                controller.DefaultBackgroundColor = Drawing.Color.FromArgb(0, 0, 0, 0);
                await browser.EnsureCoreWebView2Async(environment, controller);
                if (closing) return;
                core = browser.CoreWebView2;
                var settings = core.Settings;
                settings.AreDefaultContextMenusEnabled = false;
                settings.AreDevToolsEnabled = false;
                settings.AreHostObjectsAllowed = false;
                settings.AreBrowserAcceleratorKeysEnabled = false;
                settings.AreDefaultScriptDialogsEnabled = false;
                settings.IsBuiltInErrorPageEnabled = false;
                settings.IsStatusBarEnabled = false;
                settings.IsZoomControlEnabled = false;
                settings.IsPinchZoomEnabled = false;
                settings.IsSwipeNavigationEnabled = false;
                settings.IsGeneralAutofillEnabled = false;
                settings.IsPasswordAutosaveEnabled = false;
                settings.IsWebMessageEnabled = true;
                core.SetVirtualHostNameToFolderMapping("xiaoyuji.local", Program.Web, CoreWebView2HostResourceAccessKind.Deny);
                core.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
                core.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs e) { e.State = CoreWebView2PermissionState.Deny; };
                core.LaunchingExternalUriScheme += delegate(object s, CoreWebView2LaunchingExternalUriSchemeEventArgs e) { e.Cancel = true; };
                core.DownloadStarting += delegate(object s, CoreWebView2DownloadStartingEventArgs e) { e.Cancel = true; };
                core.FrameNavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) { e.Cancel = true; };
                core.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) { e.Cancel = e.Uri != PageUrl || ready; };
                core.NavigationCompleted += delegate(object s, CoreWebView2NavigationCompletedEventArgs e) {
                    if (!ready && !e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                        Exit(new InvalidOperationException("本地页面加载失败 " + e.WebErrorStatus));
                };
                core.ProcessFailed += delegate(object s, CoreWebView2ProcessFailedEventArgs e) {
                    if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                        e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                        Exit(new InvalidOperationException("WebView2 已中断 " + e.ProcessFailedKind));
                };
                core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
                core.WebResourceRequested += delegate(object s, CoreWebView2WebResourceRequestedEventArgs e) {
                    string url = e.Request.Uri;
                    if (!url.StartsWith(Origin, StringComparison.Ordinal) &&
                        !url.StartsWith("blob:" + Origin, StringComparison.Ordinal) &&
                        !url.StartsWith("data:", StringComparison.Ordinal))
                        e.Response = environment.CreateWebResourceResponse(Stream.Null, 403, "Offline", "Content-Type: text/plain");
                };
                core.WebMessageReceived += Message;
                core.Navigate(PageUrl);
            } catch (Exception ex) { Exit(ex); }
        }

        void Message(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
            if (closing || e.Source != PageUrl) return;
            string message;
            try { message = e.TryGetWebMessageAsString(); }
            catch (ArgumentException) { return; }
            catch (InvalidOperationException) { return; }
            if (message == null) return;
            if (message == "quit") { Exit(null); return; }
            if (message == "ready" && !showing) {
                showing = true;
                Opacity = 1;
                Dispatcher.BeginInvoke(new Action(delegate {
                    if (closing) return;
                    ready = true;
                    ShowTray();
                    CheckPointer();
                    Program.Visible();
                }), DispatcherPriority.ContextIdle);
                return;
            }
            if (message.StartsWith("zones:", StringComparison.Ordinal)) {
                if (message == lastZones) return;
                lastZones = message.Length > 32774 ? null : message;
                double[][] rows = null;
                if (lastZones != null && IsNumericArray(message)) {
                    try { rows = json.Deserialize<double[][]>(message.Substring(6)); }
                    catch (ArgumentException) { }
                    catch (InvalidOperationException) { }
                    catch (FormatException) { }
                    catch (OverflowException) { }
                }
                targets.Update(rows);
            } else if (message == "drag-start" && ready && IsVisible && PrimaryButtonDown()) {
                dragging = true;
                Mouse.Capture(browser, CaptureMode.Element);
            } else if (message == "drag-end") EndDrag();
            else return;
            CheckPointer();
        }

        // Only nested numeric JSON arrays are accepted here, never objects.
        static bool IsNumericArray(string text) {
            for (int i = 6; i < text.Length; i++) {
                char c = text[i];
                if ((c < '0' || c > '9') && "[],.-+eE \t\r\n".IndexOf(c) < 0) return false;
            }
            return true;
        }

        void Exit(Exception error) {
            if (closing) return;
            closing = true;
            if (error != null) Program.Error(error);
            Dispatcher.BeginInvoke(new Action(delegate { Application.Current.Shutdown(error == null ? 0 : 1); }));
        }

        protected override void OnClosed(EventArgs args) {
            closing = true;
            control.Stop();
            poll.Stop();
            EndDrag();
            tray.Visible = false;
            tray.Dispose();
            menu.Dispose();
            if (icon != null) icon.Dispose();
            browser.Dispose();
            base.OnClosed(args);
        }
    }

    // Fully transparent pixels in a layered HWND cannot receive input. Keep a
    // one-alpha backing only beneath explicitly interactive areas, never under
    // the rest of the desktop. Drawing does not participate in WPF hit testing.
    sealed class DrawingVisualRegions : FrameworkElement {
        static readonly Brush Fill = new SolidColorBrush(Color.FromArgb(1, 128, 128, 128));
        readonly Rect[] regions = new Rect[128];
        int count;
        public bool Any { get { return count > 0; } }
        public DrawingVisualRegions() { IsHitTestVisible = false; }
        public void Update(double[][] rows) {
            count = 0;
            if (rows != null) foreach (var row in rows) {
                if (count == regions.Length) break;
                if (row == null || row.Length != 4 || !(Math.Abs(row[0]) < 100000 && Math.Abs(row[1]) < 100000 &&
                    row[2] > 0 && row[2] < 100000 && row[3] > 0 && row[3] < 100000)) continue;
                regions[count++] = new Rect(row[0], row[1], row[2], row[3]);
            }
            InvalidateVisual();
        }
        public bool Contains(Point p) {
            for (int i = 0; i < count; i++) if (regions[i].Contains(p)) return true;
            return false;
        }
        protected override void OnRender(DrawingContext dc) {
            for (int i = 0; i < count; i++) dc.DrawRectangle(Fill, null, regions[i]);
        }
    }
}
