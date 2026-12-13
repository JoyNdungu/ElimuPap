from pydantic import BaseModel, field_validator
from typing import Optional
import re


def validate_strong_password(v: str) -> str:
    if len(v) < 8:
        raise ValueError('Password must be at least 8 characters long')
    if not re.search(r'[A-Z]', v):
        raise ValueError('Password must contain at least one capital letter')
    if not re.search(r'[0-9!@#$%^&*(),.?":{}|<>]', v):
        raise ValueError('Password must contain at least one number or special character')
    return v


class UserRegister(BaseModel):
    """Data expected when a student registers"""
    name: str
    email: str
    password: str
    university: str
    course: str
    year_of_study: str
    language: Optional[str] = "english"

    @field_validator('password')
    @classmethod
    def validate_password(cls, v: str) -> str:
        return validate_strong_password(v)


class UserLogin(BaseModel):
    """Data expected when a student logs in"""
    email: str
    password: str


class ForgotPasswordRequest(BaseModel):
    """Request a 6-digit password reset code via email"""
    email: str


class ResetPasswordRequest(BaseModel):
    """Verify reset code and set a new password"""
    email: str
    code: str
    new_password: str

    @field_validator('new_password')
    @classmethod
    def validate_new_password(cls, v: str) -> str:
        return validate_strong_password(v)
