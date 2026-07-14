from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv import load_dotenv


@dataclass(frozen=True)
class DatabricksConfig:
    server_hostname: str
    http_path: str
    token: str


def _required_env(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise ValueError(f"Missing required environment variable: {name}")
    return value


def load_databricks_config() -> DatabricksConfig:
    load_dotenv()
    return DatabricksConfig(
        server_hostname=_required_env("DATABRICKS_SERVER_HOSTNAME"),
        http_path=_required_env("DATABRICKS_HTTP_PATH"),
        token=_required_env("DATABRICKS_TOKEN"),
    )
