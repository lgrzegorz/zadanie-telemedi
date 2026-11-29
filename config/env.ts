import 'dotenv/config';

/**
 * JEDYNE miejsce z danymi konta i środowiska.
 * Lokalnie: plik .env (wzór w .env.example). W CI: zmienne środowiskowe / sekrety.
 */
function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    // Celowo przerywamy zanim padnie jakakolwiek próba logowania:
    // 5 błędnych haseł blokuje wspólne konto na 5 minut dla wszystkich.
    throw new Error(`Brak zmiennej środowiskowej ${name}. Skopiuj .env.example do .env i uzupełnij.`);
  }
  return value;
}

export const env = {
  baseURL: process.env.BASE_URL ?? 'https://testyautomatyczne.telemedi.com',
  get login() {
    return required('TELEMEDI_LOGIN');
  },
  get password() {
    return required('TELEMEDI_PASSWORD');
  },
};
