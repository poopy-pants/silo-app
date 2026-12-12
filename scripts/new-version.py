"""Gives Silo its next version number, which Settings > About shows. Run it once before building a version for the person:

    python3 scripts/new-version.py 0.10.0

It goes into package.json (which tauri.conf.json and the app read), the lock file and Cargo.toml.
"""
import os
import re
import sys

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
version = sys.argv[1]
assert re.fullmatch(r'\d+\.\d+\.\d+', version), __doc__


def swap(path, pattern, times=1):
    s = open(path).read()
    s, n = re.subn(pattern, lambda m: m.group(1) + version + m.group(2), s, count=times, flags=re.M)
    assert n == times, path
    open(path, 'w').write(s)


swap('package.json', r'^(  "version": ")[^"]+(")')
swap('package-lock.json', r'^( +"version": ")[^"]+(")', 2)
swap('src-tauri/Cargo.toml', r'^(version = ")[^"]+(")')
print('Silo', version)
