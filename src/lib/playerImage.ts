/** Server-side checks for a player's picture (an http(s) link or an uploaded data URL). */

export const MAX_UPLOADED_IMAGE_LENGTH = 700_000;

/**
 * Returns an error message when `imageUrl` is not an acceptable player picture, or null when it is fine.
 * Empty values (undefined, null, '') are allowed and mean "no picture".
 */
export function validatePlayerImageUrl(imageUrl: unknown): string | null {
  if (imageUrl === undefined || imageUrl === null || imageUrl === '') return null;
  if (typeof imageUrl !== 'string') return 'Picture must be an http(s) link or an uploaded image';
  const isWebUrl = /^https?:\/\/\S+$/i.test(imageUrl) && imageUrl.length <= 2000;
  const isUploaded = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(imageUrl);
  if (!isWebUrl && !isUploaded) return 'Picture must be an http(s) link or an uploaded image';
  if (isUploaded && imageUrl.length > MAX_UPLOADED_IMAGE_LENGTH) return 'Uploaded picture is too large';
  return null;
}
