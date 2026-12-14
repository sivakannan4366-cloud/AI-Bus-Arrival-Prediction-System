/* Festival themes are presentation-only; this file does not call or change backend features. */
(function () {
    "use strict";

    const DAY_MS = 24 * 60 * 60 * 1000;
    const THEMES = {
        pongal: { name: "Pongal", icon: "🌾", greeting: "Iniya Pongal Nalvaazhthukkal!", message: "May this harvest season bring warmth, joy and smooth journeys.", art: ["#7c2d12", "#ea580c", "#facc15", "#166534"] },
        diwali: { name: "Diwali", icon: "🪔", greeting: "Happy Diwali!", message: "Wishing you a bright festival of lights and safe journeys home.", art: ["#312e81", "#7e22ce", "#fbbf24", "#f97316"] },
        christmas: { name: "Christmas", icon: "🎄", greeting: "Merry Christmas!", message: "May your holidays be full of cheer, comfort and memorable trips.", art: ["#14532d", "#15803d", "#dc2626", "#f8fafc"] },
        "new-year": { name: "New Year", icon: "🎉", greeting: "Happy New Year!", message: "Here’s to fresh beginnings and wonderful journeys ahead.", art: ["#111827", "#4338ca", "#ec4899", "#facc15"] },
        "tamil-new-year": { name: "Tamil New Year", icon: "🌼", greeting: "Puthandu Vazthukal!", message: "Wishing you a joyful new year filled with hope and new journeys.", art: ["#134e4a", "#0f766e", "#facc15", "#a16207"] },
        independence: { name: "Independence Day", icon: "🇮🇳", greeting: "Happy Independence Day!", message: "Celebrating freedom, unity and the journeys that bring us together.", art: ["#c2410c", "#64748b", "#15803d", "#f8fafc"] },
        republic: { name: "Republic Day", icon: "🇮🇳", greeting: "Happy Republic Day!", message: "Honouring the spirit of India and every road that connects us.", art: ["#c2410c", "#64748b", "#15803d", "#f8fafc"] },
        holi: { name: "Holi", icon: "🎨", greeting: "Happy Holi!", message: "May your celebrations be bright, colourful and full of laughter.", art: ["#be185d", "#7c3aed", "#06b6d4", "#facc15"] },
        eid: { name: "Eid", icon: "🌙", greeting: "Eid Mubarak!", message: "Wishing you and your family peace, happiness and safe travels.", art: ["#064e3b", "#047857", "#facc15", "#14b8a6"] },
        onam: { name: "Onam", icon: "🌼", greeting: "Onashamsakal!", message: "May Onam bring abundance, togetherness and joyful journeys.", art: ["#78350f", "#a16207", "#fef3c7", "#15803d"] },
        ganesh: { name: "Ganesh Chaturthi", icon: "🐘", greeting: "Ganesh Chaturthi wishes!", message: "May the season bring new beginnings and obstacle-free journeys.", art: ["#9a3412", "#ea580c", "#facc15", "#7c2d12"] },
        janmashtami: { name: "Krishna Janmashtami", icon: "🪈", greeting: "Happy Krishna Janmashtami!", message: "Wishing you a joyful celebration and a journey filled with grace.", art: ["#172554", "#1d4ed8", "#facc15", "#7e22ce"] },
        navratri: { name: "Navratri · Dussehra", icon: "✨", greeting: "Navratri and Dussehra greetings!", message: "Celebrating courage, hope and the victory of good over evil.", art: ["#831843", "#be185d", "#facc15", "#b45309"] },
        "ram-navami": { name: "Ram Navami", icon: "🏹", greeting: "Ram Navami wishes!", message: "May this festive season bring peace, courage and happy journeys.", art: ["#7c2d12", "#c2410c", "#facc15", "#b45309"] },
        "guru-nanak": { name: "Guru Nanak Jayanti", icon: "🪯", greeting: "Gurpurab greetings!", message: "May the message of peace, service and compassion travel with us all.", art: ["#713f12", "#a16207", "#fef3c7", "#92400e"] }
    };

    /* Government holiday dates are used where published; regional observances such as Onam are estimates.
       Moon-sighting dates can vary. Update this table when new national and regional calendars publish. */
    const CALENDAR = {
        2026: {
            "pongal": "2026-01-14", "holi": "2026-03-04", "eid": "2026-03-21",
            "ram-navami": "2026-03-26", "bakrid": "2026-05-27", "onam": "2026-08-26",
            "janmashtami": "2026-09-04", "ganesh": "2026-09-14", "dussehra": "2026-10-20",
            "diwali": "2026-11-08", "guru-nanak": "2026-11-24"
        },
        2027: {
            "pongal": "2027-01-15", "eid": "2027-03-10", "holi": "2027-03-23",
            "ram-navami": "2027-04-15", "bakrid": "2027-05-17", "janmashtami": "2027-08-25",
            "ganesh": "2027-09-04", "onam": "2027-09-12", "dussehra": "2027-10-09",
            "diwali": "2027-10-29", "guru-nanak": "2027-11-14"
        },
        2028: { "diwali": "2028-10-17", "onam": "2028-09-01" },
        2029: { "onam": "2029-08-22" },
        2030: { "onam": "2030-09-09" },
        2031: { "onam": "2031-08-30" }
    };

    const PRIORITY = {
        "new-year": 100, pongal: 95, republic: 90, "tamil-new-year": 90,
        diwali: 88, independence: 88, christmas: 88, holi: 85, eid: 84,
        onam: 83, ganesh: 82, janmashtami: 82, navratri: 81,
        "ram-navami": 80, "guru-nanak": 80
    };

    function localDate(year, month, day) {
        return new Date(year, month - 1, day, 12, 0, 0, 0);
    }

    function parseDate(value) {
        const parts = value.split("-").map(Number);
        return localDate(parts[0], parts[1], parts[2]);
    }

    function addDays(date, days) {
        const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
        next.setDate(next.getDate() + days);
        return next;
    }

    function daysApart(left, right) {
        const leftNoon = new Date(left.getFullYear(), left.getMonth(), left.getDate(), 12).getTime();
        const rightNoon = new Date(right.getFullYear(), right.getMonth(), right.getDate(), 12).getTime();
        return Math.round((leftNoon - rightNoon) / DAY_MS);
    }

    function approximateLunarDate(year, firstMonth, firstDay, endMonthExclusive, endDay, phase) {
        /* Mean synodic month from the 2000-01-06 new moon; used only when a date is not yet in CALENDAR. */
        const reference = Date.UTC(2000, 0, 6, 18, 14);
        const synodicMonth = 29.530588853 * DAY_MS;
        const phaseOffset = phase === "full" ? synodicMonth / 2 : 0;
        const first = Date.UTC(year, firstMonth, firstDay, 12);
        const last = Date.UTC(year, endMonthExclusive, endDay, 12);
        let k = Math.ceil((first - reference - phaseOffset) / synodicMonth);
        const target = phase === "full" ? Date.UTC(year, 2, 10, 12) : Date.UTC(year, 9, 31, 12);
        let best = null;
        let bestDistance = Infinity;
        while (reference + k * synodicMonth + phaseOffset < last) {
            const moment = reference + k * synodicMonth + phaseOffset;
            if (moment >= first) {
                const candidate = new Date(moment);
                const distance = Math.abs(moment - target);
                if (distance < bestDistance) { best = candidate; bestDistance = distance; }
            }
            k += 1;
        }
        return best ? localDate(best.getUTCFullYear(), best.getUTCMonth() + 1, best.getUTCDate()) : null;
    }

    function approximateEid(year) {
        /* Mean Hijri-year projection from the Government of India’s 2026 Eid-ul-Fitr date. */
        const anchor = Date.UTC(2026, 2, 21, 12);
        const projected = anchor + Math.round((year - 2026) * 354.367 * DAY_MS);
        const date = new Date(projected);
        return localDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    }

    function event(key, date, before, after, priority) {
        return { key, date, before: before || 0, after: after || 0, priority: priority || PRIORITY[key] || 50 };
    }

    function yearEvents(year) {
        const saved = CALENDAR[year] || {};
        const events = [];
        const add = function (key, value, before, after) {
            if (value) events.push(event(key, typeof value === "string" ? parseDate(value) : value, before, after));
        };
        const recurring = [
            ["new-year", 1, 1, 1, 1], ["republic", 1, 26, 0, 0],
            ["tamil-new-year", 4, 14, 1, 1], ["independence", 8, 15, 0, 0],
            ["christmas", 12, 25, 1, 1]
        ];
        recurring.forEach(function (item) { add(item[0], localDate(year, item[1], item[2]), item[3], item[4]); });

        const pongal = saved.pongal || localDate(year, 1, 14);
        add("pongal", pongal, 1, 2);

        const diwali = saved.diwali ? parseDate(saved.diwali) : approximateLunarDate(year, 9, 15, 10, 16, "new");
        const holi = saved.holi ? parseDate(saved.holi) : approximateLunarDate(year, 1, 15, 2, 31, "full");
        const eid = saved.eid ? parseDate(saved.eid) : approximateEid(year);
        const bakrid = saved.bakrid ? parseDate(saved.bakrid) : addDays(eid, 68);
        const ramNavami = saved["ram-navami"] ? parseDate(saved["ram-navami"]) : addDays(holi, 22);
        const janmashtami = saved.janmashtami ? parseDate(saved.janmashtami) : addDays(diwali, -65);
        const ganesh = saved.ganesh ? parseDate(saved.ganesh) : addDays(diwali, -55);
        const dussehra = saved.dussehra ? parseDate(saved.dussehra) : addDays(diwali, -20);
        const guruNanak = saved["guru-nanak"] ? parseDate(saved["guru-nanak"]) : addDays(diwali, 16);

        add("holi", holi, 1, 1);
        add("eid", eid, 1, 1);
        add("ram-navami", ramNavami, 1, 1);
        add("eid", bakrid, 1, 1);
        add("onam", saved.onam, 1, 1);
        add("janmashtami", janmashtami, 1, 1);
        add("ganesh", ganesh, 1, 1);
        add("navratri", addDays(dussehra, -5), 4, 4);
        add("navratri", dussehra, 0, 0);
        add("diwali", diwali, 2, 2);
        add("guru-nanak", guruNanak, 1, 1);
        return events;
    }

    function formatDate(date) {
        return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
    }

    function upcomingEvent(today) {
        const candidates = [];
        [today.getFullYear(), today.getFullYear() + 1].forEach(function (year) {
            yearEvents(year).forEach(function (item) {
                if (daysApart(item.date, today) >= 0) candidates.push(item);
            });
        });
        candidates.sort(function (a, b) { return daysApart(a.date, today) - daysApart(b.date, today); });
        return candidates[0] || null;
    }

    function activeEvent(today) {
        const candidates = [];
        [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1].forEach(function (year) {
            yearEvents(year).forEach(function (item) {
                const distance = daysApart(today, item.date);
                if (distance >= -item.before && distance <= item.after) candidates.push(item);
            });
        });
        candidates.sort(function (a, b) { return b.priority - a.priority; });
        return candidates[0] || null;
    }

    function busIllustration(theme, busNumber) {
        const colors = theme.art;
        const safeNumber = String(busNumber || "AI BUS").replace(/[^A-Z0-9-]/gi, "");
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260">
            <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></linearGradient><linearGradient id="bus" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${colors[3]}"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs>
            <rect width="640" height="260" fill="url(#bg)"/><circle cx="520" cy="35" r="104" fill="${colors[2]}" opacity=".22"/><circle cx="95" cy="225" r="125" fill="#ffffff" opacity=".08"/>
            <path d="M0 205 Q150 185 300 210 T640 198 V260 H0Z" fill="#07111f" opacity=".2"/>
            <text x="555" y="76" text-anchor="middle" font-family="Arial,sans-serif" font-size="52">${theme.icon}</text>
            <g transform="translate(80 76)"><path d="M28 18Q35 0 58 0h354q36 0 45 34l22 77v43q0 14-14 14h-22a34 34 0 0 0-68 0H134a34 34 0 0 0-68 0H34q-16 0-16-17V47q0-29 10-29Z" fill="url(#bus)" stroke="#ffffff" stroke-width="6"/>
            <path d="M34 38Q36 15 61 15h341q22 0 29 23l12 42H34Z" fill="${colors[0]}" opacity=".92"/><path d="M45 47h61v45H45zm75 0h61v45h-61zm75 0h61v45h-61zm75 0h61v45h-61zm75 0h50l11 45h-61z" fill="#dbeafe" opacity=".88"/>
            <path d="M19 112h448v20H19Z" fill="${colors[2]}"/><text x="238" y="127" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="#172033">AI BUS · ${safeNumber}</text>
            <circle cx="100" cy="168" r="28" fill="#1f2937"/><circle cx="100" cy="168" r="12" fill="#cbd5e1"/><circle cx="390" cy="168" r="28" fill="#1f2937"/><circle cx="390" cy="168" r="12" fill="#cbd5e1"/><rect x="449" y="103" width="16" height="16" rx="4" fill="#fef3c7"/></g>
        </svg>`;
        return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
    }

    function updateBusGallery(themeKey) {
        const grid = document.getElementById("busImageGrid");
        if (!grid) return;
        const active = THEMES[themeKey];
        grid.querySelectorAll(".bus-image-card").forEach(function (card) {
            const image = card.querySelector("img");
            if (!image) return;
            if (!image.dataset.busName) image.dataset.busName = image.alt || "AI Bus";
            if (!image.dataset.defaultSrc) image.dataset.defaultSrc = image.getAttribute("src") || "";
            if (active) {
                card.classList.add("festival-bus-card");
                card.dataset.festivalIcon = active.icon;
                image.onerror = null;
                image.style.display = "block";
                card.classList.remove("image-missing");
                image.alt = `${image.dataset.busName || image.alt} decorated for ${active.name}`;
                image.src = busIllustration(active, card.dataset.busNumber || "AI BUS");
            } else {
                card.classList.remove("festival-bus-card");
                delete card.dataset.festivalIcon;
                image.alt = image.dataset.busName || image.alt;
                image.onerror = function () {
                    this.onerror = null;
                    this.style.display = "none";
                    this.parentElement.classList.add("image-missing");
                };
                image.src = image.dataset.defaultSrc;
            }
        });
    }

    function setTheme(themeKey) {
        const theme = THEMES[themeKey];
        const body = document.body;
        if (!theme) {
            body.dataset.festivalTheme = "normal";
            ["--festival-primary", "--festival-secondary", "--festival-accent", "--festival-soft", "--festival-hero", "--festival-shadow"].forEach(function (name) { body.style.removeProperty(name); });
        } else {
            body.dataset.festivalTheme = themeKey;
            const palette = {
                pongal: ["#9a3412", "#166534", "#fde68a", "#fff7ed", "linear-gradient(135deg,#431407,#9a3412 52%,#166534)", "rgba(154,52,18,.2)"],
                diwali: ["#b45309", "#7e22ce", "#fde68a", "#fffbeb", "linear-gradient(135deg,#1e1b4b,#581c87 55%,#92400e)", "rgba(88,28,135,.22)"],
                christmas: ["#166534", "#b91c1c", "#fde68a", "#f0fdf4", "linear-gradient(135deg,#052e16,#166534 55%,#7f1d1d)", "rgba(22,101,52,.22)"],
                "new-year": ["#4338ca", "#db2777", "#fef08a", "#eef2ff", "linear-gradient(135deg,#111827,#312e81 54%,#9d174d)", "rgba(67,56,202,.22)"],
                "tamil-new-year": ["#0f766e", "#b45309", "#fde68a", "#f0fdfa", "linear-gradient(135deg,#042f2e,#0f766e 55%,#854d0e)", "rgba(15,118,110,.2)"],
                independence: ["#ea580c", "#15803d", "#bfdbfe", "#fff7ed", "linear-gradient(110deg,#9a3412 0%,#334155 52%,#166534 100%)", "rgba(21,128,61,.2)"],
                republic: ["#ea580c", "#15803d", "#bfdbfe", "#fff7ed", "linear-gradient(110deg,#9a3412,#1e293b 52%,#166534)", "rgba(21,128,61,.2)"],
                holi: ["#be185d", "#0891b2", "#fef08a", "#fdf2f8", "linear-gradient(120deg,#831843,#6d28d9 52%,#0e7490)", "rgba(190,24,93,.22)"],
                eid: ["#047857", "#0f766e", "#fde68a", "#ecfdf5", "linear-gradient(135deg,#022c22,#065f46 55%,#134e4a)", "rgba(4,120,87,.22)"],
                onam: ["#a16207", "#15803d", "#fef3c7", "#fffbeb", "linear-gradient(135deg,#422006,#854d0e 52%,#14532d)", "rgba(161,98,7,.2)"],
                ganesh: ["#c2410c", "#7c2d12", "#fde68a", "#fff7ed", "linear-gradient(135deg,#431407,#c2410c 55%,#7c2d12)", "rgba(194,65,12,.22)"],
                janmashtami: ["#1d4ed8", "#7e22ce", "#fde68a", "#eff6ff", "linear-gradient(135deg,#0c1a45,#1e40af 55%,#6b21a8)", "rgba(29,78,216,.22)"],
                navratri: ["#be185d", "#b45309", "#fde68a", "#fdf2f8", "linear-gradient(135deg,#500724,#9d174d 54%,#92400e)", "rgba(190,24,93,.22)"],
                "ram-navami": ["#c2410c", "#b45309", "#fde68a", "#fff7ed", "linear-gradient(135deg,#431407,#9a3412 55%,#92400e)", "rgba(194,65,12,.2)"],
                "guru-nanak": ["#a16207", "#b45309", "#fef3c7", "#fffbeb", "linear-gradient(135deg,#422006,#854d0e 55%,#78350f)", "rgba(161,98,7,.2)"]
            }[themeKey];
            ["--festival-primary", "--festival-secondary", "--festival-accent", "--festival-soft", "--festival-hero", "--festival-shadow"].forEach(function (name, index) { body.style.setProperty(name, palette[index]); });
        }
        updateBusGallery(themeKey);
    }

    function renderTheme(themeKey, eventInfo, preview) {
        const title = document.getElementById("festivalTitle");
        const greeting = document.getElementById("festivalGreeting");
        const eyebrow = document.getElementById("festivalEyebrow");
        const meta = document.getElementById("festivalMeta");
        const banner = document.getElementById("festivalThemeBanner");
        const art = document.getElementById("festivalArt");
        if (!title || !greeting || !eyebrow || !meta || !banner) return;

        if (themeKey && THEMES[themeKey]) {
            const theme = THEMES[themeKey];
            setTheme(themeKey);
            banner.dataset.festivalIcon = theme.icon;
            if (art) {
                art.hidden = false;
                art.innerHTML = themeKey === "pongal"
                    ? '<span class="festival-sugarcane">🎋</span><b class="festival-pot"><i>♨</i><small>PONGAL</small></b><span class="festival-sugarcane">🎋</span>'
                    : '<span class="festival-themed-icon">' + theme.icon + '</span>';
            }
            eyebrow.textContent = preview ? "FESTIVAL THEME PREVIEW" : "FESTIVAL SPECIAL · AUTO CALENDAR";
            title.textContent = `${theme.icon} ${theme.name} Special Bus Journeys`;
            greeting.textContent = theme.greeting + " " + theme.message;
            meta.textContent = preview ? "Preview mode is active · Select Automatic to restore the calendar theme." : `Celebrating ${theme.name} · Theme returns to normal after the festival window.`;
            return;
        }

        setTheme(null);
        banner.dataset.festivalIcon = "✨";
        if (art) art.hidden = true;
        const upcoming = upcomingEvent(new Date());
        eyebrow.textContent = "FESTIVAL SPECIAL · AUTO CALENDAR";
        title.textContent = "Festival journeys, made brighter";
        greeting.textContent = "Seasonal greetings and a little extra colour for every trip.";
        meta.textContent = upcoming ? `Normal theme today · Next special: ${THEMES[upcoming.key].name} on ${formatDate(upcoming.date)}.` : "Normal theme today · Choose a festival below to preview its look.";
    }

    function initializeFestivalTheme() {
        const select = document.getElementById("festivalThemePreview");
        if (!select) return;
        function update() {
            if (select.value !== "auto") {
                renderTheme(select.value, null, true);
                return;
            }
            const today = new Date();
            const current = activeEvent(today);
            renderTheme(current ? current.key : null, current, false);
        }
        select.addEventListener("change", update);
        update();
        window.setInterval(function () {
            if (select.value === "auto") update();
        }, 60 * 60 * 1000);
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initializeFestivalTheme);
    else initializeFestivalTheme();
}());
