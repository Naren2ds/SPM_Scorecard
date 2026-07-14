from __future__ import annotations


def build_fetch_query(
    table_name: str,
    vendor_name: str | None,
    limit: int | None,
) -> str:
    sql = f"SELECT * FROM {table_name}"

    if vendor_name and vendor_name.strip():
        safe_vendor = vendor_name.replace("'", "''")
        sql += f" WHERE vendor_name = '{safe_vendor}'"

    if limit is not None and limit > 0:
        sql += f" LIMIT {limit}"

    return sql
