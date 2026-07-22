// Egységes karakter-szűrők szám-mezőkhöz — az egész alkalmazásban ezeket használjuk,
// hogy ahol számot várunk, ott valóban csak szám (illetve telefonnál a szokásos
// formázó karakterek) legyen beírható.

// Telefonszám: számjegyek + tipikus formázó karakterek (+, szóköz, kötőjel, zárójel, /)
export function sanitizePhone(value: string): string {
  return value.replace(/[^\d+\s()\/-]/g, '')
}

// Csak számjegyek (adószám, irányítószám, mennyiség, összeg, OTP stb.)
export function sanitizeDigits(value: string): string {
  return value.replace(/\D/g, '')
}

// onChange wrapper: a megadott setter-t a szűrt értékkel hívja meg.
// Használat: onChange={onlyDigits(setMennyiseg)}
export function onlyDigits(setter: (v: string) => void) {
  return (e: React.ChangeEvent<HTMLInputElement>) => setter(sanitizeDigits(e.target.value))
}
export function onlyPhone(setter: (v: string) => void) {
  return (e: React.ChangeEvent<HTMLInputElement>) => setter(sanitizePhone(e.target.value))
}
