import { test as base, expect, type Page, type Locator } from '@playwright/test';
import { env } from '../config/env';

/** Dane testowe ścieżki „Recepta”. */
const CONDITION = 'Alergia';
const MEDICINE = 'Claritine';
const SPECIALIZATION = 'Lekarz ogólny - konsultacja z receptą';
/** Zewnętrzny operator płatności, do którego aplikacja przekazuje pacjenta. */
const PAYMENT_OPERATOR_URL = /^https:\/\/secure\.tpay\.com\//;

type CreatedConsultation = { id: string; deleteUrl: string; authHeader: string };

/**
 * Fixture `bookings` nasłuchuje odpowiedzi POST /api/v2/consultations (201) i zapamiętuje
 * ID konsultacji utworzonych PRZEZ TEN TEST. Po teście (także nieudanym) anuluje dokładnie je,
 * tym samym wywołaniem co przycisk „Anuluj” w UI. Konsultacji innych kandydatów na wspólnym koncie nie dotyka.
 */
const test = base.extend<{ bookings: CreatedConsultation[] }>({
  bookings: async ({ page }, use) => {
    const created: CreatedConsultation[] = [];
    const pending: Promise<void>[] = [];

    page.on('response', (response) => {
      const request = response.request();
      const { pathname } = new URL(response.url());
      if (request.method() !== 'POST' || !pathname.endsWith('/api/v2/consultations') || response.status() !== 201) return;
      pending.push(
        (async () => {
          const body = await response.json();
          const headers = await request.allHeaders();
          created.push({
            id: body.id,
            deleteUrl: `${response.url().split('?')[0]}/${body.id}`,
            authHeader: headers['x-authorization'],
          });
        })(),
      );
    });

    await use(created);

    await Promise.allSettled(pending);
    for (const c of created) {
      const res = await page.request.delete(c.deleteUrl, {
        headers: { 'X-Authorization': c.authHeader, Accept: 'application/json' },
      });
      expect(res.ok(), `Nie udało się anulować konsultacji ${c.id} (HTTP ${res.status()})`).toBeTruthy();
    }
  },
});

async function login(page: Page) {
  // Baner cookies potrafi pojawić się z opóźnieniem i zasłonić formularz — zamykamy go, kiedykolwiek się pojawi.
  await page.addLocatorHandler(page.getByRole('button', { name: 'Akceptuję' }), (btn) => btn.click());

  await page.goto('/pl/login');
  await page.locator('#username').fill(env.login);
  await page.locator('#password').fill(env.password);
  await page.getByRole('button', { name: 'Zaloguj się', exact: true }).click();

  await expect(page).toHaveURL(/\/pl\/?$/);
  await expect(bookButton(page)).toBeVisible();
}

async function openPrescriptionSummary(page: Page): Promise<Locator> {
  await bookButton(page).click();
  await page.getByRole('button', { name: /Recepta\s*Konsultacja z ankietą medyczną/ }).click();
  await expect(page).toHaveURL(/\/pl\/make-prescription-consultation/);

  // Formularz jest widgetem w shadow DOM — lokatory Playwrighta przechodzą przez niego same.
  const widget = page.locator('#telemedico-widget');
  await widget.getByText(CONDITION, { exact: true }).click();
  await widget.locator('.category-item').filter({ hasText: MEDICINE }).first().click();

  await expect(widget.getByText('Twoja konsultacja z e-receptą')).toBeVisible();
  await expect(widget.getByText(SPECIALIZATION, { exact: true })).toBeVisible();
  return widget;
}

/** Przyciski mają w nazwie ikonę z fontu (np. "\ue900 Umów się"), więc dopasowujemy po końcówce nazwy. */
const bookButton = (page: Page) => page.getByRole('button', { name: /Umów się$/ });

/** Przycisk płatnej rezerwacji, np. „Umów za 59.00 PLN” (z pominięciem „Umów za 0 PLN*”). */
const paidBookingButton = (widget: Locator) =>
  widget.getByRole('button', { name: /Umów za\s*[1-9]\d*(\.\d{2})?\s*PLN$/ });

test.describe('Konsultacja z receptą', () => {
  test('pacjent umawia konsultację z receptą i zostaje przekazany do operatora płatności', async ({ page, bookings }) => {
    await login(page);
    const widget = await openPrescriptionSummary(page);

    const payButton = paidBookingButton(widget);
    await expect(payButton).toBeVisible();
    const price = (await payButton.innerText()).match(/(\d+(?:\.\d{2})?)\s*PLN/)![1];
    await expect(widget).toContainText(new RegExp(`Do zapłaty[^0-9]*${price.replace('.', '\\.')} PLN`));

    await widget.getByText('Zaznacz wszystkie').click();
    for (const consent of await widget.locator('input[id^="additionalAgreement"]').all()) {
      await expect(consent).toBeChecked();
    }

    const createdResponse = page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/api/v2/consultations'),
    );
    // Sama zmiana URL nie wystarcza: przerwana nawigacja też ją „spełnia”. Wymagamy realnej odpowiedzi od operatora.
    const operatorPage = page.waitForResponse(
      (r) => r.request().isNavigationRequest() && PAYMENT_OPERATOR_URL.test(r.url()),
    );
    await payButton.click();

    // Backend utworzył nieopłaconą konsultację właściwego typu i ceny.
    const response = await createdResponse;
    expect(response.status()).toBe(201);
    const consultation = await response.json();
    expect(consultation.specialization.name).toBe(SPECIALIZATION);
    expect(Number(consultation.cost)).toBe(Number(price));
    expect(consultation.is_payed).toBe(false);

    // Aplikacja przekazuje płatność zewnętrznemu operatorowi z tą samą kwotą. Tu się zatrzymujemy.
    expect((await operatorPage).status()).toBeLessThan(400);
    await page.waitForURL(PAYMENT_OPERATOR_URL);
    await expect(page.getByText(price.replace('.', ','), { exact: false }).first()).toBeVisible();

    await expect.poll(() => bookings.map((b) => b.id)).toContain(consultation.id);
  });

  // Dodatkowy test — uzasadnienie w raporcie.
  test('bez zaznaczenia wymaganych zgód nie da się umówić konsultacji', async ({ page, bookings }) => {
    await login(page);
    const widget = await openPrescriptionSummary(page);

    await paidBookingButton(widget).click();

    await expect(widget.getByText('Pole jest wymagane')).toHaveCount(3);
    await expect(page).toHaveURL(/\/pl\/make-prescription-consultation/);
    expect(bookings, 'Rezerwacja nie powinna powstać bez zgód').toHaveLength(0);
  });
});

/**
 * Test regresyjny do błędu #1 z raportu (Zadanie 2): na ekranach ≤ 834 px formularz „Wizyta zdalna”
 * startuje ze specjalizacją spoza oferty, a kliknięcie pola specjalizacji wywala widget
 * (TypeError: Cannot read properties of undefined (reading 'id')).
 * Ten sam scenariusz na desktopie to kontrola: dowodzi, że test przechodzi, gdy funkcja działa.
 */
test.describe('Wizyta zdalna — wybór specjalizacji', () => {
  for (const { device, width, height, knownBug } of [
    { device: 'desktop', width: 1280, height: 800, knownBug: false },
    { device: 'telefon', width: 375, height: 812, knownBug: true },
  ]) {
    const title = `${device}: pacjent może rozwinąć listę i zobaczyć specjalizacje${knownBug ? ' @known-bug' : ''}`;
    test(title, async ({ page }) => {
      if (knownBug) {
        test.info().annotations.push({
          type: 'known-bug',
          description: 'Raport, błąd #1: widget „Wizyta zdalna” nie działa na ekranach ≤ 834 px. Test failuje do czasu poprawki.',
        });
      }
      const pageErrors: string[] = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));

      await login(page);
      await page.setViewportSize({ width, height });
      // Wejście jak pacjent, przez menu (bez przeładowania strony — świeży reload gubi dane sesji aplikacji).
      const book = page.getByRole('button', { name: /Umów się$/ }).filter({ visible: true }).first();
      await expect(book).toBeEnabled();
      await book.click();
      await page.getByRole('button', { name: /Wizyta zdalna/ }).click();
      await expect(page).toHaveURL(/\/pl\/make-consultation/);

      const widget = page.locator('#telemedico-widget');
      await expect(widget.getByText('1. Wybierz specjalizację')).toBeVisible();
      // Desktop: react-select, telefon: przycisk otwierający listę. Po poprawce może zostać którykolwiek.
      await widget.locator('.select-cb, .select-v2__mobile-trigger').first().click();

      await expect(widget.getByText('Testy Automatyczne - Dermatolog').first()).toBeVisible();
      expect(pageErrors, 'Formularz nie powinien rzucać błędów JS').toEqual([]);
    });
  }
});
