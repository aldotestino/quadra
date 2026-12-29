#!/bin/bash
# Installs what installer.sh built, uses it, updates it and removes it, as a person would.
# For CI: it replaces the app that is installed, and removes it.
set -euo pipefail
cd "$(dirname "$0")/.."

setup=$(ls dist/*-x64-setup.exe)
app="$(cygpath -u "$LOCALAPPDATA")/Programs/Buste Paga"
work=$(mktemp -d)
mkdir -p dist/screenshots "$work/payslips"
BUSTE_PAGA_DIR=$(cygpath -w "$work/payslips")
export BUSTE_PAGA_DIR
# The options of Windows' programs aren't paths.
export MSYS2_ARG_CONV_EXCL='*'

step() { echo "== $1"; }
paga() { "$app/buste-paga.exe" "$@"; }
person_path() { reg query 'HKCU\Environment' /v Path 2>/dev/null || true; }
process() { tasklist /FI 'IMAGENAME eq Buste Paga.exe' /FO CSV /NH | grep -c '^"Buste Paga' || true; }
screenshot() {
  sleep 3
  powershell -NoProfile -Command "
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    \$screen = [System.Windows.Forms.SystemInformation]::VirtualScreen
    \$image = New-Object System.Drawing.Bitmap \$screen.Width, \$screen.Height
    [System.Drawing.Graphics]::FromImage(\$image).CopyFromScreen(\$screen.Location, [System.Drawing.Point]::Empty, \$screen.Size)
    \$image.Save('dist/screenshots/$1.png')"
}
# Whether the window is all on the screen, without the taskbar.
fits() {
  cat > "$work/fits.ps1" <<'PS'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public struct Edges { public int Left, Top, Right, Bottom; }
public static class User {
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Edges edges);
}
"@
$window = New-Object Edges
$found = [User]::GetWindowRect((Get-Process 'Buste Paga').MainWindowHandle, [ref]$window)
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
Write-Output "window: $($window.Left) $($window.Top) $($window.Right) $($window.Bottom), screen: $screen"
$inside = $window.Left -ge $screen.Left -and $window.Top -ge $screen.Top -and
    $window.Right -le $screen.Right -and $window.Bottom -le $screen.Bottom
if (-not ($found -and $inside)) { exit 1 }
PS
  powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "$work/fits.ps1")"
}
# Until the window answers, for a minute.
answers() {
  for _ in $(seq 30); do
    if paga status --json 2>/dev/null | grep -q '"loaded": true'; then return; fi
    sleep 2
  done
  echo "the window doesn't answer"
  paga status || true
  return 1
}

step "install"
"$setup" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
[[ $(paga --version) == *"$(bun -p 'require("./package.json").version')"* ]]
person_path | grep -q 'Programs\\Buste Paga'

step "read a PDF"
cat > "$work/a.pdf" <<'PDF'
%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length 47 >>
stream
BT /F1 12 Tf 50 700 Td (Gennaio 2027) Tj ET    
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
trailer << /Size 6 /Root 1 0 R >>
%%EOF
PDF
paga plugin rows "$(cygpath -w "$work/a.pdf")" | tee "$work/rows"
grep -q "Gennaio 2027" "$work/rows"

step "open the window"
paga open || true
answers
screenshot open
paga open --view settings
screenshot settings
fits
[[ $(process) == 1 ]]

step "start it again, and from a notification"
"$app/Buste Paga.exe"
"$app/Buste Paga.exe" buste-paga:6e756c6c
[[ $(process) == 1 ]]
answers

step "update"
pid=$(tasklist /FI 'IMAGENAME eq Buste Paga.exe' /FO CSV /NH | cut -d'"' -f4)
"$setup" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART "/UPDATES=$pid" &
sleep 3
taskkill /PID "$pid"
wait $!
answers
[[ $(tasklist /FI 'IMAGENAME eq Buste Paga.exe' /FO CSV /NH | cut -d'"' -f4) != "$pid" ]]
# The folder is in the search path once.
[[ $(person_path | grep -o 'Programs\\Buste Paga' | wc -l) == 1 ]]

step "remove"
taskkill /IM "Buste Paga.exe"
sleep 3
"$app/unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
# It goes on from a copy of itself, and takes the folder out of the search path at the end.
left() { [[ -e $app/unins000.exe ]] || person_path | grep -q 'Buste Paga'; }
for _ in $(seq 30); do left || break; sleep 1; done
if left; then ls "$app" || true; person_path; echo "something is left"; exit 1; fi
[[ ! -e $app/buste-paga.exe ]]
if reg query 'HKCU\Software\Classes\buste-paga' >/dev/null 2>&1; then echo "still opens links"; exit 1; fi
echo "It all works."
