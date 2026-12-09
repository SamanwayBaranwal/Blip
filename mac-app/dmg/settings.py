# The "drag Blip into Applications" window of the disk image (used by scripts/build-app.sh through dmgbuild).
# background.png / background@2x.png: 660×400, made from Blip's site style; the icons sit on the arrow's ends.
import os.path

app = defines["app"]  # path to the built Blip.app
files = [app]
symlinks = {"Applications": "/Applications"}
background = defines["background"]  # a two-size TIFF (normal + Retina), see build-app.sh
icon_locations = {os.path.basename(app): (180, 190), "Applications": (480, 190)}
window_rect = ((200, 140), (660, 400))
icon_size = 128
text_size = 13
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
show_icon_preview = False
include_icon_view_settings = True
format = "ULFO"
filesystem = "HFS+"
