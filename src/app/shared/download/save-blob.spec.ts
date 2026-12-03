import { vi } from 'vitest';

import { saveBlob } from './save-blob';

describe('saveBlob', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('downloads the blob through a transient anchor and revokes the URL', () => {
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:file');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('x.pdf');
        expect(this.href).toBe('blob:file');
        expect(document.body.contains(this)).toBe(true);
      });
    const blob = new Blob(['%PDF'], { type: 'application/pdf' });

    saveBlob(blob, 'x.pdf');

    expect(createSpy).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download]')).toBeNull();
    expect(revokeSpy).toHaveBeenCalledWith('blob:file');
  });

  it('revokes the URL even when the click throws', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:file');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => saveBlob(new Blob(['x']), 'x.pdf')).toThrow('blocked');
    expect(revokeSpy).toHaveBeenCalledWith('blob:file');
  });
});
