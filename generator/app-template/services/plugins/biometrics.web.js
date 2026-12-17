/** Biometric Check in the Studio (Preview): always confirmed (simulated). */
export const status = async () => ({ available: true, enrolled: true, simulated: true });
export const verify = async () => ({ ok: true, simulated: true });
