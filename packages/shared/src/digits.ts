/**
 * Bangla digits (০ to ৯) and the Western digits (0 to 9) they stand for.
 * Land papers and receipts are usually printed with Bangla digits, and the
 * Bangla interface shows numbers that way, so both directions are needed.
 */

const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";

/** "দাগ ১২৩" becomes "দাগ 123". Any other character is left as it is. */
export function toAsciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String(BANGLA_DIGITS.indexOf(d)));
}

/** "Floor 12" becomes "Floor ১২". Any other character is left as it is. */
export function toBanglaDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => BANGLA_DIGITS[Number(d)]!);
}
