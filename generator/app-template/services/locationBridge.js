/**
 * Connects the action steps (Start trip, Stop trip, Check location, Save login session's user code) to the location
 * service. The service (services/locationService.js) is generated only when the project's Location & Tracking
 * policy is on; it registers itself here when the app starts. Without it these steps fail with a clear message.
 */
let service = null;

export function registerLocationService(api) {
  service = api;
}

export const locationService = () => service;
