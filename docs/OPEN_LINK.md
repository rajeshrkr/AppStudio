# Open link step

Action step **Open link** (group *Navigate & session*): the phone opens its own app for a number, address or link.

| Open | Value | What the phone does |
|---|---|---|
| Phone call | phone number | Dialer with the number (the user presses Call) |
| WhatsApp chat | phone number, optional message, country code (default 91) | WhatsApp chat with the message typed in; a 10-digit number gets the country code |
| SMS | phone number, optional message | SMS app with the message typed in |
| E-mail | address, optional subject and message | Mail app with a new mail |
| Web page | `https://...` (or `http://`) | Browser |
| Map | place or address | Google Maps search |

Every value can be fixed text, a component (e.g. `engineerMobile.value` from a data source), a variable or a formula.
Nothing is sent by the app itself: the user finishes in the opened app. When the phone cannot open it (WhatsApp not
installed, no mail app) the step goes to **On error** with the reason in `error.message`.

Checks (design check and app): the kind, a value is given, web addresses start with https:// or http:// (no
`javascript:` or other schemes), country code 1-4 digits.

**Preview**: web pages, WhatsApp and maps open in a new browser tab; call, SMS and e-mail show what the phone would
open ("On the phone this opens tel:9840012345").

Code: `linkUrl` and the `OpenLink` case in `generator/app-template/services/actions.js`; `openUrl` in
`services/screenHost.js` (React Native `Linking`) and `studio/src/features/preview/runtime/browserScreenHost.js`.
Example: BuildMate Rewards home, *Contact Engineer* call and WhatsApp icons.

## UPI payment

Kind **UPI payment**: *Pay to UPI ID* (e.g. `shop@okhdfc`), optional *Payee name*, *Amount in ₹* (0.01 to 1,00,000;
empty = the user types it) and *Note* (up to 80 characters). The phone offers its UPI apps (GPay, PhonePe, Paytm, BHIM)
with `upi://pay?pa=…&pn=…&am=…&cu=INR&tn=…`. No UPI app → On error ("No UPI app … is installed on this phone").

The app cannot see whether the payment went through; the user pays in the UPI app. Confirm payments on the server
(bank or payment gateway callback) before giving points or goods.
