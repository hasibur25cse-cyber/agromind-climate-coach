/**
 * Magic-byte verification for uploaded photos.
 *
 * The data-URL validators only checked the *claimed* MIME subtype, so
 * arbitrary bytes (e.g. an HTML document) could be stored and later
 * served from object storage labelled `image/png` — a content-sniffing
 * stored-XSS vector on the storage domain, and a wasted vision call on
 * the assistant path. The decoded bytes must now actually start with
 * the signature of the claimed type.
 */
export function imageBytesMatchClaimedType(subtype: string, bytes: Buffer): boolean {
  const type = subtype.toLowerCase();
  if (type === 'png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
    );
  }
  if (type === 'jpeg' || type === 'jpg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (type === 'gif') {
    const head = bytes.subarray(0, 6).toString('ascii');
    return head === 'GIF87a' || head === 'GIF89a';
  }
  if (type === 'webp') {
    return (
      bytes.length >= 12 &&
      bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      bytes.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (type === 'heic' || type === 'heif') {
    if (bytes.length < 12 || bytes.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
    const brand = bytes.subarray(8, 12).toString('ascii');
    return ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'mif2', 'msf1'].includes(brand);
  }
  return false;
}
