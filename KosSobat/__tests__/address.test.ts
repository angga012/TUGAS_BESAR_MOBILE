import { formatAddressParts, parseAddressParts } from '../src/services/address';

describe('resident address editing', () => {
  it('parses a registration-formatted address and preserves it when formatted again', () => {
    const address = 'Jl. Pasangrahan No. 12, RT 002/RW 003, Desa Sukamaju, Kec. Lowokwaru, Kota Malang, Jawa Timur, 65141';

    expect(formatAddressParts(parseAddressParts(address))).toBe(address);
  });
});
