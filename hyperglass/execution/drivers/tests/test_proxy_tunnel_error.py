"""A proxy tunnel that fails to open is reported as a connection error."""

# Standard Library
import socket
import threading
from types import SimpleNamespace
from unittest.mock import Mock

# Third Party
import pytest
import paramiko

# Project
from hyperglass.compat import BaseSSHTunnelForwarderError
from hyperglass.exceptions.public import ScrapeError
from hyperglass.execution.drivers import ssh
from hyperglass.models.config.proxy import Proxy

# Local
from .test_legacy_ssh import PARAMS, _rsa_key


@pytest.fixture
def log(monkeypatch):
    """Record the driver's log lines, and give it parameters."""
    log = Mock()
    monkeypatch.setattr(ssh, "log", log)
    monkeypatch.setattr(ssh, "use_state", lambda _: PARAMS)
    return log


def _connection(address="192.0.2.1", port=22):
    proxy = Proxy(
        address=address,
        port=port,
        credential={"username": "lg", "password": "lg-password"},
        platform="linux_ssh",
    )
    conn = object.__new__(ssh.SSHConnection)
    conn.device = SimpleNamespace(name="iosv", _target="192.0.2.10", port=22, proxy=proxy)
    return conn


def _assert_logged(log, address):
    log.bind.assert_called_once_with(device="iosv", proxy=address)
    log.bind.return_value.error.assert_called_once_with("Failed to connect to device via proxy")


def test_unreachable_proxy_is_a_connection_error(log, monkeypatch, tmp_path):
    """A real tunnel to a closed port: it fails when it starts, not when it is built."""
    # No SSH agent, and no keys or ~/.ssh/config of the user who runs the tests.
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.delenv("SSH_AUTH_SOCK", raising=False)
    # Bound but not listening: connections are refused, and nothing else can take the port.
    with socket.socket() as closed:
        closed.bind(("127.0.0.1", 0))
        conn = _connection("127.0.0.1", closed.getsockname()[1])
        with pytest.raises(ScrapeError) as exc, conn.setup_proxy()():
            pytest.fail("The tunnel opened")

    assert isinstance(exc.value.__cause__, BaseSSHTunnelForwarderError)
    _assert_logged(log, "127.0.0.1")


def test_tunnel_that_cannot_be_created_is_a_connection_error(log, monkeypatch):
    """`open_tunnel` itself fails, before there is a tunnel to stop."""
    error = BaseSSHTunnelForwarderError("No password or public key available!")
    monkeypatch.setattr(ssh, "open_tunnel", Mock(side_effect=error))

    with pytest.raises(ScrapeError) as exc, _connection().setup_proxy()():
        pytest.fail("The tunnel opened")

    assert exc.value.__cause__ is error
    _assert_logged(log, "192.0.2.1")


class _RefusingProxy(paramiko.ServerInterface):
    """An SSH proxy that accepts the login but cannot reach the device."""

    def check_auth_password(self, username, password):
        return paramiko.AUTH_SUCCESSFUL

    def check_channel_direct_tcpip_request(self, chanid, origin, destination):
        return paramiko.OPEN_FAILED_CONNECT_FAILED


def test_unreachable_device_ends_the_forwarding_thread(log, monkeypatch, tmp_path):
    """A real tunnel through a real SSH session: no thread, socket or session is left."""
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.delenv("SSH_AUTH_SOCK", raising=False)
    transports = []
    tunnels = []
    started = []
    open_tunnel = ssh.open_tunnel

    def record_tunnel(*args, **kwargs):
        tunnel = open_tunnel(*args, **kwargs)
        tunnels.append(tunnel)
        stop = tunnel.stop

        def record_stop():
            # `stop` forgets its servers, so keep them to check what became of them.
            started.extend(tunnel._server_threads.items())
            stop()

        monkeypatch.setattr(tunnel, "stop", record_stop)
        return tunnel

    monkeypatch.setattr(ssh, "open_tunnel", record_tunnel)

    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)

        def serve():
            conn, _ = listener.accept()
            transport = paramiko.Transport(conn)
            transport.add_server_key(paramiko.RSAKey(key=_rsa_key()))
            transports.append(transport)
            transport.start_server(threading.Event(), server=_RefusingProxy())

        threading.Thread(target=serve, daemon=True).start()
        try:
            conn = _connection("127.0.0.1", listener.getsockname()[1])
            with pytest.raises(ScrapeError) as exc, conn.setup_proxy()():
                pytest.fail("The tunnel opened")
        finally:
            for transport in transports:
                transport.close()

    assert isinstance(exc.value.__cause__, BaseSSHTunnelForwarderError)
    _assert_logged(log, "127.0.0.1")
    # The server was started, so the login succeeded and the device was tried.
    ((server, thread),) = started
    assert not thread.is_alive()
    assert server.fileno() == -1
    assert not tunnels[0].is_active


def test_tunnel_that_does_not_start_is_stopped(log, monkeypatch):
    """Whatever state the failed start left, the tunnel is stopped."""
    error = BaseSSHTunnelForwarderError("An error occurred while opening tunnels.")
    tunnel = Mock()
    tunnel.start.side_effect = error
    monkeypatch.setattr(ssh, "open_tunnel", Mock(return_value=tunnel))

    with pytest.raises(ScrapeError) as exc, _connection().setup_proxy()():
        pytest.fail("The tunnel opened")

    assert exc.value.__cause__ is error
    tunnel.stop.assert_called_once_with()
    _assert_logged(log, "192.0.2.1")


def test_device_error_is_not_a_proxy_error(log, monkeypatch):
    """An error inside the tunnel reaches the caller unchanged, and the tunnel is stopped."""
    tunnel = Mock()
    monkeypatch.setattr(ssh, "open_tunnel", Mock(return_value=tunnel))

    with pytest.raises(BaseSSHTunnelForwarderError), _connection().setup_proxy()():
        raise BaseSSHTunnelForwarderError("from the device session")

    tunnel.start.assert_called_once_with()
    tunnel.stop.assert_called_once_with()
    log.bind.assert_not_called()
