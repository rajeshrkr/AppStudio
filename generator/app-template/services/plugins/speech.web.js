/** Speak Text in the Studio (Preview): the browser's speech synthesis. */
const RATES = { slow: 0.75, normal: 1, fast: 1.25 };

export async function speak(inputs = {}) {
  const text = String(inputs.text ?? '').trim();
  if (!text || !window.speechSynthesis) return { ok: true };
  const u = new SpeechSynthesisUtterance(text);
  u.lang = inputs.language || 'en-IN';
  u.rate = RATES[inputs.rate] || 1;
  const done = new Promise((resolve) => {
    u.onend = resolve;
    u.onerror = resolve;
  });
  window.speechSynthesis.speak(u);
  if (inputs.wait === true) await done;
  return { ok: true };
}

export async function stop() {
  window.speechSynthesis?.cancel();
  return { ok: true };
}
