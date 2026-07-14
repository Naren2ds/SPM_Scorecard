from __future__ import annotations

import argparse
from pathlib import Path
import sys
from dotenv import load_dotenv

# Allow running this script directly without package installation.
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from spm_backend.config import load_databricks_config
from spm_backend.databricks_client import run_query
from spm_backend.queries.dot_kpi import build_fetch_query

load_dotenv()


DEFAULT_TABLE = "brewdat_uc_supchn_dev.gld_ghq_procurement_spm.supplier_delivery_performance"
DEFAULT_VENDOR = "Benepack"
DEFAULT_OUTPUT = "backend/data/raw/dot_kpi_benepack_raw.csv"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fetch DOT KPI table data from Databricks and write raw CSV for verification."
    )
    parser.add_argument("--table", default=DEFAULT_TABLE, help="Fully qualified source table")
    parser.add_argument("--vendor", default=DEFAULT_VENDOR, help="Vendor name filter")
    parser.add_argument(
        "--all",
        action="store_true",
        help="Fetch all rows from table (ignores --vendor)",
    )
    parser.add_argument(
        "--output",
        default=DEFAULT_OUTPUT,
        help="Path to write query results as CSV",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=1000,
        help="Limit result rows (set 0 to disable limit)",
    )
    return parser.parse_args()


def ensure_parent_dir(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)


def main() -> None:
    args = parse_args()
    dbx_config = load_databricks_config()
    vendor_filter = None if args.all else args.vendor
    row_limit = None if args.limit <= 0 else args.limit
    sql_text = build_fetch_query(args.table, vendor_filter, row_limit)

    data_df = run_query(sql_text, dbx_config)

    output_path = Path(args.output)
    ensure_parent_dir(output_path)

    data_df.to_csv(output_path, index=False)

    print(f"Table: {args.table}")
    print(f"Vendor filter: {'ALL' if args.all else args.vendor}")
    print(f"Row limit: {'none' if row_limit is None else row_limit}")
    print(f"Rows fetched: {len(data_df)}")
    print(f"Columns fetched: {len(data_df.columns)}")
    print(f"Output: {output_path}")

    if data_df.empty:
        print("Preview: no rows returned.")
        return

    preview = data_df.head(5).to_string(index=False)
    print("Preview (first 5 rows):")
    print(preview)


if __name__ == "__main__":
    main()
