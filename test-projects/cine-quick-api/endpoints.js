'use strict';
/**
 * The CineQuick REST API contract: one row per endpoint. Shared by the reference API (api/server.js), the screen
 * designs and the setup script, so the three can never disagree.
 *
 * Studio REST rules this contract follows:
 *   - paths are fixed (no {id} placeholders); ids travel as query parameters (GET) or in the JSON body (POST)
 *   - replies are JSON; an action (POST) always answers HTTP 200 with { MsgCode, MsgDesc, ... } so the app can show
 *     the business message ("Seat G3 was just booked by someone else.")
 *   - lists reply with a JSON array; single records reply with a JSON object
 *   - CustomerID (the mobile number returned by sign-in) identifies the customer on every call that needs it
 *
 * proc: the CineQuick mock procedure behind the endpoint (the reference API only).
 */
const SP = require('../cine-quick/cineQuickDesigns').SP;

const ENDPOINTS = [
  { key: 'signIn', name: 'CQ Sign in', method: 'POST', path: '/auth/signin', proc: SP.signIn, reply: 'object', identity: false },
  { key: 'home', name: 'CQ Home', method: 'GET', path: '/home', proc: SP.home, reply: 'object', identity: true },
  { key: 'movies', name: 'CQ Movies', method: 'GET', path: '/movies', proc: SP.movies, reply: 'list', identity: false },
  { key: 'movie', name: 'CQ Movie', method: 'GET', path: '/movie', proc: SP.movie, reply: 'object', identity: false },
  { key: 'dates', name: 'CQ Show dates', method: 'GET', path: '/show-dates', proc: SP.dates, reply: 'list', identity: false },
  { key: 'shows', name: 'CQ Shows', method: 'GET', path: '/shows', proc: SP.shows, reply: 'list', identity: false },
  { key: 'show', name: 'CQ Show', method: 'GET', path: '/show', proc: SP.show, reply: 'object', identity: false },
  { key: 'seats', name: 'CQ Show seats', method: 'GET', path: '/show-seats', proc: SP.seats, reply: 'list', identity: true },
  { key: 'hold', name: 'CQ Hold seats', method: 'POST', path: '/bookings/hold', proc: SP.hold, reply: 'object', identity: true },
  { key: 'summary', name: 'CQ Booking summary', method: 'GET', path: '/booking-summary', proc: SP.summary, reply: 'object', identity: true },
  { key: 'confirm', name: 'CQ Confirm booking', method: 'POST', path: '/bookings/confirm', proc: SP.confirm, reply: 'object', identity: true },
  { key: 'booking', name: 'CQ Booking', method: 'GET', path: '/booking', proc: SP.booking, reply: 'object', identity: true },
  { key: 'cancel', name: 'CQ Cancel booking', method: 'POST', path: '/bookings/cancel', proc: SP.cancel, reply: 'object', identity: true },
  { key: 'bookings', name: 'CQ My bookings', method: 'GET', path: '/bookings', proc: SP.bookings, reply: 'list', identity: true },
];

const BY_PROC = Object.fromEntries(ENDPOINTS.map((e) => [e.proc, e]));

module.exports = { ENDPOINTS, BY_PROC };
