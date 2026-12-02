import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GOOGLE_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSctchXmi4M5oOlYtXTt2WuR83dav5rMOFB9wvUyhsEBBZO-6w/formResponse';

const ALLOWED_MONTHS = new Set([
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]);

const ALLOWED_DURATIONS = new Set([
  '0-6 days',
  '7-14 days',
  '15-21 days',
  '22-28 days',
  '29+ days',
]);

const ALLOWED_BUDGETS = new Set([
  '100-150',
  '151-200',
  '201-250',
  '251-300',
  '300-400',
  '400-500',
  '500+',
]);

function parseDateParts(isoDate: unknown): { year: string; month: string; day: string } | null {
  if (typeof isoDate !== 'string') return null;
  const match = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return {
    year: match[1],
    month: String(Number(match[2])),
    day: String(Number(match[3])),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/submit', async (req, res) => {
    try {
      const body = req.body ?? {};
      const flightBooked = body.flightBooked;

      if (flightBooked !== 'Yes' && flightBooked !== 'No') {
        res.status(400).json({ error: 'Please indicate whether you have a flight booked.' });
        return;
      }

      const params = new URLSearchParams();
      params.append('fvv', '1');
      params.append('entry.1771481148', flightBooked);

      if (flightBooked === 'No') {
        const destination = typeof body.destination === 'string' ? body.destination.trim() : '';
        const travelMonth = typeof body.travelMonth === 'string' ? body.travelMonth : '';
        const duration = typeof body.duration === 'string' ? body.duration : '';
        const budget = typeof body.budget === 'string' ? body.budget : '';

        if (!destination) {
          res.status(400).json({ error: 'Please tell us where you want to go.' });
          return;
        }
        if (!ALLOWED_MONTHS.has(travelMonth)) {
          res.status(400).json({ error: 'Please select a valid travel month.' });
          return;
        }
        if (!ALLOWED_DURATIONS.has(duration)) {
          res.status(400).json({ error: 'Please select a valid trip duration.' });
          return;
        }
        if (!ALLOWED_BUDGETS.has(budget)) {
          res.status(400).json({ error: 'Please select a nightly hotel budget.' });
          return;
        }

        params.append('entry.1191555289', destination);
        params.append('entry.1416516919', travelMonth);
        params.append('entry.1885677700', duration);
        params.append('entry.1409604849', budget);
        params.append('pageHistory', '0,1');
      } else {
        const destination = typeof body.destination === 'string' ? body.destination.trim() : '';
        const flightNumber =
          typeof body.flightNumber === 'string' ? body.flightNumber.trim().toUpperCase() : '';
        const landParts = parseDateParts(body.landDate);
        const returnParts = parseDateParts(body.returnDate);
        const firstTime = body.firstTime;
        const budget = typeof body.budget === 'string' ? body.budget : '';

        if (!destination) {
          res.status(400).json({ error: 'Please enter where you are flying to.' });
          return;
        }
        if (!landParts) {
          res.status(400).json({ error: 'Please select a valid landing date.' });
          return;
        }
        if (!returnParts) {
          res.status(400).json({ error: 'Please select a valid return flight date.' });
          return;
        }
        if (firstTime !== 'Yes' && firstTime !== 'No') {
          res.status(400).json({ error: 'Please select whether this is your first time in the area.' });
          return;
        }
        if (!ALLOWED_BUDGETS.has(budget)) {
          res.status(400).json({ error: 'Please select a nightly hotel budget.' });
          return;
        }

        const destinationWithFlight = flightNumber
          ? `${destination} (Flight ${flightNumber})`
          : destination;
        params.append('entry.377897825', destinationWithFlight);
        params.append('entry.248496181_year', landParts.year);
        params.append('entry.248496181_month', landParts.month);
        params.append('entry.248496181_day', landParts.day);
        params.append('entry.648486898_year', returnParts.year);
        params.append('entry.648486898_month', returnParts.month);
        params.append('entry.648486898_day', returnParts.day);
        params.append('entry.47569292', firstTime);

        if (firstTime === 'No') {
          const highlights = typeof body.highlights === 'string' ? body.highlights.trim() : '';
          const missed = typeof body.missed === 'string' ? body.missed.trim() : '';
          if (highlights) params.append('entry.1876331934', highlights);
          params.append('entry.165263924', budget);
          if (missed) params.append('entry.1778697346', missed);
          params.append('pageHistory', '0,2,3');
        } else {
          const excitedFor = typeof body.excitedFor === 'string' ? body.excitedFor.trim() : '';
          if (excitedFor) params.append('entry.1449749494', excitedFor);
          params.append('entry.188064101', budget);
          params.append('pageHistory', '0,2,4');
        }
      }

      let fbzxToken = '';
      try {
        const viewRes = await fetch(
          'https://docs.google.com/forms/d/e/1FAIpQLSctchXmi4M5oOlYtXTt2WuR83dav5rMOFB9wvUyhsEBBZO-6w/viewform'
        );
        if (viewRes.ok) {
          const viewHtml = await viewRes.text();
          fbzxToken = viewHtml.match(/name="fbzx" value="([^"]+)"/)?.[1] || '';
        }
      } catch {
        // Proceed even if viewform preflight fails
      }

      if (fbzxToken) {
        params.append('fbzx', fbzxToken);
        params.append('dlut', String(Date.now()));
      }

      let googleFormSynced = false;
      try {
        const upstream = await fetch(GOOGLE_FORM_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
          redirect: 'follow',
        });

        if (upstream.ok) {
          const responseHtml = await upstream.text();
          googleFormSynced =
            responseHtml.includes('freebirdFormviewerViewResponseConfirmationMessage') ||
            responseHtml.includes('Your response has been recorded');
        }
      } catch {
        googleFormSynced = false;
      }

      const referenceCode = `HKK-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${new Date()
        .getFullYear()
        .toString()
        .slice(-2)}`;

      res.json({
        ok: true,
        referenceCode,
        googleFormSynced,
        submittedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Submission error:', err);
      res.status(500).json({ error: 'Unexpected server error while sending your travel inquiry.' });
    }
  });

  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const PORT = 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HKK Concierge Travel running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
