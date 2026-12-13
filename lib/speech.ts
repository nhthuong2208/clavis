/** Speaks Chinese text with the browser's zh-CN voice (Web Speech API). No-op if unsupported. */
export function speak(text: string, rate = 0.9, lang = "zh-CN") {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = rate;
  const voice = synth.getVoices().find((v) => v.lang.replace("_", "-").toLowerCase().startsWith(lang.toLowerCase()));
  if (voice) utterance.voice = voice;
  synth.speak(utterance);
}
