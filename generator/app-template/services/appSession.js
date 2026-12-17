import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * App sign-in on the device (Increment 90).
 * - Device ID: created once per installation and kept in secure storage (re-installing the app gives a new one).
 *   It is sent with the login; the server ties the session to it.
 * - Session token: returned by the server after the company login said OK; kept in secure storage and sent with
 *   every call (X-App-Session). The server fills @UserID / @DeviceID from it: the app never sends them itself.
 * - When the server ends the session (expired, signed out, device blocked) listeners are told, so the app returns
 *   to the login screen.
 */
const TOKEN_KEY = 'rnlcs_session_token';
const DEVICE_KEY = 'rnlcs_device_id';
let token = null;
let tokenLoaded = false;
let deviceId = null;
const listeners = new Set();

function newId() {
  const hex = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${Platform.OS}-${Date.now().toString(36)}-${hex(8)}-${hex(12)}`;
}

/** This installation's device ID (created on first use). */
export async function getDeviceId() {
  if (deviceId) return deviceId;
  try {
    deviceId = await SecureStore.getItemAsync(DEVICE_KEY);
  } catch {
    deviceId = null;
  }
  if (!deviceId) {
    deviceId = newId();
    try {
      await SecureStore.setItemAsync(DEVICE_KEY, deviceId);
    } catch {
      /* kept for this run only */
    }
  }
  return deviceId;
}

export async function getSessionToken() {
  if (!tokenLoaded) {
    try {
      token = await SecureStore.getItemAsync(TOKEN_KEY);
    } catch {
      token = null;
    }
    tokenLoaded = true;
  }
  return token;
}

export async function setSessionToken(value) {
  token = value || null;
  tokenLoaded = true;
  try {
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    /* in memory for this run */
  }
}

/** Called when the server says the session is over: forget it and tell the app (back to the login screen). */
export async function endSession(message) {
  await setSessionToken(null);
  listeners.forEach((fn) => {
    try {
      fn(message);
    } catch {
      /* a listener must not stop the others */
    }
  });
}

/** Subscribe to "session ended"; returns the unsubscribe function. */
export function onSessionEnded(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Server error codes that mean "sign in again". */
export const SESSION_ENDED_CODES = ['APP_SESSION_REQUIRED', 'APP_SESSION_INVALID', 'APP_SESSION_EXPIRED', 'APP_SESSION_SIGNED_OUT', 'APP_DEVICE_BLOCKED'];
