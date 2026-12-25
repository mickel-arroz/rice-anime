# Espera un cuadro de mensaje de Windows que contenga ese texto, y lo responde sin raton ni teclado.
# Solo ASCII: Windows PowerShell lee mal lo demas si el archivo no lleva BOM.
param(
  [Parameter(Mandatory)] [string] $Text,
  # 1 Aceptar, 2 Cancelar, 6 Si, 7 No. Si Aceptar es el unico boton, Windows le da el 2.
  [Parameter(Mandatory)] [int] $Button,
  [int] $Seconds = 60
)
$ErrorActionPreference = "Stop"
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class Dialogs {
  delegate bool Visit(IntPtr window, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(Visit visit, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Visit visit, IntPtr data);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int max);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr w, StringBuilder l, uint flags, uint timeout, out IntPtr result);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);

  const uint WM_GETTEXT = 0x000D, WM_COMMAND = 0x0111, SMTO_ABORTIFHUNG = 2;

  static string TextOf(IntPtr window) {
    var text = new StringBuilder(4096);
    IntPtr result;
    SendMessageTimeout(window, WM_GETTEXT, (IntPtr)text.Capacity, text, SMTO_ABORTIFHUNG, 1000, out result);
    return text.ToString();
  }

  public static List<KeyValuePair<IntPtr, string>> Open() {
    var found = new List<KeyValuePair<IntPtr, string>>();
    EnumWindows((window, _) => {
      var name = new StringBuilder(64);
      GetClassName(window, name, name.Capacity);
      if (name.ToString() == "#32770" && IsWindowVisible(window)) {
        var text = new StringBuilder();
        EnumChildWindows(window, (child, __) => { text.AppendLine(TextOf(child)); return true; }, IntPtr.Zero);
        found.Add(new KeyValuePair<IntPtr, string>(window, text.ToString()));
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  public static void Answer(IntPtr dialog, int button) {
    PostMessage(dialog, WM_COMMAND, (IntPtr)button, IntPtr.Zero);
  }
}
'@

$limit = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $limit) {
  $open = [Dialogs]::Open()
  foreach ($dialog in $open) {
    if ($dialog.Value.Contains($Text)) {
      [Dialogs]::Answer($dialog.Key, $Button)
      exit 0
    }
  }
  Start-Sleep -Milliseconds 200
}
Write-Error "No aparecio el cuadro. Abiertos: $(($open | ForEach-Object Value) -join ' | ')"
