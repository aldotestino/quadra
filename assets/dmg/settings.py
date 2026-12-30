# The disk image's window, for dmgbuild. `scripts/dmg.sh` runs it from the
# project's folder.

import subprocess

app = "dist/bundle/Quadra.app"
# Up to version 1.3.0 the app updates itself from what has this name in the disk image.
old = "Buste Paga.app"

files = [app]
symlinks = {"Applicazioni": "/Applications", old: "Quadra.app"}


def create_hook(volume, options):
    # `hide` follows the link, and would hide the app.
    subprocess.check_call(["/usr/bin/chflags", "-h", "hidden", f"{volume}/{old}"])


# No `hide_extensions`: it tags the app in a way that breaks its signature.
icon = f"{app}/Contents/Resources/AppIcon.icns"

# Compresses best, and every Mac that runs the app can open it.
format = "ULMO"

# Finds background@2x.png by itself.
background = "assets/dmg/background.png"
window_rect = ((240, 160), (720, 500))
icon_locations = {"Quadra.app": (190, 212), "Applicazioni": (530, 212), old: (360, 900)}
icon_size = 128
text_size = 13
