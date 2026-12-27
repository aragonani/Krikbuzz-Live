"use client";
import { useEffect, useRef, useState } from "react";

type Recognition = {
  lang: string;
  start(): void;
  abort(): void;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export default function VoiceQuestion({
  onText,
  disabled,
}: {
  onText: (text: string) => void;
  disabled: boolean;
}) {
  const current = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(
    () => () => {
      const mic = current.current;
      current.current = null;
      mic?.abort();
    },
    [],
  );
  function listen() {
    if (current.current) {
      current.current.abort();
      return;
    }
    const browser = window as SpeechWindow;
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Speech)
      return setStatus("Voice input isn’t available in this browser. Type your question below.");
    try {
      const mic = new Speech();
      current.current = mic;
      mic.lang = "en-IN";
      mic.onresult = (event) => {
        if (current.current !== mic) return;
        const text = event.results[0][0].transcript.trim();
        if (text.length > 300) return setStatus("Try a shorter question.");
        onText(text);
        setStatus("Review your question and press Ask.");
      };
      mic.onerror = (event) => {
        if (current.current === mic)
          setStatus(
            event.error === "not-allowed"
              ? "Microphone permission denied. Type your question below."
              : "Voice input stopped. Try again or type below.",
          );
      };
      mic.onend = () => {
        if (current.current === mic) {
          current.current = null;
          setListening(false);
        }
      };
      mic.start();
      setStatus("");
      setListening(true);
    } catch {
      current.current = null;
      setStatus("Couldn’t start voice input. Type your question below.");
    }
  }
  return (
    <>
      <button
        type="button"
        disabled={disabled && !listening}
        aria-pressed={listening}
        onClick={listen}
      >
        {listening ? "Stop listening" : "Use microphone"}
      </button>
      <span role="status">{listening ? "Listening…" : status}</span>
    </>
  );
}
