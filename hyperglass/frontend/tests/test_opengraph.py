"""Choose and generate the OpenGraph image shown in link previews (#797)."""

# Standard Library
import typing as t
from pathlib import Path

# Third Party
import pytest
from PIL import Image

# Project
from hyperglass.frontend import write_opengraph, opengraph_source, generate_opengraph_from_logo
from hyperglass.models.config.params import Params
from hyperglass.models.config.devices import Devices
from hyperglass.configuration.validate import init_ui_params
from hyperglass.models.config.opengraph import DEFAULT_OPENGRAPH_IMAGE

LOGO_SVG = Path(__file__).parents[2] / "images" / "hyperglass-dark.svg"


def _ui_web(web: t.Dict[str, t.Any]) -> t.Any:
    """Build the UI parameters the build receives, through the real export path."""
    ui_params = init_ui_params(params=Params(web=web), devices=Devices())
    return ui_params.web


def _png(path: Path, mode: str = "RGBA", size: t.Tuple[int, int] = (200, 100)) -> Path:
    with Image.new(mode, size) as image:
        image.save(path)
    return path


def test_explicit_image_takes_priority(tmp_path: Path) -> None:
    """An explicit `web.opengraph.image` wins over a custom logo."""
    og = _png(tmp_path / "og.png")
    dark = _png(tmp_path / "dark.png")
    web = _ui_web({"opengraph": {"image": str(og)}, "logo": {"dark": str(dark)}})

    path, _, from_logo = opengraph_source(web)

    assert path == og
    assert from_logo is False


def test_custom_logo_supplies_default_image(tmp_path: Path) -> None:
    """A custom logo without an explicit image supplies the image, on the black background."""
    dark = _png(tmp_path / "dark.png")
    light = _png(tmp_path / "light.png")
    web = _ui_web({"logo": {"dark": str(dark), "light": str(light)}})

    path, background, from_logo = opengraph_source(web)

    assert path == dark
    assert background == web.theme.colors.black
    assert from_logo is True


def test_custom_light_logo_only_uses_white_background(tmp_path: Path) -> None:
    """With only a custom light logo, use it on the white background it is drawn for."""
    light = _png(tmp_path / "light.png")
    web = _ui_web({"logo": {"light": str(light)}})

    path, background, from_logo = opengraph_source(web)

    assert path == light
    assert background == web.theme.colors.white
    assert from_logo is True


def test_unbranded_installation_keeps_builtin_image() -> None:
    """The built-in logo and no explicit image keep the built-in image."""
    web = _ui_web({})

    path, _, from_logo = opengraph_source(web)

    assert path == DEFAULT_OPENGRAPH_IMAGE
    assert from_logo is False


def _corner(images: Path) -> t.Tuple[int, ...]:
    with Image.open(images / "opengraph.jpg") as image:
        assert image.format == "JPEG"
        assert image.size == (1200, 630)
        return image.convert("RGB").getpixel((0, 0))


@pytest.mark.parametrize(
    ("web", "corner"),
    (
        # Explicit image: an opaque red image is used as it is.
        ({"opengraph": {"image": "og.png"}, "logo": {"dark": "logo.png"}}, (255, 0, 0)),
        # Custom dark logo: transparent logo on the black theme colour.
        ({"logo": {"dark": "logo.png"}}, (0, 0, 0)),
        # Custom light logo only: transparent logo on the white theme colour.
        ({"logo": {"light": "logo.png"}}, (255, 255, 255)),
    ),
)
def test_write_opengraph(
    tmp_path: Path, web: t.Dict[str, t.Any], corner: t.Tuple[int, int, int]
) -> None:
    """Write the preview image with the theme colours the UI build receives."""
    _png(tmp_path / "logo.png")
    with Image.new("RGB", (1200, 630), "red") as image:
        image.save(tmp_path / "og.png")
    for section in web.values():
        for key, name in section.items():
            section[key] = str(tmp_path / name)
    images = tmp_path / "images"
    images.mkdir()

    assert write_opengraph(_ui_web(web), images)

    assert all(abs(a - b) < 8 for a, b in zip(_corner(images), corner, strict=True))
    assert [p.name for p in images.iterdir()] == ["opengraph.jpg"]


def _transparent(path: Path, mode: str) -> Path:
    """Save a transparent white image with an opaque red block in the middle."""
    with Image.new("RGBA", (400, 200), (255, 255, 255, 0)) as image:
        image.paste((255, 0, 0, 255), (150, 50, 250, 150))
        if mode == "P":
            image = image.convert("P")
            image.info["transparency"] = image.getpixel((0, 0))
            image.save(path, transparency=image.info["transparency"])
        else:
            image.convert(mode).save(path)
    return path


@pytest.mark.parametrize(
    ("mode", "block"),
    (("RGBA", (255, 0, 0)), ("LA", (76, 76, 76)), ("P", (255, 0, 0))),
)
def test_write_opengraph_transparent_explicit_image(
    tmp_path: Path, mode: str, block: t.Tuple[int, int, int]
) -> None:
    """A transparent explicit image is centred on the black theme colour (#805)."""
    og = _transparent(tmp_path / "og.png", mode)
    images = tmp_path / "images"
    images.mkdir()

    assert write_opengraph(_ui_web({"opengraph": {"image": str(og)}}), images)

    with Image.open(images / "opengraph.jpg") as image:
        assert image.format == "JPEG"
        assert image.size == (1200, 630)
        pixels = image.convert("RGB")
        # The image spans (400, 215) to (800, 415). Its transparent area shows the
        # background, and its opaque block sits in the middle of the preview.
        for point, colour in (((0, 0), (0, 0, 0)), ((420, 230), (0, 0, 0)), ((600, 315), block)):
            assert all(abs(a - b) < 8 for a, b in zip(pixels.getpixel(point), colour, strict=True))
    assert og.exists()
    assert [p.name for p in images.iterdir()] == ["opengraph.jpg"]


def test_write_opengraph_unbranded(tmp_path: Path) -> None:
    """The built-in logos write the built-in image and leave it in place."""
    images = tmp_path / "images"
    images.mkdir()

    assert write_opengraph(_ui_web({}), images)

    with Image.open(DEFAULT_OPENGRAPH_IMAGE) as builtin, Image.open(images / "opengraph.jpg") as og:
        assert og.size == builtin.size
    assert DEFAULT_OPENGRAPH_IMAGE.exists()


def test_write_opengraph_unreadable_logo_uses_builtin(tmp_path: Path) -> None:
    """A logo that is not a readable image falls back to the built-in image."""
    dark = tmp_path / "dark.png"
    dark.write_text("not an image")
    images = tmp_path / "images"
    images.mkdir()

    assert write_opengraph(_ui_web({"logo": {"dark": str(dark)}}), images)

    assert (images / "opengraph.jpg").exists()
    assert dark.exists()


def test_write_opengraph_opaque_palette_explicit_image(tmp_path: Path) -> None:
    """An opaque palette image, as PNG optimisers write, is saved as JPEG (#805)."""
    og = tmp_path / "og.png"
    with Image.new("RGB", (1200, 630), (255, 0, 0)) as image:
        image.convert("P").save(og)
    with Image.open(og) as image:
        assert image.mode == "P" and not image.has_transparency_data
    images = tmp_path / "images"
    images.mkdir()

    assert write_opengraph(_ui_web({"opengraph": {"image": str(og)}}), images)

    with Image.open(images / "opengraph.jpg") as image:
        assert image.format == "JPEG"
        assert image.size == (1200, 630)
        red, green, blue = image.convert("RGB").getpixel((600, 315))
        assert red > 240 and green < 15 and blue < 15
    assert og.exists()


@pytest.mark.parametrize(
    ("name", "mode", "size"),
    (
        ("svg", None, None),
        ("small-opaque.png", "RGB", (200, 100)),
        ("palette.png", "P", (2000, 400)),
        ("logo.jpg", "RGB", (300, 300)),
    ),
)
def test_generate_opengraph_from_logo(
    tmp_path: Path, name: str, mode: t.Optional[str], size: t.Optional[t.Tuple[int, int]]
) -> None:
    """Any logo format becomes a 1200x630 JPEG, and the logo file is left in place."""
    if name == "svg":
        pytest.importorskip("cairosvg")
        logo = LOGO_SVG
    else:
        logo = _png(tmp_path / name, mode, size)
    target = tmp_path / "images"
    target.mkdir()

    assert generate_opengraph_from_logo(logo, 1200, 630, target, "#000000")

    with Image.open(target / "opengraph.jpg") as image:
        assert image.format == "JPEG"
        assert image.size == (1200, 630)
    assert logo.exists()
    assert [p.name for p in target.iterdir()] == ["opengraph.jpg"]
