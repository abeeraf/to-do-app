import { useEffect, useState, type Dispatch } from 'react';
import { toISODate, addDays } from '../dates';
import { clock, deadline, monday } from '../schedule';
import { sky, condition } from '../sky';
import { isScheduled } from '../recurrence';
import type { AppState } from '../types';
import type { Action } from '../store';
import { HabitStrip } from './Habits';

function Weather({ now }: { now: number }) {
  const [place, setPlace] = useState(() => localStorage.getItem('sky-place') || '');
  const [report, setReport] = useState<{ code: number; temperature: number; stamp: number } | null>(null);
  const [error, setError] = useState('');
  function save(value: string) {
    setPlace(value);
    localStorage.setItem('sky-place', value);
    setReport(null);
    setError('');
  }
  useEffect(() => {
    if (!place) return;
    const controller = new AbortController();
    const [latitude, longitude] = place.split(',');
    const key = 'weather:' + place;
    async function refresh() {
      try {
        const cache = JSON.parse(localStorage.getItem(key) || 'null');
        if (cache && Date.now() - cache.stamp < 900000) {
          setReport(cache);
          return;
        }
        const res = await fetch(
          'https://api.open-meteo.com/v1/forecast?latitude=' +
            latitude +
            '&longitude=' +
            longitude +
            '&current=weather_code,temperature_2m',
          { signal: controller.signal },
        );
        if (!res.ok) throw Error();
        const { current } = await res.json();
        const reading = {
          code: current.weather_code,
          temperature: current.temperature_2m,
          stamp: Date.now(),
        };
        localStorage.setItem(key, JSON.stringify(reading));
        setReport(reading);
        setError('');
      } catch {
        if (!controller.signal.aborted) setError('Weather unavailable');
      }
    }
    void refresh();
    const timer = setInterval(refresh, 900000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [place]);
  const [lat, lon] = place.split(',').map(Number);
  const { altitude, morning, phase, lit } = sky(now, lat, lon ?? -new Date(now).getTimezoneOffset() / 4);
  const night = altitude < -6;
  const scene = night
    ? 'night'
    : altitude < 0
      ? 'twilight'
      : altitude < 12
        ? morning
          ? 'dawn'
          : 'sunset'
        : 'daylight';
  const weather = condition(report?.code);
  const rx = Math.abs(1 - 2 * lit) * 48;
  return (
    <details className="sky">
      <summary className={scene + ' ' + weather} aria-label="Sky and weather settings">
        {night ? (
          <svg
            viewBox="0 0 100 100"
            className="moon"
            style={{ transform: 'scaleX(' + (phase > 180 !== lat < 0 ? -1 : 1) + ')' }}
          >
            <path
              d={'M50 2 A48 48 0 0 1 50 98 A' + rx + ' 48 0 0 ' + (lit > 0.5 ? 1 : 0) + ' 50 2'}
              fill="#f7fbff"
            />
          </svg>
        ) : (
          <i
            style={{
              bottom: altitude >= 12 ? Math.min(26, 5 + altitude * 0.25) : Math.max(-49, altitude - 46) + '%',
            }}
          />
        )}
        <span>{report ? report.temperature + '°C' : '☼'}</span>
      </summary>
      <div className="glass location">
        <b>{Math.round(lit * 100)}% moon illumination</b>
        <p>
          {place
            ? 'Coordinates ' + place
            : 'Using approximate local daylight. Set a location for solar times and weather.'}
        </p>
        <p>
          Weather sends rounded coordinates to{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo
          </a>
          . {error}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            save(['lat', 'lon'].map((k) => Number(fd.get(k)).toFixed(2)).join(','));
          }}
        >
          <input type="number" required name="lat" placeholder="Latitude" min="-90" max="90" step="any" />
          <input type="number" required name="lon" placeholder="Longitude" min="-180" max="180" step="any" />
          <button>Use coordinates</button>
        </form>
        <button
          onClick={() =>
            navigator.geolocation?.getCurrentPosition(
              (p) => save(p.coords.latitude.toFixed(2) + ',' + p.coords.longitude.toFixed(2)),
              () => setError('Enter coordinates manually'),
            )
          }
        >
          Use my location
        </button>
        {place && (
          <button
            onClick={() => {
              localStorage.removeItem('weather:' + place);
              save('');
            }}
          >
            Turn off weather
          </button>
        )}
      </div>
    </details>
  );
}

export function Dashboard({
  state,
  dispatch,
  open,
  now,
}: {
  state: AppState;
  dispatch: Dispatch<Action>;
  open: (id: string) => void;
  now: number;
}) {
  const date = toISODate(new Date(now));
  const day = state.tasks.filter((t) => t.due === date);
  const done = day.filter((t) => t.done).length;
  const next = state.tasks.filter((t) => !t.done && t.due).sort((a, b) => deadline(a) - deadline(b))[0];
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday(date), i));
  const counts = days.map(
    (d) => state.tasks.filter((t) => !t.done && (t.start?.slice(0, 10) || t.due) === d).length,
  );
  const minutes = next ? Math.ceil((deadline(next) - now) / 60000) : 0;
  return (
    <div className="dash">
      <div>
        <div className="heading">
          <h1>Today</h1>
          <div
            className="ring"
            style={{
              background:
                'conic-gradient(var(--brand) ' + (done / (day.length || 1)) * 360 + 'deg,var(--border) 0)',
            }}
          >
            <span>
              {done}/{day.length}
            </span>
          </div>
        </div>
        <p>{new Date(now).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      </div>
      <section className="glass deadline">
        <Weather now={now} />
        {next ? (
          <button onClick={() => open(next.id)}>
            <small>{minutes < 0 ? 'Overdue' : 'Next deadline'}</small>
            <strong>
              {next.due !== date && next.due + ' '}
              {next.dueTime ? clock(deadline(next)) : 'End of day'}
            </strong>
            {next.title} · {Math.abs(minutes)} min {minutes < 0 ? 'late' : 'left'}
          </button>
        ) : (
          <p>No pending deadlines</p>
        )}
      </section>
      <section className="glass workload">
        <h2>Weekly workload</h2>
        <div className="bars">
          {days.map((d, i) => (
            <div key={d} title={d + ' · ' + counts[i] + ' open tasks'}>
              <small>{counts[i]}</small>
              <i
                style={{
                  height: (counts[i] * 70) / Math.max(1, ...counts) + '%',
                  backgroundColor: date === d ? 'var(--brand)' : undefined,
                }}
              />
              {'MTWTFSS'[i]}
            </div>
          ))}
        </div>
      </section>
      <section className="glass">
        <h2>Habits</h2>
        {!state.habits.some((h) => isScheduled(h, date)) && <p>No habits scheduled today</p>}
        <HabitStrip habits={state.habits} dispatch={dispatch} />
      </section>
    </div>
  );
}
