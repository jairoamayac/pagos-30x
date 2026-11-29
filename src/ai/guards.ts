/** Toda cifra del texto debe aparecer en las cifras permitidas. Evita que la IA invente números. */
export const numbersAreAllowed = (text: string, allowed: string[]): boolean => {
  const digits = (s: string) => s.replace(/[^\d]/g, "");
  const allowedDigits = allowed.map(digits).filter(Boolean);
  const found = text.match(/\d[\d.,]*/g) ?? [];
  return found.every((n) => {
    const dn = digits(n);
    return dn.length <= 1 || allowedDigits.some((a) => a === dn || a.includes(dn));
  });
};
