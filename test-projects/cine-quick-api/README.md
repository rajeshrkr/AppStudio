# CineQuick API: movie booking on REST endpoints

The CineQuick sample (see `../cine-quick`) with **REST endpoints instead of stored procedures**. Same 7 screens, same
theme and booking rules. No SQL connection, no Generic API: every data source calls a project-approved REST endpoint.

| File | Purpose |
|---|---|
| `endpoints.js` | The API contract: 14 endpoints (method, path, kind of reply). Single source of truth. |
| `api/server.js` | Reference API (no dependencies, data in memory, wraps `../cine-quick/mock`). Replace it with your real API. |
| `cineQuickApiDesigns.js` | The screens: built by `../cine-quick/cineQuickDesigns.js` and converted to REST data sources. |
| `setup-cine-quick-api.js` | Creates the project, registers the endpoints and saves the designs through the Studio API. |

## Studio rules the project follows

- Base URL must be **public HTTPS**, no port, no `localhost` or IP address (Studio refuses anything else).
- Paths are fixed: no `{id}` placeholders. GET sends inputs as query parameters, POST as a JSON body.
- A failed HTTP status loses the API's message in Studio, so **actions answer HTTP 200 with `MsgCode` / `MsgDesc`**
  (0 = OK). Screens use Call & check on `$.MsgCode` and show `$.MsgDesc`.
- REST has no app session. Sign In keeps the mobile number in the app variable `customerId`, and every call that needs
  the customer sends it as `CustomerID`.
- Preview for REST runs on **Development** only. Calls that change data (POST) ask for confirmation first.

## Endpoints

| Screen | Call | Reply |
|---|---|---|
| Sign In | `POST /auth/signin` `{Mobile, CustomerName}` | `{MsgCode, MsgDesc, UserID, CustomerName}` |
| Movies | `GET /home?CustomerID` | `{Greeting, CityText, UpcomingText, UpcomingBookingID, ShowUpcoming}` |
| Movies | `GET /movies?Search` | `[{MovieID, Title, SubTitle, InfoText, TagText}]` (empty `Search` = all) |
| Shows | `GET /movie?MovieID` | `{Title, InfoLine, RatingText, Synopsis, CastText}` |
| Shows | `GET /show-dates?MovieID` | `[{ShowDate, DateText}]` |
| Shows | `GET /shows?MovieID&ShowDate` | `[{ShowID, TimeText, TheatreText, PriceText, AvailText}]` |
| Seats | `GET /show?ShowID` | `{Title, ShowText, TheatreText}` |
| Seats | `GET /show-seats?ShowID&CustomerID` | `[{SeatCode, RowLabel, SeatNo, Status, SeatClass, Price}]` |
| Seats | `POST /bookings/hold` `{ShowID, SeatCodes, CustomerID}` | `{MsgCode, MsgDesc, BookingID}` |
| Summary | `GET /booking-summary?BookingID&CustomerID` | bill fields (`TicketAmountText`, `FeeText`, `TaxText`, `TotalText`, `HoldText`, `CanPay`, ...) |
| Summary | `POST /bookings/confirm` `{BookingID, PaymentMode, CustomerID}` | `{MsgCode, MsgDesc, BookingID, BookingCode}` |
| Ticket | `GET /booking?BookingID&CustomerID` | ticket fields (`StatusText`, `SeatsText`, `QrValue`, `ShowCancel`, ...) |
| Ticket | `POST /bookings/cancel` `{BookingID, CustomerID}` | `{MsgCode, MsgDesc}` |
| My Bookings | `GET /bookings?CustomerID` | `[{BookingID, Title, SubTitle, InfoText, StatusText}]` |

Lists are JSON arrays, records are objects. Any API that returns these names works: to use your own API, keep the
field names or change the output paths in the Screen Designer.

## Run

1. Start the reference API and put it behind HTTPS on a public host name:
   `PORT=8080 API_TOKEN=change-me node test-projects/cine-quick-api/api/server.js`
   (`curl localhost:8080/movies` checks it; `API_TOKEN` is optional).
2. Create the project in a running Studio:
   `API_BASE_URL=https://your-host/cinequick API_TOKEN=change-me node test-projects/cine-quick-api/setup-cine-quick-api.js`
3. Open the project, **Preview** (Development), sign in with `9876543210`.

Using your real API instead: skip step 1, point `API_BASE_URL` at it, and change the endpoint paths in
Project > REST API Endpoints and the data source outputs where your field names differ.

## Checked here

- All 7 designs pass `validateDesign`.
- The reference API: sign-in, movies, dates, shows, hold, confirm and home return the expected data over HTTP.
- **Not run:** the setup script against a live Studio, or Preview against a public HTTPS host.
