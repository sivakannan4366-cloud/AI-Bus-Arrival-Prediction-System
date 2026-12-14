/* SmartBus frontend MVP: demo data only; no server, payment or account API calls. */
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const STORAGE_KEY = "smartbus.demoBookings.v1";
  const FEE_PER_BOOKING = 20;
  const state = {
    buses: window.SMARTBUS_DEMO_BUSES || [], route: null, date: "", currentBus: null,
    selectedSeats: new Set(), draft: null, currentTicket: null, accountMode: "login", submitting: false
  };

  const el = {
    searchForm: $("#searchForm"), from: $("#fromCity"), to: $("#toCity"), date: $("#journeyDate"),
    cities: $("#cityOptions"), searchMessage: $("#searchMessage"), swap: $("#swapCities"),
    resultsHeading: $("#resultsHeading"), resultsSubtitle: $("#resultsSubtitle"), resultCount: $("#resultCount"),
    typeFilter: $("#typeFilter"), priceFilter: $("#priceFilter"), departureFilter: $("#departureFilter"),
    clearFilters: $("#clearFilters"), sortBy: $("#sortBy"), visibleResultLabel: $("#visibleResultLabel"),
    busList: $("#busList"), emptyResults: $("#emptyResults"), emptyClearFilters: $("#emptyClearFilters"),
    checkoutPanel: $("#checkoutPanel"), passengerForm: $("#passengerForm"), passengerName: $("#passengerName"),
    passengerAge: $("#passengerAge"), passengerGender: $("#passengerGender"), passengerPhone: $("#passengerPhone"),
    passengerEmail: $("#passengerEmail"), boarding: $("#boardingPoint"), dropping: $("#droppingPoint"),
    passengerMessage: $("#passengerMessage"), checkoutSummary: $("#checkoutSummary"), backToSeats: $("#backToSeats"),
    summaryPanel: $("#summaryPanel"), bookingSummary: $("#bookingSummary"), editDetails: $("#editDetails"),
    confirmBooking: $("#confirmBooking"), ticketPanel: $("#ticketPanel"), ticketCard: $("#ticketCard"),
    downloadTicket: $("#downloadTicket"), ticketToBookings: $("#ticketToBookings"), bookingList: $("#bookingList"),
    bookingCount: $("#bookingCount"), emptyBookings: $("#emptyBookings"), seatDialog: $("#seatDialog"),
    seatDialogHeading: $("#seatDialogHeading"), seatDialogSub: $("#seatDialogSub"), seatGrid: $("#seatGrid"),
    seatMessage: $("#seatMessage"), selectedSeatLabel: $("#selectedSeatLabel"), seatTotal: $("#seatTotal"),
    continueSeats: $("#continueSeats"), toast: $("#toast"), menuToggle: $("#menuToggle"), nav: $("#primaryNav"),
    loginDialog: $("#loginDialog"), accountForm: $("#accountForm"), accountNameField: $("#accountNameField"),
    accountName: $("#accountName"), accountPassword: $("#accountPassword"), accountMessage: $("#accountMessage"),
    accountSubmit: $("#accountSubmit"), loginTab: $("#loginTab"), registerTab: $("#registerTab")
  };
  let toastTimer;

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }
  function money(amount) { return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(amount) || 0); }
  function prettyDate(value) {
    if (!value) return "Date not selected";
    return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));
  }
  function safeBookings() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.filter((booking) => booking && booking.reference && booking.seats) : [];
    } catch (_) { return []; }
  }
  function saveBookings(bookings) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings)); return true; }
    catch (_) { showToast("This browser could not save the demo booking. Check local storage settings."); return false; }
  }
  function showToast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.toast.classList.remove("visible"), 3200);
  }
  function setMessage(node, message, isError = true) {
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("message-success", Boolean(message) && !isError);
    node.classList.toggle("message-error", Boolean(message) && isError);
  }
  function localReservedSeats(bus, date) {
    return safeBookings().filter((booking) => booking.busId === bus.id && booking.journeyDate === date && booking.status !== "Cancelled")
      .flatMap((booking) => booking.seats.map((seat) => Number(seat)));
  }
  function departureMinutes(time) {
    const [hour, minute] = time.split(":").map(Number);
    return hour * 60 + minute;
  }
  function departureMatches(time, period) {
    if (!period) return true;
    const mins = departureMinutes(time);
    if (period === "morning") return mins >= 360 && mins < 720;
    if (period === "afternoon") return mins >= 720 && mins < 1080;
    if (period === "evening") return mins >= 1080 && mins < 1320;
    return mins >= 1320 || mins < 360;
  }
  function busCard(bus) {
    const occupied = new Set([...(bus.bookedSeats || []), ...localReservedSeats(bus, state.date)]);
    const available = Math.max(0, Math.min(bus.availableSeats, 30 - occupied.size));
    return `<article class="bus-card">
      <div class="bus-main"><div class="bus-operator"><span class="operator-mark" aria-hidden="true">${escapeHTML(bus.operatorName.slice(0, 1))}</span><div><h3>${escapeHTML(bus.operatorName)}</h3><span>${escapeHTML(bus.busType)} · ${escapeHTML(bus.id)}</span></div></div>
      <div class="bus-timeline"><div><b>${escapeHTML(bus.departureTime)}</b><small>${escapeHTML(bus.fromCity)}</small></div><span class="journey-line"><i></i><small>${Math.floor(bus.duration / 60)}h ${bus.duration % 60}m</small></span><div><b>${escapeHTML(bus.arrivalTime)}</b><small>${escapeHTML(bus.toCity)}</small></div></div>
      <div class="bus-rating"><span>★ ${escapeHTML(bus.rating)}</span><small>Sample rating</small></div></div>
      <div class="bus-card-footer"><span class="availability"><i></i>${available} seats available</span><span class="fare-label">Starting at <b>${money(bus.fare)}</b></span><button class="button button-primary" type="button" data-view-seats="${escapeHTML(bus.id)}" ${available === 0 ? "disabled" : ""}>${available === 0 ? "Sold out" : "View seats"} <span aria-hidden="true">→</span></button></div>
    </article>`;
  }
  function getVisibleBuses() {
    const routeBuses = state.route ? state.buses.filter((bus) => bus.fromCity.toLowerCase() === state.route.from.toLowerCase() && bus.toCity.toLowerCase() === state.route.to.toLowerCase()) : state.buses.slice();
    const maxFare = Number(el.priceFilter.value) || Infinity;
    const filtered = routeBuses.filter((bus) => (!el.typeFilter.value || bus.busType === el.typeFilter.value) && bus.fare <= maxFare && departureMatches(bus.departureTime, el.departureFilter.value));
    const sort = el.sortBy.value;
    if (sort === "price") filtered.sort((a, b) => a.fare - b.fare);
    if (sort === "departure") filtered.sort((a, b) => departureMinutes(a.departureTime) - departureMinutes(b.departureTime));
    if (sort === "duration") filtered.sort((a, b) => a.duration - b.duration);
    return filtered;
  }
  function renderBuses() {
    const buses = getVisibleBuses();
    el.busList.innerHTML = buses.map(busCard).join("");
    el.emptyResults.hidden = buses.length > 0;
    el.resultCount.textContent = `${buses.length} ${buses.length === 1 ? "bus" : "buses"}`;
    el.visibleResultLabel.textContent = buses.length ? `Showing ${buses.length} demo ${buses.length === 1 ? "service" : "services"}` : "No services found";
    el.busList.querySelectorAll("[data-view-seats]").forEach((button) => button.addEventListener("click", () => openSeatDialog(button.dataset.viewSeats)));
  }
  function searchBuses(event, options = {}) {
    if (event) event.preventDefault();
    const from = el.from.value.trim();
    const to = el.to.value.trim();
    if (!from || !to || !el.date.value) { setMessage(el.searchMessage, "Choose a departure city, destination, and journey date."); return false; }
    if (from.toLowerCase() === to.toLowerCase()) { setMessage(el.searchMessage, "Departure and destination must be different."); el.to.focus(); return false; }
    const hasRoute = state.buses.some((bus) => bus.fromCity.toLowerCase() === from.toLowerCase() && bus.toCity.toLowerCase() === to.toLowerCase());
    if (!hasRoute) { state.route = { from, to }; state.date = el.date.value; renderBuses(); el.resultsHeading.textContent = `${from} to ${to}`; el.resultsSubtitle.textContent = `No demo service is listed for ${from} to ${to} on ${prettyDate(state.date)}.`; setMessage(el.searchMessage, "No sample buses run on this exact route. Try Chennai, Coimbatore, Madurai, or another listed city."); if (options.scroll !== false) document.querySelector(".results-section").scrollIntoView({ behavior: "smooth" }); return false; }
    state.route = { from, to };
    state.date = el.date.value;
    el.resultsHeading.textContent = `${from} to ${to}`;
    el.resultsSubtitle.textContent = `Demo services for ${prettyDate(state.date)}. Select a bus to choose your seats.`;
    setMessage(el.searchMessage, "Showing sample services. Availability is for demonstration only.", false);
    renderBuses();
    if (options.scroll !== false) document.querySelector(".results-section").scrollIntoView({ behavior: "smooth" });
    return true;
  }
  function fetchAvailableBuses() {
    // Replace this resolved sample data with a GET request when a booking API is available.
    return Promise.resolve(state.buses.slice());
  }
  function seatNumberLabel(seat) { return `S${String(seat).padStart(2, "0")}`; }
  function openSeatDialog(busId) {
    const bus = state.buses.find((item) => item.id === busId);
    if (!bus) return;
    state.currentBus = bus;
    state.selectedSeats.clear();
    setMessage(el.seatMessage, "");
    el.seatDialogHeading.textContent = `${bus.operatorName} · Choose seats`;
    el.seatDialogSub.textContent = `${bus.busType} · ${bus.departureTime} ${bus.fromCity} to ${bus.toCity} · ${prettyDate(state.date)}`;
    renderSeatGrid();
    if (!el.seatDialog.open) el.seatDialog.showModal();
  }
  function renderSeatGrid() {
    if (!state.currentBus) return;
    const booked = new Set([...(state.currentBus.bookedSeats || []), ...localReservedSeats(state.currentBus, state.date)]);
    el.seatGrid.innerHTML = Array.from({ length: 30 }, (_, index) => {
      const seat = index + 1;
      const position = index % 4 < 2 ? index % 4 + 1 : index % 4 + 2;
      const selected = state.selectedSeats.has(seat);
      const unavailable = booked.has(seat);
      const classes = ["seat", unavailable ? "seat-booked" : selected ? "seat-selected" : "seat-available"];
      return `<button type="button" class="${classes.join(" ")}" style="grid-column:${position}" data-seat="${seat}" aria-label="Seat ${seatNumberLabel(seat)}${unavailable ? ", booked" : selected ? ", selected" : ", available"}" aria-pressed="${selected}" ${unavailable ? "disabled" : ""}>${seatNumberLabel(seat)}</button>`;
    }).join("");
    el.seatGrid.querySelectorAll("[data-seat]").forEach((button) => button.addEventListener("click", () => selectSeats(Number(button.dataset.seat))));
    updateSeatSelection();
  }
  function selectSeats(seat) {
    if (!state.currentBus) return;
    if (state.selectedSeats.has(seat)) state.selectedSeats.delete(seat);
    else {
      const maxSeats = Math.max(0, Math.min(state.currentBus.availableSeats, 30 - new Set([...(state.currentBus.bookedSeats || []), ...localReservedSeats(state.currentBus, state.date)]).size));
      if (state.selectedSeats.size >= maxSeats) { setMessage(el.seatMessage, `This demo service allows up to ${maxSeats} currently available seat(s).`); return; }
      state.selectedSeats.add(seat);
    }
    setMessage(el.seatMessage, "");
    renderSeatGrid();
  }
  function updateSeatSelection() {
    const seats = [...state.selectedSeats].sort((a, b) => a - b);
    el.selectedSeatLabel.textContent = seats.length ? seats.map(seatNumberLabel).join(", ") : "None";
    el.seatTotal.textContent = money((state.currentBus?.fare || 0) * seats.length);
    el.continueSeats.disabled = seats.length === 0;
  }
  function fillPointSelect(select, label, options) {
    select.innerHTML = `<option value="">Select ${label.toLowerCase()}</option>` + options.map((option) => `<option value="${escapeHTML(option)}">${escapeHTML(option)}</option>`).join("");
  }
  function renderCheckoutSummary() {
    const bus = state.currentBus;
    if (!bus) return;
    el.checkoutSummary.innerHTML = `<h3>Trip summary</h3><div class="summary-route"><b>${escapeHTML(bus.fromCity)}</b><span>→</span><b>${escapeHTML(bus.toCity)}</b></div><p>${escapeHTML(bus.operatorName)} · ${escapeHTML(bus.busType)}</p><p>${prettyDate(state.date)} · ${escapeHTML(bus.departureTime)} – ${escapeHTML(bus.arrivalTime)}</p><p>Seats: <b>${[...state.selectedSeats].sort((a,b)=>a-b).map(seatNumberLabel).join(", ")}</b></p><div class="summary-total"><span>Ticket fare</span><b>${money(bus.fare * state.selectedSeats.size)}</b></div><small>Demo booking fee added at review.</small>`;
  }
  function continueToCheckout() {
    if (!state.selectedSeats.size) { setMessage(el.seatMessage, "Select at least one available seat to continue."); return; }
    el.seatDialog.close();
    fillPointSelect(el.boarding, "boarding point", state.currentBus.boardingPoints);
    fillPointSelect(el.dropping, "dropping point", state.currentBus.dropPoints);
    renderCheckoutSummary();
    el.passengerForm.reset();
    setMessage(el.passengerMessage, "");
    el.summaryPanel.hidden = true;
    el.checkoutPanel.hidden = false;
    el.checkoutPanel.scrollIntoView({ behavior: "smooth" });
  }
  function validatePassengerDetails() {
    if (!el.passengerForm.reportValidity()) return false;
    const phoneDigits = el.passengerPhone.value.replace(/\D/g, "");
    if (phoneDigits.length < 10 || phoneDigits.length > 15) { setMessage(el.passengerMessage, "Enter a phone number with 10 to 15 digits."); el.passengerPhone.focus(); return false; }
    if (!state.selectedSeats.size || !state.currentBus) { setMessage(el.passengerMessage, "Please select a bus and seats again."); return false; }
    return true;
  }
  function buildBookingDraft() {
    const ticketFare = state.currentBus.fare * state.selectedSeats.size;
    return {
      busId: state.currentBus.id, operatorName: state.currentBus.operatorName, busType: state.currentBus.busType,
      fromCity: state.currentBus.fromCity, toCity: state.currentBus.toCity, journeyDate: state.date,
      departureTime: state.currentBus.departureTime, arrivalTime: state.currentBus.arrivalTime,
      seats: [...state.selectedSeats].sort((a, b) => a - b), boardingPoint: el.boarding.value, droppingPoint: el.dropping.value,
      passenger: { name: el.passengerName.value.trim(), age: Number(el.passengerAge.value), gender: el.passengerGender.value, phone: el.passengerPhone.value.trim(), email: el.passengerEmail.value.trim() },
      fare: ticketFare, charges: FEE_PER_BOOKING, total: ticketFare + FEE_PER_BOOKING, status: "Demo confirmed"
    };
  }
  function renderReview(booking) {
    el.bookingSummary.innerHTML = `<div class="review-grid"><div><p class="eyebrow">JOURNEY</p><h3>${escapeHTML(booking.fromCity)} <span>→</span> ${escapeHTML(booking.toCity)}</h3><p>${prettyDate(booking.journeyDate)} · ${escapeHTML(booking.departureTime)} – ${escapeHTML(booking.arrivalTime)}</p><p>${escapeHTML(booking.operatorName)} · ${escapeHTML(booking.busType)}</p></div><div><p class="eyebrow">PASSENGER</p><h3>${escapeHTML(booking.passenger.name)}</h3><p>Age ${booking.passenger.age}${booking.passenger.gender ? ` · ${escapeHTML(booking.passenger.gender)}` : ""}</p><p>${escapeHTML(booking.passenger.phone)}${booking.passenger.email ? ` · ${escapeHTML(booking.passenger.email)}` : ""}</p></div><div><p class="eyebrow">BOARDING & DROP</p><p><b>Boarding:</b> ${escapeHTML(booking.boardingPoint)}</p><p><b>Drop:</b> ${escapeHTML(booking.droppingPoint)}</p><p><b>Seats:</b> ${booking.seats.map(seatNumberLabel).join(", ")}</p></div><div class="fare-breakdown"><p><span>Ticket fare</span><b>${money(booking.fare)}</b></p><p><span>Demo booking fee</span><b>${money(booking.charges)}</b></p><p class="grand-total"><span>Total</span><b>${money(booking.total)}</b></p></div></div>`;
  }
  function handlePassengerSubmit(event) {
    event.preventDefault();
    if (!validatePassengerDetails()) return;
    state.draft = buildBookingDraft();
    renderReview(state.draft);
    el.summaryPanel.hidden = false;
    el.checkoutPanel.hidden = true;
    el.summaryPanel.scrollIntoView({ behavior: "smooth" });
  }
  function createDemoBooking() {
    if (!state.draft || state.submitting) return;
    state.submitting = true;
    el.confirmBooking.disabled = true;
    const booking = { ...state.draft, reference: `SB-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`, createdAt: new Date().toISOString() };
    const bookings = safeBookings();
    bookings.unshift(booking);
    if (!saveBookings(bookings)) { state.submitting = false; el.confirmBooking.disabled = false; return; }
    state.currentTicket = booking;
    state.draft = null;
    renderDigitalTicket(booking);
    renderBookings();
    renderBuses();
    el.summaryPanel.hidden = true;
    el.checkoutPanel.hidden = true;
    el.ticketPanel.hidden = false;
    el.ticketPanel.scrollIntoView({ behavior: "smooth" });
    state.submitting = false;
    el.confirmBooking.disabled = false;
  }
  function renderDigitalTicket(booking) {
    if (!booking) return;
    state.currentTicket = booking;
    el.ticketCard.innerHTML = `<div class="ticket-top"><div><span class="ticket-brand"><i>S</i> SMARTBUS</span><p>DEMO E-TICKET</p></div><span class="ticket-status">${escapeHTML(booking.status || "Demo confirmed")}</span></div><div class="ticket-ref"><small>BOOKING REFERENCE</small><b>${escapeHTML(booking.reference)}</b></div><div class="ticket-route"><div><small>FROM</small><b>${escapeHTML(booking.fromCity)}</b><span>${escapeHTML(booking.departureTime)}</span></div><span class="ticket-arrow">→</span><div><small>TO</small><b>${escapeHTML(booking.toCity)}</b><span>${escapeHTML(booking.arrivalTime)}</span></div></div><div class="ticket-details"><div><small>JOURNEY DATE</small><b>${prettyDate(booking.journeyDate)}</b></div><div><small>OPERATOR</small><b>${escapeHTML(booking.operatorName)}</b></div><div><small>BUS TYPE</small><b>${escapeHTML(booking.busType)}</b></div><div><small>SEAT${booking.seats.length > 1 ? "S" : ""}</small><b>${booking.seats.map(seatNumberLabel).join(", ")}</b></div><div><small>PASSENGER</small><b>${escapeHTML(booking.passenger.name)}</b></div><div><small>CONTACT</small><b>${escapeHTML(booking.passenger.phone)}</b></div><div><small>BOARDING</small><b>${escapeHTML(booking.boardingPoint)}</b></div><div><small>DROP</small><b>${escapeHTML(booking.droppingPoint)}</b></div></div><div class="ticket-total"><span>Demo total · no payment collected</span><b>${money(booking.total)}</b></div><p class="ticket-disclaimer">This ticket is a local frontend demo. It is not valid for travel.</p>`;
    el.ticketPanel.hidden = false;
  }
  function downloadTicketPDF() {
    const booking = state.currentTicket;
    if (!booking) return;
    if (typeof window.html2pdf !== "function") { showToast("PDF export is unavailable. Check your internet connection and reload this demo."); return; }
    const filename = `${booking.reference}-ticket.pdf`;
    window.html2pdf().set({ margin: 12, filename, image: { type: "jpeg", quality: 0.98 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" }, jsPDF: { unit: "mm", format: "a4", orientation: "portrait" } }).from(el.ticketCard).save().catch(() => showToast("Could not create the ticket PDF. Please try again."));
  }
  function bookingCard(booking) {
    const cancelled = booking.status === "Cancelled";
    return `<article class="booking-card"><div class="booking-card-top"><span class="ticket-brand"><i>S</i> SMARTBUS</span><span class="${cancelled ? "ticket-status cancelled" : "ticket-status"}">${escapeHTML(booking.status)}</span></div><h3>${escapeHTML(booking.fromCity)} <span>→</span> ${escapeHTML(booking.toCity)}</h3><p>${prettyDate(booking.journeyDate)} · ${escapeHTML(booking.departureTime)} · ${escapeHTML(booking.operatorName)}</p><div class="booking-card-bottom"><span>Ref <b>${escapeHTML(booking.reference)}</b> · Seat${booking.seats.length > 1 ? "s" : ""} <b>${booking.seats.map(seatNumberLabel).join(", ")}</b></span><div><b>${money(booking.total)}</b><button class="text-button" type="button" data-ticket="${escapeHTML(booking.reference)}">View ticket</button>${cancelled ? "" : `<button class="text-button cancel-booking" type="button" data-cancel="${escapeHTML(booking.reference)}">Cancel demo ticket</button>`}</div></div></article>`;
  }
  function renderBookings() {
    const bookings = safeBookings();
    el.bookingCount.textContent = `${bookings.length} ${bookings.length === 1 ? "booking" : "bookings"}`;
    el.bookingList.innerHTML = bookings.map(bookingCard).join("");
    el.emptyBookings.hidden = bookings.length > 0;
    el.bookingList.querySelectorAll("[data-ticket]").forEach((button) => button.addEventListener("click", () => {
      const booking = safeBookings().find((item) => item.reference === button.dataset.ticket);
      if (!booking) return;
      renderDigitalTicket(booking); el.ticketPanel.scrollIntoView({ behavior: "smooth" });
    }));
    el.bookingList.querySelectorAll("[data-cancel]").forEach((button) => button.addEventListener("click", () => cancelBooking(button.dataset.cancel)));
  }
  function cancelBooking(reference) {
    const bookings = safeBookings();
    const booking = bookings.find((item) => item.reference === reference);
    if (!booking || booking.status === "Cancelled") return;
    booking.status = "Cancelled";
    if (!saveBookings(bookings)) return;
    renderBookings(); renderBuses();
    showToast("Demo ticket cancelled. No refund was processed.");
    if (state.currentTicket?.reference === reference) renderDigitalTicket(booking);
  }
  function setAccountMode(mode) {
    state.accountMode = mode;
    const isRegister = mode === "register";
    el.accountNameField.hidden = !isRegister;
    el.accountName.required = isRegister;
    el.accountPassword.autocomplete = isRegister ? "new-password" : "current-password";
    el.accountSubmit.textContent = isRegister ? "Create demo account" : "Continue";
    el.loginTab.classList.toggle("active", !isRegister); el.registerTab.classList.toggle("active", isRegister);
    el.loginTab.setAttribute("aria-selected", String(!isRegister)); el.registerTab.setAttribute("aria-selected", String(isRegister));
    setMessage(el.accountMessage, "");
  }
  function setup() {
    const cityList = [...new Set(window.SMARTBUS_CITIES || [])];
    el.cities.innerHTML = cityList.map((city) => `<option value="${escapeHTML(city)}"></option>`).join("");
    const today = new Date();
    const todayValue = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    el.date.min = todayValue;
    el.from.value = "Chennai"; el.to.value = "Coimbatore"; el.date.value = todayValue;
    document.querySelector("#copyrightYear").textContent = today.getFullYear();
    el.searchForm.addEventListener("submit", searchBuses);
    el.swap.addEventListener("click", () => { const value = el.from.value; el.from.value = el.to.value; el.to.value = value; });
    [el.typeFilter, el.priceFilter, el.departureFilter, el.sortBy].forEach((control) => control.addEventListener("change", renderBuses));
    [el.clearFilters, el.emptyClearFilters].forEach((button) => button.addEventListener("click", () => { el.typeFilter.value = ""; el.priceFilter.value = ""; el.departureFilter.value = ""; el.sortBy.value = "recommended"; renderBuses(); }));
    el.continueSeats.addEventListener("click", continueToCheckout);
    $("#closeSeatDialog").addEventListener("click", () => el.seatDialog.close());
    el.passengerForm.addEventListener("submit", handlePassengerSubmit);
    el.backToSeats.addEventListener("click", () => { el.checkoutPanel.hidden = true; if (state.currentBus) { renderSeatGrid(); el.seatDialog.showModal(); } });
    el.editDetails.addEventListener("click", () => { el.summaryPanel.hidden = true; el.checkoutPanel.hidden = false; el.checkoutPanel.scrollIntoView({ behavior: "smooth" }); });
    el.confirmBooking.addEventListener("click", createDemoBooking);
    el.downloadTicket.addEventListener("click", downloadTicketPDF);
    el.ticketToBookings.addEventListener("click", () => $("#my-bookings").scrollIntoView({ behavior: "smooth" }));
    el.menuToggle.addEventListener("click", () => { const open = el.menuToggle.getAttribute("aria-expanded") !== "true"; el.menuToggle.setAttribute("aria-expanded", String(open)); el.menuToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation"); el.nav.classList.toggle("open", open); });
    el.nav.querySelectorAll("[data-nav]").forEach((link) => link.addEventListener("click", () => { el.nav.querySelectorAll("[data-nav]").forEach((item) => item.classList.toggle("active", item === link)); el.nav.classList.remove("open"); el.menuToggle.setAttribute("aria-expanded", "false"); }));
    $("#loginRegisterButton").addEventListener("click", () => { setAccountMode("login"); el.loginDialog.showModal(); });
    $("#closeLoginDialog").addEventListener("click", () => el.loginDialog.close());
    el.loginTab.addEventListener("click", () => setAccountMode("login")); el.registerTab.addEventListener("click", () => setAccountMode("register"));
    el.accountForm.addEventListener("submit", (event) => { event.preventDefault(); if (!el.accountForm.reportValidity()) return; setMessage(el.accountMessage, state.accountMode === "register" ? "Registration is a visual demo; no account was created." : "Login is a visual demo; no account was accessed.", false); });
    renderBookings();
    searchBuses(null, { scroll: false });
  }

  window.fetchAvailableBuses = fetchAvailableBuses;
  window.searchBuses = searchBuses;
  window.selectSeats = selectSeats;
  window.validatePassengerDetails = validatePassengerDetails;
  window.createDemoBooking = createDemoBooking;
  window.renderDigitalTicket = renderDigitalTicket;
  window.downloadTicketPDF = downloadTicketPDF;
  document.addEventListener("DOMContentLoaded", setup, { once: true });
})();
