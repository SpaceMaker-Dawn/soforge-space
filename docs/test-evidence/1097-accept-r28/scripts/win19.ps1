# p688-winprobe.ps1 - enumerate / close top-level windows of the test Electron instance.
# ASCII only: Windows PowerShell 5.1 reads BOM-less UTF-8 as CP936 and breaks CJK comments.
param(
  [string]$Action = "list",
  [int]$TargetHwnd = 0,
  [string]$ProcFilter = "electron",
  [string]$Out = ""
)
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Collections.Generic;
public class WP {
  delegate bool CB(IntPtr h, IntPtr lp);
  [DllImport("user32.dll")] static extern bool EnumWindows(CB cb, IntPtr lp);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] static extern IntPtr GetWindowDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  public static string RectOf(IntPtr h) {
    R r; if (!GetWindowRect(h, out r)) return "none";
    return r.l + "," + r.t + "," + r.r + "," + r.b;
  }
  public static bool Grab(IntPtr h, IntPtr hdc) { return PrintWindow(h, hdc, 2); }
  public static IntPtr Dc(IntPtr h) { return GetWindowDC(h); }
  public static void UnDc(IntPtr h, IntPtr dc) { ReleaseDC(h, dc); }
  public static string Fore() {
    IntPtr h = GetForegroundWindow();
    var sb = new StringBuilder(512); GetWindowTextW(h, sb, 512);
    return "hwnd=" + h + " title=[" + sb + "]";
  }
  public static bool Close(IntPtr h) { return PostMessageW(h, 0x0010, IntPtr.Zero, IntPtr.Zero); }
  public static bool Focus(IntPtr h) { return SetForegroundWindow(h); }
  public static List<string> List(string filter) {
    var res = new List<string>();
    CB cb = (h, lp) => {
      try {
        if (!IsWindowVisible(h)) return true;
        uint pid; GetWindowThreadProcessId(h, out pid);
        string pname = "?";
        try { pname = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
        if (filter.Length > 0 && !pname.ToLower().Contains(filter.ToLower())) return true;
        var sb = new StringBuilder(512); GetWindowTextW(h, sb, 512);
        var cn = new StringBuilder(256); GetClassNameW(h, cn, 256);
        R r; GetWindowRect(h, out r);
        res.Add(h + "|" + pid + "|" + pname + "|" + cn + "|" + sb + "|" + r.l + "," + r.t + "," + r.r + "," + r.b + "|en=" + IsWindowEnabled(h));
      } catch {}
      return true;
    };
    EnumWindows(cb, IntPtr.Zero);
    GC.KeepAlive(cb);
    return res;
  }
}
"@

if ($Action -eq "close") {
  $ok = [WP]::Close([IntPtr]$TargetHwnd)
  Write-Output "CLOSED hwnd=$TargetHwnd posted=$ok"
  Start-Sleep -Milliseconds 800
}
elseif ($Action -eq "focus") {
  $ok = [WP]::Focus([IntPtr]$TargetHwnd)
  Write-Output "FOCUS hwnd=$TargetHwnd ok=$ok"
}
elseif ($Action -eq "shot") {
  $rectText = [WP]::RectOf([IntPtr]$TargetHwnd)
  if ($rectText -eq "none") { Write-Output "SHOT none (no rect for $TargetHwnd)"; }
  else {
    $p = $rectText.Split(',')
    $w = [int]$p[2] - [int]$p[0]; $hh = [int]$p[3] - [int]$p[1]
    $bmp = New-Object System.Drawing.Bitmap($w, $hh, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $g.GetHdc()
    $ok = [WP]::Grab([IntPtr]$TargetHwnd, $hdc)
    $g.ReleaseHdc($hdc)
    $g.Dispose()
    if ($Out -eq "") { $Out = "p688-shot.png" }
    $bmp.Save((Join-Path (Get-Location) $Out))
    $bmp.Dispose()
    Write-Output "SHOT hwnd=$TargetHwnd rect=$rectText printwindow=$ok -> $Out"
  }
}
else {
  Write-Output "LIST filter=$ProcFilter"
  foreach ($x in [WP]::List($ProcFilter)) { Write-Output ("  " + $x) }
  Write-Output ("foreground: " + [WP]::Fore())
}
