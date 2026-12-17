'use strict';
/**
 * In-memory mock of the CineQuick procedures (same rules, columns and messages as sql/CineQuick.sql).
 * Used to run the demo without SQL Server. Returns the shape of the Studio SQL test runner:
 * { durationMs, resultSets: [{ rowCount, columns, rows }] }.
 * Changes are kept in memory, so the whole booking flow can be walked through in Preview.
 * reset() restores the sample data; setClock(fn) replaces the clock (tests).
 * Identity: procedures take UserID (the signed-in mobile number) and DeviceID, filled by the Studio server from the
 * app session (Increment 90); the customer is found from UserID.
 */
const HOLD_MINUTES = 7;
const FEE_PER_TICKET = 30;
const GST = 0.18;
const MAX_SEATS = 6;

let clock = () => new Date();
const now = () => clock();
let state;

const pad = (n) => String(n).padStart(2, '0');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ddMMM = (d) => `${pad(d.getDate())} ${MONTHS[d.getMonth()]}`;
const time12 = (d) => `${pad(d.getHours() % 12 || 12)}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
const dayLong = (d) => `${DAYS[d.getDay()]}, ${ddMMM(d)}`;
const money = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const whole = (n) => String(Math.round(n));
const addMin = (d, m) => new Date(d.getTime() + m * 60000);
const duration = (m) => `${Math.floor(m.DurationMin / 60)}h ${pad(m.DurationMin % 60)}m`;
const msg = (code, text, extra = {}) => [[{ MsgCode: code, MsgDesc: text, ...extra }]];
/** @UserID (the signed-in mobile number, filled by the Studio from the app session) -> CustomerID, or null. */
const customerOf = (userId) => {
  const c = state.customers.find((x) => x.Mobile === String(userId ?? ''));
  return c ? c.CustomerID : null;
};

const MOVIES = [
  { MovieID: 1, Title: 'The Last Monsoon', Genre: 'Drama, Family', Language: 'Tamil', Certificate: 'U/A', DurationMin: 138, Rating: 8.6, Votes: 12450, Synopsis: 'A retired boatman and his estranged daughter return to their flooded village for one last harvest festival.', CastText: 'Arun Selvam, Meera Krishnan, Rajan Iyer', TagText: 'Trending' },
  { MovieID: 2, Title: 'Orbit 9', Genre: 'Sci-Fi, Thriller', Language: 'English', Certificate: 'U/A', DurationMin: 125, Rating: 8.1, Votes: 8740, Synopsis: 'A repair crew on a failing space station has nine orbits to find out who switched off the life support.', CastText: 'Dana Cole, Vikram Rao, Lena Ortiz', TagText: 'New release' },
  { MovieID: 3, Title: 'Kaadu Calling', Genre: 'Adventure, Family', Language: 'Tamil', Certificate: 'U', DurationMin: 130, Rating: 7.8, Votes: 5310, Synopsis: 'Three cousins follow an old map into the Western Ghats and find the forest is not as empty as it looks.', CastText: 'Kavin Raj, Nila Devi, Senthil Kumar', TagText: null },
  { MovieID: 4, Title: 'Laugh Riot Express', Genre: 'Comedy', Language: 'Hindi', Certificate: 'U/A', DurationMin: 118, Rating: 7.4, Votes: 3120, Synopsis: 'A wedding band boards the wrong overnight train and has to play their way home.', CastText: 'Rohit Bhalla, Sana Mirza, Deepak Joshi', TagText: null },
];
const SCREENS = [
  { ScreenID: 1, ScreenName: 'Audi 1', TheatreName: 'CineQuick Anna Nagar', Feature: 'Dolby Atmos, 4K' },
  { ScreenID: 2, ScreenName: 'Audi 2', TheatreName: 'CineQuick Anna Nagar', Feature: 'Laser, 7.1 sound' },
];
const SLOTS = [
  [1, '10:30', 1], [1, '14:15', 3], [1, '18:30', 1], [1, '22:00', 2],
  [2, '11:00', 2], [2, '15:00', 4], [2, '18:45', 2], [2, '21:45', 4],
];
const ROWS = [['J', 'Recliner', 1, 14], ['H', 'Gold', 1, 14], ['G', 'Gold', 1, 14], ['F', 'Gold', 1, 14], ['E', 'Gold', 1, 14], ['D', 'Gold', 1, 14], ['C', 'Silver', 1, 14], ['B', 'Silver', 1, 14], ['A', 'Silver', 3, 12]];

function seatLayout(ScreenID) {
  const out = [];
  ROWS.forEach(([RowLabel, SeatClass, first, last], r) => {
    for (let SeatNo = first; SeatNo <= last; SeatNo += 1) {
      out.push({ ScreenID, SeatCode: `${RowLabel}${SeatNo}`, RowLabel, SeatNo, SeatClass, IsBlocked: RowLabel === 'E' && (SeatNo === 1 || SeatNo === 14), SortNo: (r + 1) * 100 + SeatNo });
    }
  });
  return out;
}

/** Deterministic "random" box-office sales per show (same idea as CHECKSUM in the SQL). */
const hash = (a, b) => {
  let h = (a * 2654435761 + b * 40503) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  return h % 100;
};

function reset() {
  state = {
    customers: [
      { CustomerID: 1, Mobile: '0000000000', CustomerName: 'Box office walk-in' },
      { CustomerID: 2, Mobile: '9876543210', CustomerName: 'Priya' },
    ],
    seats: [...seatLayout(1), ...seatLayout(2)],
    shows: [],
    bookings: [],
    bookingSeats: [],
    nextShow: 1,
    nextBooking: 1,
  };
  refresh();
}

const priceOf = (show, cls) => (cls === 'Recliner' ? show.PriceRecliner : cls === 'Gold' ? show.PriceGold : show.PriceSilver);

/** MobileCodeSample_CQ_Demo_Refresh_sp: shows for today + 6 days, with box-office sales for new shows. */
function refresh() {
  const today = new Date(now());
  today.setHours(0, 0, 0, 0);
  for (let d = 0; d < 7; d += 1) {
    SLOTS.forEach(([ScreenID, hhmm, MovieID]) => {
      const [h, m] = hhmm.split(':').map(Number);
      const StartsAt = new Date(today);
      StartsAt.setDate(StartsAt.getDate() + d);
      StartsAt.setHours(h, m, 0, 0);
      if (state.shows.some((s) => s.ScreenID === ScreenID && s.StartsAt.getTime() === StartsAt.getTime())) return;
      const evening = h >= 18;
      const show = { ShowID: state.nextShow++, MovieID, ScreenID, StartsAt, PriceRecliner: 450, PriceGold: evening ? 280 : 250, PriceSilver: evening ? 200 : 180 };
      state.shows.push(show);
      const sold = state.seats.filter((s) => s.ScreenID === ScreenID && !s.IsBlocked && hash(show.ShowID, s.SortNo) < (evening ? 45 : 20));
      if (sold.length) {
        const total = sold.reduce((t, s) => t + priceOf(show, s.SeatClass), 0);
        const b = { BookingID: state.nextBooking++, BookingCode: null, ShowID: show.ShowID, CustomerID: 1, Status: 'Confirmed', SeatCount: sold.length, TicketAmount: total, FeeAmount: 0, TaxAmount: 0, TotalAmount: total, PaymentMode: 'COUNTER', HoldUntil: now(), ConfirmedOn: now(), CancelledOn: null };
        state.bookings.push(b);
        sold.forEach((s) => state.bookingSeats.push({ BookingID: b.BookingID, ShowID: show.ShowID, SeatCode: s.SeatCode, Price: priceOf(show, s.SeatClass), IsActive: true }));
      }
    });
  }
}

/** MobileCodeSample_CQ_Hold_Expire_sp */
function expire() {
  state.bookings
    .filter((b) => b.Status === 'Held' && b.HoldUntil < now())
    .forEach((b) => {
      b.Status = 'Expired';
      state.bookingSeats.filter((s) => s.BookingID === b.BookingID).forEach((s) => (s.IsActive = false));
    });
}

const show = (id) => state.shows.find((s) => s.ShowID === Number(id));
const movie = (id) => MOVIES.find((m) => m.MovieID === Number(id));
const screen = (id) => SCREENS.find((s) => s.ScreenID === Number(id));
const seatsOf = (bookingId) => state.bookingSeats.filter((s) => s.BookingID === bookingId);
const codes = (bookingId, sep = ', ') => seatsOf(bookingId).map((s) => s.SeatCode).join(sep);
const open = (s) => s.StartsAt > addMin(now(), 10);
const activeSeat = (showId, code) => state.bookingSeats.find((s) => s.ShowID === showId && s.SeatCode === code && s.IsActive);

const procedures = {
  MobileCodeSample_CQ_Customer_SignIn_sp({ Mobile, CustomerName }) {
    const mobile = String(Mobile ?? '').trim();
    const name = String(CustomerName ?? '').trim() || null;
    if (!/^[6-9]\d{9}$/.test(mobile)) return [[{ MsgCode: 1, MsgDesc: 'Enter a valid 10-digit mobile number.', UserID: null, CustomerName: null }]];
    let c = state.customers.find((x) => x.Mobile === mobile);
    if (!c) {
      c = { CustomerID: state.customers.length + 1, Mobile: mobile, CustomerName: name || 'Movie fan' };
      state.customers.push(c);
    } else if (name) c.CustomerName = name;
    return [[{ MsgCode: 0, MsgDesc: `Welcome, ${c.CustomerName}!`, UserID: c.Mobile, CustomerName: c.CustomerName }]];
  },

  MobileCodeSample_CQ_Home_Get_sp({ UserID }) {
    const CustomerID = customerOf(UserID);
    const c = state.customers.find((x) => x.CustomerID === Number(CustomerID));
    const next = state.bookings
      .filter((b) => b.CustomerID === Number(CustomerID) && b.Status === 'Confirmed' && show(b.ShowID).StartsAt > now())
      .sort((a, b) => show(a.ShowID).StartsAt - show(b.ShowID).StartsAt)[0];
    const s = next && show(next.ShowID);
    return [[{
      Greeting: `Hi ${c ? c.CustomerName : 'there'}`,
      CityText: 'CineQuick Anna Nagar, Chennai',
      UpcomingText: next ? `Next: ${movie(s.MovieID).Title} · ${DAYS[s.StartsAt.getDay()]} ${ddMMM(s.StartsAt)}, ${time12(s.StartsAt)} · ${codes(next.BookingID)}` : '',
      ShowUpcoming: Boolean(next),
      UpcomingBookingID: next ? next.BookingID : null,
    }]];
  },

  MobileCodeSample_CQ_Movie_List_sp({ Search }) {
    const q = String(Search ?? '').trim().toLowerCase();
    return [
      MOVIES.filter((m) => state.shows.some((s) => s.MovieID === m.MovieID && open(s)))
        .filter((m) => !q || [m.Title, m.Genre, m.Language].some((t) => t.toLowerCase().includes(q)))
        .sort((a, b) => b.Rating - a.Rating || a.Title.localeCompare(b.Title))
        .map((m) => ({
          MovieID: m.MovieID,
          Title: m.Title,
          SubTitle: `${m.Genre} · ${m.Language}`,
          InfoText: `★ ${m.Rating} · ${(m.Votes / 1000).toFixed(1).replace(/\.0$/, '')}K votes · ${m.Certificate} · ${duration(m)}`,
          TagText: m.TagText || '',
        })),
    ];
  },

  MobileCodeSample_CQ_Movie_Get_sp({ MovieID }) {
    const m = movie(MovieID);
    if (!m) return [[]];
    return [[{
      MovieID: m.MovieID,
      Title: m.Title,
      InfoLine: `${m.Genre} · ${m.Language} · ${m.Certificate} · ${duration(m)}`,
      RatingText: `★ ${m.Rating}/10 · ${m.Votes.toLocaleString('en-IN')} votes`,
      Synopsis: m.Synopsis,
      CastText: `Cast: ${m.CastText}`,
    }]];
  },

  MobileCodeSample_CQ_Show_Dates_sp({ MovieID }) {
    refresh();
    const today = ymd(now());
    const tomorrow = ymd(addMin(now(), 24 * 60));
    const days = [...new Set(state.shows.filter((s) => s.MovieID === Number(MovieID) && open(s)).sort((a, b) => a.StartsAt - b.StartsAt).map((s) => ymd(s.StartsAt)))];
    return [
      days.map((d) => {
        const date = new Date(`${d}T00:00:00`);
        return { ShowDate: d, DateText: d === today ? `Today, ${ddMMM(date)}` : d === tomorrow ? `Tomorrow, ${ddMMM(date)}` : dayLong(date) };
      }),
    ];
  },

  MobileCodeSample_CQ_Show_List_sp({ MovieID, ShowDate }) {
    expire();
    const upcoming = state.shows.filter((s) => s.MovieID === Number(MovieID) && open(s)).sort((a, b) => a.StartsAt - b.StartsAt);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(ShowDate ?? '')) ? ShowDate : upcoming[0] && ymd(upcoming[0].StartsAt);
    return [
      upcoming
        .filter((s) => ymd(s.StartsAt) === day)
        .map((s) => {
          const sc = screen(s.ScreenID);
          const layout = state.seats.filter((x) => x.ScreenID === s.ScreenID);
          const free = layout.filter((x) => !x.IsBlocked && !activeSeat(s.ShowID, x.SeatCode)).length;
          return {
            ShowID: s.ShowID,
            TimeText: time12(s.StartsAt),
            TheatreText: `${sc.TheatreName} · ${sc.ScreenName} · ${sc.Feature}`,
            PriceText: `Recliner ₹${whole(s.PriceRecliner)} · Gold ₹${whole(s.PriceGold)} · Silver ₹${whole(s.PriceSilver)}`,
            AvailText: free === 0 ? 'Sold out' : free * 100 < layout.length * 30 ? `Filling fast · ${free} left` : `Available · ${free} seats`,
          };
        }),
    ];
  },

  MobileCodeSample_CQ_Show_Get_sp({ ShowID }) {
    const s = show(ShowID);
    if (!s) return [[]];
    const m = movie(s.MovieID);
    const sc = screen(s.ScreenID);
    return [[{ ShowID: s.ShowID, Title: m.Title, ShowText: `${dayLong(s.StartsAt)} · ${time12(s.StartsAt)} · ${m.Language} · ${m.Certificate}`, TheatreText: `${sc.TheatreName} · ${sc.ScreenName} · ${sc.Feature}`, MaxSeats: MAX_SEATS }]];
  },

  MobileCodeSample_CQ_Show_Seats_sp({ ShowID, UserID }) {
    const CustomerID = customerOf(UserID);
    expire();
    const s = show(ShowID);
    if (!s) return [[]];
    return [
      state.seats
        .filter((x) => x.ScreenID === s.ScreenID)
        .sort((a, b) => a.SortNo - b.SortNo)
        .map((x) => {
          const taken = activeSeat(s.ShowID, x.SeatCode);
          const mine = taken && state.bookings.some((b) => b.BookingID === taken.BookingID && b.Status === 'Held' && b.CustomerID === Number(CustomerID));
          return { SeatCode: x.SeatCode, RowLabel: x.RowLabel, SeatNo: x.SeatNo, Status: x.IsBlocked ? 'Blocked' : taken && !mine ? 'Booked' : 'Available', SeatClass: x.SeatClass, Price: priceOf(s, x.SeatClass) };
        }),
    ];
  },

  MobileCodeSample_CQ_Booking_Hold_sp({ ShowID, UserID, DeviceID, SeatCodes }) {
    const CustomerID = customerOf(UserID);
    const fail = (text) => msg(1, text, { BookingID: null });
    const wanted = [...new Set(String(SeatCodes ?? '').split(',').map((x) => x.trim().slice(0, 6)).filter(Boolean))];
    const s = show(ShowID);
    if (!state.customers.some((c) => c.CustomerID === Number(CustomerID))) return fail('Sign in again to book tickets.');
    if (!s) return fail('This show is no longer available.');
    if (!open(s)) return fail('Booking for this show has closed. Pick a later show.');
    if (wanted.length === 0) return fail('Select at least one seat.');
    if (wanted.length > MAX_SEATS) return fail(`You can book up to ${MAX_SEATS} seats at a time.`);
    const layout = state.seats.filter((x) => x.ScreenID === s.ScreenID);
    const unknown = wanted.find((c) => !layout.some((x) => x.SeatCode === c));
    if (unknown) return fail(`Seat ${unknown} is not on this screen.`);
    const blocked = wanted.find((c) => layout.find((x) => x.SeatCode === c).IsBlocked);
    if (blocked) return fail(`Seat ${blocked} cannot be booked.`);
    expire();
    // A new choice replaces this customer's earlier unpaid hold for the same show.
    state.bookings
      .filter((b) => b.ShowID === s.ShowID && b.CustomerID === Number(CustomerID) && b.Status === 'Held')
      .forEach((b) => {
        b.Status = 'Expired';
        seatsOf(b.BookingID).forEach((x) => (x.IsActive = false));
      });
    const taken = wanted.filter((c) => activeSeat(s.ShowID, c));
    if (taken.length) return fail(`Seat ${taken.join(', ')} was just booked by someone else. Pick another seat.`);
    const priced = wanted.map((c) => ({ SeatCode: c, Price: priceOf(s, layout.find((x) => x.SeatCode === c).SeatClass) }));
    const tickets = priced.reduce((t, x) => t + x.Price, 0);
    const fee = FEE_PER_TICKET * wanted.length;
    const tax = Math.round(fee * GST * 100) / 100;
    const b = { BookingID: state.nextBooking++, BookingCode: null, ShowID: s.ShowID, CustomerID: Number(CustomerID), DeviceID: DeviceID || null, Status: 'Held', SeatCount: wanted.length, TicketAmount: tickets, FeeAmount: fee, TaxAmount: tax, TotalAmount: tickets + fee + tax, PaymentMode: null, HoldUntil: addMin(now(), HOLD_MINUTES), ConfirmedOn: null, CancelledOn: null };
    state.bookings.push(b);
    priced.forEach((x) => state.bookingSeats.push({ BookingID: b.BookingID, ShowID: s.ShowID, SeatCode: x.SeatCode, Price: x.Price, IsActive: true }));
    return msg(0, `Seats held for ${HOLD_MINUTES} minutes. Complete the payment to confirm.`, { BookingID: b.BookingID });
  },

  MobileCodeSample_CQ_Booking_Summary_sp({ BookingID, UserID }) {
    const CustomerID = customerOf(UserID);
    expire();
    const b = state.bookings.find((x) => x.BookingID === Number(BookingID) && x.CustomerID === Number(CustomerID));
    if (!b) return [[]];
    const s = show(b.ShowID);
    const sc = screen(s.ScreenID);
    const layout = state.seats.filter((x) => x.ScreenID === s.ScreenID);
    const byClass = {};
    seatsOf(b.BookingID)
      .map((x) => layout.find((l) => l.SeatCode === x.SeatCode))
      .sort((a, c) => a.SortNo - c.SortNo)
      .forEach((x) => (byClass[x.SeatClass] = [...(byClass[x.SeatClass] || []), x.SeatCode]));
    return [[{
      BookingID: b.BookingID,
      Title: movie(s.MovieID).Title,
      ShowText: `${dayLong(s.StartsAt)} · ${time12(s.StartsAt)}`,
      TheatreText: `${sc.TheatreName} · ${sc.ScreenName}`,
      SeatsText: Object.entries(byClass).map(([k, v]) => `${k}: ${v.join(', ')}`).join('  |  '),
      TicketCountText: `${b.SeatCount} ${b.SeatCount === 1 ? 'ticket' : 'tickets'}`,
      TicketAmountText: money(b.TicketAmount),
      FeeText: money(b.FeeAmount),
      TaxText: money(b.TaxAmount),
      TotalText: money(b.TotalAmount),
      HoldText: b.Status === 'Held' ? `Seats held until ${time12(b.HoldUntil)}. Pay before then to confirm.` : b.Status === 'Expired' ? 'Your seat hold expired. Go back and select seats again.' : `This booking is ${b.Status.toLowerCase()}.`,
      PayText: `Pay ${money(b.TotalAmount)}`,
      CanPay: b.Status === 'Held',
    }]];
  },

  MobileCodeSample_CQ_Booking_Confirm_sp({ BookingID, UserID, PaymentMode }) {
    const CustomerID = customerOf(UserID);
    expire();
    const b = state.bookings.find((x) => x.BookingID === Number(BookingID) && x.CustomerID === Number(CustomerID));
    const fail = (text) => msg(1, text, { BookingID: null, BookingCode: null });
    if (!b) return fail('Booking not found.');
    if (!['UPI', 'CARD', 'COUNTER'].includes(String(PaymentMode ?? ''))) return fail('Choose a payment method.');
    if (b.Status === 'Expired') return fail('Your seat hold expired. Go back and select seats again.');
    if (b.Status === 'Confirmed') return fail('This booking is already confirmed.');
    if (b.Status !== 'Held') return fail('This booking cannot be paid.');
    b.Status = 'Confirmed';
    b.PaymentMode = PaymentMode;
    b.ConfirmedOn = now();
    b.BookingCode = `CQ${String(b.BookingID).padStart(6, '0')}`;
    return msg(0, 'Booking confirmed. Enjoy the show!', { BookingID: b.BookingID, BookingCode: b.BookingCode });
  },

  MobileCodeSample_CQ_Booking_Get_sp({ BookingID, UserID }) {
    const CustomerID = customerOf(UserID);
    const b = state.bookings.find((x) => x.BookingID === Number(BookingID) && x.CustomerID === Number(CustomerID) && ['Confirmed', 'Cancelled'].includes(x.Status));
    if (!b) return [[]];
    const s = show(b.ShowID);
    const sc = screen(s.ScreenID);
    const upcoming = s.StartsAt > now();
    const cancellable = b.Status === 'Confirmed' && s.StartsAt > addMin(now(), 120);
    const pay = { UPI: 'UPI', CARD: 'Card', COUNTER: 'Pay at counter' }[b.PaymentMode];
    return [[{
      BookingID: b.BookingID,
      BookingCode: b.BookingCode || '',
      Title: movie(s.MovieID).Title,
      ShowText: `${dayLong(s.StartsAt)} ${s.StartsAt.getFullYear()} · ${time12(s.StartsAt)}`,
      TheatreText: `${sc.TheatreName} · ${sc.ScreenName} · ${sc.Feature}`,
      SeatsText: codes(b.BookingID),
      AmountText: `${money(b.TotalAmount)}${pay ? ` · ${pay}` : ''}`,
      StatusText: b.Status === 'Confirmed' && !upcoming ? 'Watched' : b.Status,
      QrValue: `CINEQUICK|${b.BookingCode || ''}|${s.ShowID}|${codes(b.BookingID, ',')}`,
      ShowCancel: cancellable,
      ShowQr: b.Status === 'Confirmed' && upcoming,
      NoteText:
        b.Status === 'Cancelled'
          ? `Cancelled on ${ddMMM(b.CancelledOn)}, ${time12(b.CancelledOn)}. Ticket amount refunded (demo).`
          : cancellable
            ? 'You can cancel up to 2 hours before the show. Convenience fee is not refunded.'
            : b.Status === 'Confirmed' && upcoming
              ? 'Show this QR code at the entrance.'
              : '',
    }]];
  },

  MobileCodeSample_CQ_Booking_Cancel_sp({ BookingID, UserID }) {
    const CustomerID = customerOf(UserID);
    const b = state.bookings.find((x) => x.BookingID === Number(BookingID) && x.CustomerID === Number(CustomerID));
    if (!b) return msg(1, 'Booking not found.');
    if (b.Status === 'Cancelled') return msg(1, 'This booking is already cancelled.');
    if (b.Status !== 'Confirmed') return msg(1, 'Only confirmed bookings can be cancelled.');
    if (show(b.ShowID).StartsAt <= addMin(now(), 120)) return msg(1, 'Cancellation closes 2 hours before the show.');
    b.Status = 'Cancelled';
    b.CancelledOn = now();
    seatsOf(b.BookingID).forEach((x) => (x.IsActive = false));
    return msg(0, `Booking cancelled. ${money(b.TicketAmount)} will be refunded (demo).`);
  },

  MobileCodeSample_CQ_Booking_List_sp({ UserID }) {
    const CustomerID = customerOf(UserID);
    const list = state.bookings.filter((b) => b.CustomerID === Number(CustomerID) && ['Confirmed', 'Cancelled'].includes(b.Status));
    const upcoming = (b) => b.Status === 'Confirmed' && show(b.ShowID).StartsAt >= now();
    return [
      list
        .sort((a, b) => {
          if (upcoming(a) !== upcoming(b)) return upcoming(a) ? -1 : 1;
          const d = show(a.ShowID).StartsAt - show(b.ShowID).StartsAt;
          return upcoming(a) ? d : -d; // upcoming: soonest first; others: latest first
        })
        .map((b) => {
          const s = show(b.ShowID);
          return {
            BookingID: b.BookingID,
            Title: movie(s.MovieID).Title,
            SubTitle: `${DAYS[s.StartsAt.getDay()]} ${ddMMM(s.StartsAt)}, ${time12(s.StartsAt)} · ${screen(s.ScreenID).ScreenName}`,
            InfoText: `Seats ${codes(b.BookingID)} · ${money(b.TotalAmount)}`,
            StatusText: b.Status === 'Cancelled' ? 'Cancelled' : s.StartsAt < now() ? 'Watched' : 'Upcoming',
          };
        }),
    ];
  },
};

const p = (name, type, maxLength) => ({ name, type, maxLength, precision: 0, scale: 0, isOutput: false });
const ID = [p('UserID', 'nvarchar', 128), p('DeviceID', 'nvarchar', 128)];
const PARAMETERS = {
  MobileCodeSample_CQ_Customer_SignIn_sp: [p('Mobile', 'nvarchar', 15), p('CustomerName', 'nvarchar', 80), p('DeviceID', 'nvarchar', 128)],
  MobileCodeSample_CQ_Home_Get_sp: [...ID],
  MobileCodeSample_CQ_Movie_List_sp: [p('Search', 'nvarchar', 100), ...ID],
  MobileCodeSample_CQ_Movie_Get_sp: [p('MovieID', 'int', 4), ...ID],
  MobileCodeSample_CQ_Show_Dates_sp: [p('MovieID', 'int', 4), ...ID],
  MobileCodeSample_CQ_Show_List_sp: [p('MovieID', 'int', 4), p('ShowDate', 'nvarchar', 10), ...ID],
  MobileCodeSample_CQ_Show_Get_sp: [p('ShowID', 'int', 4), ...ID],
  MobileCodeSample_CQ_Show_Seats_sp: [p('ShowID', 'int', 4), ...ID],
  MobileCodeSample_CQ_Booking_Hold_sp: [p('ShowID', 'int', 4), p('SeatCodes', 'nvarchar', 200), ...ID],
  MobileCodeSample_CQ_Booking_Summary_sp: [p('BookingID', 'int', 4), ...ID],
  MobileCodeSample_CQ_Booking_Confirm_sp: [p('BookingID', 'int', 4), p('PaymentMode', 'nvarchar', 10), ...ID],
  MobileCodeSample_CQ_Booking_Get_sp: [p('BookingID', 'int', 4), ...ID],
  MobileCodeSample_CQ_Booking_Cancel_sp: [p('BookingID', 'int', 4), ...ID],
  MobileCodeSample_CQ_Booking_List_sp: [...ID],
};
const PROCEDURES = Object.keys(procedures);
const set = (rows) => ({ rowCount: rows.length, columns: rows.length ? Object.keys(rows[0]) : [], rows, truncated: false });

reset();

function execute(procedureName, inputs = {}) {
  const fn = procedures[procedureName];
  if (!fn) throw new Error(`Procedure ${procedureName} is not part of the CineQuick mock.`);
  const start = Date.now();
  const recordsets = fn(inputs);
  return { durationMs: Date.now() - start, resultSets: recordsets.map(set), truncated: false, warning: 'Mock data (CineQuick). Kept in memory until the server restarts.' };
}

/** Tests: replace the clock (fn returns a Date); call with no argument to go back to the real time. */
function setClock(fn) {
  clock = fn || (() => new Date());
}

module.exports = { execute, reset, setClock, PROCEDURES, PARAMETERS, state: () => state };
