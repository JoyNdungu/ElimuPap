from fastapi import APIRouter, HTTPException, status
from database import users_collection, db
from models.user import UserRegister, UserLogin, ForgotPasswordRequest, ResetPasswordRequest
from utils.auth import hash_password, verify_password, create_access_token
from utils.analytics import log_usage_event
from bson import ObjectId
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import json
import os
import re
import secrets
import smtplib
import urllib.request
import urllib.error

password_resets_collection = db["password_resets"]


def _is_email_service_configured() -> bool:
    brevo_key = (os.getenv("BREVO_API_KEY") or "").strip()
    resend_key = (os.getenv("RESEND_API_KEY") or "").strip()
    smtp_user = (os.getenv("SMTP_USER") or "").strip()
    smtp_pass = (os.getenv("SMTP_PASS") or "").strip()
    return bool(brevo_key or resend_key or (smtp_user and smtp_pass))


def _post_json_email(url: str, headers: dict, payload_obj: dict, provider_name: str) -> None:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload_obj).encode("utf-8"),
        headers={**headers, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            if resp.status >= 400:
                raise HTTPException(status_code=502, detail=f"Failed to send reset email via {provider_name}.")
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="ignore")
        print(f"[auth] {provider_name} email error: {err_body}")
        raise HTTPException(
            status_code=502,
            detail=f"{provider_name} rejected email delivery (HTTP {e.code}). Check your API key and verified sender email.",
        )
    except HTTPException:
        raise
    except Exception as e:
        print(f"[auth] {provider_name} connection error: {e}")
        raise HTTPException(status_code=502, detail=f"Could not connect to {provider_name} email service.")


def _send_reset_email(recipient_email: str, student_name: str, code: str) -> None:
    """Send 6-digit password reset code using Brevo/Resend HTTPS API or SMTP."""
    subject = "ElimuPap Password Reset Code"
    body_text = (
        f"Hello {student_name or 'Student'},\n\n"
        f"Your ElimuPap password reset verification code is: {code}\n\n"
        "This code expires in 15 minutes. If you did not request a password reset, "
        "you can safely ignore this email.\n\n"
        "— ElimuPap Team"
    )

    brevo_key = (os.getenv("BREVO_API_KEY") or "").strip()
    if brevo_key:
        sender_email = (os.getenv("EMAIL_FROM") or os.getenv("SMTP_USER") or "").strip()
        if not sender_email:
            raise HTTPException(
                status_code=503,
                detail="Set EMAIL_FROM (your verified Brevo sender email) alongside BREVO_API_KEY in Render.",
            )
        _post_json_email(
            "https://api.brevo.com/v3/smtp/email",
            {"api-key": brevo_key},
            {
                "sender": {"name": "ElimuPap", "email": sender_email},
                "to": [{"email": recipient_email, "name": student_name or "Student"}],
                "subject": subject,
                "textContent": body_text,
            },
            "Brevo",
        )
        return

    resend_key = (os.getenv("RESEND_API_KEY") or "").strip()
    if resend_key:
        from_addr = (os.getenv("EMAIL_FROM") or "ElimuPap <onboarding@resend.dev>").strip()
        _post_json_email(
            "https://api.resend.com/emails",
            {"Authorization": f"Bearer {resend_key}"},
            {
                "from": from_addr,
                "to": [recipient_email],
                "subject": subject,
                "text": body_text,
            },
            "Resend",
        )
        return

    smtp_host = (os.getenv("SMTP_HOST") or "smtp.gmail.com").strip()
    smtp_port = int((os.getenv("SMTP_PORT") or "587").strip())
    smtp_user = (os.getenv("SMTP_USER") or "").strip()
    smtp_pass = (os.getenv("SMTP_PASS") or "").replace(" ", "").strip()
    from_addr = (os.getenv("EMAIL_FROM") or smtp_user).strip()

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_addr
    msg["To"] = recipient_email
    msg.set_content(body_text)

    ports_to_try = [465, 587] if smtp_port == 465 else [smtp_port, 465]
    last_err = None
    for port in ports_to_try:
        try:
            if port == 465:
                with smtplib.SMTP_SSL(smtp_host, port, timeout=12) as server:
                    server.login(smtp_user, smtp_pass)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(smtp_host, port, timeout=12) as server:
                    server.ehlo()
                    server.starttls()
                    server.ehlo()
                    server.login(smtp_user, smtp_pass)
                    server.send_message(msg)
            return
        except smtplib.SMTPAuthenticationError as e:
            print(f"[auth] SMTP auth failed on port {port}: {e}")
            raise HTTPException(
                status_code=502,
                detail="Gmail rejected SMTP_USER / SMTP_PASS. Ensure 2-Step Verification is ON and use a 16-character Gmail App Password.",
            )
        except Exception as e:
            last_err = e
            print(f"[auth] SMTP error on port {port}: {type(e).__name__}: {e}")

    err_type = type(last_err).__name__ if last_err else "SMTPError"
    raise HTTPException(
        status_code=502,
        detail=(
            f"SMTP connection failed ({err_type}). Note: Render Free Tier often blocks outbound SMTP ports 587/465 — "
            "switch to BREVO_API_KEY + EMAIL_FROM (uses HTTPS port 443 and sends to any student email)."
        ),
    )

# APIRouter groups related endpoints together
# All routes here are prefixed with /auth
# So register becomes /auth/register
# and login becomes /auth/login
router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/register")
def register(user: UserRegister):
    """
    Register a new student.
    Process:
    1. Check email not already used
    2. Hash the password
    3. Save to MongoDB
    4. Return JWT token
    """
    clean_email = user.email.strip().lower()

    # Check case-insensitively if email already exists in database
    existing = users_collection.find_one(
        {"email": {"$regex": f"^{re.escape(clean_email)}$", "$options": "i"}}
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )

    # Build the user document to save in MongoDB
    user_doc = {
        "name": user.name.strip(),
        "email": clean_email,
        "password": hash_password(user.password),
        "university": user.university.strip(),
        "course": user.course.strip(),
        "year_of_study": user.year_of_study.strip(),
        "language": user.language,
        "is_premium": False,
        "created_at": datetime.utcnow()
    }

    # Insert into MongoDB
    # inserted_id is the unique ID MongoDB generates
    result = users_collection.insert_one(user_doc)
    user_id = str(result.inserted_id)

    # Create JWT token containing the user ID
    token = create_access_token({"sub": user_id})
    log_usage_event(
        user_id,
        "signup",
        metadata={
            "university": user_doc["university"],
            "course": user_doc["course"],
            "year_of_study": user_doc["year_of_study"],
        },
    )

    return {
        "message": "Registration successful",
        "token": token,
        "user": {
            "id": user_id,
            "name": user_doc["name"],
            "email": clean_email,
            "university": user_doc["university"],
            "course": user_doc["course"],
            "year_of_study": user_doc["year_of_study"],
            "language": user.language
        }
    }

@router.post("/login")
def login(credentials: UserLogin):
    """
    Log in an existing student.
    Process:
    1. Find user by email (case-insensitive & trimmed for mobile/cross-device login)
    2. Verify password
    3. Return JWT token
    """
    clean_email = credentials.email.strip().lower()

    # Find user by normalized email first, then case-insensitive fallback for older accounts
    user = users_collection.find_one({"email": clean_email}) or users_collection.find_one(
        {"email": {"$regex": f"^{re.escape(clean_email)}$", "$options": "i"}}
    )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )

    # Verify password against stored hash
    try:
        password_ok = verify_password(credentials.password, user["password"])
    except Exception:
        password_ok = False

    if not password_ok:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )

    # Create new token for this session
    token = create_access_token({"sub": str(user["_id"])})
    log_usage_event(
        str(user["_id"]),
        "login",
        metadata={
            "university": user.get("university", ""),
            "course": user.get("course", ""),
        },
    )

    return {
        "message": "Login successful",
        "token": token,
        "user": {
            "id": str(user["_id"]),
            "name": user["name"],
            "email": user["email"],
            "university": user["university"],
            "course": user["course"],
            "year_of_study": user["year_of_study"],
            "language": user["language"]
        }
    }

@router.get("/me")
def get_current_user(token: str):
    """
    Get the profile of the currently logged in student.
    The frontend sends the token and we decode it
    to identify who is making the request.
    """
    from utils.auth import decode_token
    payload = decode_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token"
        )

    user_id = payload.get("sub")
    user = users_collection.find_one({"_id": ObjectId(user_id)})
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )

    return {
        "id": str(user["_id"]),
        "name": user["name"],
        "email": user["email"],
        "university": user["university"],
        "course": user["course"],
        "year_of_study": user["year_of_study"],
        "language": user["language"]
    }

@router.put("/profile")
def update_profile(body: dict, token: str = None):
    """
    Update the currently logged-in student's profile.
    Accepts Authorization: Bearer <token> header.
    """
    from fastapi import Header
    from utils.auth import decode_token as _decode
    # Token can come from request body for flexibility
    auth_token = body.pop("token", token)
    if not auth_token:
        raise HTTPException(status_code=401, detail="Token required")
    payload = _decode(auth_token)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid token")
    user_id = payload.get("sub")

    allowed_fields = {"name", "university", "course", "year_of_study", "language"}
    update_data = {k: v for k, v in body.items() if k in allowed_fields and v}

    if not update_data:
        raise HTTPException(status_code=400, detail="No valid fields to update")

    users_collection.update_one({"_id": ObjectId(user_id)}, {"$set": update_data})
    user = users_collection.find_one({"_id": ObjectId(user_id)})

    return {
        "message": "Profile updated successfully",
        "user": {
            "id": str(user["_id"]),
            "name": user["name"],
            "email": user["email"],
            "university": user["university"],
            "course": user["course"],
            "year_of_study": user["year_of_study"],
            "language": user["language"]
        }
    }


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest):
    """Generate and email a 6-digit password reset code (expires in 15 minutes)."""
    if not _is_email_service_configured():
        raise HTTPException(
            status_code=503,
            detail=(
                "Password reset email is not configured on the server yet. "
                "Add SMTP_USER and SMTP_PASS (Gmail App Password) or RESEND_API_KEY in Render Environment Variables."
            ),
        )

    clean_email = payload.email.strip().lower()
    if not clean_email or "@" not in clean_email:
        raise HTTPException(status_code=400, detail="Enter a valid email address.")

    generic_msg = "If an account with that email exists, a 6-digit reset code has been sent to your inbox."
    user = users_collection.find_one({"email": clean_email}) or users_collection.find_one(
        {"email": {"$regex": f"^{re.escape(clean_email)}$", "$options": "i"}}
    )
    if not user:
        return {"message": generic_msg}

    code = f"{secrets.randbelow(900000) + 100000}"
    now = datetime.now(timezone.utc)
    password_resets_collection.delete_many({"email": clean_email})
    password_resets_collection.insert_one({
        "email": clean_email,
        "user_id": user["_id"],
        "code_hash": hash_password(code),
        "attempts": 0,
        "expires_at": now + timedelta(minutes=15),
        "created_at": now,
    })

    _send_reset_email(user.get("email") or clean_email, user.get("name", "Student"), code)
    return {"message": generic_msg}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest):
    """Verify a 6-digit reset code and update the student's password."""
    clean_email = payload.email.strip().lower()
    clean_code = payload.code.strip()

    reset_doc = password_resets_collection.find_one({"email": clean_email})
    if not reset_doc:
        raise HTTPException(status_code=400, detail="No active reset code found for this email. Request a new code.")

    now = datetime.now(timezone.utc)
    expires_at = reset_doc.get("expires_at")
    if isinstance(expires_at, datetime) and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    if not expires_at or expires_at < now:
        password_resets_collection.delete_many({"email": clean_email})
        raise HTTPException(status_code=400, detail="Reset code has expired. Please request a new code.")

    if int(reset_doc.get("attempts") or 0) >= 5:
        password_resets_collection.delete_many({"email": clean_email})
        raise HTTPException(status_code=429, detail="Too many incorrect attempts. Please request a new reset code.")

    try:
        code_ok = verify_password(clean_code, reset_doc["code_hash"])
    except Exception:
        code_ok = False

    if not code_ok:
        password_resets_collection.update_one({"_id": reset_doc["_id"]}, {"$inc": {"attempts": 1}})
        raise HTTPException(status_code=400, detail="Invalid 6-digit reset code.")

    users_collection.update_one(
        {"_id": reset_doc["user_id"]},
        {"$set": {"password": hash_password(payload.new_password)}},
    )
    password_resets_collection.delete_many({"email": clean_email})
    log_usage_event(str(reset_doc["user_id"]), "password_reset")

    return {"message": "Password reset successfully! You can now log in with your new password."}