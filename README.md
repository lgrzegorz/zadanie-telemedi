# Telemedi — testy E2E (Playwright + TypeScript)

Testy ścieżki **umówienia konsultacji z receptą**: od logowania do przekazania płatności zewnętrznemu operatorowi (Tpay). Płatność nie jest realizowana.

## Uruchomienie

Wymagany Node.js 20+.

```bash
git clone <repo> && cd <repo>
cp .env.example .env      # uzupełnij TELEMEDI_LOGIN i TELEMEDI_PASSWORD
npm install               # instaluje zależności i przeglądarkę Chromium
npm test                  # uwaga: zawiera test @known-bug, który dziś failuje
```

Dane konta i adres środowiska zmienia się w jednym miejscu: `.env` lokalnie albo zmienne środowiskowe/sekrety w CI. Odczytuje je `config/env.ts`. Raport z ostatniego przebiegu otwiera `npm run report`.

## Co jest testowane

- `tests/g_lenarcik_test.spec.ts`:
  - **ścieżka główna:** logowanie → Umów się → Recepta → Alergia → Claritine → zgody → „Umów za … PLN” → przekierowanie do Tpay z tą samą kwotą,
  - **test dodatkowy:** bez wymaganych zgód rezerwacja nie powstaje.
  - **test regresyjny `@known-bug`** (zadanie 2, błąd #1): wybór specjalizacji w „Wizycie zdalnej” na telefonie. **Dziś failuje celowo** i zrobi się zielony po poprawce. Ten sam scenariusz na desktopie przechodzi i służy jako kontrola. Przebieg bez znanych błędów: `npm run test:stable`.
- Po każdym teście są anulowane **tylko** konsultacje utworzone przez ten test (po ID z odpowiedzi API), więc testy są bezpieczne przy równoległej pracy innych osób na wspólnym koncie.

## Czy testy łapią regresje?

`node mutation/make-mutants.mjs && npx playwright test -c mutation` uruchamia kopie testu z wstrzykniętymi awariami: błąd 500 przy rezerwacji, brak przekierowania do płatności i zła kwota. Każda kopia musi skończyć się na czerwono.

## CI

Workflow `.github/workflows/e2e.yml` uruchamia testy codziennie i przy pushu. Wymaga sekretów `TELEMEDI_LOGIN` i `TELEMEDI_PASSWORD`. Krok blokujący uruchamia `test:stable`, a testy `@known-bug` lecą osobno i nie blokują. Przy błędzie zapisuje raport HTML z trace'em.

`retries: 0` jest ustawione celowo: migotanie ma być widoczne, a nieudane logowanie nie jest powtarzane, bo 5 błędnych prób blokuje wspólne konto.
