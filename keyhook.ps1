# Helper for keyhook.js: tells the app when keys go down / up and the mouse moves, only while "Follow my keyboard" is on.
# Nothing is stored. Stops by itself when the app (process $owner) closes.
param([string]$keys, [int]$owner)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Threading; using System.Diagnostics;
public static class HandSpots {
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  struct POINT { public int X, Y; }
  public static void Run(int[] keys, int owner) {
    var was = new bool[256]; POINT last; GetCursorPos(out last); int n = 0;
    while (true) {
      bool any = false;
      foreach (int k in keys) { bool d = (GetAsyncKeyState(k) & 0x8000) != 0; if (d != was[k]) { was[k] = d; any = true; Console.WriteLine((d ? "d " : "u ") + k); } }
      if (n % 2 == 0) { POINT p; GetCursorPos(out p); if (p.X != last.X || p.Y != last.Y) { any = true; Console.WriteLine("m " + (p.X - last.X) + " " + (p.Y - last.Y)); } last = p; }
      if (any) Console.Out.Flush();
      if (++n % 120 == 0) { try { Process.GetProcessById(owner); } catch { return; } }
      Thread.Sleep(16);
    }
  }
}
'@
[HandSpots]::Run([int[]]($keys -split '-'), $owner)
