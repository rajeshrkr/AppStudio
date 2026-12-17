/**
 * Stand-in for expo-constants when the app-template React Native source runs inside the Studio
 * (designer canvas and browser preview). The Studio never calls the app's API client directly:
 * preview data and uploads go through the Studio server (features/preview).
 */
const Constants = { expoConfig: { extra: {} } };
export default Constants;
