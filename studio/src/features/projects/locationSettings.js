import { applyLocationPermissions } from '@app-template/shared/locationPolicy';

/** Device settings with the permissions the location policy needs (shared rule, also used by the backend at project create). */
export const withLocationPermissions = applyLocationPermissions;

export const REQUIREMENT_OPTIONS = [
  ['none', 'Not required', 'Location is used only where a screen asks for it (Location Capture, Check location step).'],
  ['allScreens', 'All screens', 'Every screen needs location on before it can be used.'],
  ['selectedScreens', 'Selected screens', 'Only screens with "Requires location" on (Screen settings in the designer).'],
];
export const TRACKING_OPTIONS = [
  ['off', 'Off', 'No GPS tracking.'],
  ['always', 'Always', 'From sign-in to sign-out.'],
  ['trip', 'Trip-based', 'Between the Start trip and Stop trip steps (e.g. Start Duty / End Duty buttons).'],
  ['both', 'Both', 'From sign-in to sign-out; points also carry the trip ID while a trip runs.'],
];
