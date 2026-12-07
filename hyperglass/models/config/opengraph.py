"""Validate OpenGraph Configuration Parameters."""

# Standard Library
import typing as t
from pathlib import Path

# Third Party
from pydantic import FilePath, field_validator

# Local
from ..main import HyperglassModel

DEFAULT_IMAGES = Path(__file__).parent.parent.parent / "images"
DEFAULT_OPENGRAPH_IMAGE = DEFAULT_IMAGES / "hyperglass-opengraph.jpg"


class OpenGraph(HyperglassModel):
    """Validation model for params.opengraph."""

    # Without an image, the UI build derives one from the site logo, or uses
    # the built-in image when the logo is the built-in one too.
    image: t.Optional[FilePath] = None

    @field_validator("image")
    def validate_opengraph(cls, value):
        """Ensure the opengraph image is a supported format."""
        supported_extensions = (".jpg", ".jpeg", ".png")
        if value is not None and value.suffix not in supported_extensions:
            raise ValueError(
                "OpenGraph image must be one of {e}".format(e=", ".join(supported_extensions))
            )

        return value
