"""How the Silo disk looks when it's opened. Usage: dmg-layout.py <the mounted disk>
Needs the ds_store package (pip install --target target/pylib ds_store)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'target', 'pylib'))
from ds_store import DSStore  # noqa: E402

disk = sys.argv[1]

with DSStore.open(os.path.join(disk, '.DS_Store'), 'w+') as d:
    d['.']['vSrn'] = ('long', 1)
    d['.']['icvl'] = ('type', b'icnv')
    d['.']['bwsp'] = {
        'WindowBounds': '{{240, 200}, {560, 420}}', 'ShowSidebar': False, 'ContainerShowSidebar': False, 'SidebarWidth': 0,
        'ShowToolbar': False, 'ShowStatusBar': False, 'ShowPathbar': False, 'ShowTabView': False, 'PreviewPaneVisibility': False,
    }
    d['.']['icvp'] = {
        # no picture behind the icons: Finder then picks colours that read in light and in dark mode
        'viewOptionsVersion': 1, 'backgroundType': 0,
        'backgroundColorRed': 1.0, 'backgroundColorGreen': 1.0, 'backgroundColorBlue': 1.0,
        'iconSize': 104.0, 'textSize': 13.0, 'gridSpacing': 100.0, 'gridOffsetX': 0.0, 'gridOffsetY': 0.0, 'arrangeBy': 'none',
        'labelOnBottom': True, 'showIconPreview': True, 'showItemInfo': False, 'scrollPositionX': 0.0, 'scrollPositionY': 0.0,
    }
    d['Silo.app']['Iloc'] = (115, 130)
    d['Drag Silo to Applications.txt']['Iloc'] = (280, 130)
    d['Applications']['Iloc'] = (445, 130)
    d['How to open Silo.txt']['Iloc'] = (280, 300)
