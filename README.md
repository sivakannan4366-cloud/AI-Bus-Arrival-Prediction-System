# Mini RedBus AI Project

Flask, MySQL, and scikit-learn demo for bus arrival prediction and booking.

## Setup (Windows PowerShell)

Python 3.7.0 is currently installed on this machine; the pinned packages below support this older patch release.

```powershell
cd "D:\p1\MCA Project"
.\.venv\Scripts\python.exe app.py
```

If the virtual environment is not created yet, run `py -m venv .venv` and
`.\.venv\Scripts\python.exe -m pip install -r requirements.txt` first. Calling
the environment's Python directly avoids PowerShell's script-activation policy.
Start the local MySQL service before launching the app; this project does not use SQLite.

Open <http://127.0.0.1:5000>. Settings are read from `.env` by [config.py](config.py).
The training CSV is resolved relative to this project, so the app can also be
launched from another current directory. Copy `.env.example` when setting up another
checkout. The app creates the configured MySQL database and tables at startup.

Run the map regression smoke check with `node tests/map_tracker_smoke.cjs`. It verifies
the 200 clearly simulated map buses, reverse routes, road geometry caching, and cleanup
when a route request fails.

Install dependencies with `pip install -r requirements.txt`. Set `MYSQL_HOST`,
`MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE` in the private local
`.env`. The local MySQL server must be running. To copy existing records from the old
`bus_project.db` SQLite file, run `python migrate_sqlite_to_mysql.py` once after MySQL
is configured; the migration inserts missing rows without deleting or overwriting data.

The map uses the Google Maps JavaScript API for map rendering and the public OSRM
routing service for road geometry. Set `GOOGLE_MAPS_API_KEY` in the private `.env`;
the Flask `/public-config.js` endpoint supplies this browser key to the map page. Enable
the Maps JavaScript API for the associated Google Cloud project and restrict the key to
your website's HTTP referrers and the Maps JavaScript API.

## Festival special dashboard themes

The dashboard includes automatic Pongal, Diwali, Christmas, New Year, Tamil New Year,
Independence Day, Republic Day, Holi, Eid, Onam, Ganesh Chaturthi, Janmashtami,
Navratri/Dussehra, Ram Navami, and Guru Nanak Jayanti themes. Choose a festival from
**Preview a festival theme** to preview its banner, colors, and illustrated bus gallery;
choose **Automatic** to restore the calendar-driven theme. The preview is local to the
current browser and is not saved between page loads.

Theme files are `static/css/festival-theme.css` and `static/js/festival-theme.js`.
The calendar uses published Government of India dates where available for 2026–2027,
regional Onam date estimates, and recurring solar dates. Future lunar dates use approximate
lunar-cycle calculations, so regional observances and moon-sighting announcements can
differ by a day or more. Update the `CALENDAR` object in `static/js/festival-theme.js` when
new official dates are published.

## Application upgrades

The existing app now connects registration/login to the Flask API with hashed
passwords and signed sessions, checks ownership for bookings, protects admin
operations, and remembers the light/dark theme. Signed-in passengers see delay
alerts from their own predictions. Completed confirmed trips can receive one
1–5 star review; public pages show masked names and an average rating. Admins can
review accounts and feedback from the admin dashboard.

Bookings accept up to eight seats as one booking group. MySQL records the group,
passenger, fare status, per-seat allocations, boarding/drop points, cancellation,
and in-app notification. MySQL advisory locks plus the unique seat-allocation key
prevent two confirmed bookings from claiming the same bus/date/seat. The ticket QR
verifies the whole group. The app has no payment gateway, so new payment rows are
marked `NotCollected` and cancellation reports that no refund is applicable.
Configured fleet and route records are used in search; fallback schedules are marked
as sample data. Ratings, operator, berth type and free-cancellation filters are stored
on the fleet record, and passenger reviews separately rate the driver and cleanliness.

The Random Forest remains in place. It is trained against the 90 rows in
`bus_data.csv` using distance, traffic and weather; a deterministic 20% holdout
reports MAE, RMSE and R² from `/api/model/metrics`. The CSV has no independent
actual-arrival column, so these metrics validate its historical travel-time
estimate target, not real-world arrival accuracy. The submitted previous travel
time is kept separately as the delay comparison baseline.

For a secure admin account, set `ADMIN_USERNAME`, `ADMIN_PASSWORD` (at least 12
characters) and `ADMIN_EMAIL` in `.env` before the first launch. Never commit the
private `.env` file. Admin bootstrap is optional; without it, a normal user account
cannot access admin operations.

Internet access is required for Google Maps and OSRM. Road geometry is cached in the
browser for the current session; moving bus locations, speeds, and ETAs are demo
simulations and are not live GPS data. Marker positions update about seven times per
second to reduce unnecessary map rendering work. The public OSRM service can be
unavailable, in which case the map reports the routing error and does not draw a
straight-line fallback.

## Optional Twilio alerts

Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and either `TWILIO_WHATSAPP_FROM`
or `TWILIO_SMS_FROM` in `.env`. Alerts are sent only after the passenger selects
the booking alert opt-in.
