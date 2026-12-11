import pytest

from turnover_ops.api import TurnoverApi


def test_token_comes_from_environment(monkeypatch):
    monkeypatch.setenv("TURNOVER_API_TOKEN", "t-123")
    assert TurnoverApi().token == "t-123"


def test_refuses_to_send_token_over_plain_http_to_remote_host():
    with pytest.raises(ValueError, match="HTTPS"):
        TurnoverApi(base_url="http://api.example.com", token="t-123")


def test_allows_https_and_localhost():
    TurnoverApi(base_url="https://api.example.com", token="t-123")
    TurnoverApi(base_url="http://localhost:8080", token="t-123")


def test_rejects_non_http_schemes():
    with pytest.raises(ValueError):
        TurnoverApi(base_url="file:///etc/passwd")
