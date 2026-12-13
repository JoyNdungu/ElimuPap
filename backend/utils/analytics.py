from datetime import datetime, timezone
from typing import Optional, Dict, Any
from database import db

analytics_collection = db["analytics_events"]


def log_usage_event(
    user_id: Optional[str],
    event_type: str,
    unit_code: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    """
    Record a lightweight usage telemetry event in MongoDB for system evaluation.
    Never raises so primary user flows (auth, uploads, AI calls) are never blocked.
    """
    try:
        doc: Dict[str, Any] = {
            "user_id": str(user_id) if user_id is not None else None,
            "event_type": event_type,
            "timestamp": datetime.now(timezone.utc),
        }
        if unit_code:
            doc["unit_code"] = str(unit_code).strip().upper()
        if metadata:
            doc["metadata"] = metadata
        analytics_collection.insert_one(doc)
    except Exception as e:
        print(f"[analytics] Failed to log event '{event_type}': {e}")
