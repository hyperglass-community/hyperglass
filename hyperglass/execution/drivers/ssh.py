"""Common Classes or Utilities for SSH Drivers."""

# Standard Library
from typing import TYPE_CHECKING, Callable, Iterator, ContextManager
from contextlib import contextmanager

# Project
from hyperglass.log import log
from hyperglass.state import use_state
from hyperglass.compat import BaseSSHTunnelForwarderError, open_tunnel
from hyperglass.exceptions.public import ScrapeError

# Local
from ._common import Connection
from ._host_keys import HostKeyError, verified_transport
from ._legacy_ssh import LegacyTransport

if TYPE_CHECKING:
    # Project
    from hyperglass.compat import SSHTunnelForwarder


class SSHConnection(Connection):
    """Base class for SSH drivers."""

    def setup_proxy(self) -> Callable[[], ContextManager["SSHTunnelForwarder"]]:
        """Return a context manager that runs the device's SSH tunnel."""

        proxy = self.device.proxy
        params = use_state("params")

        @contextmanager
        def opener() -> Iterator["SSHTunnelForwarder"]:
            """Start an SSH tunnel according to a device's configuration, then stop it."""
            tunnel_kwargs = {
                "ssh_username": proxy.credential.username,
                "remote_bind_address": (self.device._target, self.device.port),
                "local_bind_address": ("localhost", 0),
                "skip_tunnel_checkup": False,
                "gateway_timeout": params.request_timeout - 2,
            }
            if proxy.credential._method == "password":
                # Use password auth if no key is defined.
                tunnel_kwargs["ssh_password"] = proxy.credential.password.get_secret_value()
            else:
                # Otherwise, use key auth.
                tunnel_kwargs["ssh_pkey"] = proxy.credential.key.as_posix()
                if proxy.credential._method == "encrypted_key":
                    # If the key is encrypted, use the password field as the
                    # private key password.
                    tunnel_kwargs["ssh_private_key_password"] = (
                        proxy.credential.password.get_secret_value()
                    )
            if proxy.ssh_legacy_algorithms:
                # Only the configured credential: no SSH agent or ~/.ssh/config keys (#418).
                tunnel_kwargs["allow_agent"] = False
                tunnel_kwargs["ssh_config_file"] = None
            tunnel = None
            try:
                tunnel = open_tunnel(
                    ssh_address_or_host=proxy._target, ssh_port=proxy.port, **tunnel_kwargs
                )
                if proxy.ssh_legacy_algorithms:
                    tunnel.transport_class = LegacyTransport
                tunnel.transport_class = verified_transport(
                    tunnel.transport_class, params.ssh_host_keys, proxy._target, proxy.port
                )
                # `open_tunnel` only builds the tunnel. It connects to the proxy here, so
                # this is where a proxy that is down or refuses the login fails.
                tunnel.start()

            except HostKeyError as key_error:
                # Raised before the login.
                if tunnel is not None:
                    tunnel.stop()
                log.bind(device=self.device.name, proxy=proxy._target, error=str(key_error)).error(
                    "Refused the proxy's SSH host key"
                )
                raise ScrapeError(
                    error=HostKeyError("the SSH host key of its proxy could not be verified"),
                    device=self.device,
                ) from key_error

            except BaseSSHTunnelForwarderError as scrape_proxy_error:
                if tunnel is not None:
                    # The proxy may have accepted the session, with the device unreachable
                    # from it: close the session and end the forwarding thread.
                    tunnel.stop()
                # A proxy has no name: its address identifies it.
                log.bind(device=self.device.name, proxy=proxy._target).error(
                    "Failed to connect to device via proxy"
                )
                raise ScrapeError(
                    error=scrape_proxy_error, device=self.device
                ) from scrape_proxy_error

            # Outside the `try` above: an error of the device session is not the proxy's.
            try:
                yield tunnel
            finally:
                tunnel.stop()

        return opener
