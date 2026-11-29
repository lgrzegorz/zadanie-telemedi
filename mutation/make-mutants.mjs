// Generuje kopie testu głównego z wstrzykniętą awarią aplikacji (przez page.route).
// Każdy mutant MUSI zakończyć się na czerwono — to dowód, że testy łapią regresje.
// Użycie: node mutation/make-mutants.mjs && npx playwright test -c mutation
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync(new URL('../tests/g_lenarcik_test.spec.ts', import.meta.url), 'utf8');

const mutants = {
  // Backend nie tworzy rezerwacji (500 na POST /api/v2/consultations).
  'm1_backend_500': `await page.route(/\\/api\\/v2\\/consultations$/, (r) => r.request().method() === 'POST' ? r.fulfill({ status: 500, body: '{}' }) : r.continue());`,
  // Aplikacja nie przekazuje płatności do operatora (przekierowanie na Tpay zablokowane).
  // page.route widzi tylko PIERWSZY adres łańcucha przekierowań, więc blokujemy każde przejście poza strony aplikacji (/pl/...).
  'm2_no_payment_redirect': `await page.route('**/*', (r) => { const u = new URL(r.request().url()); const appPage = u.host === new URL(page.url() || 'about:blank').host && u.pathname.startsWith('/pl'); if (r.request().isNavigationRequest() && r.request().frame() === page.mainFrame() && page.url().startsWith('http') && !appPage) { console.log('[mutant m2] zablokowano przejście do:', u.origin + u.pathname); return r.abort(); } return r.continue(); });`,
  // Aplikacja wysyła do operatora złą kwotę (podmiana kosztu w odpowiedzi rezerwacji).
  'm3_wrong_price': `await page.route(/\\/api\\/v2\\/consultations$/, async (r) => { if (r.request().method() !== 'POST') return r.continue(); const res = await r.fetch(); const body = await res.json(); body.cost = '1'; await r.fulfill({ response: res, json: body }); });`,
};

for (const [name, fault] of Object.entries(mutants)) {
  const out = src
    .replace("test.describe('Konsultacja z receptą'", `test.describe('MUTANT ${name}'`)
    .replace(/(async \(\{ page, bookings \}\) => \{\n)(\s*)await login\(page\);/, `$1$2${fault}\n$2await login(page);`);
  if (out === src) throw new Error('Nie udało się wstrzyknąć awarii — zmieniła się struktura testu?');
  writeFileSync(new URL(`./${name}.spec.ts`, import.meta.url), out);
}
console.log('Wygenerowano mutanty:', Object.keys(mutants).join(', '));
