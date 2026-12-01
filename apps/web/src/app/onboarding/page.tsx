'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';

const SLIDES = [
  {
    art: '📅',
    title: 'Add a trial in 20 seconds',
    body: 'Service, end date, what it costs. That is the whole form — quick presets for Netflix, Spotify, Adobe and Amazon Prime.',
  },
  {
    art: '📨',
    title: 'Or just forward the email',
    body: 'Every account gets a private address. Forward the trial confirmation and TrialGuard pulls out the service, the end date and the price.',
  },
  {
    art: '🛡️',
    title: 'We nudge you before the charge',
    body: 'Reminders three days out, one day out, two hours out, and at the end. Cancel with one tap and we stop bothering you.',
  },
];

export default function OnboardingPage() {
  const [index, setIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);

  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, next));
    setIndex(clamped);
    const track = trackRef.current;
    if (track) track.scrollTo({ left: clamped * track.clientWidth, behavior: 'smooth' });
  };

  const onScroll = () => {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const ratio = track.scrollLeft / track.clientWidth;
    const next = Math.round(ratio);
    if (next !== index) setIndex(next);
  };

  const isLast = index === SLIDES.length - 1;

  return (
    <div className="shell shell--plain" style={{ paddingTop: 24 }}>
      <div className="slides" ref={trackRef} onScroll={onScroll}>
        {SLIDES.map((slide) => (
          <div className="slide" key={slide.title}>
            <div className="slide__art" aria-hidden>
              {slide.art}
            </div>
            <h2>{slide.title}</h2>
            <p>{slide.body}</p>
          </div>
        ))}
      </div>

      <div className="dots" aria-hidden>
        {SLIDES.map((_, i) => (
          <span key={i} className={`dot${i === index ? ' dot--active' : ''}`} />
        ))}
      </div>

      <div className="btn-row">
        {index > 0 ? (
          <button type="button" className="btn btn--ghost" onClick={() => goTo(index - 1)}>
            Back
          </button>
        ) : null}
        {isLast ? (
          <Link className="btn" href="/auth">
            Create my account
          </Link>
        ) : (
          <button type="button" className="btn" onClick={() => goTo(index + 1)}>
            Next
          </button>
        )}
      </div>

      <p className="muted center" style={{ marginTop: 18 }}>
        Step {index + 1} of {SLIDES.length}
      </p>
    </div>
  );
}
