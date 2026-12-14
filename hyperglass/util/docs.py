"""Helpers for hyperglass docs."""

# Standard Library
import json
import typing as t
from pathlib import Path
from importlib.util import module_from_spec, spec_from_file_location


class PlatformSpec(t.TypedDict):
    """Definition for each platform."""

    name: str
    keys: t.Tuple[str, ...]
    native: bool


def get_directive_variable(path: Path, variable: str) -> t.Any:
    """Read a variable from a directive file."""

    name, _ = path.name.split(".")
    spec = spec_from_file_location(name, location=path)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)

    exports = tuple(getattr(module, e, None) for e in dir(module) if e == variable)
    if len(exports) < 1:
        raise RuntimeError(f"'{path!s} exists', but it is missing a variable named '{variable}'")

    value, *_ = exports
    return value


PROJECT_ROOT = Path(__file__).parent.parent.parent
PLATFORMS_JSON = PROJECT_ROOT / "docs" / "platforms.json"
PLATFORMS_MD = PROJECT_ROOT / "docs" / "snippets" / "platforms.md"
PLATFORMS_LIST_MD = PROJECT_ROOT / "docs" / "snippets" / "platforms-list.md"

SUPPORTED = "✓"
NOT_SUPPORTED = "✗"


def build_platform_list() -> t.List[PlatformSpec]:
    """Build the list of platforms that the docs show."""
    # Third Party
    from netmiko.ssh_dispatcher import CLASS_MAPPER  # type: ignore

    builtin_directives = PROJECT_ROOT / "hyperglass" / "defaults" / "directives"

    platforms: t.Tuple[PlatformSpec] = ()

    keys = []

    for path in builtin_directives.iterdir():
        if not path.name.startswith("_"):
            name = get_directive_variable(path, "NAME")
            if not isinstance(name, str):
                raise RuntimeError("'NAME' variable is missing or invalid in '{!s}'".format(path))
            _platforms = get_directive_variable(path, "PLATFORMS")
            if not isinstance(_platforms, (tuple, list)):
                raise RuntimeError(
                    "'PLATFORMS' variable is missing or invalid in '{!s}'".format(path)
                )
            spec: PlatformSpec = {"name": name, "keys": _platforms, "native": True}
            platforms += (spec,)
            keys = [*keys, *_platforms]

    for key in CLASS_MAPPER.keys():
        if key not in keys:
            spec: PlatformSpec = {"name": "", "keys": (key,), "native": False}
            platforms += (spec,)

    sorted_platforms = list(platforms)
    sorted_platforms.sort(key=lambda x: x["keys"][0])
    sorted_platforms.sort(key=lambda x: not x["native"])
    return sorted_platforms


def create_platform_list(file_: t.Optional[Path] = None) -> str:
    """Create a list of platforms as a JSON file for use by the docs."""
    if file_ is None:
        file_ = PLATFORMS_JSON
    sorted_platforms = build_platform_list()

    with file_.open("w+") as opened_file:
        json.dump(sorted_platforms, opened_file)

    return f"Wrote platforms to {file_!s}"


def render_platform_table(platforms: t.List[PlatformSpec]) -> str:
    """Render the platforms as a Markdown table.

    Platforms that are not native have no name, so their name cell is empty.
    """
    lines = [
        "| Platform | Platform Keys | Natively Supported |",
        "| :-- | :-- | :-: |",
    ]
    for spec in platforms:
        keys = " ".join(f"`{key}`" for key in spec["keys"])
        mark = SUPPORTED if spec["native"] else NOT_SUPPORTED
        lines.append(f"| {spec['name']} | {keys} | {mark} |")
    return "\n".join(lines) + "\n"


def render_platform_list(platforms: t.List[PlatformSpec]) -> str:
    """Render the natively supported platform names as a Markdown bullet list."""
    return "".join(f"- {spec['name']}\n" for spec in platforms if spec["native"])


def _read_platforms() -> t.List[PlatformSpec]:
    return json.loads(PLATFORMS_JSON.read_text())


def create_platform_markdown(path: Path = PLATFORMS_MD) -> Path:
    """Write the platform table, from `platforms.json`, as a Markdown snippet."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(render_platform_table(_read_platforms()))
    return path


def create_platform_list_markdown(path: Path = PLATFORMS_LIST_MD) -> Path:
    """Write the native platform list, from `platforms.json`, as a Markdown snippet."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(render_platform_list(_read_platforms()))
    return path


def create_platform_snippets() -> str:
    """Regenerate `platforms.json` and both Markdown snippets."""
    messages = [create_platform_list()]
    messages += [
        f"Wrote {create_platform_markdown()!s}",
        f"Wrote {create_platform_list_markdown()!s}",
    ]
    return "\n".join(messages)
