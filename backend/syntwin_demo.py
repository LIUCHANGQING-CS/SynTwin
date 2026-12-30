"""Serve the SynTwin prototype and its local account API."""
import base64
import binascii
import hashlib
import hmac
import json
import os
import re
from random import Random
import secrets
import smtplib
import ssl
import sqlite3
import time
from contextlib import contextmanager
from datetime import date, datetime
from typing import Literal
from uuid import uuid4
from zoneinfo import ZoneInfo
from pathlib import Path
from email.message import EmailMessage
from email.utils import formataddr
from urllib.parse import urlencode
from urllib.request import urlopen

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parent
DIST = ROOT.parent / "frontend" / "dist"
ENV = dotenv_values(os.getenv("SYNTWIN_ENV_FILE") or ROOT / ".env")

def setting(name, default=""):
    return os.getenv(name, ENV.get(name) or default)


PRODUCTION = setting("SYNTWIN_ENV", "development") == "production"
database_path = setting("SYNTWIN_DB", "syntwin_accounts.sqlite3")
DB = database_path if database_path == ":memory:" else str(ROOT / database_path)
GOOGLE_CLIENT_ID = setting(
    "SYNTWIN_GOOGLE_CLIENT_ID",
    "212886801020-nkhdicfo25ndg1f0sbe9uet3jivde2fc.apps.googleusercontent.com",
)
TURNSTILE_SITE_KEY = setting("SYNTWIN_TURNSTILE_SITE_KEY", "0x4AAAAAAFlWqY0jARf0sAUB")
TURNSTILE_SECRET = setting("SYNTWIN_TURNSTILE_SECRET", "")
TURNSTILE_HOSTNAME = setting("SYNTWIN_TURNSTILE_HOSTNAME", "127.0.0.1").strip().lower()
SMTP_HOST = setting("SYNTWIN_SMTP_HOST", "smtp.gmail.com" if PRODUCTION else "smtp.exmail.qq.com").strip()
smtp_port_setting = setting("SYNTWIN_SMTP_PORT").strip()
gmail_submission_default = PRODUCTION and SMTP_HOST.lower() == "smtp.gmail.com"
smtp_security_default = "starttls" if (
    smtp_port_setting == "587" or (not smtp_port_setting and gmail_submission_default)
) else "ssl"
SMTP_SECURITY = setting("SYNTWIN_SMTP_SECURITY").strip().lower() or smtp_security_default
SMTP_PORT = int(smtp_port_setting or ("587" if SMTP_SECURITY == "starttls" else "465"))
SMTP_USERNAME = setting("SYNTWIN_SMTP_USERNAME", "" if PRODUCTION else "contact@astlora.com").strip()
SMTP_SENDER = setting("SYNTWIN_SMTP_FROM").strip() or SMTP_USERNAME
SMTP_SENDER_NAME = setting("SYNTWIN_SMTP_FROM_NAME").strip() or "SynTwin"
SMTP_PASSWORD = setting("SYNTWIN_SMTP_PASSWORD")
EMAIL_DELIVERY_CONFIGURED = (
    all((SMTP_HOST, SMTP_USERNAME, SMTP_SENDER, SMTP_PASSWORD))
    and SMTP_SECURITY in {"ssl", "starttls"}
    and 1 <= SMTP_PORT <= 65535
)
EMAIL_CODE_TTL = 600
EMAIL_CODE_COOLDOWN = 60
AGREEMENT_VERSION = "2026-12-12.1"
admin_email_setting = setting("SYNTWIN_ADMIN_EMAILS")
ADMIN_EMAILS = frozenset(value.strip().lower() for value in (admin_email_setting or "").split(",") if value.strip())
BOOKING_ZONE = ZoneInfo("Asia/Kuala_Lumpur")
ROOMS = [
    {"id": "bk3", "name": "Bilik Kuliah 3", "building": "N28", "seats": 72, "blocked": "11:00"},
    {"id": "bk4", "name": "Bilik Kuliah 4", "building": "N28", "seats": 54, "blocked": "09:00"},
]
TIMES = ("09:00", "11:00", "14:00", "16:00")
SHARED_TIME = "14:00"
COOKIE = "syntwin_session"
LEGACY_COOKIE = "myreds_session"
TTL = 8 * 60 * 60
app = FastAPI()


@contextmanager
def database():
    db = sqlite3.connect(DB)
    db.row_factory = sqlite3.Row
    try:
        with db:
            db.execute("""CREATE TABLE IF NOT EXISTS accounts (
                id INTEGER PRIMARY KEY, email TEXT NOT NULL, password TEXT,
                google_sub TEXT UNIQUE)""")
            db.execute("CREATE UNIQUE INDEX IF NOT EXISTS password_email ON accounts(email) WHERE password IS NOT NULL")
            db.execute("""CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY, account INTEGER NOT NULL, expires INTEGER NOT NULL)""")
            db.execute("""CREATE TABLE IF NOT EXISTS email_codes (
                email TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires INTEGER NOT NULL,
                retry_at INTEGER NOT NULL, attempts INTEGER NOT NULL, sent INTEGER NOT NULL)""")
            db.execute("""CREATE TABLE IF NOT EXISTS student_profiles (
                account INTEGER PRIMARY KEY REFERENCES accounts(id),
                nickname TEXT NOT NULL, student_id TEXT NOT NULL, faculty TEXT NOT NULL,
                avatar TEXT NOT NULL, tagline TEXT NOT NULL, bio TEXT NOT NULL)""")
            db.execute("""CREATE TABLE IF NOT EXISTS agreement_acceptances (
                account INTEGER NOT NULL REFERENCES accounts(id), version TEXT NOT NULL,
                signer TEXT NOT NULL, accepted_at TEXT NOT NULL,
                PRIMARY KEY (account, version))""")
            db.execute("""CREATE TABLE IF NOT EXISTS bookings (
                id TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id),
                room TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, seat INTEGER,
                status TEXT NOT NULL CHECK(status IN ('Pending','Approved','Declined')),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                reviewed_by INTEGER REFERENCES accounts(id), reviewed_at TEXT)""")
            db.execute("""CREATE INDEX IF NOT EXISTS booking_availability
                ON bookings(date, room, time) WHERE status != 'Declined'""")
            db.execute("CREATE INDEX IF NOT EXISTS booking_owner ON bookings(account)")
            db.execute("""CREATE TABLE IF NOT EXISTS booking_events (
                id INTEGER PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id),
                action TEXT NOT NULL CHECK(action IN ('Cancelled','Rescheduled')),
                previous_date TEXT NOT NULL, previous_time TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""")
            db.execute("CREATE INDEX IF NOT EXISTS booking_events_lookup ON booking_events(booking_id, id)")
            db.execute("""CREATE TABLE IF NOT EXISTS booking_previous_reviews (
                event_id INTEGER PRIMARY KEY REFERENCES booking_events(id),
                status TEXT NOT NULL CHECK(status IN ('Approved','Declined')),
                reviewed_at TEXT NOT NULL)""")
            db.execute("""CREATE TABLE IF NOT EXISTS verified_admin_identity (
                account INTEGER PRIMARY KEY REFERENCES accounts(id), email TEXT NOT NULL)""")
            db.execute("""CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account)""")
            db.execute("""CREATE TABLE IF NOT EXISTS account_moderation (
                id INTEGER PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id),
                actor INTEGER NOT NULL REFERENCES accounts(id), actor_email TEXT NOT NULL,
                action TEXT NOT NULL CHECK(action IN ('Banned','Unbanned')),
                reason TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""")
            db.execute("""CREATE INDEX IF NOT EXISTS account_moderation_latest
                ON account_moderation(account, id DESC)""")
            yield db
    finally:
        db.close()


class VerifiedForm(BaseModel):
    turnstileToken: str = Field(min_length=1, max_length=2048)


def verify_turnstile(token):
    if not TURNSTILE_SECRET:
        raise HTTPException(503, "Security verification is not configured.")
    payload = urlencode({"secret": TURNSTILE_SECRET, "response": token}).encode()
    try:
        with urlopen("https://challenges.cloudflare.com/turnstile/v0/siteverify", payload, timeout=5) as result:
            verdict = json.load(result)
    except (OSError, ValueError):
        raise HTTPException(503, "Security verification is unavailable. Try again shortly.")
    if not isinstance(verdict, dict):
        raise HTTPException(503, "Security verification is unavailable. Try again shortly.")
    if (verdict.get("success") is not True or verdict.get("action") != "syntwin_auth"
            or verdict.get("hostname") != TURNSTILE_HOSTNAME):
        raise HTTPException(403, "Security verification failed. Please try again.")


class Credentials(VerifiedForm):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=128)


class CodeRequest(VerifiedForm):
    email: str = Field(max_length=254)


class Registration(Credentials):
    emailCode: str = Field(pattern=r"^[0-9]{6}$")


def send_registration_email(email: str, code: str):
    message = EmailMessage()
    message["From"] = formataddr((SMTP_SENDER_NAME, SMTP_SENDER))
    message["To"] = email
    message["Subject"] = "Your SynTwin verification code"
    message.set_content(
        f"Your SynTwin registration code is {code}. It expires in 10 minutes. "
        "If you did not request this code, you can ignore this email."
    )
    try:
        tls_context = ssl.create_default_context()
        connection = (
            smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=10, context=tls_context)
            if SMTP_SECURITY == "ssl" else smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=10)
        )
        with connection as smtp:
            if SMTP_SECURITY == "starttls":
                smtp.starttls(context=tls_context)
            smtp.login(SMTP_USERNAME, SMTP_PASSWORD)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException):
        raise HTTPException(503, "Email delivery failed. Please try again later.") from None


def code_verifier(email: str, code: str) -> str:
    return hmac.new(TURNSTILE_SECRET.encode(), f"registration:{email}:{code}".encode(), "sha256").hexdigest()


@app.post("/syntwin-api/register/send-code")
def request_registration_code(data: CodeRequest):
    if not EMAIL_DELIVERY_CONFIGURED:
        raise HTTPException(503, "Email delivery is not configured yet.")
    verify_turnstile(data.turnstileToken)
    email = data.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(422, "Enter a valid email address.")
    now = int(time.time())
    code = f"{secrets.randbelow(1000000):06d}"
    verifier = code_verifier(email, code)
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM email_codes WHERE expires <= ?", (now,))
        existing = db.execute("SELECT retry_at FROM email_codes WHERE email = ?", (email,)).fetchone()
        if existing and existing["retry_at"] > now:
            raise HTTPException(429, "Wait a minute before requesting another code.")
        db.execute("INSERT OR REPLACE INTO email_codes VALUES (?, ?, ?, ?, 0, 0)",
                   (email, verifier, now + EMAIL_CODE_TTL, now + EMAIL_CODE_COOLDOWN))
    try:
        send_registration_email(email, code)
    except Exception:
        with database() as db:
            db.execute("DELETE FROM email_codes WHERE email = ? AND verifier = ?", (email, verifier))
        raise
    with database() as db:
        db.execute("UPDATE email_codes SET sent = 1 WHERE email = ? AND verifier = ?", (email, verifier))
    return {"sent": True}


class GoogleCredential(VerifiedForm):
    credential: str = Field(max_length=8192)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def password_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=32768, r=8, p=1, maxmem=64 * 1024 * 1024).hex()


def start_session(db, account, request, response):
    moderation = db.execute("""SELECT action FROM account_moderation WHERE account = ?
        ORDER BY id DESC LIMIT 1""", (account["id"],)).fetchone()
    if moderation and moderation["action"] == "Banned":
        raise HTTPException(403, "This account is suspended. Contact support to request a review.")
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires <= ? OR token = ?", (int(time.time()), digest((request.cookies.get(COOKIE) or request.cookies.get(LEGACY_COOKIE, "")))))
    db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (digest(token), account["id"], int(time.time()) + TTL))
    response.set_cookie(COOKIE, token, httponly=True, samesite="strict", secure=PRODUCTION or request.url.scheme == "https", max_age=TTL)
    return {"id": account["id"], "email": account["email"]}


@app.get("/syntwin-api/config")
def config():
    return {"googleClientId": GOOGLE_CLIENT_ID, "turnstileSiteKey": TURNSTILE_SITE_KEY if TURNSTILE_SECRET else "", "emailDeliveryConfigured": EMAIL_DELIVERY_CONFIGURED}


@app.post("/syntwin-api/register")
def register(data: Registration, request: Request, response: Response):
    if not EMAIL_DELIVERY_CONFIGURED:
        raise HTTPException(503, "Email delivery is not configured yet.")
    verify_turnstile(data.turnstileToken)
    email = data.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(data.password) < 12:
        raise HTTPException(422, "Enter a valid email and a password of at least 12 characters.")
    salt = secrets.token_bytes(16)
    encoded = salt.hex() + ":" + password_hash(data.password, salt)
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        code = db.execute("SELECT * FROM email_codes WHERE email = ?", (email,)).fetchone()
        if code is None or not code["sent"] or code["expires"] <= int(time.time()) or code["attempts"] >= 5:
            raise HTTPException(422, "Request a new email verification code.")
        if not hmac.compare_digest(code["verifier"], code_verifier(email, data.emailCode)):
            db.execute("UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?", (email,))
            db.commit()
            raise HTTPException(422, "The verification code is incorrect.")
        try:
            cursor = db.execute("INSERT INTO accounts(email,password) VALUES (?,?)", (email, encoded))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "This email is already registered.")
        db.execute("INSERT INTO verified_admin_identity VALUES (?, ?)", (cursor.lastrowid, email))
        db.execute("DELETE FROM email_codes WHERE email = ?", (email,))
        return start_session(db, {"id": cursor.lastrowid, "email": email}, request, response)


@app.post("/syntwin-api/login")
def login(data: Credentials, request: Request, response: Response):
    verify_turnstile(data.turnstileToken)
    with database() as db:
        account = db.execute("SELECT * FROM accounts WHERE email = ? AND password IS NOT NULL", (data.email.strip().lower(),)).fetchone()
        salt, expected = account["password"].split(":") if account else ("00" * 16, "00" * 64)
        matches = secrets.compare_digest(password_hash(data.password, bytes.fromhex(salt)), expected)
        if not account or not matches:
            raise HTTPException(401, "Incorrect email or password.")
        db.execute("BEGIN IMMEDIATE")
        return start_session(db, account, request, response)


@app.post("/syntwin-api/google")
def google_login(data: GoogleCredential, request: Request, response: Response):
    verify_turnstile(data.turnstileToken)
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(503, "Google sign-in is not configured.")
    try:
        from google.auth.exceptions import GoogleAuthError, TransportError
        from google.auth.transport.requests import Request as GoogleRequest
        from google.oauth2.id_token import verify_oauth2_token
    except ImportError:
        raise HTTPException(503, "Google sign-in dependencies are missing.")
    try:
        claims = verify_oauth2_token(data.credential, GoogleRequest(), GOOGLE_CLIENT_ID)
    except TransportError:
        raise HTTPException(503, "Google sign-in is unavailable. Try again shortly.") from None
    except (ValueError, GoogleAuthError):
        raise HTTPException(401, "Google could not verify this sign-in.") from None
    email, subject = claims.get("email"), claims.get("sub")
    if claims.get("email_verified") is not True or not isinstance(email, str) or not email or not isinstance(subject, str) or not subject:
        raise HTTPException(401, "A verified Google email is required.")
    with database() as db:
        db.execute("""INSERT INTO accounts(email,google_sub) VALUES (?,?)
            ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email""",
            (email, subject))
        account = db.execute("SELECT * FROM accounts WHERE google_sub = ?", (subject,)).fetchone()
        if email.lower().endswith("@gmail.com") or claims.get("hd"):
            db.execute("INSERT OR REPLACE INTO verified_admin_identity VALUES (?, ?)",
                       (account["id"], email.lower()))
        return start_session(db, account, request, response)


class ProfileForm(BaseModel):
    nickname: str = Field(min_length=1, max_length=60)
    studentId: str = Field(min_length=1, max_length=30)
    faculty: str = Field(min_length=1, max_length=100)
    avatar: str = Field(default="", max_length=370000)
    tagline: str = Field(default="", max_length=120)
    bio: str = Field(default="", max_length=500)
    accepted: bool = False
    signer: str = Field(default="", max_length=100)
    version: str = Field(max_length=40)


def current_account(db, request):
    account = db.execute("""SELECT accounts.id, accounts.email FROM accounts
        JOIN sessions ON sessions.account = accounts.id WHERE sessions.token = ? AND sessions.expires > ?
        AND COALESCE((SELECT action FROM account_moderation WHERE account = accounts.id
            ORDER BY id DESC LIMIT 1), '') != 'Banned'""",
        (digest((request.cookies.get(COOKIE) or request.cookies.get(LEGACY_COOKIE, ""))), int(time.time()))).fetchone()
    if account is None:
        raise HTTPException(401, "Please sign in.")
    return dict(account)


def account_details(db, account):
    profile = db.execute("""SELECT nickname, student_id AS studentId, faculty, avatar, tagline, bio
        FROM student_profiles WHERE account = ?""", (account["id"],)).fetchone()
    agreement = db.execute("""SELECT signer, accepted_at AS acceptedAt
        FROM agreement_acceptances WHERE account = ? AND version = ?""",
        (account["id"], AGREEMENT_VERSION)).fetchone()
    email = account["email"].lower()
    verified = email in ADMIN_EMAILS and db.execute(
        "SELECT 1 FROM verified_admin_identity WHERE account = ? AND email = ?", (account["id"], email)).fetchone() is not None
    return {**account, "profile": dict(profile) if profile else None,
            "agreement": dict(agreement) if agreement else None,
            "agreementVersion": AGREEMENT_VERSION, "canReview": verified, "ready": profile is not None and agreement is not None}


def validate_avatar(avatar):
    if not avatar:
        return
    prefix, _, encoded = avatar.partition(",")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        data = b""
    is_png = prefix == "data:image/png;base64" and data.startswith(b"\x89PNG\r\n\x1a\n")
    is_jpeg = prefix == "data:image/jpeg;base64" and data.startswith(b"\xff\xd8\xff")
    if not (is_png or is_jpeg) or len(data) > 256 * 1024:
        raise HTTPException(422, "Choose a PNG or JPEG avatar under 256 KB.")


@app.get("/syntwin-api/me")
def me(request: Request):
    with database() as db:
        return account_details(db, current_account(db, request))


@app.post("/syntwin-api/profile")
def save_profile(data: ProfileForm, request: Request):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        account = current_account(db, request)
        if data.version != AGREEMENT_VERSION:
            raise HTTPException(409, "The agreement has changed. Reload this page to review it.")
        nickname, student_id, faculty = (data.nickname.strip(), data.studentId.strip(), data.faculty.strip())
        if not nickname or not faculty or not re.fullmatch(r"[A-Za-z0-9-]{1,30}", student_id):
            raise HTTPException(422, "Enter a nickname, faculty and a student ID using letters, digits or hyphens.")
        validate_avatar(data.avatar)
        previous = account_details(db, account)
        if previous["agreement"] is None:
            if not data.accepted or not data.signer.strip():
                raise HTTPException(422, "Accept the agreement and enter your full name to continue.")
            db.execute("""INSERT INTO agreement_acceptances VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ','now'))""",
                       (account["id"], AGREEMENT_VERSION, data.signer.strip()))
        db.execute("""INSERT INTO student_profiles VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(account) DO UPDATE SET nickname=excluded.nickname, student_id=excluded.student_id,
            faculty=excluded.faculty, avatar=excluded.avatar, tagline=excluded.tagline, bio=excluded.bio""",
            (account["id"], nickname, student_id, faculty, data.avatar, data.tagline.strip(), data.bio.strip()))
        return account_details(db, account)


class BookingForm(BaseModel):
    room: str = Field(max_length=20)
    date: date
    time: str = Field(max_length=5)
    seat: int | None = Field(strict=True, ge=1)


class BookingVersion(BaseModel):
    revision: int = Field(ge=0)


class BookingDecision(BookingVersion):
    status: Literal["Approved", "Declined"]


class BookingMove(BookingVersion):
    date: date
    time: str = Field(max_length=5)


BOOKING_FIELDS = """bookings.id, room, date, time, seat,
    CASE WHEN EXISTS (SELECT 1 FROM booking_events WHERE booking_id=bookings.id AND action='Cancelled')
        THEN 'Cancelled' ELSE bookings.status END AS status,
    COALESCE((SELECT MAX(id) FROM booking_events WHERE booking_id=bookings.id),0) AS revision,
    bookings.created_at, reviewed_at"""


def booking_record(db, booking_id):
    return db.execute(f"SELECT {BOOKING_FIELDS}, account FROM bookings WHERE id = ?", (booking_id,)).fetchone()


def booking_details(row, account):
    details = dict(row)
    owner = details.pop("account") == account["id"]
    details["canDecide"] = not owner and account["ready"] and account["canReview"] and details["status"] == "Pending"
    details["canManage"] = (owner
                            and details["status"] in ("Pending", "Approved")
                            and account["ready"] and booking_upcoming(details))
    room = next((item for item in ROOMS if item["id"] == details["room"]), None)
    details["roomName"] = room["name"] if room else details["room"]
    details["building"] = room["building"] if room else ""
    return details


def booking_upcoming(booking):
    now = datetime.now(BOOKING_ZONE)
    return (booking["date"], booking["time"]) > (now.date().isoformat(), now.strftime("%H:%M"))


def booking_account(db, request, reviewer=False, *, require_ready=True):
    account = account_details(db, current_account(db, request))
    if require_ready and not account["ready"]:
        raise HTTPException(403, "Complete your student profile and agreement first.")
    if reviewer and not account["canReview"]:
        raise HTTPException(403, "Staff approval permission is required.")
    return account


def schedule(db, day):
    now = datetime.now(BOOKING_ZONE)
    occupied = {}
    whole_room_status = {}
    for row in db.execute("""SELECT room,time,seat,status FROM bookings
            WHERE date = ? AND status != 'Declined'
              AND NOT EXISTS (SELECT 1 FROM booking_events WHERE booking_id=bookings.id AND action='Cancelled')""", (day.isoformat(),)):
        key = (row["room"], row["time"])
        occupied.setdefault(key, set()).add(row["seat"])
        if row["seat"] is None:
            whole_room_status[key] = row["status"]
    slots = {}
    for room in ROOMS:
        for slot in TIMES:
            holds = occupied.get((room["id"], slot), set())
            current_day = now.date()
            current_time = now.strftime("%H:%M")
            elapsed = day < current_day or (day == current_day and slot <= current_time)
            class_slot = slot == room["blocked"]
            end_time = f"{int(slot[:2]) + 2:02d}:{slot[3:]}"
            if class_slot and day == current_day and slot <= current_time < end_time:
                reason = "class_in_progress"
            elif elapsed:
                reason = "elapsed"
            elif class_slot:
                reason = "class_scheduled"
            elif None in holds:
                reason = "approved_reservation" if whole_room_status[(room["id"], slot)] == "Approved" else "pending_hold"
            else:
                reason = None
            closed = elapsed or class_slot
            booked_seats = {value for value in holds if value is not None}
            simulated = set()
            if not PRODUCTION and slot == SHARED_TIME and not closed and None not in holds:
                generator = Random(f"syntwin-demo:{day.isoformat()}:{room['id']}:{slot}")
                capacity = room["seats"]
                count = generator.randint(capacity * 65 // 100, capacity * 80 // 100)
                simulated = set(generator.sample(range(1, capacity + 1), count))
            seats = sorted(booked_seats | simulated)
            slots[(room["id"], slot)] = {
                "room": room["id"], "time": slot, "shared": slot == SHARED_TIME,
                "blocked": closed or None in holds, "occupied": seats,
                "demoReserved": sorted(simulated - booked_seats), "reason": reason,
            }
    return slots


@app.get("/syntwin-api/bookings/availability")
def availability(day: date, request: Request):
    with database() as db:
        booking_account(db, request, require_ready=False)
        return {"rooms": ROOMS, "times": TIMES, "slots": list(schedule(db, day).values())}


@app.get("/syntwin-api/bookings")
def list_bookings(request: Request, review: bool = False):
    with database() as db:
        account = booking_account(db, request, reviewer=review, require_ready=review)
        if review:
            rows = db.execute(f"""SELECT {BOOKING_FIELDS}, bookings.account, student_profiles.nickname AS requester
                FROM bookings JOIN student_profiles ON student_profiles.account = bookings.account
                ORDER BY (bookings.status != 'Pending'), bookings.created_at DESC, bookings.id DESC""")
        else:
            rows = db.execute(f"""SELECT {BOOKING_FIELDS}, account, bookings.status AS reviewed_status,
                (SELECT created_at FROM booking_events WHERE booking_id=bookings.id AND action='Cancelled'
                    ORDER BY id DESC LIMIT 1) AS cancelled_at,
                (SELECT previous_date FROM booking_events WHERE booking_id=bookings.id
                    ORDER BY id LIMIT 1) AS original_date,
                (SELECT previous_time FROM booking_events WHERE booking_id=bookings.id
                    ORDER BY id LIMIT 1) AS original_time
                FROM bookings WHERE account = ? ORDER BY created_at DESC, id DESC""", (account["id"],))
        return [booking_details(row, account) for row in rows]


def check_booking_slot(db, room_id, day, slot_time, seat):
    room = next((item for item in ROOMS if item["id"] == room_id), None)
    if not room or slot_time not in TIMES:
        raise HTTPException(422, "Choose a valid classroom and time.")
    slot = schedule(db, day)[(room_id, slot_time)]
    if slot["shared"] != (seat is not None) or (seat is not None and seat > room["seats"]):
        raise HTTPException(422, "Choose a booking type and seat that match this session.")
    if slot["blocked"] or seat in slot["occupied"] or (seat is None and slot["occupied"]):
        raise HTTPException(409, "This time or seat is no longer available. Choose another option.")


@app.post("/syntwin-api/bookings", status_code=201)
def create_booking(data: BookingForm, request: Request):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        account = booking_account(db, request)
        check_booking_slot(db, data.room, data.date, data.time, data.seat)
        booking_id = uuid4().hex
        db.execute("""INSERT INTO bookings(id,account,room,date,time,seat,status)
            VALUES (?,?,?,?,?,?,'Pending')""",
            (booking_id, account["id"], data.room, data.date.isoformat(), data.time, data.seat))
        return booking_details(booking_record(db, booking_id), account)


@app.get("/syntwin-api/bookings/{booking_id}")
def get_booking(booking_id: str, request: Request):
    with database() as db:
        account = booking_account(db, request, require_ready=False)
        booking = booking_record(db, booking_id)
        if booking is None or (booking["account"] != account["id"] and not (account["ready"] and account["canReview"])):
            raise HTTPException(404, "Booking request not found.")
        details = booking_details(booking, account)
        activity = [{"type": "Submitted", "at": booking["created_at"]}]
        review = None
        if booking["reviewed_at"]:
            decision = db.execute("SELECT status FROM bookings WHERE id = ?", (booking_id,)).fetchone()
            review = {"type": decision["status"], "at": booking["reviewed_at"]}
        for event in db.execute("""SELECT events.action, events.created_at, events.previous_date,
                events.previous_time, previous.status AS previous_status, previous.reviewed_at
            FROM booking_events AS events
            LEFT JOIN booking_previous_reviews AS previous ON previous.event_id = events.id
            WHERE events.booking_id = ? ORDER BY events.id""", (booking_id,)):
            if event["previous_status"]:
                activity.append({"type": event["previous_status"], "at": event["reviewed_at"]})
            if event["action"] == "Cancelled" and review:
                activity.append(review)
                review = None
            activity.append({"type": event["action"], "at": event["created_at"],
                             "previousDate": event["previous_date"], "previousTime": event["previous_time"]})
        if review:
            activity.append(review)
        details["activity"] = activity
        return details


def manageable_booking(db, account, booking_id, revision):
    booking = booking_record(db, booking_id)
    if booking is None or booking["account"] != account["id"]:
        raise HTTPException(404, "Booking request not found.")
    if booking["revision"] != revision or booking["status"] not in ("Pending", "Approved"):
        raise HTTPException(409, "This booking changed. Refresh its details and try again.")
    if not booking_upcoming(booking):
        raise HTTPException(409, "This session has already started.")
    return booking


@app.post("/syntwin-api/bookings/{booking_id}/cancel")
def cancel_booking(booking_id: str, data: BookingVersion, request: Request):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        account = booking_account(db, request)
        booking = manageable_booking(db, account, booking_id, data.revision)
        db.execute("INSERT INTO booking_events(booking_id,action,previous_date,previous_time) VALUES (?,'Cancelled',?,?)",
                   (booking_id, booking["date"], booking["time"]))
        return booking_details(booking_record(db, booking_id), account)


@app.post("/syntwin-api/bookings/{booking_id}/reschedule")
def reschedule_booking(booking_id: str, data: BookingMove, request: Request):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        account = booking_account(db, request)
        booking = manageable_booking(db, account, booking_id, data.revision)
        if (data.date.isoformat(), data.time) == (booking["date"], booking["time"]):
            raise HTTPException(422, "Choose a different date or time.")
        check_booking_slot(db, booking["room"], data.date, data.time, booking["seat"])
        event = db.execute("INSERT INTO booking_events(booking_id,action,previous_date,previous_time) VALUES (?,'Rescheduled',?,?)",
                           (booking_id, booking["date"], booking["time"]))
        if booking["status"] == "Approved" and booking["reviewed_at"]:
            db.execute("INSERT INTO booking_previous_reviews VALUES (?, ?, ?)",
                       (event.lastrowid, booking["status"], booking["reviewed_at"]))
        db.execute("""UPDATE bookings SET date=?, time=?, status='Pending', reviewed_by=NULL, reviewed_at=NULL
            WHERE id=?""", (data.date.isoformat(), data.time, booking_id))
        return booking_details(booking_record(db, booking_id), account)


@app.post("/syntwin-api/bookings/{booking_id}/decision")
def decide_booking(booking_id: str, data: BookingDecision, request: Request):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        account = booking_account(db, request, reviewer=True)
        booking = booking_record(db, booking_id)
        if booking is None:
            raise HTTPException(404, "Booking request not found.")
        if booking["account"] == account["id"]:
            raise HTTPException(403, "You cannot review your own request.")
        if booking["revision"] != data.revision or booking["status"] != "Pending":
            raise HTTPException(409, "This request changed. Refresh the queue and try again.")
        db.execute("""UPDATE bookings SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP
            WHERE id = ?""", (data.status, account["id"], booking_id))
        return booking_details(booking_record(db, booking_id), account)


ACCOUNT_DIRECTORY = """
    SELECT a.id, a.email, a.password IS NOT NULL AS password_login,
           a.google_sub IS NOT NULL AS google_login, p.nickname,
           m.action, COALESCE(m.id, 0) AS revision
    FROM accounts a
    LEFT JOIN student_profiles p ON p.account = a.id
    LEFT JOIN account_moderation m ON m.id = (
        SELECT id FROM account_moderation WHERE account = a.id ORDER BY id DESC LIMIT 1
    )
"""


def admin_account_row(row):
    return {"id": row["id"], "email": row["email"], "nickname": row["nickname"],
            "passwordLogin": bool(row["password_login"]), "googleLogin": bool(row["google_login"]),
            "protected": row["email"].lower() in ADMIN_EMAILS, "banned": row["action"] == "Banned",
            "revision": row["revision"]}


def admin_account_detail(db, account_id):
    target = db.execute(ACCOUNT_DIRECTORY + " WHERE a.id = ?", (account_id,)).fetchone()
    if target is None:
        raise HTTPException(404, "Account not found.")
    events = db.execute("""SELECT id, action, actor_email AS actorEmail, reason,
        strftime('%Y-%m-%dT%H:%M:%SZ', created_at) AS createdAt
        FROM account_moderation WHERE account = ? ORDER BY id DESC LIMIT 25""", (account_id,))
    return {**admin_account_row(target), "events": [dict(event) for event in events]}


@app.get("/syntwin-api/admin/accounts")
def admin_accounts(request: Request, search: str = Query("", max_length=120),
                   status: Literal["all", "active", "banned"] = "all",
                   page: int = Query(1, ge=1, le=1_000_000)):
    size = 25
    criteria = """ WHERE (? = '' OR instr(lower(a.email), ?) OR instr(lower(COALESCE(p.nickname, '')), ?))
        AND (? = 'all' OR (? = 'banned') = (COALESCE(m.action, '') = 'Banned'))"""
    term = search.strip().lower()
    args = (term, term, term, status, status)
    with database() as db:
        db.execute("BEGIN")
        booking_account(db, request, reviewer=True)
        matching = ACCOUNT_DIRECTORY + criteria
        total = db.execute("SELECT count(*) FROM (" + matching + ")", args).fetchone()[0]
        rows = db.execute(matching + " ORDER BY a.id DESC LIMIT ? OFFSET ?", (*args, size, (page - 1) * size))
        return {"items": [admin_account_row(row) for row in rows], "total": total, "pageSize": size}


@app.get("/syntwin-api/admin/accounts/{account_id}")
def get_admin_account(account_id: int, request: Request):
    with database() as db:
        db.execute("BEGIN")
        booking_account(db, request, reviewer=True)
        return admin_account_detail(db, account_id)


class AccountModeration(BaseModel):
    banned: bool
    revision: int = Field(ge=0)
    reason: str = Field(max_length=500)


@app.post("/syntwin-api/admin/accounts/{account_id}/moderation")
def moderate_account(account_id: int, data: AccountModeration, request: Request):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        actor = booking_account(db, request, reviewer=True)
        target = admin_account_detail(db, account_id)
        if account_id == actor["id"] or target["protected"]:
            raise HTTPException(403, "Administrator accounts are protected.")
        if data.revision != target["revision"] or data.banned == target["banned"]:
            raise HTTPException(409, "This account changed. Reopen its details and try again.")
        reason = data.reason.strip()
        if not reason:
            raise HTTPException(422, "Enter a reason for this action.")
        db.execute("INSERT INTO account_moderation(account,actor,actor_email,action,reason) VALUES (?,?,?,?,?)",
                   (account_id, actor["id"], actor["email"], "Banned" if data.banned else "Unbanned", reason))
        if data.banned:
            db.execute("DELETE FROM sessions WHERE account = ?", (account_id,))
        return admin_account_detail(db, account_id)


@app.post("/syntwin-api/logout")
def logout(request: Request, response: Response):
    with database() as db:
        db.execute("DELETE FROM sessions WHERE token = ?", (digest((request.cookies.get(COOKIE) or request.cookies.get(LEGACY_COOKIE, ""))),))
    response.delete_cookie(COOKIE)
    response.delete_cookie(LEGACY_COOKIE)
    return {"signedOut": True}


@app.get("/healthz", include_in_schema=False)
def health():
    return {"status": "ok"}


app.mount("/assets", StaticFiles(directory=DIST / "assets", check_dir=False), name="assets")


@app.get("/{path:path}")
def frontend(path: str):
    if path in {"favicon.svg", "syntwin-mark.svg"}:
        return FileResponse(DIST / path)
    return FileResponse(DIST / "index.html")
