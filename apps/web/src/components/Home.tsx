import React, { useEffect, useRef, useState } from 'react';
import { Bell, Maximize2, Pause, Play } from 'lucide-react';
import { TAUGHT } from '../examples';
import replay from '../replay.json';
import { Grille, GrilleHandle } from './Grille';
import { LargeReply } from './QuickRepliesDrawer';

// A real run, recorded by scripts/record_home_demo.py: when each update came, its settled words, its open words, and
// whether the sentence was finished. tests/examples.test.ts checks that it holds the moments picked here.
const EVENTS = replay.events as [number, string, string, boolean][];
const LEVELS = [...replay.levels].map((digit) => Number(digit) / 9); // loudness, ten a second
const START = 11.3; // seconds; "I will do it." has just been said
const END = 25.6; // a moment after "more tea?"
const REPLAY = EVENTS.filter(([t]) => t >= START && t < END);
const FIRST_SHOWN = REPLAY.findIndex(([, , open]) => open === 'on Thursday?');
const CORRECTION = EVENTS.filter(([t]) => t > 12 && t < 15);
const MISTAKE = CORRECTION.findIndex(([, , open]) => open.includes('clip'));

/** Plays the run in a loop. Returns the update to show; the grille is driven directly. */
function useReplay(grille: React.RefObject<GrilleHandle>) {
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [index, setIndex] = useState(FIRST_SHOWN);
  const tenths = useRef(Math.round(REPLAY[FIRST_SHOWN][0] * 10));

  useEffect(() => {
    LEVELS.slice(tenths.current - 60, tenths.current).forEach((level) => grille.current?.push(level));
  }, [grille]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      tenths.current = tenths.current < END * 10 ? tenths.current + 1 : START * 10;
      grille.current?.push(LEVELS[tenths.current]);
      const next = REPLAY.findIndex(([t]) => t * 10 > tenths.current);
      setIndex(Math.max(0, (next === -1 ? REPLAY.length : next) - 1));
    }, 100);
    return () => clearInterval(timer);
  }, [playing, grille]);

  return { index, playing, setPlaying };
}

const Caption: React.FC<{ settled: string; open: string }> = ({ settled, open }) => (
  <>
    {settled} <span className="text-unsettled">{open}</span>
  </>
);

const Knob: React.FC<{ onClick: () => void; className: string }> = ({ onClick, className }) => (
  <button onClick={onClick} className={`knob ${className}`}>
    Start
  </button>
);

const FACTS = [
  ['Sound', 'Never saved'],
  ['Captions', 'Kept on this computer, erased after 7 days'],
  ['Internet', 'Needed once, to download the speech model'],
  ['Account', 'None'],
];

const LIMITS = [
  ['Two people at once.', 'It follows one voice at a time.'],
  ['Telling voices apart.', 'It tries, and often gets it wrong.'],
  ['A real, loud dinner.', 'So far it has only been tested with computer voices.'],
  ['Every medicine.', 'It has written “a tour of Estadon” for Atorvastatin.'],
  ['Instant words.', 'The first ones take about a second.'],
];

const HEADING = 'text-balance text-5xl font-bold leading-[0.98] tracking-[-0.015em] sm:text-7xl';
const SECTION = 'px-5 py-20 sm:px-16 sm:py-32';
const TEXT = 'max-w-[34rem] text-pretty text-xl leading-relaxed text-soft';

export const Home: React.FC<{ onStart: () => void }> = ({ onStart }) => {
  const grille = useRef<GrilleHandle>(null);
  const { index, playing, setPlaying } = useReplay(grille);
  const [, settled, open] = REPLAY[index];
  const previous = REPLAY.slice(0, index).filter(([, , , done]) => done).pop();

  const [moment, setMoment] = useState(MISTAKE);
  const [time, sure, unsure] = CORRECTION[moment];
  const elapsed = (time - CORRECTION[0][0]).toFixed(1);

  const [taught, setTaught] = useState(false);
  const [reply, setReply] = useState<string | null>(null);

  return (
    <div className="overflow-x-clip">
      <div className="on-lacquer flex min-h-dvh flex-col shadow-[inset_0_3px_0_#ffb59c]">
        <header className="flex items-center gap-2 px-5 pt-3 sm:gap-4 sm:px-16 sm:pt-6">
          <span className="mr-auto font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Hearth</span>
          <nav aria-label="Page" className="-mr-3 flex sm:-mr-5">
            <a href="#how" className="btn btn-plain max-sm:hidden">
              How it works
            </a>
            <a href="#privacy" className="btn btn-plain max-sm:px-3">
              Privacy
            </a>
            <a href="https://github.com/satyamshh967/hearth" className="btn btn-plain max-sm:px-3">
              GitHub
            </a>
          </nav>
        </header>

        <div className="relative flex flex-1 flex-col justify-center gap-4 px-5 py-4 sm:gap-6 sm:px-16 sm:py-6">
          <Grille
            ref={grille}
            pitch={innerWidth < 640 ? 11 : 23}
            className="h-14 w-full [mask-image:linear-gradient(to_right,transparent,black_25%)] max-lg:order-last sm:h-48 lg:absolute lg:inset-y-0 lg:right-0 lg:h-full lg:w-[46%]"
          />
          <h1 className="relative text-[2.9rem] font-bold leading-none tracking-[-0.025em] sm:text-[clamp(4rem,6vw,6rem)]">
            Talk goes in.
            <br />
            Words come out.
          </h1>
          <p className="relative max-w-[34rem] text-balance text-lg leading-snug sm:text-[1.4rem] lg:max-xl:max-w-[29rem]">
            Live captions for people who are hard of hearing. Big enough to read from your seat, and made on your own computer.
          </p>
        </div>

        <div className="window mx-3 mb-3 grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-2 p-6 [view-transition-name:window] sm:mx-10 sm:mb-10 sm:p-11">
          <div
            role="img"
            aria-label="Example: captions appearing while two people talk about dinner"
            className="min-w-0 max-sm:col-span-2"
          >
            <p className="h-9 truncate text-xl text-soft sm:h-12 sm:text-3xl">{previous?.[1]}</p>
            <p className="min-h-[3.42em] text-[2rem] font-semibold leading-[1.14] tracking-tight sm:text-[clamp(2.75rem,4.9vw,4.6rem)] lg:min-h-[2.28em]">
              <Caption settled={settled} open={open} />
            </p>
          </div>
          <div className="flex items-center gap-1 text-base leading-snug text-soft sm:col-start-1 sm:row-start-2">
            <button
              onClick={() => setPlaying(!playing)}
              aria-label={playing ? 'Pause the example' : 'Play the example'}
              className="btn btn-plain btn-icon -ml-3"
            >
              {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
            </button>
            An example, not live: a real run with two computer voices.
          </div>
          <Knob
            onClick={onStart}
            className="h-28 w-28 text-[1.75rem] [view-transition-name:knob] sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:h-[13.5rem] sm:w-[13.5rem] sm:text-[2.6rem]"
          />
        </div>
      </div>

      <main>
        <section id="how" className={`on-enamel ${SECTION}`}>
          <div className="flex flex-wrap items-end justify-between gap-8">
            <h2 className={`${HEADING} max-w-[12ch]`}>It guesses, then corrects itself</h2>
            <p className={TEXT}>
              Hearth doesn’t wait for the end of the sentence. White words are settled, grey ones can still change. Slide the
              knob and watch a clip become a clinic.
            </p>
          </div>
          <div className="window mt-12 p-6 sm:mt-16 sm:p-12">
            <p className="min-h-[3.4em] text-4xl font-semibold leading-[1.12] tracking-tight sm:min-h-[2.3em] sm:text-[clamp(3rem,5.2vw,5.2rem)]">
              <Caption settled={sure} open={unsure} />
            </p>
            <input
              type="range"
              min={0}
              max={CORRECTION.length - 1}
              value={moment}
              onChange={(e) => setMoment(Number(e.target.value))}
              aria-label="Moment in the sentence"
              aria-valuetext={`${elapsed} seconds: ${sure} ${unsure}`}
              className="dial mt-8"
            />
            <div
              aria-hidden
              className="mt-3 flex justify-between gap-4 font-display text-base font-semibold text-soft sm:text-xl"
            >
              <span>First guess</span>
              <span className={`tabular-nums text-fg ${moment === 0 ? 'invisible' : ''}`}>{elapsed} seconds later</span>
              <span>Finished</span>
            </div>
          </div>
        </section>

        <section className={`on-glass ${SECTION} grid gap-14 lg:grid-cols-[2fr_3fr] lg:items-center`}>
          <div>
            <h2 className={HEADING}>It lights up when they mean you</h2>
            <p className={`${TEXT} mt-6`}>
              Hearth watches for the words people call you by, like “hey”, “listen” or “Grandpa”. You choose which in Settings.
              Questions get three short answers: tap one to hold it up large, or have it said aloud. Here the answers are in Hindi. Try it.
            </p>
          </div>
          <div>
            <div className="on-lamp rounded-3xl p-6 sm:p-9">
              <p className="flex items-center gap-2 text-xl font-semibold">
                <Bell className="h-6 w-6" />
                Said to you
              </p>
              <p className="mt-2 text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
                {EVENTS.find(([, text, , finished]) => finished && text.startsWith('Grandpa'))![1]}
              </p>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {replay.replies.map(({ label, text }) => (
                <button
                  key={text}
                  onClick={() => setReply(text)}
                  className="btn btn-key justify-between gap-3 px-5 py-4 text-left sm:flex-col sm:items-start"
                >
                  <span>
                    <span className="block text-base font-normal text-[#5f524c]">{label}</span>
                    <span className="block text-lg leading-snug">{text}</span>
                  </span>
                  <Maximize2 className="h-5 w-5 shrink-0 text-[#5f524c]" aria-hidden />
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className={`on-lamp ${SECTION}`}>
          <h2 className={`${HEADING} max-w-[14ch]`}>Teach it the words of your house</h2>
          <p className={`${TEXT} mt-6`}>
            Add names, dishes and medicines, and Hearth listens for them. In these three test recordings it made the difference.
          </p>
          <div role="group" aria-label="Show the captions" className="mt-12 flex flex-wrap gap-3">
            {[false, true].map((on) => (
              <button
                key={String(on)}
                aria-pressed={taught === on}
                onClick={() => setTaught(on)}
                className={`btn min-h-14 px-7 text-lg leading-tight max-sm:flex-1 max-sm:px-3 max-sm:py-3 ${taught === on ? 'bg-ink text-white' : 'btn-key'}`}
              >
                <span>
                  {on ? 'With' : 'Without'} <br className="sm:hidden" />
                  your words
                </span>
              </button>
            ))}
          </div>
          <ul className="mt-10 space-y-6 text-3xl font-medium leading-tight tracking-tight sm:text-5xl sm:leading-[1.15]">
            {TAUGHT.map((sentence, i) => (
              <li key={i}>
                {sentence.map((part, k) =>
                  typeof part === 'string' ? (
                    part
                  ) : (
                    <strong
                      key={k}
                      className={`font-bold ${taught ? '' : 'underline decoration-dotted decoration-[3px] underline-offset-[0.16em]'}`}
                    >
                      {part[taught ? 1 : 0]}
                    </strong>
                  )
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className={`on-lacquer ${SECTION}`}>
          <h2 className={`${HEADING} mx-auto max-w-[13ch] text-center`}>Lay it between you</h2>
          <div
            role="img"
            aria-label="The Face to Face screen: the same sentence twice, one of them upside down for the person opposite"
            className="window mx-auto mt-12 max-w-5xl overflow-hidden text-balance text-center text-3xl font-semibold leading-tight sm:text-5xl"
          >
            <p className="rotate-180 bg-[#2e231e] px-6 py-14 sm:py-20">Can someone set the table, please?</p>
            <p className="px-6 py-14 sm:py-20">Can someone set the table, please?</p>
          </div>
          <p className={`${TEXT} mx-auto mt-10 text-center`}>
            In Face to Face, everyone reads the right way up. Hearth can also turn foreign speech into English captions, or show
            text only and never make a sound.
          </p>
        </section>

        <section id="privacy" className={`on-glass ${SECTION}`}>
          <h2 className={`${HEADING} max-w-[15ch] sm:text-8xl`}>What’s said at home stays at home</h2>
          <dl className="mt-14 text-2xl sm:mt-20 sm:text-4xl">
            {FACTS.map(([term, fact]) => (
              <div key={term} className="grid items-baseline gap-x-8 py-4 sm:grid-cols-[1fr_2fr] sm:py-5">
                <dt className="text-soft">{term}</dt>
                <dd className="font-semibold leading-snug">{fact}</dd>
              </div>
            ))}
          </dl>
          <p className={`${TEXT} mt-10`}>
            Read-aloud buttons use your browser’s own voices. Some browsers offer online voices, which receive the text you
            have read aloud.
          </p>
        </section>

        <section className={`on-enamel ${SECTION} grid gap-14 lg:grid-cols-[2fr_3fr]`}>
          <h2 className={HEADING}>What it can’t do yet</h2>
          <ul className="space-y-7 text-2xl leading-snug sm:text-3xl">
            {LIMITS.map(([limit, detail]) => (
              <li key={limit}>
                <strong className="block font-bold">{limit}</strong>
                <span className="text-soft">{detail}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={`on-lacquer ${SECTION} flex flex-col items-center gap-10 text-center`}>
          <h2 className={`${HEADING} max-w-[12ch]`}>Pull up a chair</h2>
          <Knob onClick={onStart} className="h-44 w-44 text-4xl sm:h-60 sm:w-60 sm:text-5xl" />
          <p className="max-w-[30rem] text-balance text-xl leading-snug">Your browser will ask for the microphone. Then just talk.</p>
        </section>
      </main>

      <footer className="on-glass flex flex-wrap items-center justify-between gap-4 px-5 py-6 text-base text-soft sm:px-16">
        <span>Hearth is free and open source, under the Apache 2.0 licence.</span>
        <a href="https://github.com/satyamshh967/hearth" className="btn btn-plain -mx-5">
          Source code on GitHub
        </a>
      </footer>

      {reply && <LargeReply text={reply} onClose={() => setReply(null)} />}
    </div>
  );
};
