# Helper for keyhook.js: tells the app when keys go down / up and how the mouse moves, only while the streamer desk follows
# your keyboard and mouse. Nothing is stored. Stops by itself when the app (process $owner) closes.
# Mouse movement is read as raw input, so it also works in games that hold the cursor in place.
param([string]$keys, [int]$owner)
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Diagnostics; using System.Windows.Forms;
public class HandSpots : NativeWindow {
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll", SetLastError = true)] static extern bool RegisterRawInputDevices(DEVICE[] d, uint n, uint size);
  [DllImport("user32.dll")] static extern uint GetRawInputData(IntPtr h, uint cmd, byte[] data, ref uint size, uint header);
  [StructLayout(LayoutKind.Sequential)] struct DEVICE { public ushort Page, Usage; public uint Flags; public IntPtr Target; }
  static int[] keys; static int owner, n, dx, dy; static bool[] was = new bool[256];
  HandSpots() {
    CreateHandle(new CreateParams { Parent = new IntPtr(-3) });   // a window that only receives messages
    var d = new[] { new DEVICE { Page = 1, Usage = 2, Flags = 0x100, Target = Handle } };   // mouse, also while another window is in front
    if (!RegisterRawInputDevices(d, 1, (uint)Marshal.SizeOf(typeof(DEVICE)))) Console.WriteLine("e " + Marshal.GetLastWin32Error());
  }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0xFF) {
      var b = new byte[128]; uint size = 128, head = (uint)(8 + 2 * IntPtr.Size);
      uint got = GetRawInputData(m.LParam, 0x10000003, b, ref size, head);
      if (got != 0xFFFFFFFF && got >= head + 20 && BitConverter.ToUInt32(b, 0) == 0 && (b[head] & 1) == 0) { dx += BitConverter.ToInt32(b, (int)head + 12); dy += BitConverter.ToInt32(b, (int)head + 16); }
    }
    base.WndProc(ref m);
  }
  static void Tick(object o, EventArgs e) {
    bool any = false;
    foreach (int k in keys) { bool d = (GetAsyncKeyState(k) & 0x8000) != 0; if (d != was[k]) { was[k] = d; any = true; Console.WriteLine((d ? "d " : "u ") + k); } }
    if (dx != 0 || dy != 0) { any = true; Console.WriteLine("m " + dx + " " + dy); dx = dy = 0; }
    if (any) Console.Out.Flush();
    if (++n % 120 == 0) { try { Process.GetProcessById(owner); } catch { Application.Exit(); } }
  }
  public static void Run(int[] k, int o) {
    keys = k; owner = o;
    var w = new HandSpots(); var t = new Timer { Interval = 15 }; t.Tick += Tick; t.Start();
    Application.Run(); GC.KeepAlive(w);
  }
}
'@
[HandSpots]::Run([int[]]($keys -split '-'), $owner)
