/**
 * Whether an inventory SKU has a photograph, according to the images manifest.
 *
 * Photography is a property of the SKU, not of catalog candidacy or publish
 * readiness: an item can be photographed before it has attributes, and it can
 * be ready to publish while still lacking a picture when that requirement is
 * relaxed. The inventory table therefore needs this answer on its own.
 */

export type ImageStatus = 'photographed' | 'not photographed' | 'unknown';

/**
 * Classifies one SKU against the manifest.
 *
 * A manifest error is `unknown`, never `not photographed`. An unreachable
 * manifest would otherwise read as "you have no photographs", which is the
 * same confusion the catalog preview already guards against.
 */
export function imageStatusOf(
  sku: string,
  imageSkus: ReadonlySet<string>,
  imagesManifestError?: string,
): ImageStatus {
  if (imagesManifestError) return 'unknown';
  return imageSkus.has(sku) ? 'photographed' : 'not photographed';
}
