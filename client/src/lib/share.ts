/**
 * WhatsApp sharing helpers. Farmers already coordinate over WhatsApp,
 * so AI answers, market prices and officer advice can be forwarded
 * with one tap. The shared text always carries its title/source line
 * so a forwarded price or answer never loses its context.
 */

/** wa.me share URL with the text pre-filled (user picks the chat). */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text.trim())}`;
}

export function buildShareText(title: string, body: string, via: string): string {
  return [title.trim(), body.trim(), via.trim()].filter(Boolean).join('\n\n');
}

/** Copy fallback for devices without WhatsApp. Returns success. */
export async function copyShareText(
  text: string,
  clipboard: Pick<Clipboard, 'writeText'> | undefined =
    typeof navigator !== 'undefined' ? navigator.clipboard : undefined,
): Promise<boolean> {
  if (!clipboard?.writeText) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
