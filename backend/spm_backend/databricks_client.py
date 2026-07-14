from __future__ import annotations

from databricks import sql
import pandas as pd

from .config import DatabricksConfig


def run_query(sql_text: str, config: DatabricksConfig) -> pd.DataFrame:
    """Run SQL against Databricks SQL Warehouse and return a DataFrame."""
    with sql.connect(
        server_hostname=config.server_hostname,
        http_path=config.http_path,
        access_token=config.token,
    ) as connection:
        with connection.cursor() as cursor:
            cursor.execute(sql_text)
            rows = cursor.fetchall()
            columns = [column[0] for column in cursor.description]

    return pd.DataFrame(rows, columns=columns)
