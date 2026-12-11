import type { AddressPartsPayload } from './supabaseAuth';

export function normalizeAddressSegment(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/\s*,+\s*/g, ', ')
    .replace(/^,\s*|,\s*$/g, '')
    .trim();
}

export function sanitizeDigitsOnly(value: string, maxLength?: number): string {
  const digits = value.replace(/\D+/g, '');
  return maxLength ? digits.slice(0, maxLength) : digits;
}

export function sanitizeAddressParts(parts: AddressPartsPayload): AddressPartsPayload {
  const street = normalizeAddressSegment(parts.street);
  const rt = sanitizeDigitsOnly(parts.rt, 3);
  const rw = sanitizeDigitsOnly(parts.rw, 3);
  const village = normalizeAddressSegment(parts.village);
  const rawDistrict = normalizeAddressSegment(parts.district);
  const district = rawDistrict.replace(/^(kecamatan|kec\.?)\s+/i, '').trim();
  const city = normalizeAddressSegment(parts.city);
  const province = normalizeAddressSegment(parts.province);
  const postalCode = sanitizeDigitsOnly(parts.postalCode ?? '', 5);

  return {
    street,
    rt,
    rw,
    village,
    district,
    city,
    province,
    postalCode: postalCode || undefined,
  };
}

export function validateOriginAddress(parts: AddressPartsPayload): string | null {
  const clean = sanitizeAddressParts(parts);
  const missing: string[] = [];

  if (!clean.street) missing.push('Jalan / No. Rumah');
  if (!clean.rt) missing.push('RT');
  if (!clean.rw) missing.push('RW');
  if (!clean.village) missing.push('Desa / Kelurahan');
  if (!clean.district) missing.push('Kecamatan');
  if (!clean.city) missing.push('Kabupaten / Kota');
  if (!clean.province) missing.push('Provinsi');

  if (missing.length > 0) {
    return `Alamat asal wajib dilengkapi: ${missing.join(', ')}.`;
  }

  const rawPostal = (parts.postalCode ?? '').trim();
  if (rawPostal && !/^\d{5}$/.test(rawPostal)) {
    return 'Kode pos harus terdiri dari 5 digit angka.';
  }

  return null;
}

export function formatAddressParts(parts: AddressPartsPayload): string {
  const clean = sanitizeAddressParts(parts);
  const rtRwPart =
    clean.rt && clean.rw
      ? `RT ${clean.rt}/RW ${clean.rw}`
      : clean.rt
        ? `RT ${clean.rt}`
        : clean.rw
          ? `RW ${clean.rw}`
          : '';
  const districtPart = clean.district ? `Kec. ${clean.district}` : '';

  return [
    clean.street,
    rtRwPart,
    clean.village,
    districtPart,
    clean.city,
    clean.province,
    clean.postalCode ?? '',
  ]
    .filter(Boolean)
    .join(', ')
    .replace(/\s*,+\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^,\s*|,\s*$/g, '')
    .trim();
}

export function parseAddressParts(formattedAddress: string): AddressPartsPayload {
  const parts = formattedAddress.split(',').map((part) => part.trim());
  const rtRw = parts[1] ?? '';

  return {
    street: parts[0] ?? '',
    rt: rtRw.match(/\bRT\s*(\d+)/i)?.[1] ?? '',
    rw: rtRw.match(/\bRW\s*(\d+)/i)?.[1] ?? '',
    village: parts[2] ?? '',
    district: (parts[3] ?? '').replace(/^Kec\.\s*/i, ''),
    city: parts[4] ?? '',
    province: parts[5] ?? '',
    postalCode: parts[6] ?? '',
  };
}
