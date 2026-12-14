# SmartBus Frontend MVP

A standalone, responsive bus-booking demonstration built with HTML, CSS, and vanilla JavaScript. It uses the sample services in `js/data.js` and stores demo bookings in this browser's localStorage. No Flask routes, database, payment provider, or account service are called.

## Run locally

From the project root in PowerShell:

```powershell
cd "D:\p1\MCA Project\smartbus-frontend"
python -m http.server 8000
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). Press `Ctrl+C` in the terminal to stop the static server. The project's Flask application and its configuration are unaffected.

## Demo flow

1. Search a sample route (the page starts with Chennai to Coimbatore).
2. Use bus type, maximum fare, departure time, and sort controls.
3. Open a service, choose one or more green seats, and continue.
4. Enter passenger details and select boarding and drop points.
5. Review the fare and confirm a demo booking. No payment is collected.
6. Download the ticket PDF or open **My bookings** to view or cancel a local demo ticket.

Ticket PDF export loads `html2pdf.js` from cdnjs, so it needs an internet connection. The booking flow itself works without that library. Bookings are scoped to the browser and device; clearing this site's storage removes them.

## Customize sample services

Edit `js/data.js` to change cities and bus services. Each bus object includes route, times, duration (minutes), fare (INR), available seat count, booked seat numbers, boarding points, and drop points.
