#!/bin/zsh
# Packs the built Silo.app into "Silo to share/Silo.dmg", with an Applications shortcut to drag it onto.
set -e
cd "$(dirname "$0")/.."
work=$(mktemp -d target/dmg.XXXXXX)
mkdir -p "$work/in"
ditto target/release/bundle/macos/Silo.app "$work/in/Silo.app"
ln -s /Applications "$work/in/Applications"
cp "scripts/How to open Silo.txt" "$work/in/"
cp src-tauri/icons/icon.icns "$work/in/.VolumeIcon.icns"
cp "scripts/How to open Silo.txt" "$work/in/Drag Silo to Applications.txt"
swift scripts/dmg-arrow.swift "$work/in/Drag Silo to Applications.txt"
SetFile -a E "$work/in/Drag Silo to Applications.txt"
hdiutil create -quiet -volname Silo -srcfolder "$work/in" -format UDRW -fs HFS+ "$work/Silo-rw.dmg"
disk=$(hdiutil attach "$work/Silo-rw.dmg" -nobrowse -noautoopen | grep -o '/Volumes/.*')
SetFile -a C "$disk"
python3 scripts/dmg-layout.py "$disk"
ls -A "$disk"
hdiutil detach -quiet "$disk"
hdiutil convert "$work/Silo-rw.dmg" -quiet -format UDZO -ov -o "Silo to share/Silo.dmg"
hdiutil verify "Silo to share/Silo.dmg" 2>&1 | tail -1
