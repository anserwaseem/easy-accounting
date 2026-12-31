import { imageStatusOf } from '../imageStatus';

describe('imageStatusOf', () => {
  const imageSkus = new Set(['S-23-G', '104']);

  it('marks a SKU photographed when the manifest lists it', () => {
    expect(imageStatusOf('S-23-G', imageSkus)).toBe('photographed');
  });

  it('marks a SKU not photographed when the manifest omits it', () => {
    expect(imageStatusOf('101-ART', imageSkus)).toBe('not photographed');
  });

  it('marks every SKU unknown when the manifest could not be read', () => {
    // an empty set plus an error must not look like "nothing is photographed"
    expect(
      imageStatusOf('S-23-G', new Set(), 'Images manifest returned HTTP 403.'),
    ).toBe('unknown');
  });
});
