import csv
import io
import os
from collections import defaultdict
from datetime import datetime, timezone
from typing import Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import StreamingResponse

from database import (
    db,
    users_collection,
    notes_collection,
    summaries_collection,
    tutor_conversations_collection,
    exams_collection,
    study_plans_collection,
    units_collection,
    srs_flashcards_collection,
)
from utils.analytics import analytics_collection
from utils.auth import decode_token

router = APIRouter(prefix="/analytics", tags=["Analytics & Reporting"])

activity_collection = db["activity_logs"]


def _iso_str(val) -> str:
    if isinstance(val, datetime):
        if val.tzinfo is None:
            val = val.replace(tzinfo=timezone.utc)
        return val.isoformat()
    return str(val or "")


def _day_str(val) -> str:
    if isinstance(val, datetime):
        return val.strftime("%Y-%m-%d")
    s = str(val or "")
    return s[:10] if len(s) >= 10 else ""


def _uid_str(val) -> str:
    return str(val) if val is not None else ""


def _get_current_user_doc(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header")
    token = authorization.split(" ", 1)[1]
    payload = decode_token(token)
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    uid = payload["sub"]
    user = users_collection.find_one({"_id": ObjectId(uid)}) if ObjectId.is_valid(uid) else None
    if not user:
        raise HTTPException(status_code=401, detail="User account not found")
    return user


def require_analytics_admin(
    authorization: Optional[str] = Header(None),
    x_admin_key: Optional[str] = Header(None, alias="X-Admin-Key"),
    admin_key: Optional[str] = Query(None),
) -> dict:
    """
    Allow access only to configured researchers/admins via:
    1. Valid JWT whose email is listed in ANALYTICS_ADMIN_EMAILS (comma-separated), OR
    2. Matching ANALYTICS_ADMIN_KEY passed in X-Admin-Key header or ?admin_key= query param.
    """
    configured_key = (os.getenv("ANALYTICS_ADMIN_KEY") or "").strip()
    supplied_key = (x_admin_key or admin_key or "").strip()
    if configured_key and supplied_key and supplied_key == configured_key:
        return {"role": "admin_key"}

    user = _get_current_user_doc(authorization)
    raw_emails = (os.getenv("ANALYTICS_ADMIN_EMAILS") or "").strip()
    allowed_emails = {
        e.strip().lower() for e in raw_emails.split(",") if e.strip()
    }
    user_email = (user.get("email") or "").strip().lower()

    if allowed_emails and user_email in allowed_emails:
        return {"role": "admin_user", "email": user_email}

    raise HTTPException(
        status_code=403,
        detail=(
            "Analytics report access restricted. Set ANALYTICS_ADMIN_EMAILS "
            "(your account email) or ANALYTICS_ADMIN_KEY in Render Environment Variables."
        ),
    )


def _build_report_payload() -> dict:
    users = list(users_collection.find({}, {"password": 0}))
    notes = list(notes_collection.find({}, {"extracted_text": 0}))
    summaries = list(summaries_collection.find({}, {"summary_data": 0}))
    convos = list(tutor_conversations_collection.find({}))
    plans = list(study_plans_collection.find({"type": "adaptive_plan"}, {"plan_data": 0}))
    units = list(units_collection.find({}))
    exams = list(exams_collection.find({}))
    srs_cards = list(srs_flashcards_collection.find({}))
    legacy_logs = list(activity_collection.find({}))
    events = list(analytics_collection.find({}).sort("timestamp", -1))

    per_user = {}
    for u in users:
        uid = str(u["_id"])
        per_user[uid] = {
            "user_id": uid,
            "name": u.get("name", ""),
            "email": u.get("email", ""),
            "university": u.get("university", ""),
            "course": u.get("course", ""),
            "year_of_study": u.get("year_of_study", ""),
            "joined_at": _iso_str(u.get("created_at")),
            "logins": 0,
            "units_registered": 0,
            "notes_uploaded": 0,
            "audio_recordings": 0,
            "ocr_scans": 0,
            "summaries_viewed_or_cached": 0,
            "tutor_sessions": 0,
            "tutor_messages": 0,
            "quizzes_generated": 0,
            "quizzes_completed": 0,
            "quiz_scores_pct": [],
            "study_plans_generated": 0,
            "fact_checks_run": 0,
            "srs_reviews": 0,
            "study_minutes": 0,
            "last_active_at": _iso_str(u.get("created_at")),
        }

    def touch_last_active(uid: str, ts):
        if uid not in per_user or not ts:
            return
        iso = _iso_str(ts)
        if iso and iso > (per_user[uid]["last_active_at"] or ""):
            per_user[uid]["last_active_at"] = iso

    daily = defaultdict(lambda: {
        "date": "",
        "signups": 0,
        "logins": 0,
        "notes_uploaded": 0,
        "audio_recordings": 0,
        "tutor_messages": 0,
        "quizzes_completed": 0,
        "study_plans_generated": 0,
        "fact_checks": 0,
    })

    for u in users:
        d = _day_str(u.get("created_at"))
        if d:
            daily[d]["date"] = d
            daily[d]["signups"] += 1

    # Baseline counts directly from primary collections (covers historical users too)
    total_audio = 0
    total_ocr = 0
    total_doc_notes = 0
    for n in notes:
        uid = _uid_str(n.get("user_id"))
        ft = n.get("file_type")
        if ft == "audio_lecture":
            total_audio += 1
        elif ft == "ocr_image":
            total_ocr += 1
        else:
            total_doc_notes += 1

        if uid in per_user:
            if ft == "audio_lecture":
                per_user[uid]["audio_recordings"] += 1
            elif ft == "ocr_image":
                per_user[uid]["ocr_scans"] += 1
            else:
                per_user[uid]["notes_uploaded"] += 1
            touch_last_active(uid, n.get("created_at"))

    for u_doc in units:
        uid = _uid_str(u_doc.get("user_id"))
        if uid in per_user:
            per_user[uid]["units_registered"] += 1

    for s in summaries:
        uid = _uid_str(s.get("user_id"))
        if uid in per_user:
            per_user[uid]["summaries_viewed_or_cached"] += 1
            touch_last_active(uid, s.get("updated_at"))

    total_tutor_user_turns = 0
    for c in convos:
        uid = _uid_str(c.get("user_id"))
        user_turns = len([m for m in (c.get("messages") or []) if m.get("role") == "user"])
        total_tutor_user_turns += user_turns
        if uid in per_user:
            per_user[uid]["tutor_sessions"] += 1
            per_user[uid]["tutor_messages"] += user_turns
            touch_last_active(uid, c.get("updated_at"))

    for p in plans:
        uid = _uid_str(p.get("user_id"))
        if uid in per_user:
            per_user[uid]["study_plans_generated"] += 1
            touch_last_active(uid, p.get("created_at"))

    # Legacy activity_logs (quiz completions with scores, study minutes, flashcard reviews)
    total_study_minutes = 0
    total_quizzes_completed = 0
    all_quiz_scores_pct = []
    for log in legacy_logs:
        uid = _uid_str(log.get("user_id"))
        ltype = log.get("type")
        ts = log.get("timestamp")
        d = _day_str(ts)
        if uid in per_user:
            touch_last_active(uid, ts)

        if ltype == "time_spent":
            mins = int(log.get("duration_minutes") or 0)
            total_study_minutes += mins
            if uid in per_user:
                per_user[uid]["study_minutes"] += mins
        elif ltype == "quiz_completed":
            total_quizzes_completed += 1
            if d:
                daily[d]["date"] = d
                daily[d]["quizzes_completed"] += 1
            meta = log.get("metadata") or {}
            score = meta.get("score")
            mc_total = meta.get("total_multiple_choice")
            if isinstance(score, (int, float)) and isinstance(mc_total, (int, float)) and mc_total > 0:
                pct = round((score / mc_total) * 100, 1)
                all_quiz_scores_pct.append(pct)
                if uid in per_user:
                    per_user[uid]["quiz_scores_pct"].append(pct)
            if uid in per_user:
                per_user[uid]["quizzes_completed"] += 1

    # New granular analytics_events (logins, feature invocations, fact-verifications)
    event_counts = defaultdict(int)
    fact_verify_breakdown = {"verified": 0, "partially_verified": 0, "unverified": 0, "no_note": 0}
    tutor_event_users = set()
    event_day_uploads = defaultdict(int)
    event_day_audio = defaultdict(int)
    event_day_tutor = defaultdict(int)
    event_day_plans = defaultdict(int)

    for ev in events:
        etype = ev.get("event_type", "")
        uid = _uid_str(ev.get("user_id"))
        ts = ev.get("timestamp")
        d = _day_str(ts)
        meta = ev.get("metadata") or {}
        event_counts[etype] += 1

        if uid in per_user:
            touch_last_active(uid, ts)
            if etype == "login":
                per_user[uid]["logins"] += 1
            elif etype == "quizzes_generated" or etype == "quiz_generated":
                per_user[uid]["quizzes_generated"] += 1
            elif etype == "fact_verify":
                per_user[uid]["fact_checks_run"] += 1
            elif etype == "srs_review":
                per_user[uid]["srs_reviews"] += 1

        if etype == "fact_verify":
            st = meta.get("status", "unverified")
            if st in fact_verify_breakdown:
                fact_verify_breakdown[st] += 1

        if etype == "tutor_message" and uid:
            tutor_event_users.add(uid)

        if d:
            daily[d]["date"] = d
            if etype == "login":
                daily[d]["logins"] += 1
            elif etype == "note_upload":
                event_day_uploads[d] += 1
                daily[d]["notes_uploaded"] += 1
            elif etype == "audio_upload":
                event_day_audio[d] += 1
                daily[d]["audio_recordings"] += 1
            elif etype == "tutor_message":
                event_day_tutor[d] += 1
                daily[d]["tutor_messages"] += 1
            elif etype == "study_plan_generated":
                event_day_plans[d] += 1
                daily[d]["study_plans_generated"] += 1
            elif etype == "fact_verify":
                daily[d]["fact_checks"] += 1

    # Backfill daily note/audio uploads from notes collection for days before analytics_events existed
    for n in notes:
        d = _day_str(n.get("created_at"))
        if not d:
            continue
        daily[d]["date"] = d
        if n.get("file_type") == "audio_lecture" and event_day_audio[d] == 0:
            daily[d]["audio_recordings"] += 1
        elif n.get("file_type") != "audio_lecture" and event_day_uploads[d] == 0:
            daily[d]["notes_uploaded"] += 1

    # Finalize user list & demographics
    by_university = defaultdict(int)
    by_course = defaultdict(int)
    by_year = defaultdict(int)
    user_rows = []
    active_users = 0

    for uid, row in per_user.items():
        if row["university"]:
            by_university[row["university"]] += 1
        if row["course"]:
            by_course[row["course"]] += 1
        if row["year_of_study"]:
            by_year[row["year_of_study"]] += 1

        scores = row.pop("quiz_scores_pct")
        row["avg_quiz_score_pct"] = round(sum(scores) / len(scores), 1) if scores else None
        has_activity = any([
            row["logins"] > 0,
            row["notes_uploaded"] > 0,
            row["audio_recordings"] > 0,
            row["tutor_sessions"] > 0,
            row["quizzes_completed"] > 0,
            row["study_plans_generated"] > 0,
            row["study_minutes"] > 0,
        ])
        if has_activity:
            active_users += 1
        user_rows.append(row)

    user_rows.sort(key=lambda r: r.get("last_active_at") or "", reverse=True)

    total_users = len(users)
    def pct_of_users(count: int) -> float:
        return round((count / total_users) * 100, 1) if total_users else 0.0

    upload_adopters = sum(1 for r in user_rows if (r["notes_uploaded"] + r["audio_recordings"] + r["ocr_scans"]) > 0)
    summary_adopters = sum(1 for r in user_rows if r["summaries_viewed_or_cached"] > 0)
    tutor_adopters = len({r["user_id"] for r in user_rows if r["tutor_sessions"] > 0 or r["tutor_messages"] > 0} | tutor_event_users)
    quiz_adopters = sum(1 for r in user_rows if r["quizzes_completed"] > 0 or r["quizzes_generated"] > 0)
    plan_adopters = sum(1 for r in user_rows if r["study_plans_generated"] > 0)
    verify_adopters = sum(1 for r in user_rows if r["fact_checks_run"] > 0)

    daily_list = sorted(daily.values(), key=lambda x: x["date"], reverse=True)[:30]
    daily_list.reverse()

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "overview": {
            "total_registered_users": total_users,
            "active_users": active_users,
            "total_logins": event_counts["login"],
            "total_signups_logged": max(total_users, event_counts["signup"]),
            "total_units_registered": len(units),
            "total_notes_uploaded": total_doc_notes,
            "total_audio_lectures": total_audio,
            "total_ocr_scans": total_ocr,
            "total_summaries_cached": len(summaries),
            "total_tutor_sessions": len(convos),
            "total_tutor_messages": max(total_tutor_user_turns, event_counts["tutor_message"]),
            "total_quizzes_generated": max(total_quizzes_completed, event_counts["quiz_generated"]),
            "total_quizzes_completed": total_quizzes_completed,
            "average_quiz_score_pct": round(sum(all_quiz_scores_pct) / len(all_quiz_scores_pct), 1) if all_quiz_scores_pct else None,
            "total_study_plans_generated": max(len(plans), event_counts["study_plan_generated"]),
            "total_exams_tracked": len(exams),
            "total_srs_flashcards": len(srs_cards),
            "total_srs_reviews": event_counts["srs_review"],
            "total_fact_verifications": event_counts["fact_verify"],
            "fact_verify_breakdown": fact_verify_breakdown,
            "total_study_minutes_logged": total_study_minutes,
        },
        "feature_adoption": [
            {"feature": "Notes / Audio Upload", "users": upload_adopters, "adoption_pct": pct_of_users(upload_adopters)},
            {"feature": "AI Summaries", "users": summary_adopters, "adoption_pct": pct_of_users(summary_adopters)},
            {"feature": "AI Tutor Chat", "users": tutor_adopters, "adoption_pct": pct_of_users(tutor_adopters)},
            {"feature": "Quizzes", "users": quiz_adopters, "adoption_pct": pct_of_users(quiz_adopters)},
            {"feature": "Adaptive Study Plan", "users": plan_adopters, "adoption_pct": pct_of_users(plan_adopters)},
            {"feature": "Fact-Verifier", "users": verify_adopters, "adoption_pct": pct_of_users(verify_adopters)},
        ],
        "demographics": {
            "by_university": dict(sorted(by_university.items(), key=lambda x: x[1], reverse=True)),
            "by_course": dict(sorted(by_course.items(), key=lambda x: x[1], reverse=True)),
            "by_year_of_study": dict(sorted(by_year.items(), key=lambda x: x[1], reverse=True)),
        },
        "daily_activity": daily_list,
        "users_breakdown": user_rows,
    }


@router.get("/me")
def get_my_usage_summary(user: dict = Depends(_get_current_user_doc)):
    """Return personal usage statistics for the currently logged-in student."""
    uid = str(user["_id"])
    uid_obj = user["_id"]
    user_query = {"$or": [{"user_id": uid_obj}, {"user_id": uid}]}
    events_count = analytics_collection.count_documents({"user_id": uid})
    return {
        "user_id": uid,
        "name": user.get("name", ""),
        "notes_count": notes_collection.count_documents(user_query),
        "tutor_sessions_count": tutor_conversations_collection.count_documents({"user_id": uid}),
        "study_plans_count": study_plans_collection.count_documents({**user_query, "type": "adaptive_plan"}),
        "events_logged": events_count,
    }


@router.get("/report")
def get_supervisor_analytics_report(_admin: dict = Depends(require_analytics_admin)):
    """Return complete aggregated system usage & evaluation report (admin/researcher only)."""
    return _build_report_payload()


@router.get("/export.csv")
def export_analytics_csv(
    dataset: str = Query("users", pattern="^(users|daily|events)$"),
    _admin: dict = Depends(require_analytics_admin),
):
    """Export real usage data as a downloadable CSV for Excel / SPSS / presentation charts."""
    buf = io.StringIO()
    writer = csv.writer(buf)

    if dataset == "events":
        events = list(analytics_collection.find({}).sort("timestamp", -1).limit(5000))
        users_map = {str(u["_id"]): u for u in users_collection.find({}, {"name": 1, "email": 1, "course": 1})}
        writer.writerow(["timestamp_utc", "user_id", "user_name", "course", "event_type", "unit_code", "metadata_json"])
        for ev in events:
            uid = _uid_str(ev.get("user_id"))
            uinfo = users_map.get(uid, {})
            writer.writerow([
                _iso_str(ev.get("timestamp")),
                uid,
                uinfo.get("name", ""),
                uinfo.get("course", ""),
                ev.get("event_type", ""),
                ev.get("unit_code", ""),
                str(ev.get("metadata") or {}),
            ])
        filename = "elimupap_events_report.csv"
    elif dataset == "daily":
        report = _build_report_payload()
        writer.writerow([
            "date", "signups", "logins", "notes_uploaded", "audio_recordings",
            "tutor_messages", "quizzes_completed", "study_plans_generated", "fact_checks"
        ])
        for row in report["daily_activity"]:
            writer.writerow([
                row["date"], row["signups"], row["logins"], row["notes_uploaded"],
                row["audio_recordings"], row["tutor_messages"], row["quizzes_completed"],
                row["study_plans_generated"], row["fact_checks"],
            ])
        filename = "elimupap_daily_activity.csv"
    else:
        report = _build_report_payload()
        writer.writerow([
            "name", "email", "university", "course", "year_of_study", "joined_at",
            "logins", "units_registered", "notes_uploaded", "audio_recordings", "ocr_scans",
            "summaries_cached", "tutor_sessions", "tutor_messages", "quizzes_generated",
            "quizzes_completed", "avg_quiz_score_pct", "study_plans_generated",
            "fact_checks_run", "srs_reviews", "study_minutes", "last_active_at"
        ])
        for row in report["users_breakdown"]:
            writer.writerow([
                row["name"], row["email"], row["university"], row["course"], row["year_of_study"],
                row["joined_at"], row["logins"], row["units_registered"], row["notes_uploaded"],
                row["audio_recordings"], row["ocr_scans"], row["summaries_viewed_or_cached"],
                row["tutor_sessions"], row["tutor_messages"], row["quizzes_generated"],
                row["quizzes_completed"], row["avg_quiz_score_pct"] if row["avg_quiz_score_pct"] is not None else "",
                row["study_plans_generated"], row["fact_checks_run"], row["srs_reviews"],
                row["study_minutes"], row["last_active_at"],
            ])
        filename = "elimupap_users_report.csv"

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
