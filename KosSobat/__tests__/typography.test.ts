import { getPoppinsFontFamily } from '../src/components/typography';

describe('getPoppinsFontFamily', () => {
  it('uses the regular face when no weight is provided', () => {
    expect(getPoppinsFontFamily()).toBe('Poppins_400Regular');
  });

  it('selects the matching Poppins face for supported weights', () => {
    expect(getPoppinsFontFamily('500')).toBe('Poppins_500Medium');
    expect(getPoppinsFontFamily('600')).toBe('Poppins_600SemiBold');
    expect(getPoppinsFontFamily('800')).toBe('Poppins_800ExtraBold');
    expect(getPoppinsFontFamily('bold')).toBe('Poppins_700Bold');
  });
});
