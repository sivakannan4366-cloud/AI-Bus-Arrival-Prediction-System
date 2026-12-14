import json
import csv
from flask import Flask, Response, request, jsonify, send_from_directory, session
import mysql.connector
from datetime import datetime, timedelta
from urllib.parse import parse_qs, urlsplit
import secrets
import hashlib
import math
import re
from functools import wraps
from werkzeug.security import generate_password_hash, check_password_hash
from twilio.rest import Client
from config import Config
from database import ensure_database, get_db
from model import FLEET_RECORD_COUNT, MODEL_METRICS, predict_arrival

app = Flask(__name__)
app.config.from_object(Config)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=Config.SESSION_COOKIE_SECURE,
    PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
)
BASE_DIR = Config.BASE_DIR


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not session.get("user"):
            return jsonify({"success": False, "message": "Please log in to continue."}), 401
        return view(*args, **kwargs)
    return wrapped


def admin_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        user = session.get("user") or {}
        if not user:
            return jsonify({"success": False, "message": "Please log in to continue."}), 401
        if user.get("role") != "admin":
            return jsonify({"success": False, "message": "Administrator access is required."}), 403
        return view(*args, **kwargs)
    return wrapped


def request_data():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def init_db():
    ensure_database()
    conn = get_db()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            full_name TEXT NOT NULL,
            username VARCHAR(80) NOT NULL,
            email VARCHAR(254) NOT NULL,
            phone VARCHAR(32),
            password_hash VARCHAR(255) NOT NULL,
            role VARCHAR(32) DEFAULT 'user',
            created_at VARCHAR(32) NOT NULL,
            UNIQUE KEY uq_users_username (username),
            UNIQUE KEY uq_users_email (email)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS bookings (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            booking_id VARCHAR(64) NOT NULL UNIQUE,
            booking_group_id VARCHAR(64),
            username VARCHAR(80),
            bus_number VARCHAR(32) NOT NULL,
            bus_name VARCHAR(255),
            from_location VARCHAR(160),
            to_location VARCHAR(160),
            travel_date VARCHAR(16),
            travel_time VARCHAR(32),
            seat_number VARCHAR(24),
            passenger_name VARCHAR(255),
            passenger_age INT,
            passenger_contact VARCHAR(32),
            fare DECIMAL(10,2),
            ticket_token VARCHAR(128),
            status VARCHAR(32) DEFAULT 'Confirmed',
            created_at VARCHAR(32),
            KEY idx_bookings_bus_date_status (bus_number, travel_date, status),
            KEY idx_bookings_username_created (username, created_at),
            KEY idx_bookings_ticket_token (ticket_token)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS booking_groups (
            booking_group_id VARCHAR(64) NOT NULL PRIMARY KEY,
            username VARCHAR(80), bus_number VARCHAR(32) NOT NULL, bus_name VARCHAR(255),
            from_location VARCHAR(160), to_location VARCHAR(160), travel_date VARCHAR(16),
            travel_time VARCHAR(32), boarding_point VARCHAR(160), dropping_point VARCHAR(160),
            passenger_name VARCHAR(120) NOT NULL, passenger_age INT NOT NULL,
            passenger_contact VARCHAR(32) NOT NULL, seat_count INT NOT NULL DEFAULT 1,
            total_fare DECIMAL(10,2) NOT NULL DEFAULT 0, status VARCHAR(32) NOT NULL DEFAULT 'Confirmed',
            created_at VARCHAR(32) NOT NULL,
            KEY idx_booking_groups_user_date (username,travel_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS passengers (
            passenger_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            booking_group_id VARCHAR(64) NOT NULL UNIQUE,
            passenger_name VARCHAR(120) NOT NULL, passenger_age INT NOT NULL,
            passenger_contact VARCHAR(32) NOT NULL,
            CONSTRAINT fk_passenger_booking_group FOREIGN KEY (booking_group_id)
                REFERENCES booking_groups(booking_group_id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS payments (
            payment_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            booking_group_id VARCHAR(64) NOT NULL UNIQUE,
            amount DECIMAL(10,2) NOT NULL, currency CHAR(3) NOT NULL DEFAULT 'INR',
            payment_status VARCHAR(32) NOT NULL DEFAULT 'NotCollected',
            provider_reference VARCHAR(128), created_at VARCHAR(32) NOT NULL,
            CONSTRAINT fk_payment_booking_group FOREIGN KEY (booking_group_id)
                REFERENCES booking_groups(booking_group_id) ON DELETE RESTRICT
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS fleet (
            bus_number VARCHAR(32) PRIMARY KEY, bus_name VARCHAR(255) NOT NULL,
            bus_type VARCHAR(64) NOT NULL DEFAULT 'Volvo', ac TINYINT NOT NULL DEFAULT 1,
            layout VARCHAR(32) NOT NULL DEFAULT 'Sleeper', capacity INT NOT NULL DEFAULT 36,
            operator_name VARCHAR(120), berth_type VARCHAR(16) NOT NULL DEFAULT 'Single',
            rating DECIMAL(2,1) NOT NULL DEFAULT 0, free_cancellation TINYINT(1) NOT NULL DEFAULT 0,
            active TINYINT NOT NULL DEFAULT 1, created_at VARCHAR(32) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS routes (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            bus_number VARCHAR(32) NOT NULL,
            from_location VARCHAR(160) NOT NULL, to_location VARCHAR(160) NOT NULL,
            stops VARCHAR(2000) NOT NULL DEFAULT '', boarding_time VARCHAR(32) NOT NULL,
            base_fare DECIMAL(10,2) NOT NULL DEFAULT 0,
            UNIQUE KEY uq_routes_route (bus_number, from_location, to_location)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS route_points (
            route_point_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            route_id BIGINT UNSIGNED NOT NULL,
            point_type VARCHAR(16) NOT NULL, location_name VARCHAR(160) NOT NULL,
            sequence_no INT NOT NULL, scheduled_time VARCHAR(32),
            UNIQUE KEY uq_route_point_order (route_id,sequence_no),
            CONSTRAINT fk_route_point_route FOREIGN KEY(route_id) REFERENCES routes(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    existing_routes=conn.execute("SELECT id,from_location,to_location,stops,boarding_time FROM routes").fetchall()
    for route in existing_routes:
        if conn.execute("SELECT route_point_id FROM route_points WHERE route_id=? LIMIT 1",(route["id"],)).fetchone():
            continue
        stops=[value.strip() for value in str(route["stops"] or "").split(",") if value.strip()]
        points=[("boarding",route["from_location"]),*(('stop',value) for value in stops),("drop",route["to_location"])]
        for index,(point_type,name) in enumerate(points):
            conn.execute("INSERT INTO route_points(route_id,point_type,location_name,sequence_no,scheduled_time) VALUES(?,?,?,?,?)",
                         (route["id"],point_type,name,index,route["boarding_time"] if index==0 else ""))
    conn.execute("""
        CREATE TABLE IF NOT EXISTS bus_locations (
            bus_number VARCHAR(32) PRIMARY KEY,
            latitude DECIMAL(10,7) NOT NULL, longitude DECIMAL(10,7) NOT NULL,
            updated_at VARCHAR(32) NOT NULL, trip_status VARCHAR(32) NOT NULL DEFAULT 'Idle'
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS operators (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255) NOT NULL, email VARCHAR(254) NOT NULL,
            status VARCHAR(32) NOT NULL DEFAULT 'Pending', created_at VARCHAR(32) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS prediction_events (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(80), bus_number VARCHAR(32) NOT NULL,
            distance_km DECIMAL(10,2) NOT NULL, traffic_level TINYINT NOT NULL,
            weather TINYINT NOT NULL, previous_time_min DECIMAL(10,2) NOT NULL,
            predicted_time_min DECIMAL(10,2) NOT NULL, delay_minutes DECIMAL(10,2) NOT NULL,
            created_at VARCHAR(32) NOT NULL,
            KEY idx_prediction_created (created_at), KEY idx_prediction_delay (delay_minutes)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS feedback (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(80) NOT NULL, booking_id VARCHAR(64),
            rating TINYINT UNSIGNED NOT NULL, review VARCHAR(1200) NOT NULL,
            created_at VARCHAR(32) NOT NULL,
            KEY idx_feedback_created (created_at), KEY idx_feedback_rating (rating)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS notifications (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(80) NOT NULL, booking_group_id VARCHAR(64),
            kind VARCHAR(32) NOT NULL, title VARCHAR(160) NOT NULL,
            message VARCHAR(1000) NOT NULL, is_read TINYINT(1) NOT NULL DEFAULT 0,
            created_at VARCHAR(32) NOT NULL,
            KEY idx_notifications_user_read (username,is_read,created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS cancellations (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            booking_group_id VARCHAR(64) NOT NULL UNIQUE,
            username VARCHAR(80) NOT NULL, reason VARCHAR(500),
            refund_status VARCHAR(80) NOT NULL DEFAULT 'Not applicable',
            cancelled_at VARCHAR(32) NOT NULL,
            KEY idx_cancellations_user (username,cancelled_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    """)

    if Config.ADMIN_USERNAME and Config.ADMIN_PASSWORD:
        if (not re.fullmatch(r"[a-z0-9_]{3,32}", Config.ADMIN_USERNAME)
                or len(Config.ADMIN_PASSWORD) < 12
                or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", Config.ADMIN_EMAIL)):
            conn.close()
            raise ValueError("Configure admin username, email and a password of at least 12 characters.")
        existing_admin = conn.execute(
            "SELECT id, password_hash FROM users WHERE username = ?", (Config.ADMIN_USERNAME,)
        ).fetchone()
        if existing_admin:
            if not check_password_hash(existing_admin["password_hash"], Config.ADMIN_PASSWORD):
                conn.execute("UPDATE users SET role='admin', password_hash=? WHERE username = ?",
                             (generate_password_hash(Config.ADMIN_PASSWORD), Config.ADMIN_USERNAME))
            else:
                conn.execute("UPDATE users SET role='admin' WHERE username = ?", (Config.ADMIN_USERNAME,))
        else:
            conn.execute("""
                INSERT INTO users
                (full_name, username, email, phone, password_hash, role, created_at)
                VALUES (?, ?, ?, '', ?, 'admin', ?)
            """, (
                "System Administrator", Config.ADMIN_USERNAME, Config.ADMIN_EMAIL,
                generate_password_hash(Config.ADMIN_PASSWORD),
                datetime.now().isoformat(timespec="seconds")
            ))

    if not conn.execute("SHOW COLUMNS FROM bookings LIKE ?", ("username",)).fetchone():
        conn.execute("ALTER TABLE bookings ADD COLUMN username VARCHAR(80) NULL")
    if not conn.execute("SHOW COLUMNS FROM bookings LIKE ?", ("ticket_token",)).fetchone():
        conn.execute("ALTER TABLE bookings ADD COLUMN ticket_token VARCHAR(128) NULL")
    if not conn.execute("SHOW COLUMNS FROM bookings LIKE ?", ("boarding_point",)).fetchone():
        conn.execute("ALTER TABLE bookings ADD COLUMN boarding_point VARCHAR(160) NULL")
    if not conn.execute("SHOW COLUMNS FROM bookings LIKE ?", ("dropping_point",)).fetchone():
        conn.execute("ALTER TABLE bookings ADD COLUMN dropping_point VARCHAR(160) NULL")
    if not conn.execute("SHOW COLUMNS FROM bookings LIKE ?", ("booking_group_id",)).fetchone():
        conn.execute("ALTER TABLE bookings ADD COLUMN booking_group_id VARCHAR(64) NULL")
    conn.execute("UPDATE bookings SET booking_group_id=booking_id WHERE booking_group_id IS NULL OR booking_group_id=''")
    conn.execute("""INSERT IGNORE INTO booking_groups
        (booking_group_id,username,bus_number,bus_name,from_location,to_location,travel_date,travel_time,
         boarding_point,dropping_point,passenger_name,passenger_age,passenger_contact,seat_count,total_fare,status,created_at)
        SELECT booking_group_id,MAX(username),MAX(bus_number),MAX(bus_name),MAX(from_location),MAX(to_location),
         MAX(travel_date),MAX(travel_time),MAX(boarding_point),MAX(dropping_point),COALESCE(MAX(passenger_name),'Passenger'),
         COALESCE(MAX(passenger_age),18),COALESCE(MAX(passenger_contact),''),COUNT(*),SUM(COALESCE(fare,0)),
         IF(SUM(status<>'Confirmed')>0,'Cancelled','Confirmed'),MIN(COALESCE(created_at,''))
        FROM bookings GROUP BY booking_group_id""")
    conn.execute("""CREATE TABLE IF NOT EXISTS seat_allocations (
        bus_number VARCHAR(32) NOT NULL, travel_date VARCHAR(16) NOT NULL,
        seat_number VARCHAR(24) NOT NULL, booking_group_id VARCHAR(64) NOT NULL,
        booking_id VARCHAR(64) NOT NULL UNIQUE, status VARCHAR(32) NOT NULL DEFAULT 'Confirmed',
        updated_at VARCHAR(32) NOT NULL,
        PRIMARY KEY(bus_number,travel_date,seat_number),
        CONSTRAINT fk_seat_allocation_group FOREIGN KEY(booking_group_id)
            REFERENCES booking_groups(booking_group_id) ON DELETE RESTRICT,
        CONSTRAINT fk_seat_allocation_booking FOREIGN KEY(booking_id)
            REFERENCES bookings(booking_id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci""")
    conn.execute("""INSERT IGNORE INTO seat_allocations
        (bus_number,travel_date,seat_number,booking_group_id,booking_id,status,updated_at)
        SELECT bus_number,travel_date,seat_number,booking_group_id,booking_id,status,COALESCE(created_at,'')
        FROM bookings WHERE status='Confirmed' AND seat_number IS NOT NULL AND seat_number<>''""")
    conn.execute("""INSERT IGNORE INTO passengers(booking_group_id,passenger_name,passenger_age,passenger_contact)
        SELECT booking_group_id,passenger_name,passenger_age,passenger_contact FROM booking_groups""")
    conn.execute("""INSERT IGNORE INTO payments(booking_group_id,amount,payment_status,created_at)
        SELECT booking_group_id,total_fare,'NotCollected',created_at FROM booking_groups""")
    for column, definition in (("operator_name", "VARCHAR(120) NULL"), ("berth_type", "VARCHAR(16) NOT NULL DEFAULT 'Single'"),
                               ("rating", "DECIMAL(2,1) NOT NULL DEFAULT 0"), ("free_cancellation", "TINYINT(1) NOT NULL DEFAULT 0")):
        if not conn.execute("SHOW COLUMNS FROM fleet LIKE ?", (column,)).fetchone():
            conn.execute("ALTER TABLE fleet ADD COLUMN " + column + " " + definition)
    if not conn.execute("SHOW COLUMNS FROM feedback LIKE ?", ("driver_rating",)).fetchone():
        conn.execute("ALTER TABLE feedback ADD COLUMN driver_rating TINYINT UNSIGNED NULL")
    if not conn.execute("SHOW COLUMNS FROM feedback LIKE ?", ("cleanliness_rating",)).fetchone():
        conn.execute("ALTER TABLE feedback ADD COLUMN cleanliness_rating TINYINT UNSIGNED NULL")

    conn.commit()
    conn.close()


@app.route("/")
def home():
    return send_from_directory(str(BASE_DIR), "index.html")


@app.route("/public-config.js")
def public_config():
    """Expose only the browser-safe Maps key required by the Maps JavaScript API."""
    payload = "window.GOOGLE_MAPS_API_KEY = {};".format(
        json.dumps(app.config.get("GOOGLE_MAPS_API_KEY", ""))
    )
    return Response(payload, mimetype="application/javascript", headers={"Cache-Control": "no-store"})


# ---------------- PREDICTION API ----------------

@app.route("/predict", methods=["POST"])
def predict():
    try:
        data = request_data()

        distance = float(data.get("distance", 0))
        traffic = float(data.get("traffic", 0))
        weather = float(data.get("weather", 0))
        previous_time = float(data.get("previous_time", 0))
        if (not all(math.isfinite(value) for value in (distance, traffic, weather, previous_time))
                or not 0 <= distance <= 2500 or not 1 <= traffic <= 5
                or not 0 <= weather <= 5 or not 0 <= previous_time <= 1440):
            return jsonify({"success": False, "error": "Prediction inputs are outside the supported range."}), 400

        result = predict_arrival(
            distance,
            traffic,
            weather,
            previous_time
        )

        predicted_time = round(float(result), 2)
        baseline = max(0.0, previous_time)
        delay_minutes = round(predicted_time - baseline, 2)
        estimated_arrival = (datetime.now() + timedelta(minutes=predicted_time)).strftime("%I:%M %p")
        if delay_minutes > 5:
            delay_message = "Potential delay compared with the previous travel-time estimate."
        elif delay_minutes < -5:
            delay_message = "Estimated earlier than the previous travel-time estimate."
        else:
            delay_message = "Within the previous travel-time estimate."

        if session.get("user") and data.get("record_history") is True:
            try:
                bus_number = str(data.get("bus_number", "UNKNOWN")).strip().upper()
                if not re.fullmatch(r"[A-Z0-9-]{2,16}", bus_number):
                    bus_number = "UNKNOWN"
                conn = get_db()
                conn.execute("""INSERT INTO prediction_events
                    (username,bus_number,distance_km,traffic_level,weather,previous_time_min,
                     predicted_time_min,delay_minutes,created_at)
                    VALUES(?,?,?,?,?,?,?,?,?)""", (
                    session["user"]["username"], bus_number, distance, int(traffic), int(weather),
                    previous_time, predicted_time, delay_minutes,
                    datetime.now().isoformat(timespec="seconds")
                ))
                if delay_minutes > 5:
                    conn.execute("""INSERT INTO notifications
                        (username,kind,title,message,is_read,created_at)
                        VALUES(?,'delay','Possible bus delay',?,0,?)""",
                        (session["user"]["username"],
                         "Bus " + bus_number + " may be " + str(round(delay_minutes)) + " minutes late.",
                         datetime.now().isoformat(timespec="seconds")))
                conn.commit()
                conn.close()
            except Exception:
                try: conn.close()
                except Exception: pass

        return jsonify({
            "success": True,
            "predicted_time": predicted_time,
            "prediction": predicted_time,
            "estimated_arrival": estimated_arrival,
            "baseline_time": round(baseline, 2),
            "delay_minutes": delay_minutes,
            "delay_message": delay_message,
            "delay_alert": delay_minutes > 5
        })

    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 400


@app.route("/api/model/metrics")
def model_metrics():
    return jsonify({"success": True, "metrics": MODEL_METRICS,
                    "note": "Holdout validation predicts the dataset's previous_time_min target; independent actual-arrival labels are not present in the supplied CSV."})


@app.route("/api/dashboard-stats")
@login_required
def dashboard_stats():
    conn = get_db()
    fleet_row = conn.execute("SELECT COUNT(*) AS count FROM fleet").fetchone()
    active_cutoff = (datetime.now() - timedelta(minutes=10)).isoformat(timespec="seconds")
    active_row = conn.execute("SELECT COUNT(*) AS count FROM bus_locations WHERE trip_status='Running' AND updated_at>=?",
                              (active_cutoff,)).fetchone()
    prediction_row = conn.execute("SELECT COUNT(*) AS count FROM prediction_events").fetchone()
    user_row = conn.execute("SELECT COUNT(*) AS count FROM users").fetchone()
    conn.close()
    fleet_count = int(fleet_row["count"] or 0) or FLEET_RECORD_COUNT
    return jsonify({
        "success": True,
        "total_fleet": fleet_count,
        "active_buses": int(active_row["count"] or 0),
        "ai_predictions": int(prediction_row["count"] or 0),
        "registered_users": int(user_row["count"] or 0),
        "active_window_minutes": 10,
    })


@app.route("/api/notifications", methods=["GET"])
@login_required
def get_notifications():
    conn = get_db()
    username = session["user"]["username"]
    today = datetime.now().strftime("%Y-%m-%d")
    tomorrow = (datetime.now() + timedelta(days=1)).strftime("%Y-%m-%d")
    upcoming = conn.execute("""SELECT booking_group_id,travel_date,bus_name,bus_number
        FROM bookings WHERE username=? AND status='Confirmed' AND travel_date IN (?,?)
        GROUP BY booking_group_id,travel_date,bus_name,bus_number""",(username,today,tomorrow)).fetchall()
    completed = conn.execute("""SELECT booking_group_id,travel_date,bus_name,bus_number
        FROM bookings WHERE username=? AND status='Confirmed' AND travel_date<?
        GROUP BY booking_group_id,travel_date,bus_name,bus_number""",(username,today)).fetchall()
    now = datetime.now().isoformat(timespec="seconds")
    for item in upcoming:
        exists = conn.execute("SELECT id FROM notifications WHERE username=? AND booking_group_id=? AND kind='reminder' LIMIT 1",
                              (username,item["booking_group_id"])).fetchone()
        if not exists:
            conn.execute("INSERT INTO notifications(username,booking_group_id,kind,title,message,is_read,created_at) VALUES(?,?,'reminder','Upcoming journey',?,0,?)",
                         (username,item["booking_group_id"],"Your " + (item["bus_name"] or item["bus_number"]) + " trip is on " + item["travel_date"] + ".",now))
    for item in completed:
        exists = conn.execute("SELECT id FROM notifications WHERE username=? AND booking_group_id=? AND kind='arrival' LIMIT 1",
                              (username,item["booking_group_id"])).fetchone()
        if not exists:
            conn.execute("INSERT INTO notifications(username,booking_group_id,kind,title,message,is_read,created_at) VALUES(?,?,'arrival','Journey completed',?,0,?)",
                         (username,item["booking_group_id"],"Your " + (item["bus_name"] or item["bus_number"]) + " trip dated " + item["travel_date"] + " is marked complete.",now))
    conn.commit()
    rows = conn.execute("SELECT id,booking_group_id,kind,title,message,is_read,created_at FROM notifications WHERE username=? ORDER BY id DESC LIMIT 30",(username,)).fetchall()
    unread_count = conn.execute("SELECT COUNT(*) AS count FROM notifications WHERE username=? AND is_read=0",(username,)).fetchone()
    conn.close()
    return jsonify({"success":True,"unread_count":int(unread_count["count"] or 0),"notifications":[dict(row) for row in rows]})


@app.route("/api/notifications/read", methods=["POST"])
@login_required
def mark_notifications_read():
    conn = get_db()
    conn.execute("UPDATE notifications SET is_read=1 WHERE username=?",(session["user"]["username"],))
    conn.commit()
    conn.close()
    return jsonify({"success":True,"unread_count":0})


# ---------------- AI CHATBOT API ----------------

@app.route("/api/chat", methods=["POST"])
def chat():
    try:
        data = request.get_json(force=True)
        message = str(data.get("message", "")).strip().lower()

        if not message:
            return jsonify({
                "success": False,
                "reply": "Please enter a question."
            }), 400

        if message in [
            "hi", "hello", "hey", "hai",
            "good morning", "good afternoon", "good evening"
        ]:
            reply = (
                "Hi! 👋 Welcome to the AI Bus Arrival Prediction System. "
                "How can I help you today?"
            )

        elif (
            "what is this project" in message
            or "explain the project" in message
            or "about the project" in message
        ):
            reply = (
                "This is an AI Bus Arrival Prediction System. "
                "It predicts the estimated arrival time of buses using "
                "distance, traffic level, weather conditions, and previous travel-time data."
            )

        elif (
            "how does the prediction work" in message
            or "how prediction works" in message
            or "how does it work" in message
        ):
            reply = (
                "The system uses a Machine Learning model to predict bus arrival time. "
                "Distance, traffic, weather, and previous travel time are used as inputs "
                "to generate the estimated arrival time."
            )

        elif "what is eta" in message or "meaning of eta" in message:
            reply = (
                "ETA means Estimated Time of Arrival. "
                "It indicates approximately how long a bus may take to arrive."
            )

        elif any(term in message for term in ("when will", "arrival time", "predict eta", "arrival estimate")):
            bus_match = re.search(r"\b([A-Z]{1,5}-?\d{2,4})\b", message.upper())
            if not bus_match:
                reply = "Send the bus number (for example B001) and I’ll calculate an ETA from its Random Forest dataset row."
            else:
                bus_number = bus_match.group(1)
                with open(BASE_DIR / "bus_data.csv", newline="", encoding="utf-8-sig") as dataset:
                    record = next((row for row in csv.DictReader(dataset) if row.get("bus_number", "").upper() == bus_number), None)
                if not record:
                    reply = "I could not find " + bus_number + " in the 90-bus prediction dataset."
                else:
                    estimate = predict_arrival(float(record["distance_km"]),float(record["traffic_level"]),float(record["weather"]))
                    arrival = (datetime.now()+timedelta(minutes=estimate)).strftime("%I:%M %p")
                    delta = estimate-float(record["previous_time_min"])
                    reply = bus_number + " AI ETA: about " + str(round(estimate)) + " minutes (around " + arrival + "). " + ("This is " + str(round(delta)) + " minutes later than the dataset baseline. " if delta>5 else "") + "This model estimate does not mean the bus is GPS-tracked."

        elif "available bus" in message or "bus availability" in message or "search route" in message:
            conn = get_db()
            routes = conn.execute("""SELECT r.from_location,r.to_location,r.boarding_time,r.base_fare,
                f.bus_number,f.bus_name FROM routes r LEFT JOIN fleet f ON f.bus_number=r.bus_number""").fetchall()
            conn.close()
            matches = [row for row in routes if row["from_location"].lower() in message and row["to_location"].lower() in message]
            if matches:
                reply = "Configured MySQL services: " + "; ".join(str(item["bus_name"] or item["bus_number"]) + " (" + item["from_location"] + " → " + item["to_location"] + ", " + item["boarding_time"] + ", ₹" + str(item["base_fare"]) + ")" for item in matches[:6])
            else:
                reply = "Tell me the From and To cities exactly as shown in the route search, or use Bus Booking to see configured schedules. Sample schedules are labeled in the results."

        elif (
            "what technology" in message
            or "technologies used" in message
            or "technology used" in message
        ):
            reply = (
                "This project uses HTML, CSS, JavaScript, Python Flask, "
                "MySQL, Google Maps, OSRM road routing, and Machine Learning with scikit-learn."
            )

        elif "what is flask" in message:
            reply = (
                "Flask is a lightweight Python web framework used to build "
                "the backend and API services of this project."
            )

        elif (
            "what is machine learning" in message
            or "what is ml" in message
        ):
            reply = (
                "Machine Learning allows a computer system to learn patterns "
                "from data and use them to make predictions."
            )

        elif "what is random forest" in message:
            reply = (
                "Random Forest is a Machine Learning algorithm that combines "
                "multiple decision trees to make predictions."
            )

        elif "how many buses" in message or "total buses" in message:
            conn = get_db()
            fleet_count = conn.execute("SELECT COUNT(*) AS count FROM fleet").fetchone()
            conn.close()
            reply = "The AI dataset contains " + str(FLEET_RECORD_COUNT) + " buses; " + str(int(fleet_count["count"] or 0)) + " have full fleet records configured in MySQL."

        elif "running buses" in message or "how many buses are running" in message:
            conn = get_db()
            cutoff = (datetime.now()-timedelta(minutes=10)).isoformat(timespec="seconds")
            running = conn.execute("SELECT COUNT(*) AS count FROM bus_locations WHERE trip_status='Running' AND updated_at>=?",(cutoff,)).fetchone()
            conn.close()
            reply = str(int(running["count"] or 0)) + " buses have a driver check-in within the last 10 minutes. Other moving markers on the map are explicitly simulated."

        elif "bus location" in message or "where is the bus" in message:
            match = re.search(r"\b([A-Z]{1,5}-?\d{2,4})\b", message.upper())
            if not match:
                reply = "Share the bus number to check for a recent driver GPS update. The map labels any fallback movement as simulated."
            else:
                bus_number = match.group(1)
                conn = get_db()
                location = conn.execute("SELECT latitude,longitude,updated_at,trip_status FROM bus_locations WHERE bus_number=?",(bus_number,)).fetchone()
                conn.close()
                if location and location["trip_status"] == "Running":
                    reply = bus_number + " last shared GPS at " + str(location["latitude"]) + ", " + str(location["longitude"]) + " on " + str(location["updated_at"]) + "."
                else:
                    reply = bus_number + " has no recent driver GPS check-in in MySQL. Open Live Map to see clearly labelled simulated movement."

        elif "what is traffic" in message or "traffic level" in message:
            reply = (
                "Traffic level represents the amount of road congestion. "
                "Higher traffic can increase the expected bus arrival time."
            )

        elif (
            "how to book" in message
            or "how can i book" in message
            or "bus booking" in message
        ):
            reply = (
                "To book a bus, open the Bus Booking section, select your route, "
                "enter the passenger details, choose an available seat, and confirm the booking."
            )

        elif "cancel booking" in message or "how to cancel" in message:
            reply = (
                "Open Bus Booking → My Bookings and use Cancel on a confirmed trip. The booking and all seats in its group are updated in MySQL. No refund is issued because this project has no payment gateway."
            )

        elif "support faq" in message or "contact support" in message or message == "help":
            reply = "FAQs: search by From, To and travel date; select one to eight available seats; choose boarding and drop stops; confirm to save a QR e-ticket. Cancellation changes the MySQL booking status. A real payment/refund service is not connected. For an account issue, contact your project administrator."

        elif "booking status" in message or "my booking" in message or "my ticket" in message:
            if not session.get("user"):
                reply = "Sign in first to view your private booking status and e-ticket."
            else:
                conn = get_db()
                booking = conn.execute("SELECT booking_group_id,bus_name,bus_number,travel_date,status FROM bookings WHERE username=? ORDER BY id DESC LIMIT 1",(session["user"]["username"],)).fetchone()
                conn.close()
                reply = ("Latest booking " + str(booking["booking_group_id"] or booking["bus_number"]) + " — " + str(booking["bus_name"] or booking["bus_number"]) + ", " + str(booking["travel_date"]) + ", " + str(booking["status"]) + ". Open My Bookings for the QR ticket.") if booking else "There are no bookings on your account yet. Search buses to start a booking."

        elif (
            "live map" in message
            or "track bus" in message
        ):
            reply = (
                "The Live Map displays bus locations and route information "
                "using the map module."
            )

        elif (
            "prediction page" in message
            or "predict eta" in message
            or "predict arrival" in message
        ):
            reply = (
                "Open the Prediction page, enter a valid bus number such as B001, "
                "and select Predict ETA to get the estimated arrival time."
            )

        elif "reports" in message or "report page" in message:
            reply = (
                "The Reports section provides information about buses, "
                "running status, predictions, and system activity."
            )

        elif message in ["help", "help me", "what can you do"]:
            reply = (
                "I can help you with bus locations, ETA prediction, traffic, "
                "routes, booking, Live Map, Reports, Machine Learning, "
                "and information about this project."
            )

        elif message in ["thanks", "thank you", "thankyou"]:
            reply = "You're welcome! 😊 I'm happy to help."

        elif message in ["bye", "goodbye", "see you"]:
            reply = "Goodbye! 👋 Have a great day."

        else:
            reply = (
                "I'm here to help with the AI Bus Arrival Prediction System. "
                "You can ask me about buses, ETA, traffic, routes, booking, "
                "Live Map, Reports, Machine Learning, or the project."
            )

        return jsonify({
            "success": True,
            "reply": reply
        })

    except Exception as e:
        return jsonify({
            "success": False,
            "reply": "Sorry, I could not process your question.",
            "error": str(e)
        }), 500


# ---------------- SIGNUP ----------------

@app.route("/api/signup", methods=["POST"])
def signup():
    data = request_data()

    full_name = str(data.get("full_name", "")).strip()
    username = str(data.get("username", "")).strip().lower()
    email = str(data.get("email", "")).strip().lower()
    phone = str(data.get("phone", "")).strip()
    password = str(data.get("password", ""))

    if not full_name or not username or not email or not password:
        return jsonify({
            "success": False,
            "message": "Please fill all required fields."
        }), 400

    if len(full_name) > 120 or not re.fullmatch(r"[a-z0-9_]{3,32}", username):
        return jsonify({"success": False, "message": "Use a name up to 120 characters and a 3–32 character username (letters, numbers, underscore)."}), 400
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return jsonify({"success": False, "message": "Enter a valid email address."}), 400
    if phone and not re.fullmatch(r"\+?[0-9 ()-]{7,20}", phone):
        return jsonify({"success": False, "message": "Enter a valid phone number."}), 400
    if len(password) < 8 or len(password) > 128:
        return jsonify({
            "success": False,
            "message": "Password must contain between 8 and 128 characters."
        }), 400

    conn = get_db()

    try:
        conn.execute("""
            INSERT INTO users
            (full_name, username, email, phone, password_hash, role, created_at)
            VALUES (?, ?, ?, ?, ?, 'user', ?)
        """, (
            full_name,
            username,
            email,
            phone,
            generate_password_hash(password),
            datetime.now().isoformat(timespec="seconds")
        ))

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Registration successful. You can login now."
        })

    except mysql.connector.IntegrityError:
        return jsonify({
            "success": False,
            "message": "Username or email already exists."
        }), 409

    finally:
        conn.close()


# ---------------- LOGIN ----------------

@app.route("/api/session", methods=["GET"])
def current_session():
    user = session.get("user")
    if not user:
        return jsonify({"authenticated": False})
    return jsonify({"authenticated": True, "user": user})

@app.route("/api/login", methods=["POST"])
def login():
    data = request_data()

    username = str(data.get("username", "")).strip().lower()
    password = str(data.get("password", ""))

    if not username or len(username) > 32 or not password or len(password) > 128:
        return jsonify({"success": False, "message": "Enter a valid username and password."}), 400

    conn = get_db()
    user = conn.execute(
        "SELECT * FROM users WHERE username = ?",
        (username,)
    ).fetchone()
    conn.close()

    if not user or not check_password_hash(
        user["password_hash"], password
    ):
        return jsonify({
            "success": False,
            "message": "Invalid username or password."
        }), 401

    safe_user = {
        "id": user["id"],
        "full_name": user["full_name"],
        "username": user["username"],
        "email": user["email"],
        "role": user["role"]
    }
    session.clear()
    session.permanent = True
    session["user"] = safe_user
    return jsonify({
        "success": True,
        "user": safe_user
    })


@app.route("/api/logout", methods=["POST"])
def logout_api():
    session.clear()
    return jsonify({"success": True})


# ---------------- CREATE BOOKING ----------------

@app.route("/api/seats")
def booked_seats():
    bus_number = str(request.args.get("bus_number", "")).strip().upper()
    travel_date = str(request.args.get("travel_date", "")).strip()
    if not bus_number or not travel_date:
        return jsonify({"success": False, "message": "Bus number and travel date are required."}), 400
    try:
        datetime.strptime(travel_date, "%Y-%m-%d")
    except ValueError:
        return jsonify({"success": False, "message": "Travel date must use YYYY-MM-DD format."}), 400
    conn = get_db()
    rows = conn.execute("""SELECT seat_number FROM bookings
        WHERE bus_number=? AND travel_date=? AND status='Confirmed'""",
        (bus_number, travel_date)).fetchall()
    conn.close()
    return jsonify({"success": True, "booked_seats": [row["seat_number"] for row in rows]})

@app.route("/api/bookings", methods=["POST"])
@login_required
def create_booking():
    data = request_data()

    if not data.get("bus_number") or not (data.get("seat_numbers") or data.get("seat_number")):
        return jsonify({
            "success": False,
            "message": "Missing booking details."
        }), 400

    bus_number = str(data["bus_number"]).strip().upper()
    raw_seats = data.get("seat_numbers") or [data.get("seat_number")]
    if isinstance(raw_seats, str) or not isinstance(raw_seats, (list, tuple)):
        raw_seats = [raw_seats]
    seat_numbers = [str(value).strip().upper() for value in raw_seats]
    travel_date = str(data.get("travel_date", ""))
    from_location = str(data.get("from_location", "")).strip()
    to_location = str(data.get("to_location", "")).strip()
    passenger_name = str(data.get("passenger_name", "")).strip()
    passenger_contact = str(data.get("passenger_contact", "")).strip()
    boarding_point = str(data.get("boarding_point", from_location)).strip()
    dropping_point = str(data.get("dropping_point", to_location)).strip()
    try:
        journey_day = datetime.strptime(travel_date, "%Y-%m-%d").date()
        passenger_age = int(data.get("passenger_age"))
        fare = float(data.get("fare", 0))
    except (TypeError, ValueError):
        return jsonify({"success": False, "message": "Enter a valid travel date, passenger age and fare."}), 400
    if journey_day < datetime.now().date():
        return jsonify({"success": False, "message": "Travel date cannot be in the past."}), 400
    if (not re.fullmatch(r"[A-Z0-9-]{2,16}", bus_number)
            or not 1 <= len(seat_numbers) <= 8
            or len(set(seat_numbers)) != len(seat_numbers)
            or any(not re.fullmatch(r"(?:L|U|S)\d{1,2}", seat) for seat in seat_numbers)
            or not from_location or not to_location or from_location.lower() == to_location.lower()
            or len(from_location) > 160 or len(to_location) > 160
            or not boarding_point or not dropping_point or len(boarding_point) > 160 or len(dropping_point) > 160
            or boarding_point.lower() == dropping_point.lower()
            or not 1 <= passenger_age <= 100 or not 0 <= fare <= 100000
            or len(passenger_name) < 2 or len(passenger_name) > 120
            or not re.fullmatch(r"\+?[0-9 ()-]{7,20}", passenger_contact)):
        return jsonify({"success": False, "message": "Booking details contain invalid values."}), 400
    supplied_fares = data.get("seat_fares") if isinstance(data.get("seat_fares"), dict) else {}
    seat_fares = {}
    try:
        for seat in seat_numbers:
            seat_fares[seat] = (500.0 if seat.startswith("L") else
                                (1000.0 if seat == "U01" else 700.0) if seat.startswith("U") else
                                float(supplied_fares.get(seat, fare / len(seat_numbers))))
    except (TypeError, ValueError, ZeroDivisionError):
        return jsonify({"success": False, "message": "Seat fare is invalid."}), 400
    total_fare = sum(seat_fares.values())
    if (any(not math.isfinite(value) or value < 0 or value > 100000 for value in seat_fares.values())
            or not math.isfinite(fare) or not math.isclose(fare, total_fare, abs_tol=0.01)):
        return jsonify({"success": False, "message": "Total fare does not match the selected seats."}), 400
    group_id = "BK" + secrets.token_hex(5).upper()
    username = session["user"]["username"]

    conn = get_db()
    lock_names = ["seat:" + hashlib.sha256(
        (bus_number + "|" + travel_date + "|" + seat).encode("utf-8")
    ).hexdigest()[:58] for seat in sorted(seat_numbers)]
    acquired_locks = []
    created_tickets = []

    try:
        configured_route=conn.execute("SELECT id FROM routes WHERE bus_number=? AND from_location=? AND to_location=? LIMIT 1",
                                      (bus_number,from_location,to_location)).fetchone()
        if configured_route:
            route_points=conn.execute("SELECT location_name FROM route_points WHERE route_id=? ORDER BY sequence_no",
                                      (configured_route["id"],)).fetchall()
            point_names=[point["location_name"] for point in route_points]
            if (boarding_point not in point_names or dropping_point not in point_names
                    or point_names.index(boarding_point)>=point_names.index(dropping_point)):
                return jsonify({"success":False,"message":"Choose boarding and drop locations in the configured route order."}),400
        for lock_name in lock_names:
            lock = conn.execute("SELECT GET_LOCK(?, 5) AS acquired", (lock_name,)).fetchone()
            if not lock or int(lock.get("acquired") or 0) != 1:
                return jsonify({"success": False, "message": "A selected seat is being booked. Please retry."}), 409
            acquired_locks.append(lock_name)
        placeholders = ",".join("?" for _ in seat_numbers)
        duplicate = conn.execute("""
            SELECT 1 FROM bookings
            WHERE bus_number = ?
            AND travel_date = ?
            AND seat_number IN (""" + placeholders + """)
            AND status = 'Confirmed'
        """, (
            bus_number,
            travel_date,
            *seat_numbers
        )).fetchone()

        if duplicate:
            return jsonify({
                "success": False,
                "message": "That seat is already booked."
            }), 409

        created_at = datetime.now().isoformat(timespec="seconds")
        conn.execute("""INSERT INTO booking_groups
            (booking_group_id,username,bus_number,bus_name,from_location,to_location,travel_date,travel_time,
             boarding_point,dropping_point,passenger_name,passenger_age,passenger_contact,seat_count,total_fare,status,created_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Confirmed',?)""",
            (group_id,username,bus_number,data.get("bus_name", ""),from_location,to_location,travel_date,
             data.get("travel_time", ""),boarding_point,dropping_point,passenger_name,passenger_age,
             passenger_contact,len(seat_numbers),total_fare,created_at))
        conn.execute("INSERT INTO passengers(booking_group_id,passenger_name,passenger_age,passenger_contact) VALUES(?,?,?,?)",
                     (group_id,passenger_name,passenger_age,passenger_contact))
        conn.execute("INSERT INTO payments(booking_group_id,amount,payment_status,created_at) VALUES(?,?,'NotCollected',?)",
                     (group_id,total_fare,created_at))

        for index, seat_number in enumerate(seat_numbers):
            booking_id = group_id if index == 0 else group_id + "-" + str(index + 1)
            ticket_token = secrets.token_urlsafe(24)
            conn.execute("""
                INSERT INTO bookings
                (booking_id,booking_group_id,username,bus_number,bus_name,from_location,to_location,
                 travel_date,travel_time,boarding_point,dropping_point,seat_number,passenger_name,
                 passenger_age,passenger_contact,fare,ticket_token,status,created_at)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Confirmed',?)
            """, (booking_id,group_id,username,bus_number,data.get("bus_name", ""),from_location,to_location,
                  travel_date,data.get("travel_time", ""),boarding_point,dropping_point,seat_number,
                  passenger_name,passenger_age,passenger_contact,seat_fares[seat_number],ticket_token,
                  created_at))
            conn.execute("""INSERT INTO seat_allocations
                (bus_number,travel_date,seat_number,booking_group_id,booking_id,status,updated_at)
                VALUES(?,?,?,?,?,'Confirmed',?)""",
                (bus_number,travel_date,seat_number,group_id,booking_id,created_at))
            created_tickets.append({"booking_id":booking_id,"ticket_token":ticket_token,
                                    "seat_number":seat_number,"fare":seat_fares[seat_number]})

        conn.execute("""INSERT INTO notifications
            (username,booking_group_id,kind,title,message,is_read,created_at)
            VALUES(?,?,'booking','Booking confirmed',?,0,?)""",
            (username,group_id,"Your booking " + group_id + " is confirmed for " + ", ".join(seat_numbers) + ".",
             created_at))

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Booking saved to MySQL.",
            "booking_id": group_id,
            "booking_group_id": group_id,
            "booking_ids": [ticket["booking_id"] for ticket in created_tickets],
            "ticket_token": created_tickets[0]["ticket_token"],
            "tickets": created_tickets,
            "total_fare": total_fare
        })

    except mysql.connector.IntegrityError:
        return jsonify({
            "success": False,
            "message": "A booking identifier or seat allocation already exists. Refresh seats and try again."
        }), 409

    finally:
        try:
            for lock_name in reversed(acquired_locks):
                conn.execute("SELECT RELEASE_LOCK(?)", (lock_name,))
        except Exception:
            pass
        conn.close()


@app.route("/api/occupancy")
def occupancy_api():
    travel_date = request.args.get("date", "")
    if not travel_date:
        return jsonify({"success": False, "message": "Travel date is required."}), 400
    try:
        weekday = datetime.strptime(travel_date, "%Y-%m-%d").weekday()
    except ValueError:
        return jsonify({"success": False, "message": "Invalid travel date."}), 400
    conn = get_db()
    fleet = {r["bus_number"]: r["capacity"] for r in conn.execute("SELECT bus_number,capacity FROM fleet")}
    current = conn.execute("""SELECT bus_number,COUNT(*) AS n FROM bookings
        WHERE travel_date=? AND status='Confirmed' GROUP BY bus_number""", (travel_date,)).fetchall()
    historical = conn.execute("""SELECT bus_number,travel_date,COUNT(*) AS n FROM bookings
        WHERE status='Confirmed' AND travel_date<>? GROUP BY bus_number,travel_date""", (travel_date,)).fetchall()
    conn.close()
    by_bus = {}
    for row in historical:
        try:
            if datetime.strptime(row["travel_date"], "%Y-%m-%d").weekday() == weekday:
                by_bus.setdefault(row["bus_number"], []).append(row["n"])
        except (TypeError, ValueError):
            continue
    result = {}
    for row in current:
        by_bus.setdefault(row["bus_number"], [])
        by_bus[row["bus_number"]].append(row["n"])
    for bus, counts in by_bus.items():
        capacity = int(fleet.get(bus, 20) or 20)
        booked = next((r["n"] for r in current if r["bus_number"] == bus), 0)
        projection = min(capacity, round(sum(counts) / len(counts))) if counts else booked
        result[bus] = {"capacity": capacity, "booked": booked, "predicted": max(booked, projection),
                       "percent": round(max(booked, projection) * 100 / capacity)}
    return jsonify(result)


@app.route("/api/tickets/verify", methods=["GET", "POST"])
def verify_ticket():
    data = request.get_json(silent=True) or {}
    token = str(request.args.get("token") or data.get("token", "")).strip()
    if token.startswith(("http://", "https://")):
        token = parse_qs(urlsplit(token).query).get("token", [""])[0].strip()
    if not token:
        return jsonify({"valid": False, "message": "Ticket token is required."}), 400
    conn = get_db()
    row = conn.execute("SELECT booking_id,booking_group_id,bus_number,bus_name,from_location,to_location,boarding_point,dropping_point,travel_date,travel_time,seat_number,passenger_name,status FROM bookings WHERE ticket_token=?", (token,)).fetchone()
    if not row:
        conn.close()
        return jsonify({"valid": False, "message": "Ticket not found."}), 404
    ticket = dict(row)
    group_id = ticket.get("booking_group_id") or ticket["booking_id"]
    seats = conn.execute("SELECT seat_number,fare FROM bookings WHERE booking_group_id=? ORDER BY id", (group_id,)).fetchall()
    ticket["seat_numbers"] = [item["seat_number"] for item in seats]
    ticket["fare"] = sum(float(item["fare"] or 0) for item in seats)
    ticket["valid"] = ticket["status"] == "Confirmed"
    ticket["message"] = "Valid ticket." if ticket["valid"] else "Ticket was cancelled."
    conn.close()
    return jsonify(ticket)


@app.route("/api/bookings/<booking_id>/ticket", methods=["GET"])
@login_required
def get_booking_ticket(booking_id):
    user = session["user"]
    conn = get_db()
    if user.get("role") == "admin":
        row = conn.execute("SELECT booking_id,booking_group_id,bus_number,bus_name,from_location,to_location,boarding_point,dropping_point,travel_date,travel_time,seat_number,passenger_name,passenger_age,passenger_contact,fare,ticket_token,status FROM bookings WHERE booking_group_id=? OR booking_id=? ORDER BY id LIMIT 1", (booking_id, booking_id)).fetchone()
    else:
        row = conn.execute("SELECT booking_id,booking_group_id,bus_number,bus_name,from_location,to_location,boarding_point,dropping_point,travel_date,travel_time,seat_number,passenger_name,passenger_age,passenger_contact,fare,ticket_token,status FROM bookings WHERE (booking_group_id=? OR booking_id=?) AND username=? ORDER BY id LIMIT 1", (booking_id, booking_id, user["username"])).fetchone()
    if not row:
        conn.close()
        return jsonify({"success": False, "message": "Ticket not found."}), 404
    ticket = dict(row)
    group_id = ticket.get("booking_group_id") or ticket["booking_id"]
    seats = conn.execute("SELECT seat_number,fare FROM bookings WHERE booking_group_id=? ORDER BY id", (group_id,)).fetchall()
    ticket["seat_numbers"] = [item["seat_number"] for item in seats]
    ticket["seat_number"] = ", ".join(ticket["seat_numbers"])
    ticket["fare"] = sum(float(item["fare"] or 0) for item in seats)
    ticket["booking_id"] = group_id
    conn.close()
    return jsonify({"success": True, "ticket": ticket})


@app.route("/api/notifications/send", methods=["POST"])
@login_required
def send_notification():
    data = request_data()
    channel = str(data.get("channel", "")).lower()
    to = str(data.get("to", "")).strip()
    body = str(data.get("body", "")).strip()
    booking_id = str(data.get("booking_id", "")).strip()
    sid = app.config.get("TWILIO_ACCOUNT_SID")
    token = app.config.get("TWILIO_AUTH_TOKEN")
    sender = app.config.get("TWILIO_WHATSAPP_FROM" if channel == "whatsapp" else "TWILIO_SMS_FROM")
    if channel not in ("whatsapp", "sms") or not to or not body or len(body) > 1500 or not booking_id:
        return jsonify({"success": False, "message": "Provide a channel, recipient and message."}), 400
    conn = get_db()
    booking = conn.execute("SELECT passenger_contact FROM bookings WHERE booking_id=? AND username=?",
                           (booking_id, session["user"]["username"])).fetchone()
    conn.close()
    digits = lambda value: re.sub(r"\D", "", str(value or ""))[-10:]
    if not booking or digits(booking["passenger_contact"]) != digits(to) or len(digits(to)) != 10:
        return jsonify({"success": False, "message": "Alerts can only be sent to the contact on your own booking."}), 403
    if not sid or not token or not sender:
        return jsonify({"success": False, "demo": True, "message": "Twilio is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and the matching sender number."}), 503
    recipient = "whatsapp:" + to if channel == "whatsapp" and not to.startswith("whatsapp:") else to
    sender = "whatsapp:" + sender if channel == "whatsapp" and not sender.startswith("whatsapp:") else sender
    try:
        message = Client(sid, token).messages.create(to=recipient, from_=sender, body=body)
        return jsonify({"success": True, "message": "Alert sent via Twilio.", "sid": message.sid})
    except Exception as error:
        return jsonify({"success": False, "message": "Twilio could not send the alert.", "detail": str(error)}), 502


# ---------------- FLEET, ROUTES, DRIVER TRACKING ----------------

@app.route("/api/fleet", methods=["GET", "POST"])
def fleet_api():
    if request.method == "POST" and (session.get("user") or {}).get("role") != "admin":
        status = 401 if not session.get("user") else 403
        return jsonify({"success": False, "message": "Administrator access is required."}), status
    conn = get_db()
    if request.method == "GET":
        rows = conn.execute("SELECT * FROM fleet ORDER BY bus_number").fetchall()
        conn.close()
        return jsonify([dict(row) for row in rows])
    data = request_data()
    number = str(data.get("bus_number", "")).strip().upper()
    name = str(data.get("bus_name", "")).strip()
    if not number or not name:
        conn.close()
        return jsonify({"success": False, "message": "Bus number and name are required."}), 400
    bus_type = str(data.get("bus_type", "Volvo")).strip()[:64]
    layout = str(data.get("layout", "Sleeper")).strip().title()
    operator_name = str(data.get("operator_name", "")).strip()[:120]
    berth_type = str(data.get("berth_type", "Single")).strip().title()
    try:
        capacity = int(data.get("capacity", 36))
        rating = float(data.get("rating", 0))
    except (TypeError, ValueError):
        conn.close()
        return jsonify({"success": False, "message": "Capacity and rating must be numeric."}), 400
    if (not re.fullmatch(r"[A-Z0-9-]{2,16}", number) or len(name) > 255 or not bus_type
            or layout not in ("Sleeper", "Seater") or berth_type not in ("Single", "Double")
            or not 1 <= capacity <= 100 or not math.isfinite(rating) or not 0 <= rating <= 5):
        conn.close()
        return jsonify({"success": False, "message": "Bus configuration values are invalid."}), 400
    try:
        conn.execute("""INSERT INTO fleet(bus_number,bus_name,bus_type,ac,layout,capacity,operator_name,berth_type,rating,free_cancellation,created_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?)""", (number, name, bus_type,
            1 if data.get("ac", True) else 0, layout, capacity,operator_name,berth_type,rating,
            1 if data.get("free_cancellation") else 0,datetime.now().isoformat(timespec="seconds")))
        conn.commit()
        return jsonify({"success": True, "message": "Bus added to fleet."}), 201
    except mysql.connector.IntegrityError:
        return jsonify({"success": False, "message": "That bus number already exists."}), 409
    finally:
        conn.close()


@app.route("/api/routes", methods=["GET", "POST"])
def routes_api():
    if request.method == "POST" and (session.get("user") or {}).get("role") != "admin":
        status = 401 if not session.get("user") else 403
        return jsonify({"success": False, "message": "Administrator access is required."}), status
    conn = get_db()
    if request.method == "GET":
        rows = conn.execute("SELECT * FROM routes ORDER BY id DESC").fetchall()
        result = []
        for row in rows:
            route = dict(row)
            points = conn.execute("SELECT point_type,location_name,sequence_no,scheduled_time FROM route_points WHERE route_id=? ORDER BY sequence_no",(row["id"],)).fetchall()
            route["points"] = [dict(point) for point in points]
            result.append(route)
        conn.close()
        return jsonify(result)
    data = request_data()
    required = ["bus_number", "from_location", "to_location", "boarding_time"]
    if any(not str(data.get(key, "")).strip() for key in required):
        conn.close()
        return jsonify({"success": False, "message": "Bus, origin, destination and boarding time are required."}), 400
    try:
        route_cursor = conn.execute("""INSERT INTO routes(bus_number,from_location,to_location,stops,boarding_time,base_fare)
            VALUES(?,?,?,?,?,?)""", (str(data["bus_number"]).strip().upper(), str(data["from_location"]).strip(),
            str(data["to_location"]).strip(), str(data.get("stops", "")).strip(),
            str(data["boarding_time"]).strip(), max(0, float(data.get("base_fare", 0)))))
        route_id=route_cursor.lastrowid
        route_stops=[value.strip() for value in str(data.get("stops","")).split(",") if value.strip()]
        route_points=[("boarding",str(data["from_location"]).strip()),*(('stop',value) for value in route_stops),
                      ("drop",str(data["to_location"]).strip())]
        for index,(point_type,location_name) in enumerate(route_points):
            conn.execute("INSERT INTO route_points(route_id,point_type,location_name,sequence_no,scheduled_time) VALUES(?,?,?,?,?)",
                         (route_id,point_type,location_name,index,str(data["boarding_time"]) if index==0 else ""))
        conn.commit()
        return jsonify({"success": True, "message": "Route saved."}), 201
    except mysql.connector.IntegrityError:
        return jsonify({"success": False, "message": "This bus already has that route."}), 409
    except (TypeError, ValueError):
        return jsonify({"success": False, "message": "Fare must be a valid non-negative number."}), 400
    finally:
        conn.close()


@app.route("/api/driver/location", methods=["POST"])
def driver_location():
    data = request.get_json(force=True)
    try:
        bus = str(data.get("bus_number", "")).strip().upper()
        lat, lng = float(data["latitude"]), float(data["longitude"])
        if not bus or not (-90 <= lat <= 90 and -180 <= lng <= 180):
            raise ValueError("Invalid bus number or GPS coordinates.")
    except (KeyError, TypeError, ValueError) as error:
        return jsonify({"success": False, "message": str(error) or "Invalid GPS coordinates."}), 400
    conn = get_db()
    conn.execute("""INSERT INTO bus_locations(bus_number,latitude,longitude,updated_at,trip_status)
        VALUES(?,?,?,?,'Running') ON DUPLICATE KEY UPDATE
        latitude=VALUES(latitude),longitude=VALUES(longitude),updated_at=VALUES(updated_at),
        trip_status=IF(bus_locations.trip_status='Idle','Running',bus_locations.trip_status)""",
        (bus, lat, lng, datetime.now().isoformat(timespec="seconds")))
    conn.commit()
    conn.close()
    return jsonify({"success": True})


@app.route("/api/driver/trip", methods=["POST"])
def driver_trip():
    data = request.get_json(force=True)
    bus = str(data.get("bus_number", "")).strip().upper()
    status = str(data.get("status", "")).strip().title()
    if not bus or status not in ("Running", "Completed", "Idle"):
        return jsonify({"success": False, "message": "Provide a bus number and Running, Completed or Idle status."}), 400
    conn = get_db()
    conn.execute("""INSERT INTO bus_locations(bus_number,latitude,longitude,updated_at,trip_status)
        VALUES(?,0,0,?,?) ON DUPLICATE KEY UPDATE trip_status=VALUES(trip_status),updated_at=VALUES(updated_at)""",
        (bus, datetime.now().isoformat(timespec="seconds"), status))
    conn.commit()
    conn.close()
    return jsonify({"success": True, "status": status})


@app.route("/api/analytics")
def analytics():
    conn = get_db()
    result = conn.execute("""SELECT COUNT(DISTINCT COALESCE(booking_group_id,booking_id)) AS bookings,
        COALESCE(SUM(CASE WHEN status='Confirmed' THEN fare ELSE 0 END),0) AS revenue,
        COALESCE(SUM(CASE WHEN status='Confirmed' THEN 1 ELSE 0 END),0) AS confirmed
        FROM bookings""").fetchone()
    booking_trend = conn.execute("""SELECT LEFT(created_at,10) AS day,COUNT(DISTINCT COALESCE(booking_group_id,booking_id)) AS bookings
        FROM bookings WHERE created_at IS NOT NULL AND created_at<>''
        GROUP BY LEFT(created_at,10) ORDER BY day DESC LIMIT 14""").fetchall()
    daily_revenue = conn.execute("""SELECT LEFT(created_at,10) AS day,
        COALESCE(SUM(CASE WHEN status='Confirmed' THEN fare ELSE 0 END),0) AS revenue
        FROM bookings WHERE created_at IS NOT NULL AND created_at<>''
        GROUP BY LEFT(created_at,10) ORDER BY day DESC LIMIT 14""").fetchall()
    route_popularity = conn.execute("""SELECT CONCAT(from_location,' → ',to_location) AS route,
        COUNT(DISTINCT COALESCE(booking_group_id,booking_id)) AS bookings FROM bookings WHERE status='Confirmed'
        GROUP BY from_location,to_location ORDER BY bookings DESC LIMIT 8""").fetchall()
    prediction_stats = conn.execute("""SELECT COUNT(*) AS predictions,
        COALESCE(SUM(CASE WHEN delay_minutes > 5 THEN 1 ELSE 0 END),0) AS delayed_count,
        COALESCE(AVG(CASE WHEN delay_minutes > 5 THEN delay_minutes END),0) AS average_delay
        FROM prediction_events""").fetchone()
    bus_stats = conn.execute("SELECT COUNT(*) AS buses FROM fleet WHERE active=1").fetchone()
    user_stats = conn.execute("SELECT COUNT(*) AS users FROM users").fetchone()
    conn.close()
    payload = dict(result)
    payload["predictions"] = int(prediction_stats["predictions"])
    payload["delayed_predictions"] = int(prediction_stats["delayed_count"])
    payload["average_delay_minutes"] = round(float(prediction_stats["average_delay"]), 1)
    payload["total_buses"] = int(bus_stats["buses"])
    payload["total_users"] = int(user_stats["users"])
    payload["booking_trend"] = [dict(row) for row in reversed(booking_trend)]
    payload["daily_revenue"] = [dict(row) for row in reversed(daily_revenue)]
    payload["route_popularity"] = [dict(row) for row in route_popularity]
    return jsonify(payload)


@app.route("/api/feedback", methods=["GET", "POST"])
def feedback_api():
    if request.method == "GET":
        conn = get_db()
        summary = conn.execute("SELECT COUNT(*) AS count, COALESCE(AVG(rating),0) AS average FROM feedback").fetchone()
        rows = conn.execute("SELECT username,rating,driver_rating,cleanliness_rating,review,created_at FROM feedback ORDER BY id DESC LIMIT 20").fetchall()
        conn.close()
        reviews = [{"username": (str(row["username"] or "Passenger")[:1] + "***"),
                    "rating": int(row["rating"]), "driver_rating": row["driver_rating"],
                    "cleanliness_rating": row["cleanliness_rating"], "review": row["review"], "created_at": row["created_at"]}
                   for row in rows]
        return jsonify({"success": True, "count": int(summary["count"]),
                        "average": round(float(summary["average"]), 1), "reviews": reviews})

    if not session.get("user"):
        return jsonify({"success": False, "message": "Please sign in to leave feedback."}), 401
    data = request_data()
    booking_id = str(data.get("booking_id", "")).strip()
    review = str(data.get("review", "")).strip()
    try:
        rating = int(data.get("rating", 0))
        driver_rating = int(data.get("driver_rating", rating))
        cleanliness_rating = int(data.get("cleanliness_rating", rating))
    except (TypeError, ValueError):
        rating, driver_rating, cleanliness_rating = 0, 0, 0
    if (not booking_id or len(booking_id) > 64 or not 1 <= rating <= 5
            or not 1 <= driver_rating <= 5 or not 1 <= cleanliness_rating <= 5
            or not review or len(review) > 1200):
        return jsonify({"success": False, "message": "Choose a completed booking, give each rating from 1–5 and write a review under 1200 characters."}), 400
    conn = get_db()
    booking = conn.execute("SELECT booking_id,booking_group_id,travel_date,status FROM bookings WHERE (booking_group_id=? OR booking_id=?) AND username=? ORDER BY id LIMIT 1",
                           (booking_id,booking_id,session["user"]["username"])).fetchone()
    if not booking or booking["status"] != "Confirmed" or not booking["travel_date"] or booking["travel_date"] >= datetime.now().strftime("%Y-%m-%d"):
        conn.close()
        return jsonify({"success": False, "message": "Feedback is available after a confirmed journey is completed."}), 400
    group_id = booking.get("booking_group_id") or booking_id
    duplicate = conn.execute("SELECT id FROM feedback WHERE booking_id=?", (group_id,)).fetchone()
    if duplicate:
        conn.close()
        return jsonify({"success": False, "message": "Feedback was already submitted for this booking."}), 409
    conn.execute("INSERT INTO feedback(username,booking_id,rating,driver_rating,cleanliness_rating,review,created_at) VALUES(?,?,?,?,?,?,?)",
                 (session["user"]["username"], group_id, rating, driver_rating, cleanliness_rating, review,
                  datetime.now().isoformat(timespec="seconds")))
    conn.commit()
    conn.close()
    return jsonify({"success": True, "message": "Thanks for sharing your travel feedback."}), 201


@app.route("/api/admin/feedback", methods=["GET"])
@admin_required
def admin_feedback():
    conn = get_db()
    rows = conn.execute("SELECT id,username,booking_id,rating,driver_rating,cleanliness_rating,review,created_at FROM feedback ORDER BY id DESC LIMIT 200").fetchall()
    conn.close()
    return jsonify([dict(row) for row in rows])


@app.route("/api/admin/users", methods=["GET", "POST"])
@admin_required
def admin_users():
    conn = get_db()
    if request.method == "GET":
        rows = conn.execute("SELECT username,full_name,email,role,created_at FROM users ORDER BY id DESC LIMIT 500").fetchall()
        conn.close()
        return jsonify([dict(row) for row in rows])
    data = request_data()
    username = str(data.get("username", "")).strip().lower()
    role = str(data.get("role", "")).strip().lower()
    if not re.fullmatch(r"[a-z0-9_]{3,32}", username) or role not in {"user", "admin"}:
        conn.close()
        return jsonify({"success": False, "message": "Select a valid user and role."}), 400
    if username == session["user"]["username"] and role != "admin":
        conn.close()
        return jsonify({"success": False, "message": "You cannot remove your own administrator access."}), 400
    cursor = conn.execute("UPDATE users SET role=? WHERE username=?", (role, username))
    conn.commit()
    conn.close()
    return (jsonify({"success": True}) if cursor.rowcount else
            (jsonify({"success": False, "message": "User not found."}), 404))


@app.route("/api/operators", methods=["GET", "POST"])
@admin_required
def operators_api():
    conn = get_db()
    if request.method == "POST":
        data = request.get_json(force=True)
        name, email = str(data.get("name", "")).strip(), str(data.get("email", "")).strip()
        if not name or "@" not in email:
            conn.close()
            return jsonify({"success": False, "message": "Enter an operator name and valid email."}), 400
        conn.execute("INSERT INTO operators(name,email,created_at) VALUES(?,?,?)",
                     (name, email, datetime.now().isoformat(timespec="seconds")))
        conn.commit()
        conn.close()
        return jsonify({"success": True}), 201
    rows = conn.execute("SELECT * FROM operators ORDER BY id DESC").fetchall()
    conn.close()
    return jsonify([dict(row) for row in rows])


@app.route("/api/operators/<int:operator_id>/approve", methods=["POST"])
@admin_required
def approve_operator(operator_id):
    conn = get_db()
    cur = conn.execute("UPDATE operators SET status='Approved' WHERE id=?", (operator_id,))
    conn.commit()
    conn.close()
    return (jsonify({"success": True}) if cur.rowcount else
            (jsonify({"success": False, "message": "Operator not found."}), 404))


# ---------------- GET BOOKINGS ----------------

@app.route("/api/bookings", methods=["GET"])
@login_required
def get_bookings():
    conn = get_db()
    user = session["user"]
    if user.get("role") == "admin":
        rows = conn.execute(
            "SELECT b.*,c.refund_status FROM bookings b LEFT JOIN cancellations c ON c.booking_group_id=b.booking_group_id ORDER BY b.id DESC"
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT b.*,c.refund_status FROM bookings b LEFT JOIN cancellations c ON c.booking_group_id=b.booking_group_id WHERE b.username = ? ORDER BY b.id DESC",
            (user["username"],)
        ).fetchall()

    conn.close()

    return jsonify([dict(row) for row in rows])


# ---------------- CANCEL BOOKING ----------------

@app.route("/api/bookings/<booking_id>", methods=["DELETE"])
@login_required
def cancel_booking(booking_id):
    conn = get_db()
    user = session["user"]
    if user.get("role") == "admin":
        booking = conn.execute("SELECT booking_group_id,username FROM bookings WHERE booking_group_id=? OR booking_id=? ORDER BY id LIMIT 1", (booking_id,booking_id)).fetchone()
    else:
        booking = conn.execute("SELECT booking_group_id,username FROM bookings WHERE (booking_group_id=? OR booking_id=?) AND username=? ORDER BY id LIMIT 1",
                               (booking_id,booking_id,user["username"])).fetchone()
    if not booking:
        conn.close()
        return jsonify({"success": False, "message": "Booking not found."}), 404
    group_id = booking.get("booking_group_id") or booking_id
    if user.get("role") == "admin":
        cur = conn.execute("UPDATE bookings SET status='Cancelled' WHERE booking_group_id=?", (group_id,))
    else:
        cur = conn.execute("UPDATE bookings SET status='Cancelled' WHERE booking_group_id=? AND username=?",
                           (group_id,user["username"]))
    conn.execute("UPDATE booking_groups SET status='Cancelled' WHERE booking_group_id=?",(group_id,))
    conn.execute("DELETE FROM seat_allocations WHERE booking_group_id=?",(group_id,))
    cancelled_at = datetime.now().isoformat(timespec="seconds")
    refund_status = "Not applicable — no payment gateway is connected"
    conn.execute("""INSERT INTO cancellations(booking_group_id,username,reason,refund_status,cancelled_at)
        VALUES(?,?,? ,?,?) ON DUPLICATE KEY UPDATE reason=VALUES(reason),cancelled_at=VALUES(cancelled_at)""",
        (group_id,booking["username"],str(request_data().get("reason", ""))[:500],refund_status,cancelled_at))
    conn.execute("""INSERT INTO notifications(username,booking_group_id,kind,title,message,is_read,created_at)
        VALUES(?,?,'cancellation','Booking cancelled',?,0,?)""",
        (booking["username"],group_id,"Booking " + group_id + " was cancelled. " + refund_status + ".",cancelled_at))

    conn.commit()
    conn.close()

    return jsonify({
        "success": True,
        "message": "Booking cancelled.",
        "booking_group_id": group_id,
        "refund_status": refund_status
    })


if __name__ == "__main__":
    init_db()
    app.run(host=Config.HOST, port=Config.PORT, debug=Config.DEBUG)
