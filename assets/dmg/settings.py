# The disk image's window, for dmgbuild. `scripts/dmg.sh` runs it from the
# project's folder.

app = "dist/bundle/Buste Paga.app"

files = [app]
symlinks = {"Applicazioni": "/Applications"}
# No `hide_extensions`: it tags the app in a way that breaks its signature.
icon = f"{app}/Contents/Resources/AppIcon.icns"

# Compresses best, and every Mac that runs the app can open it.
format = "ULMO"

# Finds background@2x.png by itself.
background = "assets/dmg/background.png"
window_rect = ((240, 160), (660, 420))
icon_locations = {"Buste Paga.app": (170, 220), "Applicazioni": (490, 220)}
icon_size = 128
text_size = 13
