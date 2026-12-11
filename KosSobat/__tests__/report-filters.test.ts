import { filterReports, type Report } from '../src/components/ReportsWorkspace';

jest.mock('expo-router', () => ({ router: {} }));
jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [null, jest.fn()],
}));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));
jest.mock('../src/services/notification', () => ({ notifyAppEvent: jest.fn() }));
jest.mock('../src/services/supabaseAuth', () => ({ isAllowedOwnerEmail: jest.fn(() => true) }));

const reports: Report[] = [
  {
    id: 'new-report',
    resident_id: 'resident-1',
    property_id: 'property-1',
    title: 'Keran bocor',
    description: 'Kamar mandi',
    status: 'baru',
    created_at: '2026-12-11T08:00:00Z',
    attachment_path: null,
  },
  {
    id: 'processing-report',
    resident_id: 'resident-2',
    property_id: 'property-1',
    title: 'Lampu mati',
    description: 'Koridor lantai dua',
    status: 'diproses',
    created_at: '2026-12-10T08:00:00Z',
    attachment_path: null,
  },
  {
    id: 'done-report',
    resident_id: 'resident-3',
    property_id: 'property-1',
    title: 'Kunci rusak',
    description: 'Pintu depan',
    status: 'selesai',
    created_at: '2026-12-09T08:00:00Z',
    attachment_path: null,
  },
];

describe('filterReports', () => {
  it.each([
    ['Baru', 'new-report'],
    ['Sedang Diproses', 'processing-report'],
    ['Selesai', 'done-report'],
  ] as const)('filters the %s stage', (filter, expectedId) => {
    expect(filterReports(reports, filter, '', {}).map((report) => report.id)).toEqual([expectedId]);
  });

  it('searches resident names while retaining the selected status filter', () => {
    expect(filterReports(reports, 'Semua', '  rahman ', { 'resident-2': 'Rahman' }).map((report) => report.id)).toEqual([
      'processing-report',
    ]);
    expect(filterReports(reports, 'Sedang Diproses', 'lampu', {}).map((report) => report.id)).toEqual([
      'processing-report',
    ]);
  });
});
