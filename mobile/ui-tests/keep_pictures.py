"""Copies the tests' pictures out of Xcode's results, under the names the tests gave them: keep_pictures.py <from> <to>"""
import json
import re
import shutil
import sys
from pathlib import Path

source, target = Path(sys.argv[1]), Path(sys.argv[2])
target.mkdir(parents=True, exist_ok=True)
for test in json.loads((source / "manifest.json").read_text()):
    for a in test.get("attachments", []):
        name = re.sub(r"_\d+_[0-9A-F-]{36}(?=\.\w+$)", "", a["suggestedHumanReadableName"]).replace("/", "-")
        if name.lower().endswith((".png", ".jpg", ".jpeg", ".heic")):
            shutil.copy(source / a["exportedFileName"], target / name)
