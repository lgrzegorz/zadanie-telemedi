import { env } from './env';

/** Jedno sprawdzenie przed startem: brak danych konta = jeden czytelny błąd, bez uruchamiania przeglądarki i bez prób logowania. */
export default function checkEnv() {
  void env.login;
  void env.password;
}
