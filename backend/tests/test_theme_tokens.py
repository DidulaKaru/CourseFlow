"""Regression locks for the shared accent and the dark-theme accent tokens in frontend/src/index.css."""

import re
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[2] / "frontend" / "src"
CSS_PATH = SRC / "index.css"

pytestmark = pytest.mark.skipif(not CSS_PATH.exists(), reason="frontend not mounted (e.g. inside backend container)")


def test_both_programs_share_one_accent() -> None:
    # The EE orange accent sat next to the warning amber and general-elective hues, so nothing may switch on a department.
    css = CSS_PATH.read_text(encoding="utf-8")
    assert "data-department" not in css
    assert re.search(r"--color-accent:\s*#0F766E", css)


def test_dark_theme_overrides_every_accent_token() -> None:
    # The dark accent is light, so text on an accent fill flips to dark through on-accent.
    css = CSS_PATH.read_text(encoding="utf-8")
    dark = css[css.index(':root[data-theme="dark"]'):]
    for token in ("accent", "accent-strong", "accent-soft", "on-accent"):
        assert f"--color-{token}:" in dark


def test_accent_fills_never_use_white_text() -> None:
    offenders = [
        str(path.relative_to(SRC))
        for path in SRC.rglob("*.tsx")
        if "__tests__" not in path.parts and re.search(r"bg-accent\b[^`'\"]*\btext-white\b", path.read_text(encoding="utf-8"))
    ]
    assert offenders == []


def test_a_capstone_has_no_hue_of_its_own() -> None:
    assert "type-capstone" not in CSS_PATH.read_text(encoding="utf-8")
